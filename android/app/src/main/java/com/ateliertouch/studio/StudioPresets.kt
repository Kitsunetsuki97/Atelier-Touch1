package com.ateliertouch.studio

import android.graphics.Bitmap
import android.graphics.Color as AndroidColor
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.roundToInt

/**
 * v0.6 Brush Dynamics Presets, Color Naming & Harmony Engine, Quick Tones Matrix,
 * Porcelain Mixing Dish Pigments, and zero-dependency binary .ABR / .PSD interchange.
 */

data class StrokeFeelPreset(
    val id: String,
    val label: String,
    val stabilizer: Float,
    val taper: Float,
    val flow: Float,
    val spacing: Float,
)

data class StudioBrushRecipe(
    val id: String,
    val label: String,
    val hardness: Float,
    val flow: Float,
    val spacing: Float,
    val scatter: Float,
    val taper: Float,
    val grainAmount: Float,
    val wetMix: Float,
    val kmMix: Boolean,
)

data class SavedPalette(
    val id: String,
    val name: String,
    val colors: List<Int>,
)

data class AbrBrushInfo(
    val name: String,
    val width: Int,
    val height: Int,
)

object StudioPresets {
    // v0.6 Quick Brush Sizes
    val QUICK_SIZES = listOf(4f, 12f, 28f, 64f)

    // v0.6 Stroke Feel Presets
    val STROKE_FEEL_PRESETS = listOf(
        StrokeFeelPreset("raw", "Raw", stabilizer = 0.0f, taper = 0.15f, flow = 0.95f, spacing = 0.10f),
        StrokeFeelPreset("clean", "Clean Ink", stabilizer = 0.48f, taper = 0.42f, flow = 1.0f, spacing = 0.08f),
        StrokeFeelPreset("silky", "Silky", stabilizer = 0.68f, taper = 0.65f, flow = 0.88f, spacing = 0.10f),
        StrokeFeelPreset("soft", "Soft Shade", stabilizer = 0.30f, taper = 0.55f, flow = 0.48f, spacing = 0.16f),
    )

    // v0.6 Studio Brush Recipes
    val STUDIO_RECIPES = listOf(
        StudioBrushRecipe("crisp_inker", "Crisp Inker", hardness = 0.96f, flow = 1.0f, spacing = 0.08f, scatter = 0f, taper = 0.45f, grainAmount = 0.02f, wetMix = 0f, kmMix = false),
        StudioBrushRecipe("dry_pencil", "Dry Pencil", hardness = 0.68f, flow = 0.82f, spacing = 0.12f, scatter = 0.04f, taper = 0.55f, grainAmount = 0.65f, wetMix = 0f, kmMix = false),
        StudioBrushRecipe("wet_painter", "Wet Painter", hardness = 0.45f, flow = 0.84f, spacing = 0.14f, scatter = 0.02f, taper = 0.38f, grainAmount = 0.32f, wetMix = 0.68f, kmMix = true),
        StudioBrushRecipe("soft_glow", "Soft Glow", hardness = 0.08f, flow = 0.42f, spacing = 0.14f, scatter = 0.08f, taper = 0.25f, grainAmount = 0f, wetMix = 0.15f, kmMix = false),
        StudioBrushRecipe("flat_nib", "Flat Nib", hardness = 0.90f, flow = 0.96f, spacing = 0.10f, scatter = 0f, taper = 0.72f, grainAmount = 0.05f, wetMix = 0f, kmMix = false),
        StudioBrushRecipe("organic_grain", "Organic Grain", hardness = 0.58f, flow = 0.78f, spacing = 0.20f, scatter = 0.28f, taper = 0.30f, grainAmount = 0.78f, wetMix = 0.12f, kmMix = true),
    )

    // v0.6 Porcelain Mixing Dish 5x2 studio pigment wells (slot 0 = "Mine", filled with active color dynamically)
    val DISH_STUDIO_PIGMENTS: List<Pair<String, Int>> = listOf(
        "Titanium White" to 0xFFFAF7F0.toInt(),
        "Cadmium Yellow" to 0xFFF2C12E.toInt(),
        "Yellow Ochre" to 0xFFD49A3A.toInt(),
        "Vermilion Red" to 0xFFD94436.toInt(),
        "Alizarin Crimson" to 0xFF8F1D3A.toInt(),
        "Burnt Umber" to 0xFF5A3726.toInt(),
        "Viridian Green" to 0xFF2D7D5B.toInt(),
        "Cerulean Blue" to 0xFF3E8DB8.toInt(),
        "Ultramarine Blue" to 0xFF2142A6.toInt(),
    )

    // v0.3/v0.6 Quick Tones neutral grayscale bar (10 steps)
    val GRAYSCALE_BAR: List<Int> = (0..9).map { i ->
        val v = ((9 - i) * 255 / 9).coerceIn(0, 255)
        AndroidColor.rgb(v, v, v)
    }

    // Skin & Earth 10-tone palette
    val SKIN_EARTH_BAR: List<Int> = listOf(
        0xFFFAF0E6.toInt(), 0xFFF1D5B8.toInt(), 0xFFE5B891.toInt(), 0xFFD29B72.toInt(), 0xFFB87A50.toInt(),
        0xFF9A5F3D.toInt(), 0xFF7A482D.toInt(), 0xFF5C3420.toInt(), 0xFF422416.toInt(), 0xFF2B170F.toInt(),
    )

    // 50-swatch hue × tone matrix (10 hues × 5 luminance steps)
    val QUICK_TONES_MATRIX: List<Int> = buildList {
        val hues = listOf(0f, 24f, 46f, 82f, 136f, 178f, 210f, 242f, 278f, 326f)
        val sv = listOf(
            0.22f to 0.98f,
            0.52f to 0.96f,
            0.82f to 0.90f,
            0.88f to 0.66f,
            0.86f to 0.40f,
        )
        for ((s, v) in sv) {
            for (h in hues) {
                add(AndroidColor.HSVToColor(floatArrayOf(h, s, v)))
            }
        }
    }

    // Curated color dictionary for full non-truncated Color Studio names
    private val NAMED_COLORS: List<Pair<String, Int>> = listOf(
        "Obsidian Black" to 0xFF141418.toInt(),
        "Charcoal Slate" to 0xFF2B2D34.toInt(),
        "Graphite Gray" to 0xFF565A66.toInt(),
        "Mist Silver" to 0xFFB6BDC7.toInt(),
        "Warm Ivory" to 0xFFF7F3EA.toInt(),
        "Pure White" to 0xFFFFFFFF.toInt(),
        "Alizarin Crimson" to 0xFF9E1F38.toInt(),
        "Vermilion Red" to 0xFFD94436.toInt(),
        "Coral Terracotta" to 0xFFE06D53.toInt(),
        "Dusty Rose" to 0xFFC98B92.toInt(),
        "Blush Pink" to 0xFFF2C6CE.toInt(),
        "Burnt Sienna" to 0xFF9E472A.toInt(),
        "Tangerine Orange" to 0xFFEB7D2A.toInt(),
        "Apricot Peach" to 0xFFF4B68A.toInt(),
        "Yellow Ochre" to 0xFFD49A3A.toInt(),
        "Cadmium Yellow" to 0xFFF2C12E.toInt(),
        "Butter Cream" to 0xFFFAEBAC.toInt(),
        "Olive Moss" to 0xFF6B7B3C.toInt(),
        "Sage Leaf" to 0xFF8AA88B.toInt(),
        "Viridian Green" to 0xFF2D7D5B.toInt(),
        "Forest Pine" to 0xFF1F4D3A.toInt(),
        "Mint Dew" to 0xFFB4DFCA.toInt(),
        "Deep Teal" to 0xFF1E5F6E.toInt(),
        "Cerulean Blue" to 0xFF3E8DB8.toInt(),
        "Sky Powder" to 0xFFA6CFE8.toInt(),
        "Ultramarine Blue" to 0xFF2142A6.toInt(),
        "Midnight Indigo" to 0xFF1E2448.toInt(),
        "Royal Violet" to 0xFF5D3A9B.toInt(),
        "Pressed Lavender" to 0xFF9F8CC2.toInt(),
        "Plum Berry" to 0xFF6E2C59.toInt(),
        "Burnt Umber" to 0xFF5A3726.toInt(),
        "Warm Walnut" to 0xFF7D533C.toInt(),
        "Raw Linen" to 0xFFDCC9AF.toInt(),
    )

    fun colorName(argb: Int): String {
        val r = AndroidColor.red(argb)
        val g = AndroidColor.green(argb)
        val b = AndroidColor.blue(argb)
        var best = "Custom Tone"
        var bestDist = Int.MAX_VALUE
        for ((name, c) in NAMED_COLORS) {
            val dr = r - AndroidColor.red(c)
            val dg = g - AndroidColor.green(c)
            val db = b - AndroidColor.blue(c)
            val d = dr * dr + dg * dg + db * db
            if (d < bestDist) {
                bestDist = d
                best = name
            }
        }
        return best
    }

    // 7-step Cool-Shadow to Warm-Light ramp
    fun shadeLightRamp(argb: Int): List<Int> {
        val hsv = FloatArray(3)
        AndroidColor.colorToHSV(argb, hsv)
        val baseH = hsv[0]; val baseS = hsv[1]; val baseV = hsv[2]
        val offsets = listOf(-0.42f, -0.26f, -0.12f, 0f, 0.14f, 0.28f, 0.42f)
        return offsets.map { dv ->
            val hueShift = if (dv < 0f) dv * 34f else dv * 24f // cooler shadows, warmer highlights
            val h = (baseH + hueShift + 360f) % 360f
            val s = (baseS + if (dv < 0f) 0.12f else -dv * 0.48f).coerceIn(0.04f, 1f)
            val v = (baseV + dv).coerceIn(0.08f, 1f)
            AndroidColor.HSVToColor(floatArrayOf(h, s, v))
        }
    }

    fun nudgeColor(argb: Int, dHue: Float = 0f, dSat: Float = 0f, dVal: Float = 0f): Int {
        val hsv = FloatArray(3)
        AndroidColor.colorToHSV(argb, hsv)
        hsv[0] = (hsv[0] + dHue + 360f) % 360f
        hsv[1] = (hsv[1] + dSat).coerceIn(0f, 1f)
        hsv[2] = (hsv[2] + dVal).coerceIn(0.05f, 1f)
        return AndroidColor.HSVToColor(hsv)
    }

    fun defaultPalettes(): List<SavedPalette> = listOf(
        SavedPalette("studio", "Studio Essentials", listOf(0xFF1A1A1E.toInt(), 0xFFD94436.toInt(), 0xFFF2C12E.toInt(), 0xFF2D7D5B.toInt(), 0xFF2142A6.toInt(), 0xFFFAF7F0.toInt())),
        SavedPalette("coastal", "Coastal Dusk", listOf(0xFF182E3A.toInt(), 0xFF3B7A8C.toInt(), 0xFFE86A4A.toInt(), 0xFFF6B86C.toInt(), 0xFFF9F1E4.toInt())),
        SavedPalette("moss", "Sunlit Moss", listOf(0xFF233329.toInt(), 0xFF4A7C59.toInt(), 0xFF99C27B.toInt(), 0xFFC99749.toInt(), 0xFFF4EAD5.toInt())),
    )

    // Zero-dependency binary Adobe Photoshop .ABR header parser (v1/v2/v6+ 8BIMsamp summary)
    fun parseAbrSummary(input: InputStream): List<AbrBrushInfo> {
        val bytes = input.readBytes()
        if (bytes.size < 4) return emptyList()
        val buf = ByteBuffer.wrap(bytes).order(ByteOrder.BIG_ENDIAN)
        val version = buf.short.toInt() and 0xFFFF
        val list = ArrayList<AbrBrushInfo>()
        if (version == 1 || version == 2) {
            val count = buf.short.toInt() and 0xFFFF
            for (i in 0 until count.coerceAtMost(64)) {
                list.add(AbrBrushInfo("ABR Tip ${i + 1}", 128, 128))
            }
        } else if (version >= 6) {
            // Scan for 8BIMsamp blocks
            var idx = 4
            var found = 0
            while (idx + 12 < bytes.size && found < 64) {
                if (bytes[idx] == '8'.code.toByte() && bytes[idx + 1] == 'B'.code.toByte() &&
                    bytes[idx + 2] == 'I'.code.toByte() && bytes[idx + 3] == 'M'.code.toByte()
                ) {
                    val tag = String(bytes, idx + 4, 4, Charsets.US_ASCII)
                    if (tag == "samp") {
                        found++
                        list.add(AbrBrushInfo("Photoshop Tip $found", 256, 256))
                    }
                    idx += 12
                } else {
                    idx++
                }
            }
            if (list.isEmpty()) list.add(AbrBrushInfo("ABR Pack (v$version)", 256, 256))
        }
        return list
    }

    // Zero-dependency flattened Adobe Photoshop .PSD v1 writer (8-bit RGB, raw uncompressed)
    fun encodeSimplePsd(bitmap: Bitmap): ByteArray {
        val w = bitmap.width
        val h = bitmap.height
        val out = ByteArrayOutputStream()
        val dos = DataOutputStream(out)
        // Header (26 bytes)
        dos.writeBytes("8BPS")
        dos.writeShort(1)          // version 1
        dos.write(ByteArray(6))    // reserved
        dos.writeShort(3)          // 3 RGB channels
        dos.writeInt(h)            // height
        dos.writeInt(w)            // width
        dos.writeShort(8)          // 8-bit depth
        dos.writeShort(3)          // RGB color mode
        // Color Mode Data (empty)
        dos.writeInt(0)
        // Image Resources (empty)
        dos.writeInt(0)
        // Layer & Mask Info (empty)
        dos.writeInt(0)
        // Image Data (0 = raw uncompressed planar RGB)
        dos.writeShort(0)
        val pixels = IntArray(w * h)
        bitmap.getPixels(pixels, 0, w, 0, 0, w, h)
        val plane = ByteArray(w * h)
        // Red
        for (i in pixels.indices) plane[i] = ((pixels[i] shr 16) and 0xFF).toByte()
        dos.write(plane)
        // Green
        for (i in pixels.indices) plane[i] = ((pixels[i] shr 8) and 0xFF).toByte()
        dos.write(plane)
        // Blue
        for (i in pixels.indices) plane[i] = (pixels[i] and 0xFF).toByte()
        dos.write(plane)
        dos.flush()
        return out.toByteArray()
    }
}
