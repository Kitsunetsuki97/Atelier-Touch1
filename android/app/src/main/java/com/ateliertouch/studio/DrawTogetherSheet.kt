package com.ateliertouch.studio

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.HapticFeedbackConstants
import android.view.View
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.animateContentSize
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.abs

private val ROOM_BADGE_SWATCHES = listOf(
    0xFFE85D3F.toInt(),
    0xFF2563EB.toInt(),
    0xFF10B981.toInt(),
    0xFF8B5CF6.toInt(),
    0xFFF59E0B.toInt(),
    0xFFEC4899.toInt(),
)

private val ROOM_QUICK_CHATS = listOf(
    "Nice line!",
    "Look here",
    "Ready!",
    "Undo?",
)

/**
 * Immutable QR code bit matrix produced by [RoomCodeQrGenerator].
 */
data class QrMatrix(
    val version: Int,
    val size: Int,
    val modules: BooleanArray,
) {
    fun get(x: Int, y: Int): Boolean {
        if (x !in 0 until size || y !in 0 until size) return false
        return modules[y * size + x]
    }

    override fun equals(other: Any?): Boolean {
        if (this === other) return true
        if (other !is QrMatrix) return false
        return version == other.version && size == other.size && modules.contentEquals(other.modules)
    }

    override fun hashCode(): Int {
        var result = version
        result = 31 * result + size
        result = 31 * result + modules.contentHashCode()
        return result
    }
}

/**
 * Pure-Kotlin ISO/IEC 18004 QR Code encoder (Byte Mode, Error Correction Level L, Versions 1..5).
 * Supports payloads up to 106 UTF-8 bytes (single Reed-Solomon block) with zero external dependencies,
 * generating camera-scannable join codes for instant Draw Together peer pairing.
 */
object RoomCodeQrGenerator {
    private data class VersionSpec(
        val version: Int,
        val size: Int,
        val dataCodewords: Int,
        val ecCodewords: Int,
        val maxBytePayload: Int,
        val alignmentCenters: IntArray,
    )

    private val VERSIONS = arrayOf(
        VersionSpec(1, 21, 19, 7, 17, intArrayOf()),
        VersionSpec(2, 25, 34, 10, 32, intArrayOf(6, 18)),
        VersionSpec(3, 29, 55, 15, 53, intArrayOf(6, 22)),
        VersionSpec(4, 33, 80, 20, 78, intArrayOf(6, 26)),
        VersionSpec(5, 37, 108, 26, 106, intArrayOf(6, 30)),
    )

    private const val ECC_L_FORMAT_BITS = 0b01
    private const val FORMAT_MASK = 0x5412
    private const val FORMAT_GENERATOR = 0x537
    private const val GF_POLY = 0x11D

    fun encode(payload: String): QrMatrix? {
        val bytes = payload.toByteArray(Charsets.UTF_8)
        if (bytes.isEmpty()) return null
        val spec = VERSIONS.firstOrNull { bytes.size <= it.maxBytePayload } ?: return null

        val dataCodewords = buildDataCodewords(bytes, spec.dataCodewords)
        val ecCodewords = computeReedSolomon(dataCodewords, spec.ecCodewords)
        val allCodewords = ByteArray(dataCodewords.size + ecCodewords.size)
        System.arraycopy(dataCodewords, 0, allCodewords, 0, dataCodewords.size)
        System.arraycopy(ecCodewords, 0, allCodewords, dataCodewords.size, ecCodewords.size)

        val size = spec.size
        val baseModules = BooleanArray(size * size)
        val isFunction = BooleanArray(size * size)

        drawFunctionPatterns(spec, baseModules, isFunction)
        drawFormatBits(size, mask = 0, modules = baseModules, isFunction = isFunction)
        drawCodewords(size, allCodewords, baseModules, isFunction)

        var bestMask = 0
        var bestPenalty = Int.MAX_VALUE
        var bestModules = baseModules
        for (mask in 0..7) {
            val candidate = baseModules.copyOf()
            applyMask(size, mask, candidate, isFunction)
            drawFormatBits(size, mask, candidate, isFunction)
            val penalty = computePenaltyScore(size, candidate)
            if (penalty < bestPenalty) {
                bestPenalty = penalty
                bestMask = mask
                bestModules = candidate
            }
        }
        // Keep bestMask referenced cleanly (format bits already written into bestModules)
        if (bestMask < 0) return null
        return QrMatrix(version = spec.version, size = size, modules = bestModules)
    }

    private fun buildDataCodewords(payload: ByteArray, dataCodewords: Int): ByteArray {
        val totalDataBits = dataCodewords * 8
        val out = ByteArray(dataCodewords)
        var bitPos = 0

        fun appendBits(value: Int, count: Int) {
            for (i in count - 1 downTo 0) {
                val bit = (value ushr i) and 1
                if (bit != 0) {
                    out[bitPos ushr 3] = (out[bitPos ushr 3].toInt() or (1 shl (7 - (bitPos and 7)))).toByte()
                }
                bitPos++
            }
        }

        // Byte mode indicator (0100) + 8-bit payload length (versions 1..9)
        appendBits(0b0100, 4)
        appendBits(payload.size, 8)
        for (b in payload) {
            appendBits(b.toInt() and 0xFF, 8)
        }

        // Up to 4 terminator zero bits
        val terminatorBits = (totalDataBits - bitPos).coerceIn(0, 4)
        bitPos += terminatorBits

        // Pad to next byte boundary
        val rem = bitPos and 7
        if (rem != 0) {
            bitPos += (8 - rem)
        }

        // Alternating pad codewords 0xEC, 0x11
        var byteIdx = bitPos ushr 3
        var toggle = false
        while (byteIdx < dataCodewords) {
            out[byteIdx++] = if (toggle) 0x11.toByte() else 0xEC.toByte()
            toggle = !toggle
        }
        return out
    }

    private fun gfMul(a: Int, b: Int): Int {
        var x = a and 0xFF
        var y = b and 0xFF
        var res = 0
        while (y != 0) {
            if ((y and 1) != 0) res = res xor x
            val hi = x and 0x80
            x = (x shl 1) and 0xFF
            if (hi != 0) x = x xor (GF_POLY and 0xFF)
            y = y ushr 1
        }
        return res
    }

    private fun computeReedSolomon(data: ByteArray, ecCount: Int): ByteArray {
        val gen = IntArray(ecCount + 1)
        gen[0] = 1
        var root = 1
        for (i in 0 until ecCount) {
            for (j in i + 1 downTo 1) {
                gen[j] = gen[j] xor gfMul(gen[j - 1], root)
            }
            root = gfMul(root, 2)
        }

        val rem = IntArray(ecCount)
        for (b in data) {
            val factor = (b.toInt() and 0xFF) xor rem[0]
            for (j in 0 until ecCount - 1) {
                rem[j] = rem[j + 1] xor gfMul(gen[j + 1], factor)
            }
            rem[ecCount - 1] = gfMul(gen[ecCount], factor)
        }
        return ByteArray(ecCount) { rem[it].toByte() }
    }

    private fun setFunction(size: Int, x: Int, y: Int, dark: Boolean, modules: BooleanArray, isFunction: BooleanArray) {
        val idx = y * size + x
        modules[idx] = dark
        isFunction[idx] = true
    }

    private fun drawFunctionPatterns(spec: VersionSpec, modules: BooleanArray, isFunction: BooleanArray) {
        val size = spec.size

        // Timing patterns (row 6 and col 6)
        for (i in 0 until size) {
            val dark = (i and 1) == 0
            setFunction(size, 6, i, dark, modules, isFunction)
            setFunction(size, i, 6, dark, modules, isFunction)
        }

        // Three 7x7 finder patterns + 1-module white separators
        drawFinderPattern(size, 3, 3, modules, isFunction)
        drawFinderPattern(size, size - 4, 3, modules, isFunction)
        drawFinderPattern(size, 3, size - 4, modules, isFunction)

        // Alignment patterns (Versions 2..5)
        val centers = spec.alignmentCenters
        for (i in centers.indices) {
            for (j in centers.indices) {
                val overlapsFinder =
                    (i == 0 && j == 0) ||
                        (i == 0 && j == centers.lastIndex) ||
                        (i == centers.lastIndex && j == 0)
                if (!overlapsFinder) {
                    drawAlignmentPattern(size, centers[i], centers[j], modules, isFunction)
                }
            }
        }
    }

    private fun drawFinderPattern(size: Int, cx: Int, cy: Int, modules: BooleanArray, isFunction: BooleanArray) {
        for (dy in -4..4) {
            for (dx in -4..4) {
                val x = cx + dx
                val y = cy + dy
                if (x in 0 until size && y in 0 until size) {
                    val dist = maxOf(abs(dx), abs(dy))
                    val dark = dist != 2 && dist != 4
                    setFunction(size, x, y, dark, modules, isFunction)
                }
            }
        }
    }

    private fun drawAlignmentPattern(size: Int, cx: Int, cy: Int, modules: BooleanArray, isFunction: BooleanArray) {
        for (dy in -2..2) {
            for (dx in -2..2) {
                val dist = maxOf(abs(dx), abs(dy))
                setFunction(size, cx + dx, cy + dy, dist != 1, modules, isFunction)
            }
        }
    }

    private fun drawFormatBits(size: Int, mask: Int, modules: BooleanArray, isFunction: BooleanArray) {
        val data5 = (ECC_L_FORMAT_BITS shl 3) or (mask and 7)
        var rem = data5
        repeat(10) {
            rem = (rem shl 1) xor ((rem ushr 9) * FORMAT_GENERATOR)
        }
        val bits = ((data5 shl 10) or rem) xor FORMAT_MASK

        fun bit(i: Int): Boolean = ((bits ushr i) and 1) != 0

        // Copy 1: around top-left finder
        for (i in 0..5) setFunction(size, 8, i, bit(i), modules, isFunction)
        setFunction(size, 8, 7, bit(6), modules, isFunction)
        setFunction(size, 8, 8, bit(7), modules, isFunction)
        setFunction(size, 7, 8, bit(8), modules, isFunction)
        for (i in 9..14) setFunction(size, 14 - i, 8, bit(i), modules, isFunction)

        // Copy 2: top-right & bottom-left + fixed dark module
        for (i in 0..7) setFunction(size, size - 1 - i, 8, bit(i), modules, isFunction)
        for (i in 8..14) setFunction(size, 8, size - 15 + i, bit(i), modules, isFunction)
        setFunction(size, 8, size - 8, true, modules, isFunction)
    }

    private fun drawCodewords(size: Int, codewords: ByteArray, modules: BooleanArray, isFunction: BooleanArray) {
        val totalBits = codewords.size * 8
        var bitIdx = 0
        var right = size - 1
        var upward = true
        while (right >= 1) {
            if (right == 6) right = 5
            for (step in 0 until size) {
                val y = if (upward) size - 1 - step else step
                for (j in 0..1) {
                    val x = right - j
                    val idx = y * size + x
                    if (!isFunction[idx]) {
                        val dark = if (bitIdx < totalBits) {
                            ((codewords[bitIdx ushr 3].toInt() ushr (7 - (bitIdx and 7))) and 1) != 0
                        } else {
                            false
                        }
                        modules[idx] = dark
                        bitIdx++
                    }
                }
            }
            upward = !upward
            right -= 2
        }
    }

    private fun applyMask(size: Int, mask: Int, modules: BooleanArray, isFunction: BooleanArray) {
        for (y in 0 until size) {
            val rowOff = y * size
            for (x in 0 until size) {
                if (isFunction[rowOff + x]) continue
                val invert = when (mask) {
                    0 -> ((x + y) and 1) == 0
                    1 -> (y and 1) == 0
                    2 -> x % 3 == 0
                    3 -> (x + y) % 3 == 0
                    4 -> (((y / 2) + (x / 3)) and 1) == 0
                    5 -> (x * y) % 2 + (x * y) % 3 == 0
                    6 -> (((x * y) % 2 + (x * y) % 3) and 1) == 0
                    else -> ((((x + y) and 1) + (x * y) % 3) and 1) == 0
                }
                if (invert) modules[rowOff + x] = !modules[rowOff + x]
            }
        }
    }

    private fun computePenaltyScore(size: Int, modules: BooleanArray): Int {
        var score = 0

        // Rule 1: adjacent modules in row/column of same color
        for (y in 0 until size) {
            var runColor = modules[y * size]
            var runLen = 1
            for (x in 1 until size) {
                val c = modules[y * size + x]
                if (c == runColor) {
                    runLen++
                } else {
                    if (runLen >= 5) score += 3 + (runLen - 5)
                    runColor = c
                    runLen = 1
                }
            }
            if (runLen >= 5) score += 3 + (runLen - 5)
        }
        for (x in 0 until size) {
            var runColor = modules[x]
            var runLen = 1
            for (y in 1 until size) {
                val c = modules[y * size + x]
                if (c == runColor) {
                    runLen++
                } else {
                    if (runLen >= 5) score += 3 + (runLen - 5)
                    runColor = c
                    runLen = 1
                }
            }
            if (runLen >= 5) score += 3 + (runLen - 5)
        }

        // Rule 2: 2x2 blocks of same color
        for (y in 0 until size - 1) {
            for (x in 0 until size - 1) {
                val c = modules[y * size + x]
                if (c == modules[y * size + x + 1] &&
                    c == modules[(y + 1) * size + x] &&
                    c == modules[(y + 1) * size + x + 1]
                ) {
                    score += 3
                }
            }
        }

        // Rule 3: finder-like 1:1:3:1:1 patterns with 4 light modules on either side
        for (y in 0 until size) {
            val rowOff = y * size
            for (x in 0..size - 11) {
                if (matchesFinderLikeHorizontal(modules, rowOff + x)) score += 40
            }
        }
        for (x in 0 until size) {
            for (y in 0..size - 11) {
                if (matchesFinderLikeVertical(modules, size, x, y)) score += 40
            }
        }

        // Rule 4: dark/light balance
        var darkCount = 0
        for (m in modules) if (m) darkCount++
        val total = size * size
        val k = (abs(darkCount * 20 - total * 10) + total - 1) / total - 1
        if (k > 0) score += k * 10

        return score
    }

    private fun matchesFinderLikeHorizontal(modules: BooleanArray, o: Int): Boolean {
        val patternA = modules[o] && !modules[o + 1] && modules[o + 2] && modules[o + 3] && modules[o + 4] &&
            !modules[o + 5] && modules[o + 6] && !modules[o + 7] && !modules[o + 8] && !modules[o + 9] && !modules[o + 10]
        if (patternA) return true
        return !modules[o] && !modules[o + 1] && !modules[o + 2] && !modules[o + 3] && modules[o + 4] &&
            !modules[o + 5] && modules[o + 6] && modules[o + 7] && modules[o + 8] && !modules[o + 9] && modules[o + 10]
    }

    private fun matchesFinderLikeVertical(modules: BooleanArray, size: Int, x: Int, y: Int): Boolean {
        fun m(dy: Int) = modules[(y + dy) * size + x]
        val patternA = m(0) && !m(1) && m(2) && m(3) && m(4) && !m(5) && m(6) && !m(7) && !m(8) && !m(9) && !m(10)
        if (patternA) return true
        return !m(0) && !m(1) && !m(2) && !m(3) && m(4) && !m(5) && m(6) && m(7) && m(8) && !m(9) && m(10)
    }
}

private fun performBriefRoomHaptic(context: Context, view: View, enabled: Boolean) {
    if (!enabled) return
    try {
        view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
    } catch (_: Throwable) {
    }
    try {
        val vibrator: Vibrator? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val mgr = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
            mgr?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
        if (vibrator != null && vibrator.hasVibrator()) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createOneShot(14L, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(14L)
            }
        }
    } catch (_: Throwable) {
    }
}

/**
 * Compact scannable QR code card for instant peer pairing via camera scan (`ateliertouch://join?code=XXXXXX`).
 */
@Composable
fun RoomCodeQrCard(
    roomCode: String,
    relayUrl: String,
    palette: StudioPalette,
    modifier: Modifier = Modifier,
) {
    val normCode = remember(roomCode) { RoomCodeRepository.normalizeRoomCode(roomCode) }
    val joinUri = remember(normCode, relayUrl) { RoomCodeRepository.buildJoinUri(normCode, relayUrl) }
    val qrMatrix = remember(joinUri) {
        if (joinUri.isNotEmpty()) RoomCodeQrGenerator.encode(joinUri) else null
    }
    if (qrMatrix == null) return

    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(14.dp))
            .padding(horizontal = 12.dp, vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(
            modifier = Modifier
                .size(164.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(Color(0xFFFFFFFF))
                .border(1.dp, Color(0x22000000), RoundedCornerShape(12.dp))
                .padding(6.dp),
            contentAlignment = Alignment.Center,
        ) {
            Canvas(modifier = Modifier.size(152.dp)) {
                val quietZone = 3
                val totalModules = qrMatrix.size + quietZone * 2
                val cell = minOf(size.width, size.height) / totalModules.toFloat()
                val offsetX = (size.width - cell * totalModules) * 0.5f
                val offsetY = (size.height - cell * totalModules) * 0.5f
                val overlap = 0.45f
                val darkColor = Color(0xFF111115)

                drawRect(color = Color(0xFFFFFFFF), topLeft = Offset.Zero, size = size)
                for (y in 0 until qrMatrix.size) {
                    val top = offsetY + (y + quietZone) * cell
                    for (x in 0 until qrMatrix.size) {
                        if (qrMatrix.get(x, y)) {
                            val left = offsetX + (x + quietZone) * cell
                            drawRect(
                                color = darkColor,
                                topLeft = Offset(left, top),
                                size = Size(cell + overlap, cell + overlap),
                            )
                        }
                    }
                }
            }
        }
        Text(
            text = "Scan with camera to join ${RoomCodeRepository.formatRoomCodeDisplay(normCode)}",
            fontSize = 10.5.sp,
            fontWeight = FontWeight.SemiBold,
            color = palette.textPrimary,
            textAlign = TextAlign.Center,
        )
        Text(
            text = "Opens Atelier Touch directly · Max 2 artists",
            fontSize = 9.5.sp,
            color = palette.textSecondary,
            textAlign = TextAlign.Center,
        )
    }
}

/**
 * Compact 2-Person Draw Together Sheet.
 * - Explicit named `modifier =` and `onClick =` arguments throughout.
 * - Tap-outside scrim (via StudioModalBackdrop) + unified Back dismissal (BackHandler + Activity dispatcher).
 * - Host Code generation, camera-scannable QR display, 6-char Join Code input,
 *   Copy/Share with brief haptic vibration + toast notification, wss:// validation, and live 2-peer controls.
 */
@Composable
fun DrawTogetherSheet(
    state: CollabRoomState,
    palette: StudioPalette,
    onUpdateConfig: (String, String, String) -> Unit,
    onHostRoom: (String, String, String) -> Unit,
    onJoinRoom: (String, String, String) -> Unit,
    onReconnect: () -> Unit,
    onDisconnect: () -> Unit,
    onSendChat: (String) -> Unit,
    onUpdateOptions: (CollabRoomState) -> Unit,
    onSendPing: () -> Unit,
    onClearChat: () -> Unit,
    onDismiss: () -> Unit,
    hapticsEnabled: Boolean = true,
    onNotifyToast: (String) -> Unit = {},
    modifier: Modifier = Modifier,
) {
    BackHandler(enabled = true, onBack = onDismiss)

    val context = LocalContext.current
    val view = LocalView.current
    val session = state.session
    val isActiveSession = session.isActive

    var modeTab by remember { mutableIntStateOf(if (session.role == RoomRole.GUEST) 1 else 0) } // 0 = Host, 1 = Join
    var hostCode by remember {
        val existing = RoomCodeRepository.normalizeRoomCode(state.roomCode)
        mutableStateOf(if (existing.length == RoomCodeRepository.ROOM_CODE_LENGTH) existing else RoomCodeRepository.generateHostCode())
    }
    var joinCodeInput by remember { mutableStateOf("") }
    var serverUrl by remember(state.serverUrl) { mutableStateOf(state.serverUrl) }
    var displayName by remember(state.selfName) { mutableStateOf(state.selfName) }
    var chatDraft by remember { mutableStateOf("") }
    var showRelayInput by remember { mutableStateOf(false) }
    var copiedCode by remember { mutableStateOf(false) }
    var showHostQr by remember { mutableStateOf(true) }
    var showActiveQr by remember { mutableStateOf(false) }

    val wssError = remember(serverUrl) { RoomCodeRepository.validateWssUrl(serverUrl) }
    val activeCodeForShare = if (isActiveSession && session.roomCode.isNotEmpty()) session.roomCode else hostCode

    fun triggerCopyShareFeedback(message: String) {
        performBriefRoomHaptic(context = context, view = view, enabled = hapticsEnabled)
        onNotifyToast(message)
        try {
            Toast.makeText(context, message, Toast.LENGTH_SHORT).show()
        } catch (_: Throwable) {
        }
    }

    fun copyRoomCodeToClipboard(code: String) {
        val norm = RoomCodeRepository.normalizeRoomCode(code)
        if (norm.length != RoomCodeRepository.ROOM_CODE_LENGTH) return
        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        cm?.setPrimaryClip(ClipData.newPlainText("Atelier Draw Together Code", norm))
        copiedCode = true
        triggerCopyShareFeedback("Copied room code ${RoomCodeRepository.formatRoomCodeDisplay(norm)}")
    }

    fun shareRoomCodeInvite(code: String) {
        val norm = RoomCodeRepository.normalizeRoomCode(code)
        if (norm.length != RoomCodeRepository.ROOM_CODE_LENGTH) return
        val formatted = RoomCodeRepository.formatRoomCodeDisplay(norm)
        val joinUri = RoomCodeRepository.buildJoinUri(norm, serverUrl)
        triggerCopyShareFeedback("Sharing room code $formatted")
        try {
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_SUBJECT, "Draw Together in Atelier Touch")
                putExtra(
                    Intent.EXTRA_TEXT,
                    "Join my 2-person Atelier Touch canvas! Join Code: $norm\nDirect link: $joinUri",
                )
            }
            context.startActivity(Intent.createChooser(intent, "Share Join Code"))
        } catch (_: Throwable) {
        }
    }

    StudioModalBackdrop(onDismiss = onDismiss) {
        Column(
            modifier = modifier
                .widthIn(min = 316.dp, max = 440.dp)
                .fillMaxWidth(0.92f)
                .fillMaxHeight(if (isActiveSession) 0.80f else 0.78f)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            val headerSubtitle = when (session.status) {
                RoomSessionStatus.CONNECTED ->
                    "Live · ${RoomCodeRepository.formatRoomCodeDisplay(session.roomCode)} · ${session.peerCount}/${session.maxPeers} artists"
                RoomSessionStatus.RECONNECTING ->
                    "Reconnecting (${session.reconnectAttempt}/${RoomCodeRepository.MAX_RECONNECT_ATTEMPTS}) · ${session.queuedFrameCount} queued"
                RoomSessionStatus.CONNECTING ->
                    "Connecting to ${RoomCodeRepository.formatRoomCodeDisplay(session.roomCode)}..."
                RoomSessionStatus.FULL ->
                    "Room full (${session.maxPeers}/${session.maxPeers} artists)"
                RoomSessionStatus.ERROR ->
                    session.lastError ?: state.statusNote
                RoomSessionStatus.IDLE ->
                    "2-Person Live Canvas · 6-Char Code & QR"
            }

            StudioModalHeader(
                title = "Draw Together",
                subtitle = headerSubtitle,
                palette = palette,
                onClose = onDismiss,
            )

            if (!isActiveSession) {
                // Compact 2-Mode Switcher: Host vs Join
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    StudioChip(
                        label = "Host Room",
                        selected = modeTab == 0,
                        palette = palette,
                        onClick = { modeTab = 0 },
                        modifier = Modifier.weight(1f),
                    )
                    StudioChip(
                        label = "Join with Code",
                        selected = modeTab == 1,
                        palette = palette,
                        onClick = { modeTab = 1 },
                        modifier = Modifier.weight(1f),
                    )
                }

                Column(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (modeTab == 0) {
                        // HOST CARD: 6-char generated code + QR display + New / Copy / Share + Start Hosting
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(palette.surfaceMuted)
                                .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = "HOST JOIN CODE (MAX 2)",
                                    fontSize = 9.5.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = palette.textSecondary,
                                )
                                StudioChip(
                                    label = "New Code",
                                    selected = false,
                                    palette = palette,
                                    onClick = {
                                        hostCode = RoomCodeRepository.generateHostCode()
                                        copiedCode = false
                                        onUpdateConfig(serverUrl, hostCode, displayName)
                                    },
                                    modifier = Modifier,
                                )
                            }
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(palette.panelStrong)
                                    .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                                    .padding(vertical = 10.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = RoomCodeRepository.formatRoomCodeDisplay(hostCode),
                                    fontSize = 24.sp,
                                    fontWeight = FontWeight.ExtraBold,
                                    fontFamily = FontFamily.Monospace,
                                    color = palette.textPrimary,
                                    letterSpacing = 3.sp,
                                )
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                StudioChip(
                                    label = if (copiedCode) "Copied" else "Copy",
                                    selected = copiedCode,
                                    palette = palette,
                                    onClick = { copyRoomCodeToClipboard(hostCode) },
                                    modifier = Modifier.weight(1f),
                                )
                                StudioChip(
                                    label = "Share",
                                    selected = false,
                                    palette = palette,
                                    onClick = { shareRoomCodeInvite(hostCode) },
                                    modifier = Modifier.weight(1f),
                                )
                                StudioChip(
                                    label = if (showHostQr) "Hide QR" else "Show QR",
                                    selected = showHostQr,
                                    palette = palette,
                                    onClick = { showHostQr = !showHostQr },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                            AnimatedVisibility(
                                visible = showHostQr,
                                enter = fadeIn(tween(200)) + expandVertically(tween(220)),
                                exit = fadeOut(tween(150)) + shrinkVertically(tween(180)),
                            ) {
                                RoomCodeQrCard(
                                    roomCode = hostCode,
                                    relayUrl = serverUrl,
                                    palette = palette,
                                    modifier = Modifier,
                                )
                            }
                            StudioChip(
                                label = "Start Hosting Room",
                                selected = wssError == null,
                                palette = palette,
                                onClick = {
                                    onUpdateConfig(serverUrl, hostCode, displayName)
                                    onHostRoom(serverUrl, hostCode, displayName)
                                },
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    } else {
                        // JOIN CARD: 6-character normalized code input + Paste (supports QR URIs) + Join button
                        val normJoin = RoomCodeRepository.normalizeRoomCode(joinCodeInput)
                        val readyToJoin = normJoin.length == RoomCodeRepository.ROOM_CODE_LENGTH && wssError == null
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(palette.surfaceMuted)
                                .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = "ENTER PARTNER CODE (${normJoin.length}/${RoomCodeRepository.ROOM_CODE_LENGTH})",
                                    fontSize = 9.5.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (normJoin.length == RoomCodeRepository.ROOM_CODE_LENGTH) Color(0xFF10B981) else palette.textSecondary,
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                    if (normJoin.isNotEmpty()) {
                                        StudioChip(
                                            label = "Clear",
                                            selected = false,
                                            palette = palette,
                                            onClick = { joinCodeInput = "" },
                                            modifier = Modifier,
                                        )
                                    }
                                    StudioChip(
                                        label = "Paste",
                                        selected = false,
                                        palette = palette,
                                        onClick = {
                                            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                            val clip = cm?.primaryClip
                                            val clipText = if (clip != null && clip.itemCount > 0) {
                                                clip.getItemAt(0)?.coerceToText(context)?.toString().orEmpty()
                                            } else {
                                                ""
                                            }
                                            val (parsedCode, parsedRelay) = RoomCodeRepository.parseJoinPayload(clipText)
                                            if (parsedCode.isNotEmpty()) {
                                                joinCodeInput = parsedCode
                                                if (parsedRelay != null) {
                                                    serverUrl = parsedRelay
                                                    onUpdateConfig(parsedRelay, parsedCode, displayName)
                                                }
                                                triggerCopyShareFeedback("Pasted room code ${RoomCodeRepository.formatRoomCodeDisplay(parsedCode)}")
                                            }
                                        },
                                        modifier = Modifier,
                                    )
                                }
                            }
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(12.dp))
                                    .background(palette.panelStrong)
                                    .border(
                                        width = 1.2.dp,
                                        color = if (readyToJoin) Color(0xFF10B981) else palette.border,
                                        shape = RoundedCornerShape(12.dp),
                                    )
                                    .padding(horizontal = 12.dp, vertical = 12.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                if (normJoin.isEmpty()) {
                                    Text(
                                        text = "ABC123",
                                        fontSize = 22.sp,
                                        fontWeight = FontWeight.Bold,
                                        fontFamily = FontFamily.Monospace,
                                        color = palette.textSecondary.copy(alpha = 0.45f),
                                        letterSpacing = 3.sp,
                                    )
                                }
                                BasicTextField(
                                    value = normJoin,
                                    onValueChange = { typed ->
                                        val (parsedCode, parsedRelay) = RoomCodeRepository.parseJoinPayload(typed)
                                        joinCodeInput = parsedCode
                                        if (parsedRelay != null) {
                                            serverUrl = parsedRelay
                                        }
                                    },
                                    singleLine = true,
                                    textStyle = TextStyle(
                                        color = palette.textPrimary,
                                        fontSize = 22.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        fontFamily = FontFamily.Monospace,
                                        textAlign = TextAlign.Center,
                                        letterSpacing = 3.sp,
                                    ),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                            Text(
                                text = "Tip: Point your phone camera at your partner's QR code to connect automatically.",
                                fontSize = 10.sp,
                                color = palette.textSecondary,
                            )
                            StudioChip(
                                label = if (readyToJoin) "Join Room ${RoomCodeRepository.formatRoomCodeDisplay(normJoin)}" else "Enter 6-Char Code to Join",
                                selected = readyToJoin,
                                palette = palette,
                                onClick = {
                                    onUpdateConfig(serverUrl, normJoin, displayName)
                                    onJoinRoom(serverUrl, normJoin, displayName)
                                },
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }

                    // Inline error notice (wss:// validation, room full, or network error)
                    val errText = wssError ?: session.lastError
                    if (errText != null) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(Color(0x1FEF4444))
                                .border(1.dp, Color(0x66EF4444), RoundedCornerShape(10.dp))
                                .padding(horizontal = 10.dp, vertical = 7.dp),
                        ) {
                            Text(
                                text = errText,
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Medium,
                                color = palette.danger,
                            )
                        }
                    }

                    // Compact Artist Identity & Collapsible wss:// Relay Strip
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(10.dp))
                                .background(palette.surfaceMuted)
                                .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                        ) {
                            if (displayName.isEmpty()) {
                                Text(text = "Your name", fontSize = 12.sp, color = palette.textSecondary)
                            }
                            BasicTextField(
                                value = displayName,
                                onValueChange = { typed ->
                                    displayName = typed.take(24)
                                    onUpdateConfig(serverUrl, activeCodeForShare, displayName)
                                },
                                singleLine = true,
                                textStyle = TextStyle(color = palette.textPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                        StudioChip(
                            label = if (wssError == null) "Relay ✓" else "Relay !",
                            selected = showRelayInput || wssError != null,
                            palette = palette,
                            onClick = { showRelayInput = !showRelayInput },
                            modifier = Modifier,
                        )
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(7.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "BADGE",
                            fontSize = 9.sp,
                            fontWeight = FontWeight.Bold,
                            color = palette.textSecondary,
                        )
                        ROOM_BADGE_SWATCHES.forEach { argb ->
                            val isSelected = state.selfColorArgb == argb
                            Box(
                                modifier = Modifier
                                    .size(if (isSelected) 22.dp else 18.dp)
                                    .clip(CircleShape)
                                    .background(Color(argb))
                                    .border(
                                        width = if (isSelected) 2.2.dp else 1.dp,
                                        color = if (isSelected) palette.textPrimary else Color.White.copy(alpha = 0.7f),
                                        shape = CircleShape,
                                    )
                                    .clickable(onClick = {
                                        onUpdateOptions(state.copy(selfColorArgb = argb))
                                    }),
                            )
                        }
                    }

                    if (showRelayInput || wssError != null) {
                        Column(
                            modifier = Modifier.fillMaxWidth(),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Text(
                                text = "SECURE WEBSOCKET RELAY (WSS://)",
                                fontSize = 9.sp,
                                fontWeight = FontWeight.Bold,
                                color = palette.textSecondary,
                            )
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(palette.surfaceMuted)
                                    .border(
                                        width = 1.dp,
                                        color = if (wssError != null) palette.danger else palette.border,
                                        shape = RoundedCornerShape(10.dp),
                                    )
                                    .padding(horizontal = 10.dp, vertical = 7.dp),
                            ) {
                                BasicTextField(
                                    value = serverUrl,
                                    onValueChange = { typed ->
                                        serverUrl = typed
                                        onUpdateConfig(serverUrl, activeCodeForShare, displayName)
                                    },
                                    singleLine = true,
                                    textStyle = TextStyle(color = palette.textPrimary, fontSize = 11.sp),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }
                        }
                    }
                }
            } else {
                // ACTIVE 2-PERSON SESSION VIEW (CONNECTING / CONNECTED / RECONNECTING)
                val dotColor by animateColorAsState(
                    targetValue = when (session.status) {
                        RoomSessionStatus.CONNECTED -> Color(0xFF10B981)
                        RoomSessionStatus.RECONNECTING -> Color(0xFFF59E0B)
                        else -> Color(0xFF38BDF8)
                    },
                    animationSpec = tween(durationMillis = 320, easing = FastOutSlowInEasing),
                    label = "sheet_status_dot_color",
                )

                // Active Code + QR / Copy / Share / Leave Strip
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(palette.surfaceMuted)
                        .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(7.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(9.dp)
                                .clip(CircleShape)
                                .background(dotColor),
                        )
                        Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                            Text(
                                text = RoomCodeRepository.formatRoomCodeDisplay(session.roomCode),
                                fontSize = 16.sp,
                                fontWeight = FontWeight.ExtraBold,
                                fontFamily = FontFamily.Monospace,
                                color = palette.textPrimary,
                            )
                            Text(
                                text = "${session.peerCount}/${session.maxPeers} artists · ${if (session.role == RoomRole.HOST) "Host" else "Guest"}",
                                fontSize = 9.5.sp,
                                color = palette.textSecondary,
                            )
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        StudioChip(
                            label = "QR",
                            selected = showActiveQr,
                            palette = palette,
                            onClick = { showActiveQr = !showActiveQr },
                            modifier = Modifier,
                        )
                        StudioChip(
                            label = if (copiedCode) "Copied" else "Copy",
                            selected = copiedCode,
                            palette = palette,
                            onClick = { copyRoomCodeToClipboard(session.roomCode) },
                            modifier = Modifier,
                        )
                        StudioChip(
                            label = "Share",
                            selected = false,
                            palette = palette,
                            onClick = { shareRoomCodeInvite(session.roomCode) },
                            modifier = Modifier,
                        )
                        StudioChip(
                            label = "Leave",
                            selected = false,
                            palette = palette,
                            onClick = onDisconnect,
                            modifier = Modifier,
                        )
                    }
                }

                // Expandable QR code for instant partner camera scan mid-session
                AnimatedVisibility(
                    visible = showActiveQr,
                    enter = fadeIn(tween(200)) + expandVertically(tween(220)),
                    exit = fadeOut(tween(150)) + shrinkVertically(tween(180)),
                ) {
                    RoomCodeQrCard(
                        roomCode = session.roomCode,
                        relayUrl = session.relayUrl,
                        palette = palette,
                        modifier = Modifier,
                    )
                }

                // Non-blocking Reconnecting Banner with queued StrokeBatch/TileDirty counter
                AnimatedVisibility(
                    visible = session.isReconnecting,
                    enter = fadeIn(tween(220)) + expandVertically(tween(220)),
                    exit = fadeOut(tween(180)) + shrinkVertically(tween(180)),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(Color(0x22F59E0B))
                            .border(1.dp, Color(0x88F59E0B), RoundedCornerShape(12.dp))
                            .padding(horizontal = 10.dp, vertical = 7.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(1.dp),
                        ) {
                            Text(
                                text = "Reconnecting (${session.reconnectAttempt}/${RoomCodeRepository.MAX_RECONNECT_ATTEMPTS}) · ${session.queuedFrameCount} queued",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                color = palette.textPrimary,
                            )
                            Text(
                                text = "Keep drawing — strokes & dirty tiles sync automatically",
                                fontSize = 9.5.sp,
                                color = palette.textSecondary,
                            )
                        }
                        StudioChip(
                            label = "Retry",
                            selected = true,
                            palette = palette,
                            onClick = onReconnect,
                            modifier = Modifier,
                        )
                    }
                }

                // Fixed 2-Seat Presence Strip (Self + Partner slot)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.accentSoft)
                            .padding(horizontal = 8.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(8.dp)
                                .clip(CircleShape)
                                .background(Color(state.selfColorArgb)),
                        )
                        Text(
                            text = "${displayName.ifBlank { "Artist" }.take(12)} (You)",
                            fontSize = 10.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.textPrimary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    val partner = state.participants.firstOrNull()
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.surfaceMuted)
                            .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                            .padding(horizontal = 8.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(8.dp)
                                .clip(CircleShape)
                                .background(if (partner != null) Color(partner.colorArgb) else palette.border),
                        )
                        Text(
                            text = if (partner != null) {
                                if (partner.drawing) "${partner.name.take(9)} · Drawing" else partner.name.take(12)
                            } else {
                                "Waiting (1/2)..."
                            },
                            fontSize = 10.5.sp,
                            color = if (partner != null) palette.textPrimary else palette.textSecondary,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }

                // Compact Live Session Controls Row
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    StudioChip(
                        label = "Ping",
                        selected = true,
                        palette = palette,
                        onClick = onSendPing,
                        modifier = Modifier,
                    )
                    StudioChip(
                        label = if (state.broadcastMyStrokes) "Send: LIVE" else "View-Only",
                        selected = state.broadcastMyStrokes,
                        palette = palette,
                        onClick = { onUpdateOptions(state.copy(broadcastMyStrokes = !state.broadcastMyStrokes)) },
                        modifier = Modifier,
                    )
                    StudioChip(
                        label = if (state.receiveRemoteStrokes) "Sync: ON" else "Paused",
                        selected = state.receiveRemoteStrokes,
                        palette = palette,
                        onClick = { onUpdateOptions(state.copy(receiveRemoteStrokes = !state.receiveRemoteStrokes)) },
                        modifier = Modifier,
                    )
                    StudioChip(
                        label = if (state.showRemoteCursors) "Cursors: ON" else "Cursors: OFF",
                        selected = state.showRemoteCursors,
                        palette = palette,
                        onClick = { onUpdateOptions(state.copy(showRemoteCursors = !state.showRemoteCursors)) },
                        modifier = Modifier,
                    )
                    StudioChip(
                        label = if (state.roomLocked) "Locked" else "Open",
                        selected = state.roomLocked,
                        palette = palette,
                        onClick = { onUpdateOptions(state.copy(roomLocked = !state.roomLocked)) },
                        modifier = Modifier,
                    )
                }

                // Quick Reaction Chips
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    ROOM_QUICK_CHATS.forEach { preset ->
                        StudioChip(
                            label = preset,
                            selected = false,
                            palette = palette,
                            onClick = { if (session.isConnected) onSendChat(preset) },
                            modifier = Modifier,
                        )
                    }
                    if (state.messages.isNotEmpty()) {
                        StudioChip(
                            label = "Clear",
                            selected = false,
                            palette = palette,
                            onClick = onClearChat,
                            modifier = Modifier,
                        )
                    }
                }

                // Compact Chat Feed
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(palette.surfaceMuted)
                        .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                        .padding(9.dp)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    if (state.messages.isEmpty()) {
                        Text(
                            text = "Share your 6-char code or QR to draw together live.",
                            fontSize = 11.sp,
                            color = palette.textSecondary,
                        )
                    }
                    state.messages.forEach { msg ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = if (msg.isSelf) Arrangement.End else Arrangement.Start,
                        ) {
                            Column(
                                modifier = Modifier
                                    .widthIn(max = 260.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(if (msg.isSelf) palette.accent else palette.panelStrong)
                                    .padding(horizontal = 8.dp, vertical = 5.dp),
                            ) {
                                Text(
                                    text = msg.sender,
                                    fontSize = 9.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = if (msg.isSelf) Color.White.copy(alpha = 0.85f) else Color(msg.colorArgb),
                                )
                                Text(
                                    text = msg.text,
                                    fontSize = 11.5.sp,
                                    color = if (msg.isSelf) Color.White else palette.textPrimary,
                                )
                            }
                        }
                    }
                }

                // Chat Input Row
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.surfaceMuted)
                            .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                    ) {
                        if (chatDraft.isEmpty()) {
                            Text(
                                text = "Send message...",
                                fontSize = 11.sp,
                                color = palette.textSecondary,
                            )
                        }
                        BasicTextField(
                            value = chatDraft,
                            onValueChange = { chatDraft = it },
                            singleLine = true,
                            textStyle = TextStyle(color = palette.textPrimary, fontSize = 12.sp),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    StudioChip(
                        label = "Send",
                        selected = session.isConnected,
                        palette = palette,
                        onClick = {
                            if (chatDraft.isNotBlank() && session.isConnected) {
                                onSendChat(chatDraft)
                                chatDraft = ""
                            }
                        },
                        modifier = Modifier,
                    )
                }
            }
        }
    }
}

/**
 * Non-blocking compact floating status pill shown over the canvas during
 * CONNECTING, CONNECTED, and RECONNECTING states without intercepting S Pen input elsewhere.
 * Features smooth pulsing halo & border transition animations across network state changes.
 */
@Composable
fun DrawTogetherStatusPill(
    state: CollabRoomState,
    palette: StudioPalette,
    onOpenSheet: () -> Unit,
    onToggleBroadcast: () -> Unit,
    onPingCanvas: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val session = state.session
    if (!session.isActive) return

    val isPulsingState = session.status == RoomSessionStatus.RECONNECTING ||
        session.status == RoomSessionStatus.CONNECTING

    val targetStatusColor = when (session.status) {
        RoomSessionStatus.CONNECTED -> Color(0xFF10B981)
        RoomSessionStatus.RECONNECTING -> Color(0xFFF59E0B)
        else -> Color(0xFF38BDF8)
    }
    val statusColor by animateColorAsState(
        targetValue = targetStatusColor,
        animationSpec = tween(durationMillis = 360, easing = FastOutSlowInEasing),
        label = "collab_pill_status_color",
    )

    val pulseWeight by animateFloatAsState(
        targetValue = if (isPulsingState) 1f else 0f,
        animationSpec = tween(durationMillis = 420, easing = FastOutSlowInEasing),
        label = "collab_pill_pulse_weight",
    )

    val infiniteTransition = rememberInfiniteTransition(label = "collab_pill_pulse_transition")
    val sonarProgress by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1250, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "collab_pill_sonar_progress",
    )
    val breatheAlpha by infiniteTransition.animateFloat(
        initialValue = 0.30f,
        targetValue = 0.92f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 920, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "collab_pill_breathe_alpha",
    )

    val baseBorderColor by animateColorAsState(
        targetValue = when (session.status) {
            RoomSessionStatus.RECONNECTING -> Color(0xFFF59E0B)
            RoomSessionStatus.CONNECTING -> Color(0xFF38BDF8)
            else -> palette.border
        },
        animationSpec = tween(durationMillis = 360, easing = FastOutSlowInEasing),
        label = "collab_pill_border_color",
    )
    val animatedBorderColor = if (pulseWeight > 0.01f) {
        baseBorderColor.copy(alpha = (0.35f + 0.60f * breatheAlpha * pulseWeight).coerceIn(0.25f, 0.95f))
    } else {
        baseBorderColor
    }

    val surfaceTint by animateColorAsState(
        targetValue = when (session.status) {
            RoomSessionStatus.RECONNECTING -> Color(0x1CF59E0B)
            RoomSessionStatus.CONNECTING -> Color(0x1438BDF8)
            else -> Color(0x00000000)
        },
        animationSpec = tween(durationMillis = 360, easing = FastOutSlowInEasing),
        label = "collab_pill_surface_tint",
    )

    val statusText = when (session.status) {
        RoomSessionStatus.CONNECTED ->
            "${RoomCodeRepository.formatRoomCodeDisplay(session.roomCode)} (${session.peerCount}/${session.maxPeers})"
        RoomSessionStatus.RECONNECTING ->
            if (session.queuedFrameCount > 0) {
                "Reconnecting · ${session.queuedFrameCount} queued"
            } else {
                "Reconnecting (${session.reconnectAttempt})"
            }
        else ->
            "Connecting ${session.roomCode}..."
    }

    Row(
        modifier = modifier
            .animateContentSize(
                animationSpec = spring(
                    dampingRatio = Spring.DampingRatioNoBouncy,
                    stiffness = Spring.StiffnessMediumLow,
                ),
            )
            .shadow(10.dp, RoundedCornerShape(18.dp))
            .clip(RoundedCornerShape(18.dp))
            .background(palette.panelStrong.copy(alpha = 0.94f))
            .background(surfaceTint.copy(alpha = surfaceTint.alpha * (0.55f + 0.45f * breatheAlpha)))
            .border(
                width = if (isPulsingState) 1.3.dp else 1.dp,
                color = animatedBorderColor,
                shape = RoundedCornerShape(18.dp),
            )
            .padding(horizontal = 8.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Row(
            modifier = Modifier
                .clip(RoundedCornerShape(12.dp))
                .clickable(onClick = onOpenSheet)
                .padding(horizontal = 5.dp, vertical = 3.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            // Animated sonar pulse halo + status core dot
            Box(
                modifier = Modifier.size(16.dp),
                contentAlignment = Alignment.Center,
            ) {
                if (pulseWeight > 0.01f) {
                    val haloScale = 1f + sonarProgress * 1.25f
                    val haloAlpha = (1f - sonarProgress) * 0.65f * pulseWeight
                    Box(
                        modifier = Modifier
                            .size(8.dp)
                            .graphicsLayer {
                                scaleX = haloScale
                                scaleY = haloScale
                                alpha = haloAlpha
                            }
                            .clip(CircleShape)
                            .background(statusColor),
                    )
                }
                Box(
                    modifier = Modifier
                        .size(8.dp)
                        .graphicsLayer {
                            val coreScale = 1f + 0.14f * (breatheAlpha - 0.5f) * pulseWeight
                            scaleX = coreScale
                            scaleY = coreScale
                        }
                        .clip(CircleShape)
                        .background(statusColor),
                )
            }

            AnimatedContent(
                targetState = statusText,
                transitionSpec = {
                    (fadeIn(tween(220)) + slideInVertically(tween(220)) { it / 3 })
                        .togetherWith(fadeOut(tween(160)) + slideOutVertically(tween(160)) { -it / 3 })
                },
                label = "collab_pill_status_text",
            ) { animatedLabel ->
                Text(
                    text = animatedLabel,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.textPrimary,
                )
            }

            if (state.unreadCount > 0) {
                Box(
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(palette.accent)
                        .padding(horizontal = 5.dp, vertical = 1.dp),
                ) {
                    Text(
                        text = if (state.unreadCount > 9) "9+" else "${state.unreadCount}",
                        fontSize = 9.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color.White,
                    )
                }
            }
        }

        AnimatedVisibility(
            visible = session.isConnected,
            enter = fadeIn(tween(220)),
            exit = fadeOut(tween(160)),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                StudioChip(
                    label = if (state.broadcastMyStrokes) "Live" else "View",
                    selected = state.broadcastMyStrokes,
                    palette = palette,
                    onClick = onToggleBroadcast,
                    modifier = Modifier,
                )
                StudioChip(
                    label = "Ping",
                    selected = false,
                    palette = palette,
                    onClick = onPingCanvas,
                    modifier = Modifier,
                )
            }
        }
    }
}
