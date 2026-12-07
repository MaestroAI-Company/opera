package __PACKAGE_NAME__

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RuntimeShader
import android.graphics.Shader
import android.os.Build
import android.view.RoundedCorner
import android.view.View
import android.view.animation.LinearInterpolator
import androidx.annotation.RequiresApi
import com.facebook.react.uimanager.PointerEvents
import com.facebook.react.uimanager.ReactPointerEventsView
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp
import java.util.concurrent.Executors
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin

//same timeline as the svg halo
private const val HALO_IN_MS = 180f
private const val HALO_DELAY_MS = 200f
private const val HALO_SWELL_MS = 2200f
private const val HALO_HOLD_MS = 1800f
private const val HALO_FADE_MS = 450f
private const val HALO_TOTAL_MS = HALO_DELAY_MS + HALO_HOLD_MS + HALO_FADE_MS

private const val HALO_SIZE = 44f
private const val RIM_SAMPLES = 16
private const val HALO_STRENGTH = 0.65f
private const val REST_LEVEL = 0.8f
private const val BOOST_LEVEL = 1.2f
private const val BOOST_SIZE = 68f
private const val FALLBACK_RADIUS = 32f
//rim drawn small then scaled up
private const val HALO_RES = 3
private const val RIM_FEATHER = 160f
private const val RIM_SPAN = 0.25f
private const val RIM_EASE = 2.2f
private const val WAVE_RISE = 0.35f
private const val WAVE_CREST = 0.3f
private val EDGE_OFFSETS = floatArrayOf(0f, 0.1f, 0.25f, 0.45f, 0.7f, 1f)

private class Wave(
  val side: Int, val at: Float, val delay: Float, val span: Float, val glow: Float,
  val band: Float, val depth: Float, val fade: Float, val hot: Float, val drift: Float,
)

//sides clockwise from the left
private const val LEFT = 0
private const val TOP = 1
private const val RIGHT = 2
private const val BOTTOM = 3

private val WAVES = arrayOf(
  Wave(LEFT, 0.05f, 0.03f, 0.81f, 1f, 0.85f, 220f, 0.6f, 0.5f, 180f),
  Wave(RIGHT, 0.5f, 0.247f, 0.74f, 0.6f, 0.6f, 185f, 1f, 0.2f, 280f),
  Wave(TOP, 0.05f, 0.356f, 0.64f, 0.35f, 0.9f, 125f, 1.3f, 0f, 280f),
)

private fun falloff(depth: Float, size: Float) = max(1 - depth / size, 0f).pow(2)
private fun lift(a: Float, b: Float) = (b - a) / (1 - a)
private const val SETTLED_BOOST = (1 - REST_LEVEL) / (BOOST_LEVEL - REST_LEVEL)

private fun settledAlpha(depth: Float): Float {
  val rest = REST_LEVEL * HALO_STRENGTH * falloff(depth, HALO_SIZE)
  val boost = lift(rest, BOOST_LEVEL * HALO_STRENGTH * falloff(depth, BOOST_SIZE))
  return 1 - (1 - rest) * (1 - SETTLED_BOOST * max(boost, 0f))
}

//svg stops are 8 bit grays
private fun rimGray(depth: Float) = (settledAlpha(depth) * 255).roundToInt() / 255f

private val RIM_DEPTHS = FloatArray(RIM_SAMPLES + 1) { it.toFloat() / RIM_SAMPLES * BOOST_SIZE }

//linear stops with padded ends
private fun interpolate(offsets: FloatArray, values: FloatArray, t: Float): Float {
  if (t <= offsets[0]) return values[0]
  for (i in 1 until offsets.size) {
    if (t <= offsets[i]) {
      val span = offsets[i] - offsets[i - 1]
      val f = if (span > 0) (t - offsets[i - 1]) / span else 1f
      return values[i - 1] + (values[i] - values[i - 1]) * f
    }
  }
  return values[values.size - 1]
}

private val EDGE_STOP_OFFSETS = FloatArray(RIM_SAMPLES + 1) { RIM_DEPTHS[it] / BOOST_SIZE }
private val EDGE_STOP_GRAYS = FloatArray(RIM_SAMPLES + 1) { rimGray(RIM_DEPTHS[it]) }

private class CornerStops(radius: Float) {
  val offsets: FloatArray
  val grays: FloatArray

  init {
    val depths = (RIM_DEPTHS.filter { it < radius } + radius).reversed()
    offsets = (depths.map { (radius - it) / (radius + 1) } + 1f).toFloatArray()
    grays = (depths.map { rimGray(it) } + rimGray(BOOST_SIZE)).toFloatArray()
  }
}

private const val AGSL = """
uniform shader rim;
uniform float density;
uniform float2 size;
layout(color) uniform half4 primary;
layout(color) uniform half4 accent;
uniform float glow;
uniform float revealY;
uniform float4 waveGeom[3];
uniform float2 waveTurn[3];
uniform float waveAlpha[3];
uniform float waveEdge[18];
uniform float waveHot[18];

float edgeStop(int i) {
  return i == 0 ? 0.0 : i == 1 ? 0.1 : i == 2 ? 0.25 : i == 3 ? 0.45 : i == 4 ? 0.7 : 1.0;
}

float profileStop(int i) {
  return i == 0 ? 0.0 : i == 1 ? 0.14 : i == 2 ? 0.3 : i == 3 ? 0.55 : i == 4 ? 0.8 : 1.0;
}

float profileValue(int i) {
  return i == 0 ? 0.0 : i == 1 ? 0.5 : i == 2 ? 1.0 : i == 3 ? 0.6 : i == 4 ? 0.2 : 0.0;
}

float profile(float t) {
  float v = 0.0;
  for (int i = 1; i < 6; i++) {
    float a = profileStop(i - 1);
    float b = profileStop(i);
    if (t >= a && t <= b) v = mix(profileValue(i - 1), profileValue(i), (t - a) / (b - a));
  }
  return v;
}

half4 main(float2 coord) {
  float2 p = coord / density;
  float rimY = p.y / size.y;
  float lower = clamp((rimY - 0.5) / 0.5, 0.0, 1.0);
  float rimAlpha = rimY < 0.5 ? mix(0.15, 0.575, rimY / 0.5) : mix(0.575, 1.0, lower);
  //svg blends gradient stops premultiplied
  half3 rimColor = rimY < 0.5 ? accent.rgb * half(rimAlpha) : mix(accent.rgb * 0.575, primary.rgb, half(lower));
  half mask = half(rim.eval(coord).a * clamp((p.y - revealY) / 160.0, 0.0, 1.0));
  half4 color = half4(rimColor, half(rimAlpha)) * mask;
  for (int w = 0; w < 3; w++) {
    float4 g = waveGeom[w];
    float2 turn = waveTurn[w];
    float2 d = p - g.xy;
    float2 local = float2(d.x * turn.x + d.y * turn.y, -d.x * turn.y + d.y * turn.x) + g.zw * 0.5;
    if (waveAlpha[w] <= 0.0 || local.x < 0.0 || local.y < 0.0 || local.x > g.z || local.y > g.w) continue;
    float t = local.x / g.z;
    float alpha = 0.0;
    half3 tint = half3(0);
    for (int i = 1; i < 6; i++) {
      float a = edgeStop(i - 1);
      float b = edgeStop(i);
      if (t >= a && t <= b) {
        float f = (t - a) / (b - a);
        float a0 = waveEdge[w * 6 + i - 1];
        float a1 = waveEdge[w * 6 + i];
        half3 c0 = mix(primary.rgb, accent.rgb, half(waveHot[w * 6 + i - 1])) * half(a0);
        half3 c1 = mix(primary.rgb, accent.rgb, half(waveHot[w * 6 + i])) * half(a1);
        alpha = mix(a0, a1, f);
        tint = mix(c0, c1, half(f));
      }
    }
    half fade = half(profile(local.y / g.w) * waveAlpha[w]);
    half4 c = half4(tint, half(alpha)) * fade;
    color = c + color * (1.0 - c.a);
  }
  return color * half(glow);
}
"""

//edge glow drawn on the gpu
@RequiresApi(Build.VERSION_CODES.TIRAMISU)
class ScreenHaloView(context: Context) : View(context), ReactPointerEventsView {

  //touches reach the selection below
  override val pointerEvents = PointerEvents.NONE

  private val shader = RuntimeShader(AGSL)
  private val paint = Paint().apply { shader = this@ScreenHaloView.shader }
  private var rimReady = false
  private var animator: ValueAnimator? = null
  private var time = -1f
  private var primary = Color.parseColor("#FF1A1A")
  private var accent = Color.parseColor("#FF7676")

  //per frame uniforms reused
  private val waveGeom = FloatArray(12)
  private val waveTurn = FloatArray(6)
  private val waveAlpha = FloatArray(3)

  init {
    setWillNotDraw(false)
    val edge = FloatArray(18)
    val hot = FloatArray(18)
    WAVES.forEachIndexed { w, wave ->
      EDGE_OFFSETS.forEachIndexed { i, t ->
        val depth = t * wave.depth
        edge[w * 6 + i] = max(lift(settledAlpha(depth), BOOST_LEVEL * HALO_STRENGTH * falloff(depth, wave.depth)), 0f)
        hot[w * 6 + i] = if (t < wave.hot) 1f else 0f
      }
    }
    shader.setFloatUniform("waveEdge", edge)
    shader.setFloatUniform("waveHot", hot)
    applyColors()
  }

  fun setColors(primary: Int, accent: Int) {
    this.primary = primary
    this.accent = accent
    applyColors()
    invalidate()
  }

  private fun applyColors() {
    shader.setColorUniform("primary", primary)
    shader.setColorUniform("accent", accent)
  }

  fun play() {
    animator?.cancel()
    animator = ValueAnimator.ofFloat(0f, HALO_TOTAL_MS).apply {
      duration = HALO_TOTAL_MS.toLong()
      interpolator = LinearInterpolator()
      addUpdateListener {
        time = it.animatedValue as Float
        invalidate()
      }
      start()
    }
  }

  override fun onDetachedFromWindow() {
    animator?.cancel()
    super.onDetachedFromWindow()
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    if (w <= 0 || h <= 0) return
    rimReady = false
    val density = resources.displayMetrics.density
    val corners = cornerRadii(density)
    //rim mask built off the ui thread
    RIM_EXECUTOR.execute {
      val bitmap = buildRim(w, h, density, corners)
      post {
        if (width != w || height != h) return@post
        val rimShader = BitmapShader(bitmap, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP).apply {
          filterMode = BitmapShader.FILTER_MODE_LINEAR
          setLocalMatrix(Matrix().apply { setScale(w.toFloat() / bitmap.width, h.toFloat() / bitmap.height) })
        }
        shader.setInputShader("rim", rimShader)
        rimReady = true
        invalidate()
      }
    }
  }

  private fun cornerRadii(density: Float): FloatArray {
    val display = display ?: return FloatArray(4) { FALLBACK_RADIUS }
    val positions = intArrayOf(
      RoundedCorner.POSITION_TOP_LEFT,
      RoundedCorner.POSITION_TOP_RIGHT,
      RoundedCorner.POSITION_BOTTOM_RIGHT,
      RoundedCorner.POSITION_BOTTOM_LEFT,
    )
    val radii = positions.map { display.getRoundedCorner(it)?.radius }
    if (radii.all { it == null }) return FloatArray(4) { FALLBACK_RADIUS }
    return FloatArray(4) { (radii[it] ?: 0) / density }
  }

  override fun onDraw(canvas: Canvas) {
    if (!rimReady || time < 0) return
    val glow = glowAt(time)
    if (glow <= 0f) return
    val density = resources.displayMetrics.density
    val w = width / density
    val h = height / density
    val swell = min(max((time - HALO_DELAY_MS) / HALO_SWELL_MS, 0f), 1f)

    val eased = 1 - (1 - progress(swell, 0f, RIM_SPAN)).pow(RIM_EASE)
    shader.setFloatUniform("density", density)
    shader.setFloatUniform("size", w, h)
    shader.setFloatUniform("glow", glow)
    shader.setFloatUniform("revealY", h - (h + RIM_FEATHER) * eased)

    WAVES.forEachIndexed { i, wave ->
      val p = progress(swell, wave.delay, wave.span)
      val across = wave.side == TOP || wave.side == BOTTOM
      val sideLength = if (across) w else h
      val length = sideLength * wave.band
      val along = sideLength * wave.at + wave.drift * p - length * (0.5f - WAVE_CREST)
      val cx = when (wave.side) {
        LEFT -> wave.depth / 2
        RIGHT -> w - wave.depth / 2
        TOP -> along
        else -> w - along
      }
      val cy = when (wave.side) {
        TOP -> wave.depth / 2
        BOTTOM -> h - wave.depth / 2
        RIGHT -> along
        else -> h - along
      }
      val angle = wave.side * PI / 2
      waveGeom[i * 4] = cx
      waveGeom[i * 4 + 1] = cy
      waveGeom[i * 4 + 2] = wave.depth
      waveGeom[i * 4 + 3] = length
      waveTurn[i * 2] = cos(angle).toFloat()
      waveTurn[i * 2 + 1] = sin(angle).toFloat()
      waveAlpha[i] = wave.glow * min(p / WAVE_RISE, 1f) * (1 - p).pow(wave.fade)
    }
    shader.setFloatUniform("waveGeom", waveGeom)
    shader.setFloatUniform("waveTurn", waveTurn)
    shader.setFloatUniform("waveAlpha", waveAlpha)
    canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), paint)
  }

  companion object {
    private val RIM_EXECUTOR = Executors.newSingleThreadExecutor()

    private fun progress(swell: Float, delay: Float, span: Float) = min(max((swell - delay) / span, 0f), 1f)

    //same easing as the reanimated sequence
    private fun glowAt(t: Float): Float = when {
      t < HALO_DELAY_MS -> 0f
      t < HALO_DELAY_MS + HALO_IN_MS -> sin((t - HALO_DELAY_MS) / HALO_IN_MS * PI.toFloat() / 2)
      t < HALO_DELAY_MS + HALO_HOLD_MS -> 1f
      t < HALO_TOTAL_MS -> (1 + cos((t - HALO_DELAY_MS - HALO_HOLD_MS) / HALO_FADE_MS * PI.toFloat())) / 2
      else -> 0f
    }

    //rim depth mask like the svg mask
    private fun buildRim(widthPx: Int, heightPx: Int, density: Float, corners: FloatArray): Bitmap {
      val bw = (widthPx + HALO_RES - 1) / HALO_RES
      val bh = (heightPx + HALO_RES - 1) / HALO_RES
      val w = widthPx / density
      val h = heightPx / density
      val stops = corners.map { if (it > 0) CornerStops(it) else null }
      val centers = arrayOf(
        floatArrayOf(corners[0], corners[0]),
        floatArrayOf(w - corners[1], corners[1]),
        floatArrayOf(w - corners[2], h - corners[2]),
        floatArrayOf(corners[3], h - corners[3]),
      )
      val pixels = IntArray(bw * bh)
      val toDp = widthPx.toFloat() / bw / density
      val toDpY = heightPx.toFloat() / bh / density
      for (j in 0 until bh) {
        val y = (j + 0.5f) * toDpY
        for (i in 0 until bw) {
          val x = (i + 0.5f) * toDp
          var mask = -1f
          //svg paints corner squares last
          for (c in 0 until 4) {
            val r = corners[c]
            val s = stops[c] ?: continue
            val inX = if (c == 0 || c == 3) x < r else x >= w - r
            val inY = if (c < 2) y < r else y >= h - r
            if (inX && inY) {
              val rho = hypot(x - centers[c][0], y - centers[c][1])
              mask = interpolate(s.offsets, s.grays, rho / (r + 1))
            }
          }
          if (mask < 0) {
            val depth = min(min(x, y), min(w - x, h - y))
            mask = if (depth < BOOST_SIZE) interpolate(EDGE_STOP_OFFSETS, EDGE_STOP_GRAYS, depth / BOOST_SIZE) else 0f
          }
          val v = (mask * 255).roundToInt().coerceIn(0, 255)
          pixels[j * bw + i] = Color.argb(v, 255, 255, 255)
        }
      }
      return Bitmap.createBitmap(pixels, bw, bh, Bitmap.Config.ARGB_8888)
    }
  }
}

class ScreenHaloViewManager : SimpleViewManager<View>() {
  override fun getName() = "ScreenHaloView"

  override fun createViewInstance(context: ThemedReactContext): View =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) ScreenHaloView(context) else View(context)

  @ReactProp(name = "colors")
  fun setColors(view: View, colors: com.facebook.react.bridge.ReadableArray?) {
    if (view !is ScreenHaloView || colors == null || colors.size() < 2) return
    val parsed = runCatching { Color.parseColor(colors.getString(0)) to Color.parseColor(colors.getString(1)) }.getOrNull() ?: return
    view.setColors(parsed.first, parsed.second)
  }

  //each new key replays the entry
  @ReactProp(name = "playKey")
  fun setPlayKey(view: View, key: Int) {
    if (view is ScreenHaloView && key > 0) view.play()
  }
}
