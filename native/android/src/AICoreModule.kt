package __PACKAGE_NAME__

import android.util.Base64
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.google.mlkit.genai.common.DownloadStatus
import com.google.mlkit.genai.common.ExperimentalGenAiApi
import com.google.mlkit.genai.common.FeatureStatus
import com.google.mlkit.genai.common.FunctionArgValue
import com.google.mlkit.genai.common.FunctionCall
import com.google.mlkit.genai.common.GenAiException
import com.google.mlkit.genai.prompt.Content
import com.google.mlkit.genai.prompt.Feature
import com.google.mlkit.genai.prompt.FunctionCallPart
import com.google.mlkit.genai.prompt.FunctionResponsePart
import com.google.mlkit.genai.prompt.GenerateContentRequest
import com.google.mlkit.genai.prompt.GenerativeModel
import com.google.mlkit.genai.prompt.Generation
import com.google.mlkit.genai.prompt.GenerationConfig
import com.google.mlkit.genai.prompt.ImagePart
import com.google.mlkit.genai.prompt.ModelConfig
import com.google.mlkit.genai.prompt.ModelPreference
import com.google.mlkit.genai.prompt.ModelReleaseStage
import com.google.mlkit.genai.prompt.SystemInstruction
import com.google.mlkit.genai.prompt.TextPart
import com.google.mlkit.genai.schema.tools.FunctionDeclaration
import com.google.mlkit.genai.schema.tools.FunctionSchema
import com.google.mlkit.genai.schema.tools.FunctionType
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.takeWhile
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap

@OptIn(ExperimentalGenAiApi::class)
class AICoreModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

  companion object {
    private const val TAG = "AICoreModule"
    private val AVAILABLE_MODELS = listOf(
      "aicore-nano-full-stable",
      "aicore-nano-fast-stable",
      "aicore-nano-full-preview",
      "aicore-nano-fast-preview",
    )
    //api accepts up to 10 images
    private const val MAX_IMAGES = 10
    //raw function call tokens of gemini nano
    private const val CALL_OPEN = "<ctrl42>"
    private const val CALL_CLOSE = "<ctrl43>"
    private const val STRING_MARK = "<ctrl46>"
  }

  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
  private val activeJobs = ConcurrentHashMap<String, Job>()
  private val modelCache = ConcurrentHashMap<String, GenerativeModel>()

  override fun getName(): String = "AICoreModule"

  @ReactMethod
  fun addListener(eventName: String) {}

  @ReactMethod
  fun removeListeners(count: Int) {}

  //usable if any variant is usable
  @ReactMethod
  fun isAvailable(promise: Promise) {
    scope.launch {
      try {
        val usable = AVAILABLE_MODELS.any { name ->
          val status = runCatching { getModel(name).checkStatus() }.getOrNull()
          status == FeatureStatus.AVAILABLE || status == FeatureStatus.DOWNLOADABLE || status == FeatureStatus.DOWNLOADING
        }
        promise.resolve(usable)
      } catch (e: Exception) {
        promise.reject("ERROR", e.message ?: "error")
      }
    }
  }

  @ReactMethod
  fun getAvailableModels(promise: Promise) {
    promise.resolve(Arguments.makeNativeArray(AVAILABLE_MODELS))
  }

  @ReactMethod
  fun checkStatus(modelName: String, promise: Promise) {
    scope.launch {
      try {
        promise.resolve(getModel(modelName).checkStatus())
      } catch (e: Exception) {
        promise.reject("ERROR", e.message ?: "error")
      }
    }
  }

  //on-device base model name, e.g. nano-v4
  @ReactMethod
  fun getBaseModelName(modelName: String, promise: Promise) {
    scope.launch {
      try {
        promise.resolve(getModel(modelName).getBaseModelName())
      } catch (e: Exception) {
        promise.reject("ERROR", e.message ?: "error")
      }
    }
  }

  //facts the sdk reports for one variant, missing keys are unknown
  @ReactMethod
  fun getModelInfo(modelName: String, promise: Promise) {
    scope.launch {
      val model = getModel(modelName)
      val info = Arguments.createMap()
      val status = runCatching { model.checkStatus() }.getOrNull()
      if (status != null) info.putInt("status", status)
      //skip extra queries when unavailable
      if (status == null || status == FeatureStatus.UNAVAILABLE) {
        promise.resolve(info)
        return@launch
      }
      runCatching { model.getBaseModelName() }.onSuccess { info.putString("baseModelName", it) }
      runCatching { model.getTokenLimit() }.onSuccess { info.putInt("tokenLimit", it) }
      runCatching { model.getAvailableFeatures() }.onSuccess { features ->
        info.putBoolean("thinking", features.contains(Feature.THINKING_MODE))
        info.putBoolean("functionCalling", features.contains(Feature.FUNCTION_CALLING))
      }
      promise.resolve(info)
    }
  }

  //whether the on-device gemini nano supports thinking mode
  @ReactMethod
  fun isThinkingModeAvailable(modelName: String, promise: Promise) {
    scope.launch {
      try {
        promise.resolve(getModel(modelName).getAvailableFeatures().contains(Feature.THINKING_MODE))
      } catch (e: Exception) {
        promise.reject("ERROR", e.message ?: "error")
      }
    }
  }

  //native tool calls need nano 4
  @ReactMethod
  fun isFunctionCallingAvailable(modelName: String, promise: Promise) {
    scope.launch {
      try {
        promise.resolve(getModel(modelName).getAvailableFeatures().contains(Feature.FUNCTION_CALLING))
      } catch (e: Exception) {
        promise.reject("ERROR", e.message ?: "error")
      }
    }
  }

  //download the variant, emits AICoreDownload events
  @ReactMethod
  fun download(modelName: String, promise: Promise) {
    scope.launch {
      var total = 0L
      try {
        getModel(modelName).download().collect { status ->
          when (status) {
            is DownloadStatus.DownloadStarted -> {
              total = status.bytesToDownload
              emitDownload(modelName, 0L, total)
            }
            is DownloadStatus.DownloadProgress -> emitDownload(modelName, status.totalBytesDownloaded, total)
            is DownloadStatus.DownloadCompleted -> {
              emitDownload(modelName, total, total)
              promise.resolve(true)
            }
            is DownloadStatus.DownloadFailed -> promise.reject("DOWNLOAD_FAILED", status.e.message ?: "download failed")
          }
        }
      } catch (e: Exception) {
        promise.reject("ERROR", e.message ?: "error")
      }
    }
  }

  //stream chat completion, emits AICoreToken events
  @ReactMethod
  fun generateContentStream(
    modelName: String,
    systemPrompt: String?,
    contentsJson: String,
    toolsJson: String?,
    think: Boolean,
    requestId: String,
    promise: Promise
  ) {
    val job = scope.launch {
      try {
        val model = getModel(modelName)
        val status = model.checkStatus()
        if (status != FeatureStatus.AVAILABLE && status != FeatureStatus.DOWNLOADABLE) {
          promise.reject("NOT_AVAILABLE", "Model not available on this device (status $status)")
          return@launch
        }

        val contents = parseContents(JSONArray(contentsJson)).toMutableList()
        if (contents.isEmpty()) {
          promise.reject("EMPTY_PROMPT", "Nothing to send")
          return@launch
        }
        val tools = if (toolsJson.isNullOrEmpty()) emptyList() else parseTools(JSONArray(toolsJson))
        val build = { list: List<Content> ->
          GenerateContentRequest.Builder(list).apply {
            if (!systemPrompt.isNullOrEmpty()) this.systemInstruction = SystemInstruction(systemPrompt)
            if (think) this.enableThinking = true
            if (tools.isNotEmpty()) setTools(tools)
          }.build()
        }
        val request = fitTokenLimit(model, contents, build)

        val result = streamResponse(model, request, requestId, think)
        emit("AICoreDone", mapOf("requestId" to requestId, "text" to result.first))
        val out = Arguments.createMap()
        out.putString("text", result.first)
        if (result.second.length() > 0) out.putString("functionCalls", result.second.toString())
        promise.resolve(out)
      } catch (e: CancellationException) {
        emit("AICoreAborted", mapOf("requestId" to requestId))
        promise.reject("ABORTED", "Generation aborted")
      } catch (e: GenAiException) {
        emit("AICoreError", mapOf("requestId" to requestId, "message" to (e.message ?: "genai error"), "code" to e.errorCode))
        promise.reject("GENAI_ERROR", e.message ?: "genai error")
      } catch (e: Exception) {
        emit("AICoreError", mapOf("requestId" to requestId, "message" to (e.message ?: "error")))
        promise.reject("ERROR", e.message ?: "error")
      }
    }
    activeJobs[requestId] = job
    job.invokeOnCompletion { activeJobs.remove(requestId) }
  }

  //drop oldest turns until the prompt fits
  private suspend fun fitTokenLimit(
    model: GenerativeModel,
    contents: MutableList<Content>,
    build: (List<Content>) -> GenerateContentRequest
  ): GenerateContentRequest {
    var request = build(contents)
    val limit = runCatching { model.getTokenLimit() }.getOrNull() ?: return request
    while (contents.size > 1) {
      val count = runCatching { model.countTokens(request).totalTokens }.getOrNull() ?: return request
      if (count <= limit) return request
      contents.removeAt(0)
      //history must start on a user turn
      while (contents.size > 1 && contents[0].role != Content.Role.USER) contents.removeAt(0)
      request = build(contents)
    }
    return request
  }

  //stream text, thinking wrapped in <think> like ollama
  private suspend fun streamResponse(
    model: GenerativeModel,
    request: GenerateContentRequest,
    requestId: String,
    think: Boolean
  ): Pair<String, JSONArray> {
    var fullText = ""
    var seenThought = ""
    var thinkOpened = false
    var textStarted = false
    //calls may repeat across chunks
    val calls = LinkedHashMap<String, FunctionCall>()
    val push = { chunk: String ->
      fullText += chunk
      emit("AICoreToken", mapOf("requestId" to requestId, "chunk" to chunk))
    }
    //raw answer text, calls may arrive as tokens
    var raw = ""
    var emitted = 0
    var callMode = false
    var stop = false
    model.generateContentStream(request).takeWhile { !stop }.collect { response ->
      if (think) {
        val thought = response.thoughtProcess.joinToString("") { it.text ?: "" }
        if (thought != seenThought) {
          val delta = if (thought.startsWith(seenThought)) thought.removePrefix(seenThought) else thought
          seenThought = thought
          //late thought would split the answer
          if (delta.isNotEmpty() && !textStarted) {
            if (!thinkOpened) {
              push("<think>\n")
              thinkOpened = true
            }
            push(delta)
          }
        }
      }
      val candidate = response.candidates.firstOrNull() ?: return@collect
      candidate.functionCalls.forEachIndexed { i, call ->
        calls[call.id?.ifEmpty { null } ?: "${call.name}#$i"] = call
      }
      val text = candidate.text ?: ""
      if (text.isNotEmpty()) {
        textStarted = true
        if (thinkOpened) {
          push("\n</think>\n")
          thinkOpened = false
        }
        raw += text
        if (!callMode) {
          val idx = raw.indexOf(CALL_OPEN)
          if (idx >= 0) {
            if (idx > emitted) push(raw.substring(emitted, idx))
            emitted = idx
            callMode = true
          } else {
            //hold back a split call marker
            val hold = (CALL_OPEN.length - 1 downTo 1).firstOrNull { raw.endsWith(CALL_OPEN.take(it)) } ?: 0
            val safe = raw.length - hold
            if (safe > emitted) push(raw.substring(emitted, safe))
            emitted = safe
          }
        }
        //text after the calls is unfounded
        if (callMode) {
          val close = raw.lastIndexOf(CALL_CLOSE)
          val tail = if (close >= 0) raw.substring(close + CALL_CLOSE.length).trimStart() else ""
          if (tail.isNotEmpty() && !tail.startsWith(CALL_OPEN.take(tail.length.coerceAtMost(CALL_OPEN.length)))) stop = true
        }
      }
    }
    if (!callMode && raw.length > emitted) push(raw.substring(emitted))
    if (thinkOpened) push("\n</think>\n")
    //sdk calls win, tokens are a fallback
    if (callMode && calls.isEmpty()) parseCallTokens(raw.substring(emitted)).forEachIndexed { i, call -> calls["${call.name}#tok$i"] = call }
    val out = JSONArray()
    for (call in calls.values) {
      out.put(JSONObject().apply {
        put("id", call.id ?: JSONObject.NULL)
        put("name", call.name)
        put("arguments", argsToJson(call.arguments))
      })
    }
    return fullText to out
  }

  //nano writes call:name{...} between control tokens
  private fun parseCallTokens(text: String): List<FunctionCall> {
    val out = mutableListOf<FunctionCall>()
    var start = text.indexOf(CALL_OPEN)
    while (start >= 0) {
      val head = start + CALL_OPEN.length
      val end = text.indexOf(CALL_CLOSE, head).let { if (it < 0) text.length else it }
      val segment = text.substring(head, end).trim().removePrefix("call:")
      val brace = segment.indexOf('{')
      if (brace > 0) {
        val name = segment.substring(0, brace).trim()
        runCatching { JSONObject(tokensToJson(segment.substring(brace))) }
          .onSuccess { out.add(FunctionCall(name, jsonToArgs(it), null)) }
      }
      start = text.indexOf(CALL_OPEN, end)
    }
    return out
  }

  //bare keys and ctrl46 strings to json
  private fun tokensToJson(s: String): String {
    val out = StringBuilder()
    var i = 0
    while (i < s.length) {
      if (s.startsWith(STRING_MARK, i)) {
        val from = i + STRING_MARK.length
        val to = s.indexOf(STRING_MARK, from).let { if (it < 0) s.length else it }
        out.append(JSONObject.quote(s.substring(from, to)))
        i = to + STRING_MARK.length
        continue
      }
      val c = s[i]
      if (c.isLetter() || c == '_') {
        var j = i
        while (j < s.length && (s[j].isLetterOrDigit() || s[j] == '_')) j++
        val word = s.substring(i, j)
        val next = s.substring(j).trimStart().firstOrNull()
        out.append(if (next == ':' || word !in setOf("true", "false", "null")) JSONObject.quote(word) else word)
        i = j
        continue
      }
      out.append(c)
      i++
    }
    return out.toString()
  }

  //contents json from js, see AICoreProvider
  private fun parseContents(array: JSONArray): List<Content> {
    val out = mutableListOf<Content>()
    //keep the most recent images
    val totalImages = (0 until array.length()).sumOf { i ->
      val parts = array.getJSONObject(i).optJSONArray("parts") ?: JSONArray()
      (0 until parts.length()).count { parts.getJSONObject(it).has("image") }
    }
    var skipImages = (totalImages - MAX_IMAGES).coerceAtLeast(0)
    for (i in 0 until array.length()) {
      val obj = array.getJSONObject(i)
      val builder = Content.Builder().role(if (obj.optString("role") == "model") Content.Role.MODEL else Content.Role.USER)
      val parts = obj.optJSONArray("parts") ?: JSONArray()
      var added = 0
      for (j in 0 until parts.length()) {
        val part = parts.getJSONObject(j)
        when {
          part.has("text") -> {
            builder.addPart(TextPart(part.getString("text")))
            added++
          }
          part.has("image") -> {
            if (skipImages > 0) {
              skipImages--
              continue
            }
            builder.addPart(ImagePart(Base64.decode(part.getString("image"), Base64.DEFAULT)))
            added++
          }
          part.has("functionCall") -> {
            val call = part.getJSONObject("functionCall")
            builder.addPart(FunctionCallPart(FunctionCall(
              call.getString("name"),
              jsonToArgs(call.optJSONObject("arguments") ?: JSONObject()),
              call.optString("id").ifEmpty { null }
            )))
            added++
          }
          part.has("functionResponse") -> {
            val res = part.getJSONObject("functionResponse")
            builder.addPart(FunctionResponsePart(
              res.optString("id"),
              res.getString("name"),
              mapOf("result" to res.optString("result"))
            ))
            added++
          }
        }
      }
      if (added > 0) out.add(builder.build())
    }
    return out
  }

  //ollama tool json to ml kit declarations
  private fun parseTools(array: JSONArray): List<FunctionDeclaration> {
    return (0 until array.length()).map { i ->
      val fn = array.getJSONObject(i).getJSONObject("function")
      FunctionDeclaration(
        fn.getString("name"),
        fn.optString("description"),
        parseSchema(fn.optJSONObject("parameters") ?: JSONObject().put("type", "object"))
      )
    }
  }

  private fun parseSchema(obj: JSONObject): FunctionSchema {
    //json schema allows a type list
    val rawType = obj.opt("type")
    val types = when (rawType) {
      is JSONArray -> (0 until rawType.length()).map { rawType.getString(it) }
      is String -> listOf(rawType)
      else -> emptyList()
    }
    val main = types.firstOrNull { it != "null" }
    val type = when (main) {
      "string" -> FunctionType.STRING
      "number" -> FunctionType.NUMBER
      "integer" -> FunctionType.INTEGER
      "boolean" -> FunctionType.BOOLEAN
      "array" -> FunctionType.ARRAY
      "object" -> FunctionType.OBJECT
      else -> FunctionType.STRING
    }
    val props = obj.optJSONObject("properties")?.let { p ->
      p.keys().asSequence().associateWith { parseSchema(p.getJSONObject(it)) }
    }
    val required = obj.optJSONArray("required")?.let { r -> (0 until r.length()).map { r.getString(it) } }
    val enumValues = obj.optJSONArray("enum")?.let { e -> (0 until e.length()).map { e.get(it).toString() } }
    return FunctionSchema(
      type = type,
      description = obj.optString("description").ifEmpty { null },
      properties = props,
      required = required,
      enum = enumValues,
      nullable = if (types.contains("null")) true else null,
      items = obj.optJSONObject("items")?.let { parseSchema(it) },
    )
  }

  private fun jsonToArgs(obj: JSONObject): Map<String, FunctionArgValue> =
    obj.keys().asSequence().associateWith { jsonToArg(obj.get(it)) }

  private fun jsonToArg(value: Any?): FunctionArgValue = when (value) {
    is Boolean -> FunctionArgValue.BoolValue(value)
    is Int -> FunctionArgValue.IntValue(value)
    is Long -> FunctionArgValue.LongValue(value)
    is Number -> FunctionArgValue.DoubleValue(value.toDouble())
    is JSONObject -> FunctionArgValue.MapValue(jsonToArgs(value))
    is JSONArray -> FunctionArgValue.ListValue((0 until value.length()).map { jsonToArg(value.get(it)) })
    else -> FunctionArgValue.StringValue(value?.toString() ?: "")
  }

  private fun argsToJson(args: Map<String, FunctionArgValue>): JSONObject =
    JSONObject().apply { args.forEach { (k, v) -> put(k, argToJson(v)) } }

  private fun argToJson(value: FunctionArgValue): Any = when (value) {
    is FunctionArgValue.StringValue -> value.value
    is FunctionArgValue.IntValue -> value.value
    is FunctionArgValue.LongValue -> value.value
    is FunctionArgValue.DoubleValue -> value.value
    is FunctionArgValue.BoolValue -> value.value
    is FunctionArgValue.MapValue -> argsToJson(value.map)
    is FunctionArgValue.ListValue -> JSONArray().apply { value.values.forEach { put(argToJson(it)) } }
    else -> JSONObject.NULL
  }

  @ReactMethod
  fun abortGeneration(requestId: String) {
    activeJobs.remove(requestId)?.cancel()
  }

  //create or reuse a model client for the given variant
  private fun getModel(modelName: String): GenerativeModel {
    return modelCache.getOrPut(modelName) {
      var preference = ModelPreference.FULL
      var stage = ModelReleaseStage.STABLE
      if (modelName.contains("fast")) preference = ModelPreference.FAST
      if (modelName.contains("preview")) stage = ModelReleaseStage.PREVIEW
      Generation.getClient(
        GenerationConfig.builder().apply {
          this.modelConfig = ModelConfig.builder().apply {
            this.preference = preference
            this.releaseStage = stage
          }.build()
        }.build()
      )
    }
  }

  private fun emitDownload(modelName: String, downloaded: Long, total: Long) {
    emit("AICoreDownload", mapOf("modelName" to modelName, "downloaded" to downloaded.toDouble(), "total" to total.toDouble()))
  }

  private fun emit(eventName: String, data: Map<String, Any>) {
    reactApplicationContext
      .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
      .emit(eventName, Arguments.makeNativeMap(data))
  }
}
