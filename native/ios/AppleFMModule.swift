import Foundation
import FoundationModels
import ImageIO
import React

//stops the session once the model picks a tool
private struct ToolCaptured: Error {}

//tool calls the js side runs itself
private final class CallRecorder: @unchecked Sendable {
  private let lock = NSLock()
  private var calls: [[String: Any]] = []

  func add(name: String, arguments: String) {
    let parsed: Any = (try? JSONSerialization.jsonObject(with: Data(arguments.utf8))) ?? [String: Any]()
    lock.lock()
    calls.append(["name": name, "arguments": parsed])
    lock.unlock()
  }

  func json() -> String? {
    lock.lock()
    defer { lock.unlock() }
    guard !calls.isEmpty, let data = try? JSONSerialization.data(withJSONObject: calls) else { return nil }
    return String(decoding: data, as: UTF8.self)
  }
}

//js tool with a schema built at runtime
@available(iOS 26.0, *)
private struct CapturedTool: Tool {
  let name: String
  let description: String
  let parameters: GenerationSchema
  let recorder: CallRecorder

  func call(arguments: GeneratedContent) async throws -> String {
    recorder.add(name: name, arguments: arguments.jsonString)
    throw ToolCaptured()
  }
}

//json schema subset to a dynamic schema
@available(iOS 26.0, *)
private func dynamicSchema(_ json: [String: Any], name: String) -> DynamicGenerationSchema {
  let description = json["description"] as? String
  if let choices = json["enum"] as? [Any], !choices.isEmpty {
    return DynamicGenerationSchema(name: name, description: description, anyOf: choices.map { "\($0)" })
  }
  //a type list may include null
  let type = (json["type"] as? String) ?? (json["type"] as? [String])?.first { $0 != "null" }
  switch type {
  case "object":
    let properties = json["properties"] as? [String: [String: Any]] ?? [:]
    let required = Set(json["required"] as? [String] ?? [])
    return DynamicGenerationSchema(name: name, description: description, properties: properties.keys.sorted().map { key in
      let property = properties[key] ?? [:]
      return DynamicGenerationSchema.Property(
        name: key,
        description: property["description"] as? String,
        //nested names must stay unique
        schema: dynamicSchema(property, name: "\(name)_\(key)"),
        isOptional: !required.contains(key)
      )
    })
  case "array":
    let items = json["items"] as? [String: Any] ?? ["type": "string"]
    return DynamicGenerationSchema(arrayOf: dynamicSchema(items, name: "\(name)_item"))
  case "integer": return DynamicGenerationSchema(type: Int.self)
  case "number": return DynamicGenerationSchema(type: Double.self)
  case "boolean": return DynamicGenerationSchema(type: Bool.self)
  default: return DynamicGenerationSchema(type: String.self)
  }
}

//ollama style tool json to native tools
@available(iOS 26.0, *)
private func capturedTools(_ toolsJson: String?, _ recorder: CallRecorder) -> [any Tool] {
  guard let toolsJson, let list = (try? JSONSerialization.jsonObject(with: Data(toolsJson.utf8))) as? [[String: Any]] else { return [] }
  return list.compactMap { entry -> (any Tool)? in
    guard let function = entry["function"] as? [String: Any], let name = function["name"] as? String else { return nil }
    let parameters = function["parameters"] as? [String: Any] ?? ["type": "object"]
    //a schema the framework rejects drops the tool
    guard let schema = try? GenerationSchema(root: dynamicSchema(parameters, name: name), dependencies: []) else { return nil }
    return CapturedTool(name: name, description: function["description"] as? String ?? "", parameters: schema, recorder: recorder)
  }
}

//bridges apple foundation models to js
@objc(AppleFMModule)
class AppleFMModule: RCTEventEmitter {
  private let lock = NSLock()
  private var tasks: [String: Task<Void, Never>] = [:]

  @objc override static func requiresMainQueueSetup() -> Bool { false }

  override func supportedEvents() -> [String]! { ["AppleFMToken"] }

  //status codes match the js provider
  @objc func info(_ resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    guard #available(iOS 26.0, *) else {
      resolve(["status": 0])
      return
    }
    let model = SystemLanguageModel.default
    switch model.availability {
    case .available:
      var result: [String: Any] = ["status": 3, "variant": variantName(), "vision": supportsVision(), "tools": true]
      //docs say it may throw
      if let size = try? model.contextSize { result["contextSize"] = size }
      resolve(result)
    case .unavailable(.appleIntelligenceNotEnabled): resolve(["status": 1])
    case .unavailable(.modelNotReady): resolve(["status": 2])
    default: resolve(["status": 0])
    }
  }

  //variant api only exists from ios 27
  @available(iOS 26.0, *)
  private func variantName() -> String {
    #if compiler(>=6.4)
    if #available(iOS 27.0, *) { return SystemLanguageModel.default.variant.displayName }
    #endif
    if #available(iOS 26.4, *) { return "AFM 2.1 Core" }
    return "AFM 2 Core"
  }

  //image attachments only exist from ios 27
  @available(iOS 26.0, *)
  private func supportsVision() -> Bool {
    #if compiler(>=6.4)
    if #available(iOS 27.0, *) { return SystemLanguageModel.default.capabilities.contains(.vision) }
    #endif
    return false
  }

  private func decodeImage(_ base64: String) -> CGImage? {
    //ignore line breaks like android
    guard let data = Data(base64Encoded: base64, options: .ignoreUnknownCharacters),
          let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
    return CGImageSourceCreateImageAtIndex(source, 0, nil)
  }

  @available(iOS 26.0, *)
  private func stream(_ session: LanguageModelSession, _ prompt: String, _ image: String?) -> LanguageModelSession.ResponseStream<String> {
    #if compiler(>=6.4)
    if #available(iOS 27.0, *), let image = image, let cgImage = decodeImage(image) {
      return session.streamResponse {
        prompt
        Attachment(cgImage)
      }
    }
    #endif
    return session.streamResponse(to: prompt)
  }

  //resolves with the tool calls json, nil when none
  @objc func generate(_ requestId: String, system: String, prompt: String, image: String?, tools: String?, resolve: @escaping RCTPromiseResolveBlock, reject: @escaping RCTPromiseRejectBlock) {
    guard #available(iOS 26.0, *) else {
      reject("apple_fm_unavailable", "Apple Foundation Models needs iOS 26", nil)
      return
    }
    //store the task before it can finish
    lock.lock()
    tasks[requestId] = Task {
      let recorder = CallRecorder()
      do {
        let session = LanguageModelSession(tools: capturedTools(tools, recorder), instructions: system)
        var sent = ""
        for try await snapshot in self.stream(session, prompt, image) {
          let text = snapshot.content
          //snapshots are cumulative
          let chunk = text.hasPrefix(sent) ? String(text.dropFirst(sent.count)) : text
          sent = text
          if !chunk.isEmpty {
            self.sendEvent(withName: "AppleFMToken", body: ["requestId": requestId, "chunk": chunk])
          }
        }
        resolve(recorder.json())
      } catch {
        if let calls = recorder.json() {
          //the capture error ends the turn
          resolve(calls)
        } else if error is CancellationError || Task.isCancelled {
          resolve(nil)
        } else {
          reject("apple_fm_error", error.localizedDescription, error)
        }
      }
      self.finish(requestId)
    }
    lock.unlock()
  }

  @objc func abort(_ requestId: String) {
    lock.lock()
    let task = tasks[requestId]
    lock.unlock()
    task?.cancel()
  }

  private func finish(_ requestId: String) {
    lock.lock()
    tasks[requestId] = nil
    lock.unlock()
  }
}
