package com.ateliertouch.studio

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas as AndroidCanvas
import android.graphics.Paint
import android.media.MediaCodec
import android.media.MediaCodecInfo
import android.media.MediaFormat
import android.media.MediaMuxer
import android.net.Uri
import android.os.Environment
import android.widget.VideoView
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream
import kotlin.math.roundToInt

/**
 * Pure Native Android H.264 MP4 Time-Lapse Video Encoder using MediaCodec + MediaMuxer.
 */
object Mp4TimelapseEncoder {
    fun encodeFramesToMp4(
        context: Context,
        frames: List<Bitmap>,
        fps: Int = 12,
        onProgress: (Float) -> Unit = {},
    ): File? {
        if (frames.isEmpty()) return null
        val outDir = File(
            context.getExternalFilesDir(Environment.DIRECTORY_MOVIES) ?: context.filesDir,
            "AtelierTouch",
        )
        outDir.mkdirs()
        val outFile = File(outDir, "atelier_timelapse_${System.currentTimeMillis()}.mp4")
        val width = 720
        val height = 960
        val bitRate = 2_800_000
        val mime = MediaFormat.MIMETYPE_VIDEO_AVC
        val format = MediaFormat.createVideoFormat(mime, width, height).apply {
            setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatYUV420Flexible)
            setInteger(MediaFormat.KEY_BIT_RATE, bitRate)
            setInteger(MediaFormat.KEY_FRAME_RATE, fps)
            setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1)
        }
        var codec: MediaCodec? = null
        var muxer: MediaMuxer? = null
        return try {
            codec = MediaCodec.createEncoderByType(mime)
            codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE)
            codec.start()
            muxer = MediaMuxer(outFile.absolutePath, MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4)
            var trackIndex = -1
            var muxerStarted = false
            val bufferInfo = MediaCodec.BufferInfo()
            val frameDurationUs = 1_000_000L / fps.coerceAtLeast(1)

            fun drainEncoder(endOfStream: Boolean) {
                if (endOfStream) codec.signalEndOfInputStream()
                while (true) {
                    val outIdx = codec.dequeueOutputBuffer(bufferInfo, 10_000L)
                    when {
                        outIdx == MediaCodec.INFO_TRY_AGAIN_LATER -> if (!endOfStream) break
                        outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
                            trackIndex = muxer.addTrack(codec.outputFormat)
                            muxer.start()
                            muxerStarted = true
                        }
                        outIdx >= 0 -> {
                            val encoded = codec.getOutputBuffer(outIdx)
                            if (encoded != null && bufferInfo.size > 0 && muxerStarted) {
                                if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0) {
                                    encoded.position(bufferInfo.offset)
                                    encoded.limit(bufferInfo.offset + bufferInfo.size)
                                    muxer.writeSampleData(trackIndex, encoded, bufferInfo)
                                }
                            }
                            codec.releaseOutputBuffer(outIdx, false)
                            if ((bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break
                        }
                    }
                }
            }

            // Hold last frame for 1 second for clean ending
            val expanded = frames + List(fps.coerceAtMost(8)) { frames.last() }
            val pixels = IntArray(width * height)
            val yuv = ByteArray(width * height * 3 / 2)

            expanded.forEachIndexed { idx, srcBmp ->
                val scaled = Bitmap.createScaledBitmap(srcBmp, width, height, true)
                scaled.getPixels(pixels, 0, width, 0, 0, width, height)
                if (scaled != srcBmp) scaled.recycle()
                argbToNv12(pixels, width, height, yuv)

                val inIdx = codec.dequeueInputBuffer(20_000L)
                if (inIdx >= 0) {
                    val inBuf = codec.getInputBuffer(inIdx)
                    if (inBuf != null) {
                        inBuf.clear()
                        inBuf.put(yuv, 0, yuv.size.coerceAtMost(inBuf.remaining()))
                        codec.queueInputBuffer(inIdx, 0, yuv.size, idx * frameDurationUs, 0)
                    }
                }
                drainEncoder(false)
                onProgress((idx + 1).toFloat() / expanded.size.toFloat())
            }

            val eosIdx = codec.dequeueInputBuffer(20_000L)
            if (eosIdx >= 0) {
                codec.queueInputBuffer(eosIdx, 0, 0, expanded.size * frameDurationUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
            }
            drainEncoder(true)
            if (muxerStarted) muxer.stop()
            outFile
        } catch (_: Throwable) {
            outFile.delete()
            null
        } finally {
            try { codec?.stop(); codec?.release() } catch (_: Throwable) {}
            try { muxer?.release() } catch (_: Throwable) {}
        }
    }

    private fun argbToNv12(argb: IntArray, w: Int, h: Int, out: ByteArray) {
        var yIdx = 0
        var uvIdx = w * h
        for (j in 0 until h) {
            for (i in 0 until w) {
                val c = argb[j * w + i]
                val r = (c ushr 16) and 0xFF
                val g = (c ushr 8) and 0xFF
                val b = c and 0xFF
                val y = ((66 * r + 129 * g + 25 * b + 128) shr 8) + 16
                out[yIdx++] = y.coerceIn(0, 255).toByte()
                if ((j and 1) == 0 && (i and 1) == 0 && uvIdx + 1 < out.size) {
                    val u = ((-38 * r - 74 * g + 112 * b + 128) shr 8) + 128
                    val v = ((112 * r - 94 * g - 18 * b + 128) shr 8) + 128
                    out[uvIdx++] = u.coerceIn(0, 255).toByte()
                    out[uvIdx++] = v.coerceIn(0, 255).toByte()
                }
            }
        }
    }
}

/**
 * Portable .atelier Project Package ZIP Exporter & Importer.
 */
object AtelierPackageCodec {
    fun exportProject(
        context: Context,
        title: String,
        bridge: NativeEngineBridge,
        layers: List<LayerUiInfo>,
        canvasW: Int,
        canvasH: Int,
    ): File? {
        val dir = File(context.getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS) ?: context.filesDir, "AtelierTouch")
        dir.mkdirs()
        val safeTitle = title.replace(Regex("[^A-Za-z0-9_\\-]"), "_").ifBlank { "atelier_project" }
        val outFile = File(dir, "${safeTitle}_${System.currentTimeMillis()}.atelier")
        return if (exportProjectToFile(outFile, title, bridge, layers, canvasW, canvasH)) outFile else null
    }

    fun exportProjectToFile(
        outFile: File,
        title: String,
        bridge: NativeEngineBridge,
        layers: List<LayerUiInfo>,
        canvasW: Int,
        canvasH: Int,
    ): Boolean {
        outFile.parentFile?.mkdirs()
        return try {
            val layerArr = JSONArray()
            ZipOutputStream(FileOutputStream(outFile)).use { zos ->
                // Preview composite PNG
                val previewBmp = Bitmap.createBitmap(canvasW.coerceAtMost(1024), canvasH.coerceAtMost(1024), Bitmap.Config.ARGB_8888)
                if (bridge.exportCompositePreview(previewBmp)) {
                    zos.putNextEntry(ZipEntry("preview.png"))
                    previewBmp.compress(Bitmap.CompressFormat.PNG, 92, zos)
                    zos.closeEntry()
                }
                previewBmp.recycle()

                // Individual layers
                val layerBmp = Bitmap.createBitmap(canvasW, canvasH, Bitmap.Config.ARGB_8888)
                layers.forEach { layer ->
                    val entryName = "layers/layer_${layer.id}.png"
                    layerArr.put(
                        JSONObject().apply {
                            put("id", layer.id)
                            put("visible", layer.visible)
                            put("opacity", layer.opacity)
                            put("blendMode", layer.blendMode)
                            put("alphaLock", layer.alphaLock)
                            put("clipped", layer.clipped)
                            put("kind", layer.kind)
                            put("groupId", layer.groupId)
                            put("groupExpanded", layer.groupExpanded)
                            put("adjKind", layer.adjKind)
                            put("adjP0", layer.adjP0)
                            put("adjP1", layer.adjP1)
                            put("adjP2", layer.adjP2)
                            put("file", entryName)
                        },
                    )
                    if (layer.kind == NativeEngineBridge.LAYER_KIND_RASTER) {
                        layerBmp.eraseColor(0)
                        if (bridge.exportLayerToBitmap(layer.id, layerBmp)) {
                            zos.putNextEntry(ZipEntry(entryName))
                            layerBmp.compress(Bitmap.CompressFormat.PNG, 100, zos)
                            zos.closeEntry()
                        }
                    }
                }
                layerBmp.recycle()

                val manifest = JSONObject().apply {
                    put("format", "atelier-project-v2")
                    put("title", title)
                    put("width", canvasW)
                    put("height", canvasH)
                    put("layers", layerArr)
                }
                zos.putNextEntry(ZipEntry("manifest.json"))
                zos.write(manifest.toString(2).toByteArray(Charsets.UTF_8))
                zos.closeEntry()
            }
            true
        } catch (_: Throwable) {
            outFile.delete()
            false
        }
    }

    fun importProject(
        inputStream: InputStream,
        bridge: NativeEngineBridge,
    ): Pair<String, Int>? {
        return try {
            var manifestJson: JSONObject? = null
            val pngBlobs = mutableMapOf<String, ByteArray>()
            ZipInputStream(inputStream).use { zis ->
                var entry = zis.nextEntry
                while (entry != null) {
                    val baos = ByteArrayOutputStream()
                    zis.copyTo(baos)
                    if (entry.name == "manifest.json") {
                        manifestJson = JSONObject(baos.toString("UTF-8"))
                    } else if (entry.name.endsWith(".png")) {
                        pngBlobs[entry.name] = baos.toByteArray()
                    }
                    zis.closeEntry()
                    entry = zis.nextEntry
                }
            }
            val manifest = manifestJson ?: return null
            val w = manifest.optInt("width", 1440).coerceIn(256, 4096)
            val h = manifest.optInt("height", 2400).coerceIn(256, 4096)
            val title = manifest.optString("title", "Imported Project")
            val layersArr = manifest.optJSONArray("layers") ?: JSONArray()
            bridge.initCanvas(w, h)
            val initialLayers = bridge.readLayers()
            var importedCount = 0
            var reusedInitial = false
            val oldGroupIdToNew = mutableMapOf<Int, Int>()
            val pendingGroupLinks = mutableListOf<Triple<Int, Int, Boolean>>()
            for (i in 0 until layersArr.length()) {
                val obj = layersArr.getJSONObject(i)
                val oldId = obj.optInt("id", -1)
                val kind = obj.optInt("kind", NativeEngineBridge.LAYER_KIND_RASTER)
                val layerId = when {
                    kind == NativeEngineBridge.LAYER_KIND_ADJUSTMENT -> bridge.createAdjustmentLayer(
                        obj.optInt("adjKind", NativeEngineBridge.ADJ_HSL),
                        obj.optDouble("adjP0", 0.0).toFloat(),
                        obj.optDouble("adjP1", 0.0).toFloat(),
                        obj.optDouble("adjP2", 0.0).toFloat(),
                    )
                    kind == NativeEngineBridge.LAYER_KIND_GROUP -> bridge.createLayerGroup()
                    !reusedInitial && initialLayers.isNotEmpty() -> {
                        reusedInitial = true
                        initialLayers.first().id
                    }
                    else -> bridge.createLayer()
                }
                if (layerId > 0) {
                    if (kind == NativeEngineBridge.LAYER_KIND_GROUP && oldId > 0) {
                        oldGroupIdToNew[oldId] = layerId
                        val expanded = obj.optBoolean("groupExpanded", true)
                        bridge.setLayerGroup(layerId, 0, expanded)
                    }
                    val oldParentGroupId = obj.optInt("groupId", 0)
                    if (oldParentGroupId > 0) {
                        pendingGroupLinks.add(Triple(layerId, oldParentGroupId, obj.optBoolean("groupExpanded", true)))
                    }
                    bridge.setLayerVisible(layerId, obj.optBoolean("visible", true))
                    bridge.setLayerOpacity(layerId, obj.optDouble("opacity", 1.0).toFloat())
                    bridge.setLayerBlendMode(layerId, obj.optInt("blendMode", 0))
                    bridge.setLayerAlphaLock(layerId, obj.optBoolean("alphaLock", false))
                    bridge.setLayerClipped(layerId, obj.optBoolean("clipped", false))
                    val fileKey = obj.optString("file", "")
                    val bytes = pngBlobs[fileKey]
                    if (bytes != null && kind == NativeEngineBridge.LAYER_KIND_RASTER) {
                        val bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                        if (bmp != null) {
                            bridge.importBitmapToLayer(layerId, bmp)
                            bmp.recycle()
                        }
                    }
                    importedCount++
                }
            }
            pendingGroupLinks.forEach { (newLayerId, oldGroupId, expanded) ->
                val mappedGroupId = oldGroupIdToNew[oldGroupId]
                if (mappedGroupId != null && mappedGroupId > 0) {
                    bridge.setLayerGroup(newLayerId, mappedGroupId, expanded)
                }
            }
            title to importedCount
        } catch (_: Throwable) {
            null
        }
    }
}

private data class PoseFigureSpec(
    val id: String,
    val title: String,
    val category: String,
    val joints: List<Pair<Float, Float>>, // head, neck, lSh, rSh, lElb, rElb, lHand, rHand, pelvis, lKnee, rKnee, lFoot, rFoot
)

private val CURATED_POSES = listOf(
    PoseFigureSpec("p_contra", "Contrapposto Stand", "Standing", listOf(0.50f to 0.14f, 0.50f to 0.23f, 0.40f to 0.25f, 0.60f to 0.27f, 0.35f to 0.40f, 0.65f to 0.42f, 0.38f to 0.54f, 0.60f to 0.56f, 0.52f to 0.49f, 0.45f to 0.70f, 0.58f to 0.69f, 0.44f to 0.90f, 0.62f to 0.89f)),
    PoseFigureSpec("p_sprint", "Dynamic Sprint", "Action", listOf(0.58f to 0.18f, 0.53f to 0.27f, 0.45f to 0.30f, 0.61f to 0.30f, 0.32f to 0.38f, 0.74f to 0.36f, 0.22f to 0.30f, 0.80f to 0.24f, 0.46f to 0.50f, 0.64f to 0.64f, 0.30f to 0.68f, 0.58f to 0.86f, 0.16f to 0.82f)),
    PoseFigureSpec("p_leap", "Heroic Leap", "Action", listOf(0.54f to 0.14f, 0.52f to 0.22f, 0.42f to 0.25f, 0.63f to 0.23f, 0.30f to 0.18f, 0.76f to 0.16f, 0.24f to 0.10f, 0.84f to 0.10f, 0.48f to 0.46f, 0.62f to 0.58f, 0.34f to 0.62f, 0.52f to 0.76f, 0.26f to 0.82f)),
    PoseFigureSpec("p_seated", "Thoughtful Seated", "Seated", listOf(0.48f to 0.20f, 0.46f to 0.29f, 0.38f to 0.32f, 0.55f to 0.32f, 0.35f to 0.48f, 0.58f to 0.47f, 0.46f to 0.52f, 0.50f to 0.26f, 0.44f to 0.58f, 0.64f to 0.60f, 0.56f to 0.65f, 0.62f to 0.86f, 0.48f to 0.88f)),
    PoseFigureSpec("p_3q", "3/4 Portrait Bust", "Portrait", listOf(0.52f to 0.26f, 0.49f to 0.44f, 0.32f to 0.52f, 0.68f to 0.50f, 0.24f to 0.74f, 0.76f to 0.74f, 0.26f to 0.88f, 0.74f to 0.88f, 0.50f to 0.86f, 0.44f to 0.94f, 0.56f to 0.94f, 0.44f to 0.96f, 0.56f to 0.96f)),
    PoseFigureSpec("p_sword", "Foreshortened Guard", "Action", listOf(0.46f to 0.16f, 0.47f to 0.25f, 0.36f to 0.28f, 0.58f to 0.26f, 0.26f to 0.42f, 0.74f to 0.34f, 0.18f to 0.52f, 0.88f to 0.28f, 0.48f to 0.50f, 0.34f to 0.70f, 0.66f to 0.68f, 0.24f to 0.90f, 0.74f to 0.89f)),
)

private fun renderPoseMannequinBitmap(pose: PoseFigureSpec, w: Int = 360, h: Int = 480): Bitmap {
    val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val c = AndroidCanvas(bmp)
    c.drawColor(0xFFF6F5F1.toInt())

    // Subtle studio grid
    val gridPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0x18141418; strokeWidth = 1.5f }
    for (i in 1..7) {
        c.drawLine(0f, h * i / 8f, w.toFloat(), h * i / 8f, gridPaint)
    }
    c.drawLine(w * 0.5f, 0f, w * 0.5f, h.toFloat(), gridPaint)

    val j = pose.joints.map { (x, y) -> x * w to y * h }
    val limbPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFF2E3440.toInt()
        strokeWidth = 16f
        strokeCap = Paint.Cap.ROUND
    }
    val torsoPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFFE85D3F.toInt()
        alpha = 46
        style = Paint.Style.FILL
    }
    val jointPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = 0xFFE85D3F.toInt()
        style = Paint.Style.FILL
    }

    // Torso ribbon
    val torsoPath = android.graphics.Path().apply {
        moveTo(j[2].first, j[2].second)
        lineTo(j[3].first, j[3].second)
        lineTo(j[8].first + 22f, j[8].second)
        lineTo(j[8].first - 22f, j[8].second)
        close()
    }
    c.drawPath(torsoPath, torsoPaint)

    // Skeleton connections
    val edges = listOf(
        0 to 1, 1 to 2, 1 to 3, 2 to 4, 4 to 6, 3 to 5, 5 to 7,
        1 to 8, 8 to 9, 9 to 11, 8 to 10, 10 to 12,
    )
    edges.forEach { (a, b) ->
        c.drawLine(j[a].first, j[a].second, j[b].first, j[b].second, limbPaint)
    }

    // Head oval
    val headPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF2E3440.toInt(); style = Paint.Style.FILL }
    c.drawOval(j[0].first - 24f, j[0].second - 30f, j[0].first + 24f, j[0].second + 30f, headPaint)

    // Articulated joint pins
    j.drop(1).forEach { (x, y) ->
        c.drawCircle(x, y, 7.5f, jointPaint)
    }
    return bmp
}

/**
 * Online / Offline Gesture Pose Browser Modal — 1-tap Send to Reference & Start Pose Timer.
 */
@Composable
fun OnlinePoseBrowserModal(
    palette: StudioPalette,
    onSendToReference: (Bitmap, Boolean) -> Unit,
    onDismiss: () -> Unit,
) {
    var category by remember { mutableStateOf("All") }
    val cats = listOf("All", "Action", "Standing", "Seated", "Portrait")
    val list = CURATED_POSES.filter { category == "All" || it.category == category }
    val previews = remember { CURATED_POSES.associate { it.id to renderPoseMannequinBitmap(it, 240, 320) } }

    StudioModalBackdrop(onDismiss = onDismiss) {
        Column(
            modifier = Modifier
                .widthIn(min = 320.dp, max = 470.dp)
                .heightIn(max = 580.dp)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            StudioModalHeader(
                title = "Gesture Pose Studio",
                subtitle = "Send anatomical figure studies straight to your Reference Window",
                palette = palette,
                onClose = onDismiss,
            )
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                cats.forEach { c ->
                    StudioChip(label = c, selected = category == c, palette = palette, onClick = { category = c })
                }
            }
            Column(
                modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                list.chunked(2).forEach { pair ->
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        pair.forEach { pose ->
                            val bmp = previews[pose.id]
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .clip(RoundedCornerShape(14.dp))
                                    .background(palette.surfaceMuted)
                                    .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                                    .padding(8.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                if (bmp != null) {
                                    Image(
                                        bitmap = bmp.asImageBitmap(),
                                        contentDescription = pose.title,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(136.dp)
                                            .clip(RoundedCornerShape(10.dp)),
                                    )
                                }
                                Text(pose.title, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                                Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                    StudioChip(
                                        label = "Ref",
                                        selected = false,
                                        palette = palette,
                                        onClick = { onSendToReference(renderPoseMannequinBitmap(pose, 480, 640), false) },
                                        modifier = Modifier.weight(1f),
                                    )
                                    StudioChip(
                                        label = "60s Study",
                                        selected = true,
                                        palette = palette,
                                        onClick = { onSendToReference(renderPoseMannequinBitmap(pose, 480, 640), true) },
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }
                        }
                        if (pair.size == 1) Spacer(Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

/**
 * Floating Native Video Inspiration Window (Android VideoView + opacity + minimize + local clip picker).
 */
@Composable
fun VideoInspirationWindow(
    state: VideoInspirationState,
    palette: StudioPalette,
    onChange: (VideoInspirationState) -> Unit,
    onPickLocalVideo: () -> Unit,
    onClose: () -> Unit,
) {
    if (!state.visible) return
    val context = LocalContext.current
    val latest by rememberUpdatedState(state)
    var isPlaying by remember { mutableStateOf(true) }
    var videoViewRef by remember { mutableStateOf<VideoView?>(null) }

    Column(
        modifier = Modifier
            .offset { IntOffset(state.offsetX.roundToInt(), state.offsetY.roundToInt()) }
            .width(if (state.minimized) 190.dp else 256.dp)
            .alpha(state.opacity)
            .shadow(16.dp, RoundedCornerShape(16.dp))
            .clip(RoundedCornerShape(16.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(16.dp)),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(palette.surfaceMuted)
                .pointerInput(Unit) {
                    detectDragGestures { change, drag ->
                        change.consume()
                        val s = latest
                        onChange(s.copy(offsetX = s.offsetX + drag.x, offsetY = s.offsetY + drag.y))
                    }
                }
                .padding(horizontal = 10.dp, vertical = 7.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(state.title.take(18), fontSize = 11.sp, fontWeight = FontWeight.Bold, color = palette.textPrimary)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    if (state.minimized) "Expand" else "Min",
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.accent,
                    modifier = Modifier.clickable { onChange(state.copy(minimized = !state.minimized)) },
                )
                Text(
                    "×",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.textSecondary,
                    modifier = Modifier.clickable(onClick = onClose),
                )
            }
        }
        if (!state.minimized) {
            if (state.uriString != null) {
                AndroidView(
                    factory = { ctx ->
                        VideoView(ctx).apply {
                            setVideoURI(Uri.parse(state.uriString))
                            setOnPreparedListener { mp ->
                                mp.isLooping = true
                                start()
                            }
                            videoViewRef = this
                        }
                    },
                    update = { vv ->
                        videoViewRef = vv
                        if (isPlaying && !vv.isPlaying) vv.start()
                        else if (!isPlaying && vv.isPlaying) vv.pause()
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(144.dp)
                        .background(Color.Black),
                )
            } else {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(
                        "Load a local study video or open a curated art lesson",
                        fontSize = 11.sp,
                        color = palette.textSecondary,
                    )
                    StudioChip(
                        label = "Pick Local Video",
                        selected = true,
                        palette = palette,
                        onClick = onPickLocalVideo,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    StudioChip(
                        label = "Open Study Lessons",
                        selected = false,
                        palette = palette,
                        onClick = {
                            try {
                                val intent = Intent(Intent.ACTION_VIEW, Uri.parse("https://www.youtube.com/results?search_query=figure+drawing+painting+study"))
                                context.startActivity(intent)
                            } catch (_: Throwable) {}
                        },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 8.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(5.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (state.uriString != null) {
                    StudioChip(
                        label = if (isPlaying) "Pause" else "Play",
                        selected = isPlaying,
                        palette = palette,
                        onClick = {
                            isPlaying = !isPlaying
                            val vv = videoViewRef
                            if (vv != null) {
                                if (isPlaying) vv.start() else vv.pause()
                            }
                        },
                    )
                }
                StudioChip(label = "Clip", selected = false, palette = palette, onClick = onPickLocalVideo)
                StudioChip(
                    label = "${(state.opacity * 100f).roundToInt()}%",
                    selected = false,
                    palette = palette,
                    onClick = {
                        val next = when {
                            state.opacity > 0.85f -> 0.65f
                            state.opacity > 0.55f -> 0.42f
                            else -> 0.96f
                        }
                        onChange(state.copy(opacity = next))
                    },
                )
            }
        }
    }
}
