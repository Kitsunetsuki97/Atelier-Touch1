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
    val kind: Int = 0, // 0=Raster, 1=Adjustment, 2=Group
    val groupId: Int = -1,
    val groupExpanded: Boolean = true,
    val maskEnabled: Boolean = false,
    val maskEditing: Boolean = false,
    val adjKind: Int = 0, // 0=None, 1=HSL, 2=BrightContrast, 3=ColorBalance, 4=Curves, 5=Vignette
    val adjP0: Float = 0f,
    val adjP1: Float = 0f,
    val adjP2: Float = 0f,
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
    private val layerGroupIdsScratch = IntArray(MAX_LAYERS)
    private val layerAdjP0Scratch = FloatArray(MAX_LAYERS)
    private val layerAdjP1Scratch = FloatArray(MAX_LAYERS)
    private val layerAdjP2Scratch = FloatArray(MAX_LAYERS)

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

    fun fillAtEx(
        layerId: Int, x: Int, y: Int, argb: Int, tolerance: Float, opacity: Float,
        sampleAllLayers: Boolean, expandPx: Int = 1,
    ): Boolean = isAvailable && nativeFillAtEx(handle, layerId, x, y, argb, tolerance, opacity, sampleAllLayers, expandPx)

    fun beginColorDropPreview(
        layerId: Int, x: Int, y: Int, argb: Int, tolerance: Float, opacity: Float,
        sampleAllLayers: Boolean, expandPx: Int = 1,
    ): Boolean = isAvailable && nativeBeginColorDropPreview(handle, layerId, x, y, argb, tolerance, opacity, sampleAllLayers, expandPx)

    fun updateColorDropThreshold(tolerance: Float): Boolean =
        isAvailable && nativeUpdateColorDropThreshold(handle, tolerance)

    fun commitColorDropPreview(): Boolean =
        isAvailable && nativeCommitColorDropPreview(handle)

    fun cancelColorDropPreview() {
        if (isAvailable) nativeCancelColorDropPreview(handle)
    }

    fun beginAdjustmentPreview(layerId: Int): Boolean =
        isAvailable && nativeBeginAdjustmentPreview(handle, layerId)

    fun previewHsb(hueDeg: Float, satDelta: Float, lightDelta: Float, opacity: Float = 1f): Boolean =
        isAvailable && nativePreviewHsb(handle, hueDeg, satDelta, lightDelta, opacity)

    fun previewCurves(shadowY: Float, midY: Float, highlightY: Float, opacity: Float = 1f): Boolean =
        isAvailable && nativePreviewCurves(handle, shadowY, midY, highlightY, opacity)

    fun previewEffect(kind: Int, p0: Float, p1: Float, p2: Float, p3: Float, presetId: Int): Boolean =
        isAvailable && nativePreviewEffect(handle, kind, p0, p1, p2, p3, presetId)

    fun setAdjustmentCompareOriginal(showOriginal: Boolean): Boolean =
        isAvailable && nativeSetAdjustmentCompareOriginal(handle, showOriginal)

    fun commitAdjustmentPreview(): Boolean =
        isAvailable && nativeCommitAdjustmentPreview(handle)

    fun cancelAdjustmentPreview() {
        if (isAvailable) nativeCancelAdjustmentPreview(handle)
    }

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
        nativeCopyLayerExtras(handle, layerGroupIdsScratch, layerAdjP0Scratch, layerAdjP1Scratch, layerAdjP2Scratch)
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
                    kind = (flags ushr 8) and 0x7,
                    groupId = layerGroupIdsScratch[i],
                    groupExpanded = (flags and 16) != 0,
                    maskEnabled = (flags and 4) != 0,
                    maskEditing = (flags and 8) != 0,
                    adjKind = (flags ushr 12) and 0xF,
                    adjP0 = layerAdjP0Scratch[i],
                    adjP1 = layerAdjP1Scratch[i],
                    adjP2 = layerAdjP2Scratch[i],
                )
            )
        }
        return list
    }

    // --- Non-Destructive Adjustment Layers, Groups, Masks & Custom Bitmap Tip/Grain ---
    fun createAdjustmentLayer(adjKind: Int, p0: Float, p1: Float, p2: Float): Int =
        if (isAvailable) nativeCreateAdjustmentLayer(handle, adjKind, p0, p1, p2) else 0

    fun setLayerAdjustment(layerId: Int, adjKind: Int, p0: Float, p1: Float, p2: Float): Boolean =
        isAvailable && nativeSetLayerAdjustment(handle, layerId, adjKind, p0, p1, p2)

    fun createLayerGroup(): Int = if (isAvailable) nativeCreateLayerGroup(handle) else 0

    fun setLayerGroup(layerId: Int, groupId: Int, expanded: Boolean): Boolean =
        isAvailable && nativeSetLayerGroup(handle, layerId, groupId, expanded)

    fun setLayerMaskMode(layerId: Int, enabled: Boolean, editing: Boolean): Boolean =
        isAvailable && nativeSetLayerMaskMode(handle, layerId, enabled, editing)

    fun clearOrInvertLayerMask(layerId: Int, invert: Boolean): Boolean =
        isAvailable && nativeClearOrInvertLayerMask(handle, layerId, invert)

    fun setCustomTipAlpha(alpha: ByteArray, w: Int, h: Int) {
        if (isAvailable) nativeSetCustomTipAlpha(handle, alpha, w, h)
    }

    fun setCustomGrainAlpha(alpha: ByteArray, w: Int, h: Int) {
        if (isAvailable) nativeSetCustomGrainAlpha(handle, alpha, w, h)
    }

    fun clearCustomTipGrain(clearTip: Boolean, clearGrain: Boolean) {
        if (isAvailable) nativeClearCustomTipGrain(handle, clearTip, clearGrain)
    }

    fun exportToBitmap(bitmap: Bitmap): Boolean = isAvailable && nativeExportToBitmap(handle, bitmap)
    fun getAbi(): String = if (libraryLoaded) nativeGetAbi() else "unknown"

    // --- v1.0.35 Studio Extensions ---
    fun setBrushParams(
        kernelId: Int, scatter: Float, taper: Float, flow: Float,
        grainAmount: Float, wetMix: Float, kmMix: Boolean,
    ) {
        if (isAvailable) nativeSetBrushParams(handle, kernelId, scatter, taper, flow, grainAmount, wetMix, kmMix)
    }

    fun setBrushExtraDynamics(
        eraserStyle: Int,
        blendSubMode: Int,
        bristleSpread: Float,
        sampleAllLayers: Boolean,
    ) {
        if (isAvailable) nativeSetBrushExtraDynamics(handle, eraserStyle, blendSubMode, bristleSpread, sampleAllLayers)
    }

    fun setBrushDynamicsEx(
        roundness: Float = 1.0f,
        angleDeg: Float = 0.0f,
        angleJitter: Float = 0.0f,
        sizeJitter: Float = 0.0f,
        opacityJitter: Float = 0.0f,
        hueJitter: Float = 0.0f,
        velocityTaper: Float = 0.22f,
        ropeRadiusPx: Float = 0.0f,
        paintLoad: Float = 1.0f,
        usePaperAsGrain: Boolean = false,
        dashStyle: Int = 0,
    ) {
        if (isAvailable) {
            nativeSetBrushDynamicsEx(
                handle, roundness, angleDeg, angleJitter,
                sizeJitter, opacityJitter, hueJitter,
                velocityTaper, ropeRadiusPx, paintLoad,
                usePaperAsGrain, dashStyle,
            )
        }
    }

    fun decodeAbrAndApplyTip(abrBytes: ByteArray, tipIndex: Int = 0): String =
        if (isAvailable && abrBytes.size >= 8) nativeDecodeAbrAndApplyTip(handle, abrBytes, tipIndex) else ""

    fun setMultiColorBrush(enabled: Boolean, mode: Int, colorsArgb: IntArray) {
        if (isAvailable) nativeSetMultiColorBrush(handle, enabled, mode, colorsArgb)
    }

    fun setPerspectiveGuide(
        mode: Int, horizonY: Float,
        vp1x: Float, vp1y: Float, vp2x: Float, vp2y: Float, vp3x: Float, vp3y: Float,
    ) {
        if (isAvailable) nativeSetPerspectiveGuide(handle, mode, horizonY, vp1x, vp1y, vp2x, vp2y, vp3x, vp3y)
    }

    fun applyEffect(
        layerId: Int, effectKind: Int,
        p0: Float = 0f, p1: Float = 0f, p2: Float = 0f, p3: Float = 0f, presetId: Int = 0,
    ): Boolean = isAvailable && nativeApplyEffect(handle, layerId, effectKind, p0, p1, p2, p3, presetId)

    fun liquifyAt(
        layerId: Int, mode: Int, cx: Float, cy: Float,
        dx: Float, dy: Float, radius: Float, strength: Float,
    ): Boolean = isAvailable && nativeLiquifyAt(handle, layerId, mode, cx, cy, dx, dy, radius, strength)

    fun transformLayer(
        layerId: Int, tx: Float, ty: Float, scaleX: Float, scaleY: Float, rotationRad: Float,
    ): Boolean = isAvailable && nativeTransformLayer(handle, layerId, tx, ty, scaleX, scaleY, rotationRad)

    fun setSelectionRect(x0: Float, y0: Float, x1: Float, y1: Float) {
        if (isAvailable) nativeSetSelectionRect(handle, x0, y0, x1, y1)
    }

    fun setSelectionEllipse(x0: Float, y0: Float, x1: Float, y1: Float) {
        if (isAvailable) nativeSetSelectionEllipse(handle, x0, y0, x1, y1)
    }

    fun invertSelection() { if (isAvailable) nativeInvertSelection(handle) }
    fun clearSelection() { if (isAvailable) nativeClearSelection(handle) }
    fun deleteInsideSelection(layerId: Int): Boolean = isAvailable && nativeDeleteInsideSelection(handle, layerId)
    fun fillInsideSelection(layerId: Int, argb: Int, opacity: Float): Boolean =
        isAvailable && nativeFillInsideSelection(handle, layerId, argb, opacity)

    fun drawPrecisionShape(
        layerId: Int, shapeKind: Int, strokeArgb: Int, fillArgb: Int,
        strokeEnabled: Boolean, fillEnabled: Boolean, strokeWidth: Float, opacity: Float,
        cornerRadius: Float, polygonSides: Int, x0: Float, y0: Float, x1: Float, y1: Float,
    ): Boolean = isAvailable && nativeDrawPrecisionShape(
        handle, layerId, shapeKind, strokeArgb, fillArgb, strokeEnabled, fillEnabled,
        strokeWidth, opacity, cornerRadius, polygonSides, x0, y0, x1, y1,
    )

    fun mergeVisibleLayers(): Boolean = isAvailable && nativeMergeVisibleLayers(handle)
    fun flattenAllLayers(): Boolean = isAvailable && nativeFlattenAllLayers(handle)
    fun exportLayerToBitmap(layerId: Int, bitmap: Bitmap): Boolean =
        isAvailable && nativeExportLayerToBitmap(handle, layerId, bitmap)
    fun importBitmapToLayer(layerId: Int, bitmap: Bitmap): Boolean =
        isAvailable && nativeImportBitmapToLayer(handle, layerId, bitmap)
    fun exportCompositePreview(bitmap: Bitmap): Boolean =
        isAvailable && nativeExportCompositePreview(handle, bitmap)
    fun setBackdropDark(dark: Boolean) {
        if (isAvailable) nativeSetBackdropDark(handle, dark)
    }
    fun setValueCheckBW(enabled: Boolean) {
        if (isAvailable) nativeSetValueCheckBW(handle, enabled)
    }
    fun setSelectionLasso(xyPoints: FloatArray): Boolean =
        isAvailable && nativeSetSelectionLasso(handle, xyPoints)
    fun setSelectionMagicWand(layerId: Int, seedX: Int, seedY: Int, tolerance: Float): Boolean =
        isAvailable && nativeSetSelectionMagicWand(handle, layerId, seedX, seedY, tolerance)
    fun copySelection(layerId: Int): Boolean =
        isAvailable && nativeCopySelection(handle, layerId)
    fun cutSelection(layerId: Int): Boolean =
        isAvailable && nativeCutSelection(handle, layerId)
    fun pasteClipboard(layerId: Int): Boolean =
        isAvailable && nativePasteClipboard(handle, layerId)
    fun warpLayerHomography(layerId: Int, quad8: FloatArray): Boolean =
        isAvailable && nativeWarpLayerHomography(handle, layerId, quad8)
    fun applyLevels(layerId: Int, blackPt: Float, gamma: Float, whitePt: Float, outBlack: Float, outWhite: Float, opacity: Float): Boolean =
        isAvailable && nativeApplyLevels(handle, layerId, blackPt, gamma, whitePt, outBlack, outWhite, opacity)
    fun applyHsl(layerId: Int, hueDeg: Float, satDelta: Float, lightDelta: Float, opacity: Float): Boolean =
        isAvailable && nativeApplyHsl(handle, layerId, hueDeg, satDelta, lightDelta, opacity)
    fun applyColorBalance(layerId: Int, cyanRed: Float, magentaGreen: Float, yellowBlue: Float, opacity: Float): Boolean =
        isAvailable && nativeApplyColorBalance(handle, layerId, cyanRed, magentaGreen, yellowBlue, opacity)
    fun applyCurvesPreset(layerId: Int, presetId: Int, opacity: Float): Boolean =
        isAvailable && nativeApplyCurvesPreset(handle, layerId, presetId, opacity)
    fun wetPaperSpot(x: Float, y: Float, radius: Float, amount: Float) {
        if (isAvailable) nativeWetPaperSpot(handle, x, y, radius, amount)
    }
    fun wetPaperAll(amount: Float) {
        if (isAvailable) nativeWetPaperAll(handle, amount)
    }
    fun dryPaperAll() {
        if (isAvailable) nativeDryPaperAll(handle)
    }
    fun applyWatercolorBloom(layerId: Int, wetness: Float): Boolean =
        isAvailable && nativeApplyWatercolorBloom(handle, layerId, wetness)
    fun stepWatercolorSim(substeps: Int = 2): Boolean =
        isAvailable && nativeStepWatercolorSim(handle, substeps)
    fun setWatercolorFlowPaused(paused: Boolean) {
        if (isAvailable) nativeSetWatercolorFlowPaused(handle, paused)
    }
    fun setWatercolorPhysics(granulationDensity: Float, wetEdgeBleedRadius: Float) {
        if (isAvailable) nativeSetWatercolorPhysics(handle, granulationDensity, wetEdgeBleedRadius)
    }
    fun isWatercolorFlowActive(): Boolean =
        isAvailable && nativeIsWatercolorFlowActive(handle)
    fun hasWatercolorWater(): Boolean =
        isAvailable && nativeHasWatercolorWater(handle)
    fun bakeAndDryWatercolor(layerId: Int): Boolean =
        isAvailable && nativeBakeAndDryWatercolor(handle, layerId)
    fun addVectorStroke(argb: Int, size: Float, opacity: Float, taper: Float, streamline: Float, xyp: FloatArray): Int =
        if (isAvailable) nativeAddVectorStroke(handle, argb, size, opacity, taper, streamline, xyp) else -1
    fun clearVectorStrokes() {
        if (isAvailable) nativeClearVectorStrokes(handle)
    }
    fun getVectorStrokeCount(): Int =
        if (isAvailable) nativeGetVectorStrokeCount(handle) else 0
    fun exportVectorSvg(): String =
        if (isAvailable) nativeExportVectorSvg(handle) else ""
    fun rasterizeVectorStrokes(layerId: Int): Boolean =
        isAvailable && nativeRasterizeVectorStrokes(handle, layerId)
    fun recognizeAndDrawQuickShape(layerId: Int, xy: FloatArray, argb: Int, strokeWidth: Float, opacity: Float, fillShape: Boolean): String =
        if (isAvailable) nativeRecognizeAndDrawQuickShape(handle, layerId, xy, argb, strokeWidth, opacity, fillShape) else ""
    fun exportPsdBytes(): ByteArray? =
        if (isAvailable) nativeExportPsdBytes(handle) else null
    fun importPsdBytes(data: ByteArray): Int =
        if (isAvailable) nativeImportPsdBytes(handle, data) else 0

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
        const val BRUSH_CLEAR_WATER = 15
        const val BRUSH_WATER_LIFT = 16

        // 7 Paper Stocks matching Atelier Touch
        const val PAPER_SMOOTH = 0
        const val PAPER_SKETCH = 1
        const val PAPER_HOT_PRESS = 2
        const val PAPER_COLD_PRESS = 3
        const val PAPER_ROUGH_TORCHON = 4
        const val PAPER_CANVAS_WEAVE = 5
        const val PAPER_LAID_CHARCOAL = 6

        // 12 W3C Blend Modes matching v0.6 Atelier Touch
        val BLEND_MODE_NAMES = listOf(
            "Normal", "Multiply", "Burn", "Screen", "Overlay",
            "Soft", "Darken", "Lighten", "Dodge", "Diff",
            "Hard Light", "Exclusion",
        )

        // 5 Symmetry Modes
        const val SYMMETRY_OFF = 0
        const val SYMMETRY_VERTICAL = 1
        const val SYMMETRY_HORIZONTAL = 2
        const val SYMMETRY_QUADRANT = 3
        const val SYMMETRY_RADIAL_8 = 4

        // 3 Geometric Shape Modes (legacy helper)
        const val SHAPE_LINE = 0
        const val SHAPE_RECT = 1
        const val SHAPE_ELLIPSE = 2

        // 12 Full v1.0.35 Pixel Effects (matches atelier::EffectKind)
        const val EFFECT_INVERT = 0
        const val EFFECT_DARKEN = 1
        const val EFFECT_LIGHTEN = 2
        const val EFFECT_GRAYSCALE = 3
        const val EFFECT_SEPIA = 4
        const val EFFECT_ADJUST = 5
        const val EFFECT_GRADIENT_MAP = 6
        const val EFFECT_GAUSSIAN_BLUR = 7
        const val EFFECT_RELIEF_HQ = 8
        const val EFFECT_OIL_PAINT = 9
        const val EFFECT_OIL_VARNISH = 10
        const val EFFECT_SKETCHBOOK_PAPER = 11

        // 5 Liquify Modes (matches atelier::LiquifyMode)
        const val LIQUIFY_PUSH = 0
        const val LIQUIFY_PINCH = 1
        const val LIQUIFY_BLOAT = 2
        const val LIQUIFY_TWIRL_CW = 3
        const val LIQUIFY_TWIRL_CCW = 4

        // 5 Perspective Guide Modes (matches atelier::PerspectiveMode)
        const val PERSPECTIVE_OFF = 0
        const val PERSPECTIVE_1PT = 1
        const val PERSPECTIVE_2PT = 2
        const val PERSPECTIVE_3PT = 3
        const val PERSPECTIVE_ISOMETRIC = 4

        // 7 Precision Shape Kinds (matches atelier::PrecisionShapeKind)
        const val PRECISION_LINE = 0
        const val PRECISION_RECT = 1
        const val PRECISION_ELLIPSE = 2
        const val PRECISION_POLYGON = 3
        const val PRECISION_STAR = 4
        const val PRECISION_LINEAR_GRADIENT = 5
        const val PRECISION_RADIAL_GRADIENT = 6

        // 61 Procedural Stamp Kernels (matches atelier::StampKernel 0..60)
        const val KERNEL_ROUND = 0
        const val KERNEL_PENCIL_GRAIN = 1
        const val KERNEL_TECHNICAL_INK = 2
        const val KERNEL_CALLIGRAPHY_NIB = 3
        const val KERNEL_CHISEL_MARKER = 4
        const val KERNEL_CHARCOAL_DUST = 5
        const val KERNEL_PASTEL_WAX = 6
        const val KERNEL_WATERCOLOR_WASH = 7
        const val KERNEL_OIL_BRISTLE = 8
        const val KERNEL_ACRYLIC_FLAT = 9
        const val KERNEL_GOUACHE_MATTE = 10
        const val KERNEL_PALETTE_KNIFE = 11
        const val KERNEL_AIRBRUSH_MIST = 12
        const val KERNEL_SPLATTER_DROPS = 13
        const val KERNEL_GRASS_BLADE = 14
        const val KERNEL_LEAF_SPRIG = 15
        const val KERNEL_FLOWER_BLOSSOM = 16
        const val KERNEL_CLOUD_PUFF = 17
        const val KERNEL_BARK_GRAIN = 18
        const val KERNEL_FOLIAGE_CLUSTER = 19
        const val KERNEL_SAND_SPECK = 20
        const val KERNEL_SNOW_CRYSTAL = 21
        const val KERNEL_RAIN_STREAK = 22
        const val KERNEL_HAIR_STRAND = 23
        const val KERNEL_FUR_TUFT = 24
        const val KERNEL_FISH_SCALE = 25
        const val KERNEL_FEATHER_PLUME = 26
        const val KERNEL_SPOTS_ORGANIC = 27
        const val KERNEL_WOOD_GRAIN = 28
        const val KERNEL_STONE_NOISE = 29
        const val KERNEL_FABRIC_WEAVE = 30
        const val KERNEL_BRICK_WALL = 31
        const val KERNEL_METAL_BRUSH = 32
        const val KERNEL_LEATHER_PEBBLE = 33
        const val KERNEL_TILE_GRID = 34
        const val KERNEL_QUILT_DIAMOND = 35
        const val KERNEL_LIGHT_GLOW = 36
        const val KERNEL_BUBBLE_RING = 37
        const val KERNEL_SPARKLE_STAR = 38
        const val KERNEL_FIVE_POINT_STAR = 39
        const val KERNEL_SMOKE_WISP = 40
        const val KERNEL_FIRE_FLAME = 41
        const val KERNEL_BOKEH_DISC = 42
        const val KERNEL_GEO_POLY = 43
        const val KERNEL_OUTLINE_RING = 44
        const val KERNEL_HEART_SHAPE = 45
        const val KERNEL_ARROW_SHAPE = 46
        const val KERNEL_RIBBON_STRIP = 47
        const val KERNEL_SPEECH_BUBBLE = 48
        const val KERNEL_HALFTONE_DOT = 49
        const val KERNEL_STRIPE_BAND = 50
        const val KERNEL_GRID_LINES = 51
        const val KERNEL_CROSS_HATCH = 52
        const val KERNEL_CHAIN_LINK = 53
        const val KERNEL_FENCE_MESH = 54
        const val KERNEL_ROPE_TWIST = 55
        const val KERNEL_LACE_SCALLOP = 56
        const val KERNEL_WATER_RIPPLE = 57
        const val KERNEL_SKIN_PORE = 58
        const val KERNEL_CRAYON_ROUGH = 59
        const val KERNEL_METAL_RIVET = 60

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
        @JvmStatic external fun nativeSetBrushParams(
            handle: Long, kernelId: Int, scatter: Float, taper: Float,
            flow: Float, grainAmount: Float, wetMix: Float, kmMix: Boolean,
        )
        @JvmStatic external fun nativeSetPerspectiveGuide(
            handle: Long, mode: Int, horizonY: Float,
            vp1x: Float, vp1y: Float, vp2x: Float, vp2y: Float, vp3x: Float, vp3y: Float,
        )
        @JvmStatic external fun nativeApplyEffect(
            handle: Long, layerId: Int, effectKind: Int,
            p0: Float, p1: Float, p2: Float, p3: Float, presetId: Int,
        ): Boolean
        @JvmStatic external fun nativeLiquifyAt(
            handle: Long, layerId: Int, mode: Int, cx: Float, cy: Float,
            dx: Float, dy: Float, radius: Float, strength: Float,
        ): Boolean
        @JvmStatic external fun nativeTransformLayer(
            handle: Long, layerId: Int, tx: Float, ty: Float,
            scaleX: Float, scaleY: Float, rotationRad: Float,
        ): Boolean
        @JvmStatic external fun nativeSetSelectionRect(handle: Long, x0: Float, y0: Float, x1: Float, y1: Float)
        @JvmStatic external fun nativeSetSelectionEllipse(handle: Long, x0: Float, y0: Float, x1: Float, y1: Float)
        @JvmStatic external fun nativeInvertSelection(handle: Long)
        @JvmStatic external fun nativeClearSelection(handle: Long)
        @JvmStatic external fun nativeDeleteInsideSelection(handle: Long, layerId: Int): Boolean
        @JvmStatic external fun nativeFillInsideSelection(handle: Long, layerId: Int, argb: Int, opacity: Float): Boolean
        @JvmStatic external fun nativeDrawPrecisionShape(
            handle: Long, layerId: Int, shapeKind: Int, strokeArgb: Int, fillArgb: Int,
            strokeEnabled: Boolean, fillEnabled: Boolean, strokeWidth: Float, opacity: Float,
            cornerRadius: Float, polygonSides: Int, x0: Float, y0: Float, x1: Float, y1: Float,
        ): Boolean
        @JvmStatic external fun nativeMergeVisibleLayers(handle: Long): Boolean
        @JvmStatic external fun nativeFlattenAllLayers(handle: Long): Boolean
        @JvmStatic external fun nativeExportLayerToBitmap(handle: Long, layerId: Int, bitmap: Bitmap): Boolean
        @JvmStatic external fun nativeImportBitmapToLayer(handle: Long, layerId: Int, bitmap: Bitmap): Boolean
        @JvmStatic external fun nativeExportCompositePreview(handle: Long, bitmap: Bitmap): Boolean
        @JvmStatic external fun nativeSetBackdropDark(handle: Long, dark: Boolean)
        @JvmStatic external fun nativeSetValueCheckBW(handle: Long, enabled: Boolean)
        @JvmStatic external fun nativeSetSelectionLasso(handle: Long, xyArray: FloatArray): Boolean
        @JvmStatic external fun nativeSetSelectionMagicWand(handle: Long, layerId: Int, seedX: Int, seedY: Int, tolerance: Float): Boolean
        @JvmStatic external fun nativeCopySelection(handle: Long, layerId: Int): Boolean
        @JvmStatic external fun nativeCutSelection(handle: Long, layerId: Int): Boolean
        @JvmStatic external fun nativePasteClipboard(handle: Long, layerId: Int): Boolean
        @JvmStatic external fun nativeWarpLayerHomography(handle: Long, layerId: Int, quad8: FloatArray): Boolean
        @JvmStatic external fun nativeApplyLevels(handle: Long, layerId: Int, bp: Float, gamma: Float, wp: Float, outB: Float, outW: Float, op: Float): Boolean
        @JvmStatic external fun nativeApplyHsl(handle: Long, layerId: Int, hueDeg: Float, satDelta: Float, lightDelta: Float, op: Float): Boolean
        @JvmStatic external fun nativeApplyColorBalance(handle: Long, layerId: Int, cr: Float, mg: Float, yb: Float, op: Float): Boolean
        @JvmStatic external fun nativeApplyCurvesPreset(handle: Long, layerId: Int, presetId: Int, op: Float): Boolean
        @JvmStatic external fun nativeWetPaperSpot(handle: Long, x: Float, y: Float, radius: Float, amount: Float)
        @JvmStatic external fun nativeWetPaperAll(handle: Long, amount: Float)
        @JvmStatic external fun nativeDryPaperAll(handle: Long)
        @JvmStatic external fun nativeApplyWatercolorBloom(handle: Long, layerId: Int, wetness: Float): Boolean
        @JvmStatic external fun nativeStepWatercolorSim(handle: Long, substeps: Int): Boolean
        @JvmStatic external fun nativeSetWatercolorFlowPaused(handle: Long, paused: Boolean)
        @JvmStatic external fun nativeSetWatercolorPhysics(handle: Long, granulationDensity: Float, wetEdgeBleedRadius: Float)
        @JvmStatic external fun nativeIsWatercolorFlowActive(handle: Long): Boolean
        @JvmStatic external fun nativeHasWatercolorWater(handle: Long): Boolean
        @JvmStatic external fun nativeBakeAndDryWatercolor(handle: Long, layerId: Int): Boolean
        @JvmStatic external fun nativeAddVectorStroke(handle: Long, argb: Int, size: Float, opacity: Float, taper: Float, streamline: Float, xypArray: FloatArray): Int
        @JvmStatic external fun nativeClearVectorStrokes(handle: Long)
        @JvmStatic external fun nativeGetVectorStrokeCount(handle: Long): Int
        @JvmStatic external fun nativeExportVectorSvg(handle: Long): String
        @JvmStatic external fun nativeRasterizeVectorStrokes(handle: Long, layerId: Int): Boolean
        @JvmStatic external fun nativeRecognizeAndDrawQuickShape(handle: Long, layerId: Int, xyArray: FloatArray, argb: Int, strokeWidth: Float, opacity: Float, fillShape: Boolean): String
        const val LAYER_KIND_RASTER = 0
        const val LAYER_KIND_ADJUSTMENT = 1
        const val LAYER_KIND_GROUP = 2

        const val ADJ_NONE = 0
        const val ADJ_HSL = 1
        const val ADJ_BRIGHT_CONTRAST = 2
        const val ADJ_COLOR_BALANCE = 3
        const val ADJ_CURVES = 4
        const val ADJ_VIGNETTE = 5

        val ADJ_KIND_NAMES = listOf("None", "HSL", "Bright/Contrast", "Color Balance", "Curves", "Vignette")

        @JvmStatic external fun nativeExportPsdBytes(handle: Long): ByteArray?
        @JvmStatic external fun nativeImportPsdBytes(handle: Long, data: ByteArray): Int
        @JvmStatic external fun nativeCreateAdjustmentLayer(handle: Long, adjKind: Int, p0: Float, p1: Float, p2: Float): Int
        @JvmStatic external fun nativeSetLayerAdjustment(handle: Long, layerId: Int, adjKind: Int, p0: Float, p1: Float, p2: Float): Boolean
        @JvmStatic external fun nativeCreateLayerGroup(handle: Long): Int
        @JvmStatic external fun nativeSetLayerGroup(handle: Long, layerId: Int, groupId: Int, expanded: Boolean): Boolean
        @JvmStatic external fun nativeSetLayerMaskMode(handle: Long, layerId: Int, enabled: Boolean, editing: Boolean): Boolean
        @JvmStatic external fun nativeClearOrInvertLayerMask(handle: Long, layerId: Int, invert: Boolean): Boolean
        @JvmStatic external fun nativeCopyLayerExtras(handle: Long, outGroupIds: IntArray, outP0: FloatArray, outP1: FloatArray, outP2: FloatArray): Int
        const val ERASER_HARD_CLEAN = 0
        const val ERASER_SOFT_AIRBRUSH = 1
        const val ERASER_KNEADED_RUBBER = 2
        const val ERASER_TEXTURED_GRAIN = 3

        const val BLEND_SUB_SMUDGE = 0
        const val BLEND_SUB_SOFTEN = 1
        const val BLEND_SUB_WATER = 2
        const val BLEND_SUB_GRAIN_RUB = 3
        const val BLEND_SUB_STIPPLE = 4

        const val MULTI_MODE_GRADIENT = 0
        const val MULTI_MODE_RIBBON = 1
        const val MULTI_MODE_CYCLE = 2

        @JvmStatic external fun nativeSetCustomTipAlpha(handle: Long, alphaBytes: ByteArray, w: Int, h: Int)
        @JvmStatic external fun nativeSetCustomGrainAlpha(handle: Long, alphaBytes: ByteArray, w: Int, h: Int)
        @JvmStatic external fun nativeClearCustomTipGrain(handle: Long, clearTip: Boolean, clearGrain: Boolean)
        @JvmStatic external fun nativeSetBrushExtraDynamics(handle: Long, eraserStyle: Int, blendSubMode: Int, bristleSpread: Float, sampleAllLayers: Boolean)
        @JvmStatic external fun nativeSetBrushDynamicsEx(
            handle: Long,
            roundness: Float, angleDeg: Float, angleJitter: Float,
            sizeJitter: Float, opacityJitter: Float, hueJitter: Float,
            velocityTaper: Float, ropeRadiusPx: Float, paintLoad: Float,
            usePaperAsGrain: Boolean, dashStyle: Int,
        )
        @JvmStatic external fun nativeFillAtEx(
            handle: Long, layerId: Int, x: Int, y: Int, argb: Int,
            tolerance: Float, opacity: Float, sampleAllLayers: Boolean, expandPx: Int,
        ): Boolean
        @JvmStatic external fun nativeBeginColorDropPreview(
            handle: Long, layerId: Int, x: Int, y: Int, argb: Int,
            tolerance: Float, opacity: Float, sampleAllLayers: Boolean, expandPx: Int,
        ): Boolean
        @JvmStatic external fun nativeUpdateColorDropThreshold(handle: Long, tolerance: Float): Boolean
        @JvmStatic external fun nativeCommitColorDropPreview(handle: Long): Boolean
        @JvmStatic external fun nativeCancelColorDropPreview(handle: Long)
        @JvmStatic external fun nativeBeginAdjustmentPreview(handle: Long, layerId: Int): Boolean
        @JvmStatic external fun nativePreviewHsb(handle: Long, hueDeg: Float, satDelta: Float, lightDelta: Float, opacity: Float): Boolean
        @JvmStatic external fun nativePreviewCurves(handle: Long, shadowY: Float, midY: Float, highlightY: Float, opacity: Float): Boolean
        @JvmStatic external fun nativePreviewEffect(handle: Long, kind: Int, p0: Float, p1: Float, p2: Float, p3: Float, presetId: Int): Boolean
        @JvmStatic external fun nativeSetAdjustmentCompareOriginal(handle: Long, showOriginal: Boolean): Boolean
        @JvmStatic external fun nativeCommitAdjustmentPreview(handle: Long): Boolean
        @JvmStatic external fun nativeCancelAdjustmentPreview(handle: Long)
        @JvmStatic external fun nativeDecodeAbrAndApplyTip(handle: Long, abrBytes: ByteArray, tipIndex: Int): String
        @JvmStatic external fun nativeSetMultiColorBrush(handle: Long, enabled: Boolean, mode: Int, colorsArgb: IntArray)
    }
}
