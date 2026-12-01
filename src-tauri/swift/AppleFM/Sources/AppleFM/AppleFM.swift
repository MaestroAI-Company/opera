import Foundation
import ImageIO
#if canImport(FoundationModels)
import FoundationModels
#endif

//kind is chunk done or error, done carries tool calls
public typealias AppleFMCallback = @convention(c) (UnsafePointer<CChar>, Int32, UnsafePointer<CChar>) -> Void

private let lock = NSLock()
private var tasks: [String: Task<Void, Never>] = [:]

private func send(_ callback: AppleFMCallback, _ id: String, _ kind: Int32, _ text: String) {
  id.withCString { i in text.withCString { t in callback(i, kind, t) } }
}

private func finish(_ id: String) {
  lock.lock()
  tasks[id] = nil
  lock.unlock()
}

//variant api only exists from macos 27
#if canImport(FoundationModels)
@available(macOS 26.0, *)
private func variantName() -> String {
  #if compiler(>=6.4)
  if #available(macOS 27.0, *) { return SystemLanguageModel.default.variant.displayName }
  #endif
  if #available(macOS 26.4, *) { return "AFM 2.1 Core" }
  return "AFM 2 Core"
}

//image attachments only exist from macos 27
@available(macOS 26.0, *)
private func supportsVision() -> Bool {
  #if compiler(>=6.4)
  if #available(macOS 27.0, *) { return SystemLanguageModel.default.capabilities.contains(.vision) }
  #endif
  return false
}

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
@available(macOS 26.0, *)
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
@available(macOS 26.0, *)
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
@available(macOS 26.0, *)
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

private func decodeImage(_ base64: String) -> CGImage? {
  //ignore line breaks like android
  guard let data = Data(base64Encoded: base64, options: .ignoreUnknownCharacters),
        let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
  return CGImageSourceCreateImageAtIndex(source, 0, nil)
}

@available(macOS 26.0, *)
private func stream(_ session: LanguageModelSession, _ prompt: String, _ image: String?) -> LanguageModelSession.ResponseStream<String> {
  #if compiler(>=6.4)
  if #available(macOS 27.0, *), let image = image, let cgImage = decodeImage(image) {
    return session.streamResponse {
      prompt
      Attachment(cgImage)
    }
  }
  #endif
  return session.streamResponse(to: prompt)
}
#endif

//json with status like the js provider
@_cdecl("opera_afm_info")
public func operaAfmInfo() -> UnsafeMutablePointer<CChar> {
  var info: [String: Any] = ["status": 0]
  #if canImport(FoundationModels)
  if #available(macOS 26.0, *) {
    let model = SystemLanguageModel.default
    switch model.availability {
    case .available:
      info = ["status": 3, "variant": variantName(), "vision": supportsVision(), "tools": true]
      //docs say it may throw
      if let size = try? model.contextSize { info["contextSize"] = size }
    case .unavailable(.appleIntelligenceNotEnabled): info = ["status": 1]
    case .unavailable(.modelNotReady): info = ["status": 2]
    default: break
    }
  }
  #endif
  let data = (try? JSONSerialization.data(withJSONObject: info)) ?? Data("{\"status\":0}".utf8)
  return strdup(String(decoding: data, as: UTF8.self))!
}

//rust frees the info string
@_cdecl("opera_afm_free")
public func operaAfmFree(_ ptr: UnsafeMutablePointer<CChar>) {
  free(ptr)
}

@_cdecl("opera_afm_generate")
public func operaAfmGenerate(
  _ id: UnsafePointer<CChar>,
  _ system: UnsafePointer<CChar>,
  _ prompt: UnsafePointer<CChar>,
  _ image: UnsafePointer<CChar>?,
  _ tools: UnsafePointer<CChar>?,
  _ callback: AppleFMCallback
) {
  //rust frees its strings after return
  let requestId = String(cString: id)
  let instructions = String(cString: system)
  let text = String(cString: prompt)
  let encodedImage = image.map { String(cString: $0) }
  let toolsJson = tools.map { String(cString: $0) }
  #if canImport(FoundationModels)
  guard #available(macOS 26.0, *) else {
    send(callback, requestId, 2, "Apple Foundation Models needs macOS 26")
    return
  }
  //store the task before it can finish
  lock.lock()
  tasks[requestId] = Task {
    let recorder = CallRecorder()
    do {
      let session = LanguageModelSession(tools: capturedTools(toolsJson, recorder), instructions: instructions)
      var sent = ""
      for try await snapshot in stream(session, text, encodedImage) {
        let content = snapshot.content
        //snapshots are cumulative
        let chunk = content.hasPrefix(sent) ? String(content.dropFirst(sent.count)) : content
        sent = content
        if !chunk.isEmpty { send(callback, requestId, 0, chunk) }
      }
      //done carries the tool calls json
      send(callback, requestId, 1, recorder.json() ?? "")
    } catch {
      if let calls = recorder.json() {
        //the capture error ends the turn
        send(callback, requestId, 1, calls)
      } else if error is CancellationError || Task.isCancelled {
        send(callback, requestId, 1, "")
      } else {
        send(callback, requestId, 2, error.localizedDescription)
      }
    }
    finish(requestId)
  }
  lock.unlock()
  #else
  send(callback, requestId, 2, "Apple Foundation Models missing from this build")
  #endif
}

@_cdecl("opera_afm_abort")
public func operaAfmAbort(_ id: UnsafePointer<CChar>) {
  let requestId = String(cString: id)
  lock.lock()
  let task = tasks[requestId]
  lock.unlock()
  task?.cancel()
}
