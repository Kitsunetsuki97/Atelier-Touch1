package com.ateliertouch.studio

import android.graphics.Bitmap
import android.view.Surface
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * Lightweight immutable snapshot pushed to StudioOverlay (zero JSON on hot path).
 */
data class EngineSnapshot(
    val canvasWidth: Int = 2480,
    val canvasHeight: Int = 3508,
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
)

data class LayerUiInfo(
    val id: Int,
    val visible: Boolean,
    val opacity: Float,
    val allocatedTiles: Int,
)

/**
 * Zero-allocation JNI bridge to libatelier_native.so (C++20/NDK + GLES 3.x tile renderer).
 * Uses pre-allocated direct ByteBuffers for batched MotionEvent ingestion and snapshots.
 */
class NativeEngineBridge {
    private var handle: Long = 0L

    // Pre-allocated direct ring buffer for MotionEvent + historical samples (zero per-event allocations)
    val motionBatchBuffer: ByteBuffer = ByteBuffer
        .allocateDirect(MOTION_BATCH_CAPACITY * SAMPLE_STRIDE_BYTES)
        .order(ByteOrder.nativeOrder())

    // Pre-allocated direct buffer for lightweight engine stats snapshot
    private val snapshotBuffer: ByteBuffer = ByteBuffer
        .allocateDirect(SNAPSHOT_BYTES)
        .order(ByteOrder.nativeOrder())

    // Pre-allocated scratch arrays for layer summaries (max 64 layers)
    private val layerIdsScratch = IntArray(MAX_LAYERS)
    private val layerVisScratch = IntArray(MAX_LAYERS)
    private val layerOpacityScratch = FloatArray(MAX_LAYERS)
    private val layerTilesScratch = IntArray(MAX_LAYERS)

    val isAvailable: Boolean
        get() = libraryLoaded && handle != 0L

    init {
        if (libraryLoaded) {
            handle = try {
                nativeCreate()
            } catch (_: Throwable) {
                0L
            }
        }
    }

    fun destroy() {
        if (handle != 0L && libraryLoaded) {
            nativeDestroy(handle)
            handle = 0L
        }
    }

    fun onSurfaceCreated(surface: Surface): Boolean {
        if (!isAvailable) return false
        return nativeSurfaceCreated(handle, surface)
    }

    fun onSurfaceChanged(width: Int, height: Int) {
        if (!isAvailable) return
        nativeSurfaceChanged(handle, width, height)
    }

    fun onSurfaceDestroyed() {
        if (!isAvailable) return
        nativeSurfaceDestroyed(handle)
    }

    fun initCanvas(width: Int, height: Int) {
        if (!isAvailable) return
        nativeInitCanvas(handle, width, height)
    }

    fun createLayer(): Int {
        if (!isAvailable) return 0
        return nativeCreateLayer(handle)
    }

    fun destroyLayer(layerId: Int): Boolean {
        if (!isAvailable) return false
        return nativeDestroyLayer(handle, layerId)
    }

    fun clearLayer(layerId: Int): Boolean {
        if (!isAvailable) return false
        return nativeClearLayer(handle, layerId)
    }

    fun setActiveLayer(layerId: Int) {
        if (!isAvailable) return
        nativeSetActiveLayer(handle, layerId)
    }

    fun setLayerVisible(layerId: Int, visible: Boolean): Boolean {
        if (!isAvailable) return false
        return nativeSetLayerVisible(handle, layerId, visible)
    }

    fun setLayerOpacity(layerId: Int, opacity: Float): Boolean {
        if (!isAvailable) return false
        return nativeSetLayerOpacity(handle, layerId, opacity)
    }

    fun setPaperPreset(preset: Int) {
        if (!isAvailable) return
        nativeSetPaperPreset(handle, preset)
    }

    fun beginStroke(
        layerId: Int,
        argb: Int,
        size: Float,
        opacity: Float,
        hardness: Float,
        spacing: Float,
        brushMode: Int,
        x: Float,
        y: Float,
        pressure: Float,
        tilt: Float,
        azimuth: Float,
        timestampMs: Double,
    ): Boolean {
        if (!isAvailable) return false
        return nativeBeginStroke(
            handle, layerId, argb, size, opacity, hardness, spacing, brushMode,
            x, y, pressure, tilt, azimuth, timestampMs,
        )
    }

    /**
     * Writes one packed 32-byte motion sample into the pre-allocated direct ByteBuffer.
     * Zero allocations per event.
     */
    fun writeMotionSample(
        index: Int,
        x: Float,
        y: Float,
        pressure: Float,
        tilt: Float,
        azimuth: Float,
        dtMs: Float,
        toolType: Int,
        action: Int,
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

    fun pushMotionBatch(sampleCount: Int, baseTimestampMs: Double): Int {
        if (!isAvailable || sampleCount <= 0) return 0
        return nativePushMotionBatch(handle, motionBatchBuffer, sampleCount, baseTimestampMs)
    }

    fun endStroke() {
        if (!isAvailable) return
        nativeEndStroke(handle)
    }

    fun renderFrame(
        viewportWidth: Int,
        viewportHeight: Int,
        panX: Float,
        panY: Float,
        zoom: Float,
        rotationRad: Float,
    ): Boolean {
        if (!isAvailable) return false
        return nativeRenderFrame(handle, viewportWidth, viewportHeight, panX, panY, zoom, rotationRad)
    }

    fun undoTiles(): Int {
        if (!isAvailable) return 0
        return nativeUndoTiles(handle)
    }

    fun redoTiles(): Int {
        if (!isAvailable) return 0
        return nativeRedoTiles(handle)
    }

    fun scanBrushFolder(dirPath: String): String {
        if (!libraryLoaded) return "[]"
        return nativeScanBrushFolder(dirPath)
    }

    fun readSnapshot(): EngineSnapshot {
        if (!isAvailable || !nativeWriteSnapshot(handle, snapshotBuffer)) {
            return EngineSnapshot()
        }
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
        )
    }

    fun readLayers(): List<LayerUiInfo> {
        if (!isAvailable) return emptyList()
        val count = nativeCopyLayerSummaries(
            handle,
            layerIdsScratch,
            layerVisScratch,
            layerOpacityScratch,
            layerTilesScratch,
        )
        if (count <= 0) return emptyList()
        val list = ArrayList<LayerUiInfo>(count)
        for (i in 0 until count) {
            list.add(
                LayerUiInfo(
                    id = layerIdsScratch[i],
                    visible = layerVisScratch[i] != 0,
                    opacity = layerOpacityScratch[i],
                    allocatedTiles = layerTilesScratch[i],
                )
            )
        }
        return list
    }

    /**
     * Explicit export helper called ONLY when user taps Save / Share (never on stroke hot path).
     */
    fun exportToBitmap(bitmap: Bitmap): Boolean {
        if (!isAvailable) return false
        return nativeExportToBitmap(handle, bitmap)
    }

    fun getAbi(): String = if (libraryLoaded) nativeGetAbi() else "unknown"

    companion object {
        const val TILE_SIZE = 256
        const val MOTION_BATCH_CAPACITY = 512
        const val SAMPLE_STRIDE_BYTES = 32
        const val SNAPSHOT_BYTES = 64
        const val MAX_LAYERS = 64

        const val BRUSH_PAINT = 0
        const val BRUSH_ERASER = 1
        const val BRUSH_SMUDGE = 2
        const val BRUSH_PIGMENT_KM = 3

        const val PAPER_SMOOTH = 0
        const val PAPER_COLD_PRESS = 1
        const val PAPER_HOT_PRESS = 2
        const val PAPER_CHARCOAL = 3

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
        @JvmStatic external fun nativeSetActiveLayer(handle: Long, layerId: Int)
        @JvmStatic external fun nativeSetLayerVisible(handle: Long, layerId: Int, visible: Boolean): Boolean
        @JvmStatic external fun nativeSetLayerOpacity(handle: Long, layerId: Int, opacity: Float): Boolean
        @JvmStatic external fun nativeSetPaperPreset(handle: Long, preset: Int)
        @JvmStatic external fun nativeBeginStroke(
            handle: Long,
            layerId: Int,
            argb: Int,
            size: Float,
            opacity: Float,
            hardness: Float,
            spacing: Float,
            brushMode: Int,
            x: Float,
            y: Float,
            pressure: Float,
            tilt: Float,
            azimuth: Float,
            timestampMs: Double,
        ): Boolean
        @JvmStatic external fun nativePushMotionBatch(
            handle: Long,
            directBuffer: ByteBuffer,
            sampleCount: Int,
            baseTimestampMs: Double,
        ): Int
        @JvmStatic external fun nativeEndStroke(handle: Long)
        @JvmStatic external fun nativeRenderFrame(
            handle: Long,
            viewportWidth: Int,
            viewportHeight: Int,
            panX: Float,
            panY: Float,
            zoom: Float,
            rotationRad: Float,
        ): Boolean
        @JvmStatic external fun nativeUndoTiles(handle: Long): Int
        @JvmStatic external fun nativeRedoTiles(handle: Long): Int
        @JvmStatic external fun nativeScanBrushFolder(dirPath: String): String
        @JvmStatic external fun nativeWriteSnapshot(handle: Long, directBuffer: ByteBuffer): Boolean
        @JvmStatic external fun nativeCopyLayerSummaries(
            handle: Long,
            outIds: IntArray,
            outVisible: IntArray,
            outOpacity: FloatArray,
            outTiles: IntArray,
        ): Int
        @JvmStatic external fun nativeExportToBitmap(handle: Long, bitmap: Bitmap): Boolean
        @JvmStatic external fun nativeGetAbi(): String
    }
}
