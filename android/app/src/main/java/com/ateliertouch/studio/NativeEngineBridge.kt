package com.ateliertouch.studio

import android.graphics.Bitmap
import android.view.Surface
import java.nio.ByteBuffer
import java.nio.ByteOrder

data class EngineSnapshot(
    val canvasWidth: Int = 2400,
    val canvasHeight: Int = 3200,
    val layerCount: Int = 1,
    val allocatedTiles: Int = 0,
    val memoryBytes: Long = 0L,
    val totalDabsStamped: Long = 0L,
    val dirtyTileCount: Int = 0,
    val undoCount: Int = 0,
    val redoCount: Int = 0,
    val paperPreset: Int = NativeEngineBridge.PAPER_COLD_PRESS,
    val lastFrameTimeUs: Long = 0L,
    val lastUploadedTiles: Int = 0,
    val activeLayerId: Int = 1,
    val paperStrength: Float = 0.72f,
    val bgArgb: Int = 0xFFF7F3EA.toInt(),
    val bgTransparent: Boolean = false,
    val symmetryMode: Int = NativeEngineBridge.SYMMETRY_OFF,
    val stabilizer: Float = 0.25f,
    val pressureGamma: Float = 1.0f,
)

data class LayerUiInfo(
    val id: Int,
    val visible: Boolean,
    val opacity: Float,
    val blendMode: Int,
    val alphaLock: Boolean,
    val clipped: Boolean,
    val allocatedTiles: Int,
)

/**
 * Zero-allocation JNI bridge to libatelier_native.so (C++20/NDK + GLES 3.x full studio engine).
 */
class NativeEngineBridge {
    private var handle: Long = 0L

    val motionBatchBuffer: ByteBuffer = ByteBuffer
        .allocateDirect(MOTION_BATCH_CAPACITY * SAMPLE_STRIDE_BYTES)
        .order(ByteOrder.nativeOrder())

    private val snapshotBuffer: ByteBuffer = ByteBuffer
        .allocateDirect(SNAPSHOT_BYTES)
        .order(ByteOrder.nativeOrder())

    private val layerIdsScratch = IntArray(MAX_LAYERS)
    private val layerVisScratch = IntArray(MAX_LAYERS)
    private val layerOpacityScratch = FloatArray(MAX_LAYERS)
    private val layerBlendScratch = IntArray(MAX_LAYERS)
    private val layerFlagsScratch = IntArray(MAX_LAYERS)
    private val layerTilesScratch = IntArray(MAX_LAYERS)

    val isAvailable: Boolean
        get() = libraryLoaded && handle != 0L

    init {
        if (libraryLoaded) {
            handle = try { nativeCreate() } catch (_: Throwable) { 0L }
        }
    }

    fun destroy() {
        if (handle != 0L && libraryLoaded) {
            nativeDestroy(handle)
            handle = 0L
        }
    }

    fun onSurfaceCreated(surface: Surface): Boolean = isAvailable && nativeSurfaceCreated(handle, surface)
    fun onSurfaceChanged(width: Int, height: Int) { if (isAvailable) nativeSurfaceChanged(handle, width, height) }
    fun onSurfaceDestroyed() { if (isAvailable) nativeSurfaceDestroyed(handle) }
    fun initCanvas(width: Int, height: Int) { if (isAvailable) nativeInitCanvas(handle, width, height) }

    fun createLayer(): Int = if (isAvailable) nativeCreateLayer(handle) else 0
    fun destroyLayer(layerId: Int): Boolean = isAvailable && nativeDestroyLayer(handle, layerId)
    fun clearLayer(layerId: Int): Boolean = isAvailable && nativeClearLayer(handle, layerId)
    fun duplicateLayer(layerId: Int): Int = if (isAvailable) nativeDuplicateLayer(handle, layerId) else 0
    fun mergeLayerDown(layerId: Int): Boolean = isAvailable && nativeMergeLayerDown(handle, layerId)
    fun reorderLayer(fromIndex: Int, toIndex: Int): Boolean = isAvailable && nativeReorderLayer(handle, fromIndex, toIndex)
    fun flipLayerHorizontal(layerId: Int): Boolean = isAvailable && nativeFlipLayerHorizontal(handle, layerId)
    fun flipLayerVertical(layerId: Int): Boolean = isAvailable && nativeFlipLayerVertical(handle, layerId)

    fun setActiveLayer(layerId: Int) { if (isAvailable) nativeSetActiveLayer(handle, layerId) }
    fun setLayerVisible(layerId: Int, visible: Boolean): Boolean = isAvailable && nativeSetLayerVisible(handle, layerId, visible)
    fun setLayerOpacity(layerId: Int, opacity: Float): Boolean = isAvailable && nativeSetLayerOpacity(handle, layerId, opacity)
    fun setLayerBlendMode(layerId: Int, blendMode: Int): Boolean = isAvailable && nativeSetLayerBlendMode(handle, layerId, blendMode)
    fun setLayerAlphaLock(layerId: Int, alphaLock: Boolean): Boolean = isAvailable && nativeSetLayerAlphaLock(handle, layerId, alphaLock)
    fun setLayerClipped(layerId: Int, clipped: Boolean): Boolean = isAvailable && nativeSetLayerClipped(handle, layerId, clipped)

    fun setPaperPreset(preset: Int) { if (isAvailable) nativeSetPaperPreset(handle, preset) }
    fun setPaperStrength(strength: Float) { if (isAvailable) nativeSetPaperStrength(handle, strength) }
    fun setBackground(argb: Int, transparent: Boolean) { if (isAvailable) nativeSetBackground(handle, argb, transparent) }
    fun setSymmetryMode(mode: Int) { if (isAvailable) nativeSetSymmetryMode(handle, mode) }
    fun setStabilizer(amount: Float) { if (isAvailable) nativeSetStabilizer(handle, amount) }
    fun setPressureGamma(gamma: Float) { if (isAvailable) nativeSetPressureGamma(handle, gamma) }
    fun setViewFlipX(flipX: Boolean) { if (isAvailable) nativeSetViewFlipX(handle, flipX) }

    fun beginStroke(
        layerId: Int, argb: Int, size: Float, opacity: Float, hardness: Float,
        spacing: Float, brushMode: Int, x: Float, y: Float, pressure: Float,
        tilt: Float, azimuth: Float, timestampMs: Double,
    ): Boolean = isAvailable && nativeBeginStroke(
        handle, layerId, argb, size, opacity, hardness, spacing,
        brushMode, x, y, pressure, tilt, azimuth, timestampMs,
    )

    fun writeMotionSample(
        index: Int, x: Float, y: Float, pressure: Float, tilt: Float,
        azimuth: Float, dtMs: Float, toolType: Int, action: Int,
    ) {
        val offset = index * SAMPLE_STRIDE_BYTES
        motionBatchBuffer.putFloat(offset, x)
        motionBatchBuffer.putFloat(offset + 4, y)
        motionBatchBuffer.putFloat(offset + 8, pressure)
        motionBatchBuffer.putFloat(offset + 12, tilt)
        motionBatchBuffer.putFloat(offset + 16, azimuth)
        motionBatchBuffer.putFloat(offset + 20, dtMs)
        motionBatchBuffer.putInt(offset + 24, toolType)
        motionBatchBuffer.putInt(offset + 28, action)
    }

    fun pushMotionBatch(sampleCount: Int, baseTimestampMs: Double): Int =
        if (!isAvailable || sampleCount <= 0) 0 else nativePushMotionBatch(handle, motionBatchBuffer, sampleCount, baseTimestampMs)

    fun endStroke() { if (isAvailable) nativeEndStroke(handle) }

    fun fillAt(layerId: Int, x: Int, y: Int, argb: Int, tolerance: Float, opacity: Float): Boolean =
        isAvailable && nativeFillAt(handle, layerId, x, y, argb, tolerance, opacity)

    fun drawShape(
        layerId: Int, shapeKind: Int, argb: Int, size: Float, opacity: Float,
        hardness: Float, x0: Float, y0: Float, x1: Float, y1: Float,
    ): Boolean = isAvailable && nativeDrawShape(handle, layerId, shapeKind, argb, size, opacity, hardness, x0, y0, x1, y1)

    fun sampleColorAt(x: Int, y: Int): Int = if (isAvailable) nativeSampleColorAt(handle, x, y) else 0xFFFFFFFF.toInt()
    fun mixColorsKM(argbA: Int, argbB: Int, t: Float): Int = if (libraryLoaded) nativeMixColorsKM(argbA, argbB, t) else argbA

    fun renderFrame(
        viewportWidth: Int, viewportHeight: Int, panX: Float, panY: Float, zoom: Float, rotationRad: Float,
    ): Boolean = isAvailable && nativeRenderFrame(handle, viewportWidth, viewportHeight, panX, panY, zoom, rotationRad)

    fun undoTiles(): Int = if (isAvailable) nativeUndoTiles(handle) else 0
    fun redoTiles(): Int = if (isAvailable) nativeRedoTiles(handle) else 0
    fun scanBrushFolder(dirPath: String): String = if (libraryLoaded) nativeScanBrushFolder(dirPath) else "[]"

    fun readSnapshot(): EngineSnapshot {
        if (!isAvailable || !nativeWriteSnapshot(handle, snapshotBuffer)) return EngineSnapshot()
        return EngineSnapshot(
            canvasWidth = snapshotBuffer.getInt(0),
            canvasHeight = snapshotBuffer.getInt(4),
            layerCount = snapshotBuffer.getInt(8),
            allocatedTiles = snapshotBuffer.getInt(12),
            memoryBytes = snapshotBuffer.getLong(16),
            totalDabsStamped = snapshotBuffer.getLong(24),
            dirtyTileCount = snapshotBuffer.getInt(32),
            undoCount = snapshotBuffer.getInt(36),
            redoCount = snapshotBuffer.getInt(40),
            paperPreset = snapshotBuffer.getInt(44),
            lastFrameTimeUs = snapshotBuffer.getLong(48),
            lastUploadedTiles = snapshotBuffer.getInt(56),
            activeLayerId = snapshotBuffer.getInt(60),
            paperStrength = snapshotBuffer.getFloat(64),
            bgArgb = snapshotBuffer.getInt(68),
            bgTransparent = snapshotBuffer.getInt(72) != 0,
            symmetryMode = snapshotBuffer.getInt(76),
            stabilizer = snapshotBuffer.getFloat(80),
            pressureGamma = snapshotBuffer.getFloat(84),
        )
    }

    fun readLayers(): List<LayerUiInfo> {
        if (!isAvailable) return emptyList()
        val count = nativeCopyLayerSummaries(
            handle, layerIdsScratch, layerVisScratch, layerOpacityScratch,
            layerBlendScratch, layerFlagsScratch, layerTilesScratch,
        )
        if (count <= 0) return emptyList()
        val list = ArrayList<LayerUiInfo>(count)
        for (i in 0 until count) {
            val flags = layerFlagsScratch[i]
            list.add(
                LayerUiInfo(
                    id = layerIdsScratch[i],
                    visible = layerVisScratch[i] != 0,
                    opacity = layerOpacityScratch[i],
                    blendMode = layerBlendScratch[i],
                    alphaLock = (flags and 1) != 0,
                    clipped = (flags and 2) != 0,
                    allocatedTiles = layerTilesScratch[i],
                )
            )
        }
        return list
    }

    fun exportToBitmap(bitmap: Bitmap): Boolean = isAvailable && nativeExportToBitmap(handle, bitmap)
    fun getAbi(): String = if (libraryLoaded) nativeGetAbi() else "unknown"

    companion object {
        const val TILE_SIZE = 256
        const val MOTION_BATCH_CAPACITY = 512
        const val SAMPLE_STRIDE_BYTES = 32
        const val SNAPSHOT_BYTES = 88
        const val MAX_LAYERS = 64

        // 15 Native C++20 Brush Engines
        const val BRUSH_PAINT = 0
        const val BRUSH_ERASER = 1
        const val BRUSH_SMUDGE = 2
        const val BRUSH_PIGMENT_KM = 3
        const val BRUSH_PENCIL = 4
        const val BRUSH_ROTRING = 5
        const val BRUSH_CALLIGRAPHY = 6
        const val BRUSH_MARKER = 7
        const val BRUSH_CHARCOAL = 8
        const val BRUSH_PASTEL = 9
        const val BRUSH_WATERCOLOR = 10
        const val BRUSH_OIL = 11
        const val BRUSH_ACRYLIC = 12
        const val BRUSH_AIRBRUSH = 13
        const val BRUSH_SPLATTER = 14

        // 7 Paper Stocks matching Atelier Touch
        const val PAPER_SMOOTH = 0
        const val PAPER_SKETCH = 1
        const val PAPER_HOT_PRESS = 2
        const val PAPER_COLD_PRESS = 3
        const val PAPER_ROUGH_TORCHON = 4
        const val PAPER_CANVAS_WEAVE = 5
        const val PAPER_LAID_CHARCOAL = 6

        // 10 Blend Modes matching Atelier Touch
        val BLEND_MODE_NAMES = listOf(
            "Normal", "Multiply", "Burn", "Screen", "Overlay",
            "Soft", "Darken", "Lighten", "Dodge", "Diff",
        )

        // 5 Symmetry Modes
        const val SYMMETRY_OFF = 0
        const val SYMMETRY_VERTICAL = 1
        const val SYMMETRY_HORIZONTAL = 2
        const val SYMMETRY_QUADRANT = 3
        const val SYMMETRY_RADIAL_8 = 4

        // 3 Geometric Shape Modes
        const val SHAPE_LINE = 0
        const val SHAPE_RECT = 1
        const val SHAPE_ELLIPSE = 2

        private val libraryLoaded: Boolean = try {
            System.loadLibrary("atelier_native")
            true
        } catch (_: Throwable) {
            false
        }

        @JvmStatic external fun nativeCreate(): Long
        @JvmStatic external fun nativeDestroy(handle: Long)
        @JvmStatic external fun nativeSurfaceCreated(handle: Long, surface: Surface): Boolean
        @JvmStatic external fun nativeSurfaceChanged(handle: Long, width: Int, height: Int)
        @JvmStatic external fun nativeSurfaceDestroyed(handle: Long)
        @JvmStatic external fun nativeInitCanvas(handle: Long, width: Int, height: Int)
        @JvmStatic external fun nativeCreateLayer(handle: Long): Int
        @JvmStatic external fun nativeDestroyLayer(handle: Long, layerId: Int): Boolean
        @JvmStatic external fun nativeClearLayer(handle: Long, layerId: Int): Boolean
        @JvmStatic external fun nativeDuplicateLayer(handle: Long, layerId: Int): Int
        @JvmStatic external fun nativeMergeLayerDown(handle: Long, layerId: Int): Boolean
        @JvmStatic external fun nativeReorderLayer(handle: Long, fromIndex: Int, toIndex: Int): Boolean
        @JvmStatic external fun nativeFlipLayerHorizontal(handle: Long, layerId: Int): Boolean
        @JvmStatic external fun nativeFlipLayerVertical(handle: Long, layerId: Int): Boolean
        @JvmStatic external fun nativeSetActiveLayer(handle: Long, layerId: Int)
        @JvmStatic external fun nativeSetLayerVisible(handle: Long, layerId: Int, visible: Boolean): Boolean
        @JvmStatic external fun nativeSetLayerOpacity(handle: Long, layerId: Int, opacity: Float): Boolean
        @JvmStatic external fun nativeSetLayerBlendMode(handle: Long, layerId: Int, blendMode: Int): Boolean
        @JvmStatic external fun nativeSetLayerAlphaLock(handle: Long, layerId: Int, alphaLock: Boolean): Boolean
        @JvmStatic external fun nativeSetLayerClipped(handle: Long, layerId: Int, clipped: Boolean): Boolean
        @JvmStatic external fun nativeSetPaperPreset(handle: Long, preset: Int)
        @JvmStatic external fun nativeSetPaperStrength(handle: Long, strength: Float)
        @JvmStatic external fun nativeSetBackground(handle: Long, argb: Int, transparent: Boolean)
        @JvmStatic external fun nativeSetSymmetryMode(handle: Long, mode: Int)
        @JvmStatic external fun nativeSetStabilizer(handle: Long, amount: Float)
        @JvmStatic external fun nativeSetPressureGamma(handle: Long, gamma: Float)
        @JvmStatic external fun nativeSetViewFlipX(handle: Long, flipX: Boolean)
        @JvmStatic external fun nativeBeginStroke(
            handle: Long, layerId: Int, argb: Int, size: Float, opacity: Float,
            hardness: Float, spacing: Float, brushMode: Int, x: Float, y: Float,
            pressure: Float, tilt: Float, azimuth: Float, timestampMs: Double,
        ): Boolean
        @JvmStatic external fun nativePushMotionBatch(handle: Long, directBuffer: ByteBuffer, sampleCount: Int, baseTimestampMs: Double): Int
        @JvmStatic external fun nativeEndStroke(handle: Long)
        @JvmStatic external fun nativeFillAt(handle: Long, layerId: Int, x: Int, y: Int, argb: Int, tolerance: Float, opacity: Float): Boolean
        @JvmStatic external fun nativeDrawShape(
            handle: Long, layerId: Int, shapeKind: Int, argb: Int, size: Float,
            opacity: Float, hardness: Float, x0: Float, y0: Float, x1: Float, y1: Float,
        ): Boolean
        @JvmStatic external fun nativeSampleColorAt(handle: Long, x: Int, y: Int): Int
        @JvmStatic external fun nativeMixColorsKM(argbA: Int, argbB: Int, t: Float): Int
        @JvmStatic external fun nativeRenderFrame(handle: Long, viewportWidth: Int, viewportHeight: Int, panX: Float, panY: Float, zoom: Float, rotationRad: Float): Boolean
        @JvmStatic external fun nativeUndoTiles(handle: Long): Int
        @JvmStatic external fun nativeRedoTiles(handle: Long): Int
        @JvmStatic external fun nativeScanBrushFolder(dirPath: String): String
        @JvmStatic external fun nativeWriteSnapshot(handle: Long, directBuffer: ByteBuffer): Boolean
        @JvmStatic external fun nativeCopyLayerSummaries(
            handle: Long, outIds: IntArray, outVisible: IntArray, outOpacity: FloatArray,
            outBlend: IntArray, outFlags: IntArray, outTiles: IntArray,
        ): Int
        @JvmStatic external fun nativeExportToBitmap(handle: Long, bitmap: Bitmap): Boolean
        @JvmStatic external fun nativeGetAbi(): String
    }
}
