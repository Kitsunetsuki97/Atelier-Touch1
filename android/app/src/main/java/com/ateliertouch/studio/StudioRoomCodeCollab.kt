package com.ateliertouch.studio

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.net.URLDecoder
import java.net.URLEncoder
import java.security.SecureRandom
import java.util.Locale
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.min

/**
 * 2-Person Join-Code Collaboration Engine for Atelier Touch (Pure Native Kotlin + OkHttp WebSocket).
 * Keeps S Pen stroke loop completely non-blocking and preserves libatelier_native.so
 * 256x256 dirty-tile and 16 KB ELF alignment invariants.
 */

enum class RoomSessionStatus {
    IDLE,
    CONNECTING,
    CONNECTED,
    RECONNECTING,
    FULL,
    ERROR,
}

enum class RoomRole {
    NONE,
    HOST,
    GUEST,
}

data class RoomCodeSession(
    val roomCode: String = "",
    val relayUrl: String = RoomCodeRepository.DEFAULT_RELAY_URL,
    val role: RoomRole = RoomRole.NONE,
    val status: RoomSessionStatus = RoomSessionStatus.IDLE,
    val selfPeerId: String = "",
    val peerCount: Int = 0,
    val maxPeers: Int = RoomCodeRepository.MAX_PEERS,
    val reconnectAttempt: Int = 0,
    val queuedFrameCount: Int = 0,
    val lastError: String? = null,
    val statusNote: String = "Host a 6-character code or enter your partner's code",
) {
    val isConnected: Boolean
        get() = status == RoomSessionStatus.CONNECTED

    val isReconnecting: Boolean
        get() = status == RoomSessionStatus.RECONNECTING

    val isActive: Boolean
        get() = status == RoomSessionStatus.CONNECTING ||
            status == RoomSessionStatus.CONNECTED ||
            status == RoomSessionStatus.RECONNECTING
}

sealed class CollabFrame {
    data class Join(
        val roomCode: String,
        val peerId: String,
        val displayName: String,
        val colorArgb: Int,
        val role: RoomRole,
        val maxPeers: Int = RoomCodeRepository.MAX_PEERS,
        val canvasWidth: Int = 1600,
        val canvasHeight: Int = 1200,
    ) : CollabFrame()

    data class Leave(
        val roomCode: String,
        val peerId: String,
    ) : CollabFrame()

    data class PeerPresence(
        val peerId: String,
        val displayName: String,
        val colorArgb: Int,
        val cursorX: Float = -1f,
        val cursorY: Float = -1f,
        val drawing: Boolean = false,
        val active: Boolean = true,
    ) : CollabFrame()

    /**
     * Packed stroke batch: [points] holds [pointCount] triplets of (x, y, pressure)
     * so the hot S Pen touch loop never allocates per-point objects.
     */
    data class StrokeBatch(
        val batchId: String,
        val layerId: Int,
        val brushId: String,
        val colorArgb: Int,
        val size: Float,
        val opacity: Float,
        val hardness: Float,
        val points: FloatArray,
        val pointCount: Int,
        val createdAtMs: Long = System.currentTimeMillis(),
    ) : CollabFrame() {
        override fun equals(other: Any?): Boolean {
            if (this === other) return true
            if (other !is StrokeBatch) return false
            return batchId == other.batchId &&
                layerId == other.layerId &&
                brushId == other.brushId &&
                colorArgb == other.colorArgb &&
                size == other.size &&
                opacity == other.opacity &&
                hardness == other.hardness &&
                pointCount == other.pointCount &&
                points.contentEquals(other.points)
        }

        override fun hashCode(): Int {
            var result = batchId.hashCode()
            result = 31 * result + layerId
            result = 31 * result + pointCount
            result = 31 * result + points.contentHashCode()
            return result
        }
    }

    /**
     * Coalesced 256x256 dirty tile notification matching the C++ native tile grid.
     */
    data class TileDirty(
        val layerId: Int,
        val tileX: Int,
        val tileY: Int,
        val tileSize: Int = 256,
        val revision: Long = System.currentTimeMillis(),
    ) : CollabFrame()

    data class Chat(
        val sender: String,
        val text: String,
        val colorArgb: Int,
        val timestampMs: Long = System.currentTimeMillis(),
    ) : CollabFrame()

    data class Ping(
        val sender: String,
        val colorArgb: Int,
        val x: Float,
        val y: Float,
        val timestampMs: Long = System.currentTimeMillis(),
    ) : CollabFrame()

    data class RoomLock(
        val locked: Boolean,
    ) : CollabFrame()

    data class ProfileUpdate(
        val displayName: String,
        val colorArgb: Int,
    ) : CollabFrame()

    data class RoomJoinedAck(
        val roomCode: String,
        val selfPeerId: String,
        val locked: Boolean,
        val maxPeers: Int,
        val participants: List<CollabParticipant>,
    ) : CollabFrame()

    data class PeerLeft(
        val peerId: String,
    ) : CollabFrame()

    data class RoomError(
        val code: String,
        val message: String,
    ) : CollabFrame()
}

object CollabFrameCodec {
    private fun hexColor(argb: Int): String = String.format(Locale.US, "#%06X", argb and 0xFFFFFF)

    fun parseHexColor(hex: String, fallback: Int = 0xFFE85D3F.toInt()): Int {
        return try {
            val clean = hex.trim().removePrefix("#")
            if (clean.length == 6) (0xFF000000L or clean.toLong(16)).toInt() else fallback
        } catch (_: Throwable) {
            fallback
        }
    }

    fun encode(frame: CollabFrame): String {
        val obj = JSONObject()
        when (frame) {
            is CollabFrame.Join -> {
                obj.put("type", "room:join")
                obj.put("roomCode", frame.roomCode)
                obj.put("roomId", frame.roomCode)
                obj.put("clientId", frame.peerId)
                obj.put("name", frame.displayName.ifBlank { "Artist" })
                obj.put("color", hexColor(frame.colorArgb))
                obj.put("role", frame.role.name.lowercase(Locale.US))
                obj.put("maxPeers", frame.maxPeers)
                obj.put("canvasWidth", frame.canvasWidth)
                obj.put("canvasHeight", frame.canvasHeight)
            }
            is CollabFrame.Leave -> {
                obj.put("type", "room:leave")
                obj.put("roomCode", frame.roomCode)
                obj.put("clientId", frame.peerId)
            }
            is CollabFrame.PeerPresence -> {
                obj.put("type", "cursor:move")
                obj.put("x", frame.cursorX.toDouble())
                obj.put("y", frame.cursorY.toDouble())
                obj.put("drawing", frame.drawing)
            }
            is CollabFrame.StrokeBatch -> {
                obj.put("type", "stroke_batch")
                obj.put("batchId", frame.batchId)
                obj.put("layerId", frame.layerId)
                obj.put("brushId", frame.brushId)
                obj.put("color", hexColor(frame.colorArgb))
                obj.put("size", frame.size.toDouble())
                obj.put("opacity", frame.opacity.toDouble())
                obj.put("hardness", frame.hardness.toDouble())
                obj.put("ts", frame.createdAtMs)
                val pts = JSONArray()
                val n = min(frame.pointCount, frame.points.size / 3)
                for (i in 0 until n) {
                    val base = i * 3
                    pts.put(
                        JSONObject().apply {
                            put("x", frame.points[base].toDouble())
                            put("y", frame.points[base + 1].toDouble())
                            put("p", frame.points[base + 2].toDouble())
                        },
                    )
                }
                obj.put("points", pts)
            }
            is CollabFrame.TileDirty -> {
                obj.put("type", "tile_dirty")
                obj.put("layerId", frame.layerId)
                obj.put("tileX", frame.tileX)
                obj.put("tileY", frame.tileY)
                obj.put("tileSize", frame.tileSize)
                obj.put("rev", frame.revision)
            }
            is CollabFrame.Chat -> {
                obj.put("type", "chat:send")
                obj.put("sender", frame.sender)
                obj.put("color", hexColor(frame.colorArgb))
                obj.put("text", frame.text.trim())
            }
            is CollabFrame.Ping -> {
                obj.put("type", "cursor:ping")
                obj.put("sender", frame.sender)
                obj.put("color", hexColor(frame.colorArgb))
                obj.put("x", frame.x.toDouble())
                obj.put("y", frame.y.toDouble())
            }
            is CollabFrame.RoomLock -> {
                obj.put("type", "room:lock")
                obj.put("locked", frame.locked)
            }
            is CollabFrame.ProfileUpdate -> {
                obj.put("type", "profile:update")
                obj.put("name", frame.displayName.ifBlank { "Artist" })
                obj.put("color", hexColor(frame.colorArgb))
            }
            is CollabFrame.RoomJoinedAck,
            is CollabFrame.PeerLeft,
            is CollabFrame.RoomError,
            -> {
                obj.put("type", "noop")
            }
        }
        return obj.toString()
    }

    fun decode(raw: String, selfPeerId: String): List<CollabFrame> {
        val out = ArrayList<CollabFrame>(2)
        try {
            val obj = JSONObject(raw)
            when (obj.optString("type")) {
                "room:joined" -> {
                    val participants = parseParticipants(obj.optJSONArray("participants"), selfPeerId)
                    out.add(
                        CollabFrame.RoomJoinedAck(
                            roomCode = RoomCodeRepository.normalizeRoomCode(obj.optString("roomCode", "")),
                            selfPeerId = obj.optString("selfId", selfPeerId),
                            locked = obj.optBoolean("roomLocked", false),
                            maxPeers = obj.optInt("maxParticipants", RoomCodeRepository.MAX_PEERS)
                                .coerceIn(1, RoomCodeRepository.MAX_PEERS),
                            participants = participants,
                        ),
                    )
                }
                "room:presence" -> {
                    val participants = parseParticipants(obj.optJSONArray("participants"), selfPeerId)
                    out.add(
                        CollabFrame.RoomJoinedAck(
                            roomCode = "",
                            selfPeerId = selfPeerId,
                            locked = false,
                            maxPeers = RoomCodeRepository.MAX_PEERS,
                            participants = participants,
                        ),
                    )
                }
                "room:error" -> {
                    out.add(
                        CollabFrame.RoomError(
                            code = obj.optString("code", "ROOM_ERROR"),
                            message = obj.optString("message", "Could not join room"),
                        ),
                    )
                }
                "room:settings", "room_lock", "room:lock" -> {
                    out.add(CollabFrame.RoomLock(obj.optBoolean("roomLocked", obj.optBoolean("locked", false))))
                }
                "cursor", "cursor:update" -> {
                    val peerId = obj.optString("clientId", obj.optString("peerId", obj.optString("sender", "partner")))
                    if (peerId != selfPeerId) {
                        out.add(
                            CollabFrame.PeerPresence(
                                peerId = peerId,
                                displayName = obj.optString("name", "Partner"),
                                colorArgb = parseHexColor(obj.optString("color", "#2563EB")),
                                cursorX = obj.optDouble("x", -1.0).toFloat(),
                                cursorY = obj.optDouble("y", -1.0).toFloat(),
                                drawing = obj.optBoolean("drawing", false),
                                active = true,
                            ),
                        )
                    }
                }
                "stroke_batch", "stroke:live" -> {
                    val senderId = obj.optString("clientId", "")
                    if (senderId.isNotEmpty() && senderId == selfPeerId) return out
                    val arr = obj.optJSONArray("points")
                    if (arr != null && arr.length() > 0) {
                        val n = min(arr.length(), 128)
                        val pts = FloatArray(n * 3)
                        var valid = 0
                        for (i in 0 until n) {
                            val pt = arr.optJSONObject(i) ?: continue
                            val x = pt.optDouble("x", Double.NaN)
                            val y = pt.optDouble("y", Double.NaN)
                            if (x.isNaN() || y.isNaN()) continue
                            val p = pt.optDouble("p", pt.optDouble("pressure", 0.7))
                            val base = valid * 3
                            pts[base] = x.toFloat()
                            pts[base + 1] = y.toFloat()
                            pts[base + 2] = p.toFloat().coerceIn(0.05f, 1.0f)
                            valid++
                        }
                        if (valid > 0) {
                            out.add(
                                CollabFrame.StrokeBatch(
                                    batchId = obj.optString("batchId", obj.optString("strokeId", "remote")),
                                    layerId = obj.optInt("layerId", -1),
                                    brushId = obj.optString("brushId", obj.optString("tool", "pen")),
                                    colorArgb = parseHexColor(obj.optString("color", "#141418"), 0xFF141418.toInt()),
                                    size = obj.optDouble("size", 14.0).toFloat().coerceIn(1f, 300f),
                                    opacity = obj.optDouble("opacity", 0.9).toFloat().coerceIn(0.02f, 1f),
                                    hardness = obj.optDouble("hardness", 0.8).toFloat().coerceIn(0.05f, 1f),
                                    points = pts,
                                    pointCount = valid,
                                    createdAtMs = obj.optLong("ts", System.currentTimeMillis()),
                                ),
                            )
                        }
                    }
                }
                "stroke_live" -> {
                    val x0 = obj.optDouble("x0", Double.NaN)
                    val y0 = obj.optDouble("y0", Double.NaN)
                    val x1 = obj.optDouble("x1", x0)
                    val y1 = obj.optDouble("y1", y0)
                    if (!x0.isNaN() && !y0.isNaN()) {
                        out.add(
                            CollabFrame.StrokeBatch(
                                batchId = "legacy_${System.currentTimeMillis()}",
                                layerId = -1,
                                brushId = "pen",
                                colorArgb = parseHexColor(obj.optString("color", "#141418"), 0xFF141418.toInt()),
                                size = obj.optDouble("size", 14.0).toFloat().coerceIn(1f, 300f),
                                opacity = obj.optDouble("opacity", 0.9).toFloat().coerceIn(0.02f, 1f),
                                hardness = 0.8f,
                                points = floatArrayOf(x0.toFloat(), y0.toFloat(), 0.8f, x1.toFloat(), y1.toFloat(), 0.8f),
                                pointCount = 2,
                            ),
                        )
                    }
                }
                "tile_dirty" -> {
                    val senderId = obj.optString("clientId", "")
                    if (senderId.isNotEmpty() && senderId == selfPeerId) return out
                    out.add(
                        CollabFrame.TileDirty(
                            layerId = obj.optInt("layerId", -1),
                            tileX = obj.optInt("tileX", 0),
                            tileY = obj.optInt("tileY", 0),
                            tileSize = obj.optInt("tileSize", 256).coerceIn(64, 1024),
                            revision = obj.optLong("rev", System.currentTimeMillis()),
                        ),
                    )
                }
                "chat:message" -> {
                    val msgObj = obj.optJSONObject("message") ?: obj
                    val senderId = msgObj.optString("senderId", "")
                    if (senderId.isNotEmpty() && senderId == selfPeerId) return out
                    val text = msgObj.optString("text", "")
                    if (text.isNotBlank()) {
                        out.add(
                            CollabFrame.Chat(
                                sender = msgObj.optString("senderName", msgObj.optString("sender", "Partner")),
                                text = text,
                                colorArgb = parseHexColor(msgObj.optString("senderColor", msgObj.optString("color", "#2563EB"))),
                                timestampMs = msgObj.optLong("createdAt", System.currentTimeMillis()),
                            ),
                        )
                    }
                }
                "chat" -> {
                    val text = obj.optString("text", "")
                    if (text.isNotBlank()) {
                        out.add(
                            CollabFrame.Chat(
                                sender = obj.optString("sender", "Partner"),
                                text = text,
                                colorArgb = parseHexColor(obj.optString("color", "#2563EB")),
                                timestampMs = System.currentTimeMillis(),
                            ),
                        )
                    }
                }
                "cursor:ping", "ping" -> {
                    val senderId = obj.optString("clientId", "")
                    if (senderId.isNotEmpty() && senderId == selfPeerId) return out
                    out.add(
                        CollabFrame.Ping(
                            sender = obj.optString("name", obj.optString("sender", "Partner")),
                            colorArgb = parseHexColor(obj.optString("color", "#E85D3F")),
                            x = obj.optDouble("x", 0.5).toFloat(),
                            y = obj.optDouble("y", 0.5).toFloat(),
                            timestampMs = obj.optLong("ts", System.currentTimeMillis()),
                        ),
                    )
                }
                "peer_left", "leave" -> {
                    val peerId = obj.optString("peerId", obj.optString("clientId", ""))
                    if (peerId.isNotBlank() && peerId != selfPeerId) {
                        out.add(CollabFrame.PeerLeft(peerId))
                    }
                }
                "peer_joined", "join", "profile" -> {
                    val peerId = obj.optString("peerId", obj.optString("clientId", obj.optString("name", "partner")))
                    if (peerId != selfPeerId) {
                        out.add(
                            CollabFrame.PeerPresence(
                                peerId = peerId,
                                displayName = obj.optString("name", "Partner"),
                                colorArgb = parseHexColor(obj.optString("color", "#0EA5E9")),
                                active = true,
                            ),
                        )
                    }
                }
            }
        } catch (_: Throwable) {
        }
        return out
    }

    private fun parseParticipants(arr: JSONArray?, selfPeerId: String): List<CollabParticipant> {
        if (arr == null) return emptyList()
        val list = ArrayList<CollabParticipant>(RoomCodeRepository.MAX_PEERS)
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            val cid = item.optString("clientId", item.optString("peerId", ""))
            if (cid.isBlank() || cid == selfPeerId) continue
            val cursor = item.optJSONObject("cursor")
            list.add(
                CollabParticipant(
                    peerId = cid,
                    name = item.optString("name", "Partner"),
                    colorArgb = parseHexColor(item.optString("color", "#2563EB")),
                    cursorX = cursor?.optDouble("x", -1.0)?.toFloat() ?: -1f,
                    cursorY = cursor?.optDouble("y", -1.0)?.toFloat() ?: -1f,
                    active = true,
                    drawing = cursor?.optBoolean("drawing", false) ?: false,
                ),
            )
            if (list.size >= RoomCodeRepository.MAX_PEERS - 1) break
        }
        return list
    }
}

/**
 * Bounded, non-blocking FIFO queue for outgoing StrokeBatch and TileDirty frames during RECONNECTING.
 * Coalesces duplicate 256x256 TileDirty coordinates per layer so continuous S Pen drawing never bloats memory.
 */
class OutboundFrameQueue(
    private val maxCapacity: Int = RoomCodeRepository.MAX_OUTBOUND_QUEUE,
) {
    private val queue = ArrayDeque<CollabFrame>(64)
    private val dirtyTileKeys = HashMap<Long, Int>(64)

    val size: Int get() = queue.size
    val isEmpty: Boolean get() = queue.isEmpty()

    private fun tileKey(frame: CollabFrame.TileDirty): Long {
        return ((frame.layerId.toLong() and 0xFFFFL) shl 32) or
            ((frame.tileX.toLong() and 0xFFFFL) shl 16) or
            (frame.tileY.toLong() and 0xFFFFL)
    }

    fun enqueue(frame: CollabFrame): Boolean {
        if (frame !is CollabFrame.StrokeBatch && frame !is CollabFrame.TileDirty) {
            return false
        }
        if (frame is CollabFrame.TileDirty) {
            val key = tileKey(frame)
            if (dirtyTileKeys.containsKey(key)) {
                return false
            }
            dirtyTileKeys[key] = 1
        }
        while (queue.size >= maxCapacity) {
            val dropped = queue.removeFirst()
            if (dropped is CollabFrame.TileDirty) {
                dirtyTileKeys.remove(tileKey(dropped))
            }
        }
        queue.addLast(frame)
        return true
    }

    fun drainTo(send: (CollabFrame) -> Boolean): Int {
        var flushed = 0
        while (queue.isNotEmpty()) {
            val next = queue.first()
            if (!send(next)) break
            queue.removeFirst()
            if (next is CollabFrame.TileDirty) {
                dirtyTileKeys.remove(tileKey(next))
            }
            flushed++
        }
        return flushed
    }

    fun clear() {
        queue.clear()
        dirtyTileKeys.clear()
    }
}

/**
 * OkHttp WebSocket Repository for 2-person Draw Together rooms.
 * - Strict `wss://` relay validation
 * - 6-character code normalization & generation
 * - 2-peer cap enforcement
 * - Exponential backoff reconnect (1s -> 30s capped)
 * - Non-blocking FIFO queue for outgoing StrokeBatch & TileDirty frames during RECONNECTING
 */
class RoomCodeRepository(
    private val onSessionChanged: (RoomCodeSession) -> Unit,
    private val onParticipantsChanged: (List<CollabParticipant>) -> Unit,
    private val onStrokeBatchReceived: (CollabFrame.StrokeBatch) -> Unit,
    private val onTileDirtyReceived: (CollabFrame.TileDirty) -> Unit,
    private val onChatReceived: (CollabChatMessage) -> Unit,
    private val onPingReceived: (CollabPingPulse) -> Unit,
    private val onRoomLockChanged: (Boolean) -> Unit,
) {
    companion object {
        const val ROOM_CODE_LENGTH = 6
        const val MAX_PEERS = 2
        const val MAX_RECONNECT_ATTEMPTS = 8
        const val BASE_BACKOFF_MS = 1_000L
        const val MAX_BACKOFF_MS = 30_000L
        const val MAX_OUTBOUND_QUEUE = 512
        const val MAX_WS_BUFFER_BYTES = 512L * 1024L
        const val DEFAULT_RELAY_URL = "wss://ateliertouch-collab.onrender.com/ws"
        const val JOIN_URI_SCHEME = "ateliertouch"
        const val JOIN_URI_HOST = "join"
        private const val MAX_QR_URI_BYTES = 106

        private const val CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        private val rng = SecureRandom()

        fun normalizeRoomCode(raw: String): String {
            val sb = StringBuilder(ROOM_CODE_LENGTH)
            for (ch in raw.uppercase(Locale.US)) {
                if ((ch in 'A'..'Z') || (ch in '0'..'9')) {
                    sb.append(ch)
                    if (sb.length == ROOM_CODE_LENGTH) break
                }
            }
            return sb.toString()
        }

        fun formatRoomCodeDisplay(raw: String): String {
            val norm = normalizeRoomCode(raw)
            return if (norm.length <= 3) norm else "${norm.substring(0, 3)} · ${norm.substring(3)}"
        }

        fun isValidRoomCode(raw: String): Boolean = normalizeRoomCode(raw).length == ROOM_CODE_LENGTH

        fun generateHostCode(): String {
            val sb = StringBuilder(ROOM_CODE_LENGTH)
            repeat(ROOM_CODE_LENGTH) {
                sb.append(CODE_ALPHABET[rng.nextInt(CODE_ALPHABET.length)])
            }
            return sb.toString()
        }

        /**
         * Builds a compact camera-scannable join URI (`ateliertouch://join?code=XXXXXX`),
         * optionally embedding a custom validated `wss://` relay when it fits inside QR Version 5.
         */
        fun buildJoinUri(roomCode: String, relayUrl: String = DEFAULT_RELAY_URL): String {
            val norm = normalizeRoomCode(roomCode)
            if (norm.length != ROOM_CODE_LENGTH) return ""
            val base = "$JOIN_URI_SCHEME://$JOIN_URI_HOST?code=$norm"
            val trimmedRelay = relayUrl.trim()
            if (trimmedRelay.isNotEmpty() &&
                !trimmedRelay.equals(DEFAULT_RELAY_URL, ignoreCase = true) &&
                validateWssUrl(trimmedRelay) == null
            ) {
                val encodedRelay = try {
                    URLEncoder.encode(trimmedRelay, "UTF-8")
                } catch (_: Throwable) {
                    ""
                }
                if (encodedRelay.isNotEmpty()) {
                    val full = "$base&relay=$encodedRelay"
                    if (full.toByteArray(Charsets.UTF_8).size <= MAX_QR_URI_BYTES) {
                        return full
                    }
                }
            }
            return base
        }

        /**
         * Parses either a raw 6-character code or an `ateliertouch://join?code=...&relay=...` URI.
         * Returns `(normalizedCode, validatedWssRelayOrNull)`.
         */
        fun parseJoinPayload(raw: String): Pair<String, String?> {
            val trimmed = raw.trim()
            if (trimmed.isEmpty()) return "" to null
            if (trimmed.contains("://") || trimmed.contains("code=", ignoreCase = true)) {
                try {
                    val uri = URI(trimmed)
                    val query = uri.rawQuery.orEmpty()
                    if (query.isNotEmpty()) {
                        var parsedCode = ""
                        var parsedRelay: String? = null
                        for (pair in query.split('&')) {
                            val idx = pair.indexOf('=')
                            if (idx <= 0) continue
                            val key = pair.substring(0, idx).lowercase(Locale.US)
                            val value = URLDecoder.decode(pair.substring(idx + 1), "UTF-8")
                            when (key) {
                                "code" -> parsedCode = normalizeRoomCode(value)
                                "relay" -> if (validateWssUrl(value) == null) parsedRelay = value.trim()
                            }
                        }
                        if (parsedCode.isNotEmpty()) {
                            return parsedCode to parsedRelay
                        }
                    }
                } catch (_: Throwable) {
                    // Fallback to regex-free token extraction below
                }
                val codeIdx = trimmed.indexOf("code=", ignoreCase = true)
                if (codeIdx >= 0) {
                    val tail = trimmed.substring(codeIdx + 5).takeWhile { it != '&' && !it.isWhitespace() }
                    val norm = normalizeRoomCode(tail)
                    if (norm.isNotEmpty()) return norm to null
                }
            }
            return normalizeRoomCode(trimmed) to null
        }

        /**
         * Validates that [rawUrl] is a strict `wss://` endpoint with a valid host and no embedded credentials.
         * Returns `null` when valid, or an actionable error message when invalid.
         */
        fun validateWssUrl(rawUrl: String): String? {
            val trimmed = rawUrl.trim()
            if (trimmed.isEmpty()) return "Relay URL is required (must start with wss://)"
            if (trimmed.any { it.isWhitespace() || it.code < 0x20 }) {
                return "Relay URL cannot contain whitespace or control characters"
            }
            val uri = try {
                URI(trimmed)
            } catch (_: Throwable) {
                return "Invalid WebSocket URL syntax"
            }
            if (!"wss".equals(uri.scheme, ignoreCase = true)) {
                return "Secure wss:// relay URL is required"
            }
            val host = uri.host
            if (host.isNullOrBlank()) {
                return "Relay URL is missing a valid host name"
            }
            if (!uri.userInfo.isNullOrEmpty()) {
                return "Embedded credentials in relay URL are not allowed"
            }
            if (uri.port != -1 && (uri.port !in 1..65535)) {
                return "Relay URL has an invalid port"
            }
            return null
        }

        fun computeBackoffDelayMs(attempt: Int): Long {
            val expShift = (attempt - 1).coerceIn(0, 6)
            val base = min(BASE_BACKOFF_MS shl expShift, MAX_BACKOFF_MS)
            val jitterRange = (base / 5L).coerceAtLeast(100L)
            val jitter = (rng.nextInt((jitterRange * 2L).toInt().coerceAtLeast(1)) - jitterRange)
            return (base + jitter).coerceIn(500L, MAX_BACKOFF_MS)
        }
    }

    private val client: OkHttpClient = OkHttpClient.Builder()
        .pingInterval(20, TimeUnit.SECONDS)
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .writeTimeout(12, TimeUnit.SECONDS)
        .retryOnConnectionFailure(false)
        .build()

    private val scheduler = Executors.newSingleThreadScheduledExecutor { r ->
        Thread(r, "AtelierRoomRepo").apply { isDaemon = true }
    }

    private val lock = Any()
    private val outboundQueue = OutboundFrameQueue(MAX_OUTBOUND_QUEUE)
    private val remotePeers = LinkedHashMap<String, CollabParticipant>(MAX_PEERS)
    private val lastQueueNotifyMs = AtomicLong(0L)
    private val _sessionFlow = MutableStateFlow(RoomCodeSession())

    @Volatile private var session: RoomCodeSession = RoomCodeSession()
    @Volatile private var activeSocket: WebSocket? = null
    @Volatile private var intentionalClose = false
    @Volatile private var disposed = false

    private var reconnectFuture: ScheduledFuture<*>? = null
    private var activeDisplayName: String = "Artist"
    private var activeColorArgb: Int = 0xFFE85D3F.toInt()
    private var activeCanvasW: Int = 1600
    private var activeCanvasH: Int = 1200

    val sessionFlow: StateFlow<RoomCodeSession> = _sessionFlow.asStateFlow()
    val currentSession: RoomCodeSession get() = session
    val isConnected: Boolean get() = session.status == RoomSessionStatus.CONNECTED && activeSocket != null
    val isSessionActive: Boolean get() = session.isActive

    fun hostRoom(
        relayUrl: String,
        requestedCode: String,
        displayName: String,
        colorArgb: Int,
        canvasWidth: Int = 1600,
        canvasHeight: Int = 1200,
    ): String {
        val code = normalizeRoomCode(requestedCode).let { if (it.length == ROOM_CODE_LENGTH) it else generateHostCode() }
        startSession(
            relayUrl = relayUrl,
            roomCode = code,
            role = RoomRole.HOST,
            displayName = displayName,
            colorArgb = colorArgb,
            canvasWidth = canvasWidth,
            canvasHeight = canvasHeight,
        )
        return code
    }

    fun joinRoom(
        relayUrl: String,
        rawCode: String,
        displayName: String,
        colorArgb: Int,
        canvasWidth: Int = 1600,
        canvasHeight: Int = 1200,
    ) {
        val code = normalizeRoomCode(rawCode)
        if (code.length != ROOM_CODE_LENGTH) {
            emitSession(
                session.copy(
                    roomCode = code,
                    status = RoomSessionStatus.ERROR,
                    lastError = "Enter a 6-character join code",
                    statusNote = "Join code must be 6 letters or numbers",
                ),
            )
            return
        }
        startSession(
            relayUrl = relayUrl,
            roomCode = code,
            role = RoomRole.GUEST,
            displayName = displayName,
            colorArgb = colorArgb,
            canvasWidth = canvasWidth,
            canvasHeight = canvasHeight,
        )
    }

    private fun startSession(
        relayUrl: String,
        roomCode: String,
        role: RoomRole,
        displayName: String,
        colorArgb: Int,
        canvasWidth: Int,
        canvasHeight: Int,
    ) {
        if (disposed) return
        val urlErr = validateWssUrl(relayUrl)
        if (urlErr != null) {
            emitSession(
                session.copy(
                    roomCode = roomCode,
                    relayUrl = relayUrl.trim(),
                    role = role,
                    status = RoomSessionStatus.ERROR,
                    lastError = urlErr,
                    statusNote = urlErr,
                ),
            )
            return
        }
        val cleanUrl = relayUrl.trim()
        val peerId = "art_${UUID.randomUUID().toString().replace("-", "").take(12)}"

        scheduler.execute {
            synchronized(lock) {
                cancelReconnectLocked()
                closeSocketLocked(1000, "Switching room")
                outboundQueue.clear()
                remotePeers.clear()
                intentionalClose = false
                activeDisplayName = displayName.trim().ifBlank { "Artist" }.take(24)
                activeColorArgb = colorArgb
                activeCanvasW = canvasWidth.coerceIn(256, 4096)
                activeCanvasH = canvasHeight.coerceIn(256, 4096)

                val next = RoomCodeSession(
                    roomCode = roomCode,
                    relayUrl = cleanUrl,
                    role = role,
                    status = RoomSessionStatus.CONNECTING,
                    selfPeerId = peerId,
                    peerCount = 1,
                    maxPeers = MAX_PEERS,
                    reconnectAttempt = 0,
                    queuedFrameCount = 0,
                    lastError = null,
                    statusNote = if (role == RoomRole.HOST) {
                        "Opening room ${formatRoomCodeDisplay(roomCode)}..."
                    } else {
                        "Joining room ${formatRoomCodeDisplay(roomCode)}..."
                    },
                )
                emitSessionLocked(next)
                onParticipantsChanged(emptyList())
                openSocketLocked()
            }
        }
    }

    fun reconnectNow() {
        if (disposed) return
        scheduler.execute {
            synchronized(lock) {
                val cur = session
                if (cur.roomCode.length != ROOM_CODE_LENGTH) return@synchronized
                if (validateWssUrl(cur.relayUrl) != null) return@synchronized
                cancelReconnectLocked()
                closeSocketLocked(1000, "Manual reconnect")
                intentionalClose = false
                emitSessionLocked(
                    cur.copy(
                        status = RoomSessionStatus.CONNECTING,
                        reconnectAttempt = 0,
                        lastError = null,
                        statusNote = "Reconnecting to ${formatRoomCodeDisplay(cur.roomCode)}...",
                    ),
                )
                openSocketLocked()
            }
        }
    }

    fun leaveRoom(reason: String = "Left room") {
        if (disposed) return
        scheduler.execute {
            synchronized(lock) {
                intentionalClose = true
                cancelReconnectLocked()
                val cur = session
                val ws = activeSocket
                if (ws != null && cur.roomCode.isNotEmpty()) {
                    try {
                        ws.send(CollabFrameCodec.encode(CollabFrame.Leave(cur.roomCode, cur.selfPeerId)))
                    } catch (_: Throwable) {
                    }
                }
                closeSocketLocked(1000, reason)
                outboundQueue.clear()
                remotePeers.clear()
                emitSessionLocked(
                    cur.copy(
                        role = RoomRole.NONE,
                        status = RoomSessionStatus.IDLE,
                        peerCount = 0,
                        reconnectAttempt = 0,
                        queuedFrameCount = 0,
                        lastError = null,
                        statusNote = reason,
                    ),
                )
                onParticipantsChanged(emptyList())
            }
        }
    }

    /**
     * Non-blocking outbound frame dispatch.
     * During RECONNECTING (or CONNECTING), StrokeBatch and TileDirty frames are queued in memory
     * without ever blocking the caller thread (safe to call from the S Pen touch loop).
     */
    fun enqueueFrame(frame: CollabFrame) {
        if (disposed) return
        val curStatus = session.status
        val isQueueable = frame is CollabFrame.StrokeBatch || frame is CollabFrame.TileDirty
        if (curStatus == RoomSessionStatus.IDLE || curStatus == RoomSessionStatus.FULL || curStatus == RoomSessionStatus.ERROR) {
            return
        }
        if (curStatus != RoomSessionStatus.CONNECTED && !isQueueable) {
            return
        }
        try {
            scheduler.execute {
                synchronized(lock) {
                    val liveStatus = session.status
                    val ws = activeSocket
                    if (liveStatus == RoomSessionStatus.CONNECTED && ws != null) {
                        val backpressured = isQueueable && ws.queueSize() > MAX_WS_BUFFER_BYTES
                        val sent = if (backpressured) {
                            false
                        } else {
                            val payload = CollabFrameCodec.encode(frame)
                            try {
                                ws.send(payload)
                            } catch (_: Throwable) {
                                false
                            }
                        }
                        if (!sent && isQueueable) {
                            pushQueuedFrameLocked(frame)
                        }
                    } else if (isQueueable && (liveStatus == RoomSessionStatus.RECONNECTING || liveStatus == RoomSessionStatus.CONNECTING)) {
                        pushQueuedFrameLocked(frame)
                    }
                }
            }
        } catch (_: Throwable) {
        }
    }

    fun sendCursor(x: Float, y: Float, drawing: Boolean) {
        if (!isConnected) return
        enqueueFrame(
            CollabFrame.PeerPresence(
                peerId = session.selfPeerId,
                displayName = activeDisplayName,
                colorArgb = activeColorArgb,
                cursorX = x,
                cursorY = y,
                drawing = drawing,
                active = true,
            ),
        )
    }

    fun sendChat(sender: String, text: String, colorArgb: Int) {
        if (!isConnected || text.isBlank()) return
        enqueueFrame(CollabFrame.Chat(sender = sender, text = text.trim(), colorArgb = colorArgb))
    }

    fun sendPing(sender: String, colorArgb: Int, x: Float, y: Float) {
        if (!isConnected) return
        enqueueFrame(CollabFrame.Ping(sender = sender, colorArgb = colorArgb, x = x, y = y))
    }

    fun sendProfileUpdate(displayName: String, colorArgb: Int) {
        activeDisplayName = displayName.trim().ifBlank { "Artist" }.take(24)
        activeColorArgb = colorArgb
        if (!isConnected) return
        enqueueFrame(CollabFrame.ProfileUpdate(activeDisplayName, activeColorArgb))
    }

    fun sendRoomLock(locked: Boolean) {
        if (!isConnected) return
        enqueueFrame(CollabFrame.RoomLock(locked))
    }

    fun dispose() {
        disposed = true
        synchronized(lock) {
            intentionalClose = true
            cancelReconnectLocked()
            closeSocketLocked(1000, "Activity destroyed")
            outboundQueue.clear()
            remotePeers.clear()
        }
        try {
            scheduler.shutdownNow()
        } catch (_: Throwable) {
        }
        try {
            client.dispatcher.executorService.shutdown()
            client.connectionPool.evictAll()
        } catch (_: Throwable) {
        }
    }

    private fun pushQueuedFrameLocked(frame: CollabFrame) {
        if (!outboundQueue.enqueue(frame)) return
        val qSize = outboundQueue.size
        val now = System.currentTimeMillis()
        if (now - lastQueueNotifyMs.get() >= 250L || qSize == 1) {
            lastQueueNotifyMs.set(now)
            emitSessionLocked(session.copy(queuedFrameCount = qSize))
        }
    }

    private fun flushPendingFramesLocked(ws: WebSocket) {
        if (outboundQueue.isEmpty) return
        val flushed = outboundQueue.drainTo { next ->
            if (ws.queueSize() > MAX_WS_BUFFER_BYTES) {
                false
            } else {
                val payload = CollabFrameCodec.encode(next)
                try {
                    ws.send(payload)
                } catch (_: Throwable) {
                    false
                }
            }
        }
        if (flushed > 0) {
            emitSessionLocked(session.copy(queuedFrameCount = outboundQueue.size))
        }
    }

    private fun openSocketLocked() {
        val cur = session
        val request = try {
            Request.Builder().url(cur.relayUrl).build()
        } catch (t: Throwable) {
            emitSessionLocked(
                cur.copy(
                    status = RoomSessionStatus.ERROR,
                    lastError = t.message ?: "Invalid relay URL",
                    statusNote = t.message ?: "Invalid relay URL",
                ),
            )
            return
        }
        activeSocket = client.newWebSocket(request, socketListener)
    }

    private fun closeSocketLocked(code: Int, reason: String) {
        val ws = activeSocket
        activeSocket = null
        if (ws != null) {
            try {
                ws.close(code, reason.take(64))
            } catch (_: Throwable) {
                try {
                    ws.cancel()
                } catch (_: Throwable) {
                }
            }
        }
    }

    private fun cancelReconnectLocked() {
        reconnectFuture?.cancel(false)
        reconnectFuture = null
    }

    private fun scheduleReconnectLocked(reason: String) {
        if (intentionalClose || disposed) return
        val cur = session
        if (cur.status == RoomSessionStatus.FULL || cur.roomCode.length != ROOM_CODE_LENGTH) return
        val nextAttempt = cur.reconnectAttempt + 1
        if (nextAttempt > MAX_RECONNECT_ATTEMPTS) {
            emitSessionLocked(
                cur.copy(
                    status = RoomSessionStatus.ERROR,
                    reconnectAttempt = cur.reconnectAttempt,
                    queuedFrameCount = outboundQueue.size,
                    lastError = "Connection lost after $MAX_RECONNECT_ATTEMPTS retries",
                    statusNote = "Offline · tap Retry to reconnect (${outboundQueue.size} queued)",
                ),
            )
            return
        }
        val delayMs = computeBackoffDelayMs(nextAttempt)
        emitSessionLocked(
            cur.copy(
                status = RoomSessionStatus.RECONNECTING,
                reconnectAttempt = nextAttempt,
                queuedFrameCount = outboundQueue.size,
                lastError = reason,
                statusNote = "Reconnecting ($nextAttempt/$MAX_RECONNECT_ATTEMPTS) in ${(delayMs / 1000L).coerceAtLeast(1L)}s...",
            ),
        )
        cancelReconnectLocked()
        reconnectFuture = scheduler.schedule(
            {
                synchronized(lock) {
                    if (!intentionalClose && !disposed && session.status == RoomSessionStatus.RECONNECTING) {
                        openSocketLocked()
                    }
                }
            },
            delayMs,
            TimeUnit.MILLISECONDS,
        )
    }

    private fun emitSession(next: RoomCodeSession) {
        session = next
        _sessionFlow.value = next
        onSessionChanged(next)
    }

    private fun emitSessionLocked(next: RoomCodeSession) {
        session = next
        _sessionFlow.value = next
        onSessionChanged(next)
    }

    private val socketListener = object : WebSocketListener() {
        override fun onOpen(webSocket: WebSocket, response: Response) {
            scheduler.execute {
                synchronized(lock) {
                    if (webSocket !== activeSocket || intentionalClose || disposed) return@synchronized
                    val cur = session
                    val joinFrame = CollabFrame.Join(
                        roomCode = cur.roomCode,
                        peerId = cur.selfPeerId,
                        displayName = activeDisplayName,
                        colorArgb = activeColorArgb,
                        role = cur.role,
                        maxPeers = MAX_PEERS,
                        canvasWidth = activeCanvasW,
                        canvasHeight = activeCanvasH,
                    )
                    webSocket.send(CollabFrameCodec.encode(joinFrame))
                    emitSessionLocked(
                        cur.copy(
                            status = RoomSessionStatus.CONNECTED,
                            peerCount = (1 + remotePeers.size).coerceAtMost(MAX_PEERS),
                            reconnectAttempt = 0,
                            lastError = null,
                            statusNote = "Live · Room ${formatRoomCodeDisplay(cur.roomCode)}",
                        ),
                    )
                    flushPendingFramesLocked(webSocket)
                }
            }
        }

        override fun onMessage(webSocket: WebSocket, text: String) {
            scheduler.execute {
                val frames = CollabFrameCodec.decode(text, session.selfPeerId)
                if (frames.isEmpty()) return@execute
                for (frame in frames) {
                    handleIncomingFrame(webSocket, frame)
                }
            }
        }

        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
            try {
                webSocket.close(1000, null)
            } catch (_: Throwable) {
            }
        }

        override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
            scheduler.execute {
                synchronized(lock) {
                    if (webSocket !== activeSocket) return@synchronized
                    activeSocket = null
                    if (!intentionalClose && !disposed) {
                        scheduleReconnectLocked(reason.ifBlank { "Room connection closed ($code)" })
                    }
                }
            }
        }

        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
            scheduler.execute {
                synchronized(lock) {
                    if (webSocket !== activeSocket) return@synchronized
                    activeSocket = null
                    if (!intentionalClose && !disposed) {
                        scheduleReconnectLocked(t.message ?: "Network connection interrupted")
                    }
                }
            }
        }
    }

    private fun handleIncomingFrame(webSocket: WebSocket, frame: CollabFrame) {
        when (frame) {
            is CollabFrame.RoomJoinedAck -> {
                synchronized(lock) {
                    if (webSocket !== activeSocket) return
                    val capped = frame.participants.take(MAX_PEERS - 1)
                    remotePeers.clear()
                    capped.forEach { p -> remotePeers[p.peerId] = p }
                    val cur = session
                    emitSessionLocked(
                        cur.copy(
                            roomCode = if (frame.roomCode.length == ROOM_CODE_LENGTH) frame.roomCode else cur.roomCode,
                            selfPeerId = frame.selfPeerId.ifBlank { cur.selfPeerId },
                            status = RoomSessionStatus.CONNECTED,
                            peerCount = (1 + remotePeers.size).coerceAtMost(MAX_PEERS),
                            maxPeers = MAX_PEERS,
                            reconnectAttempt = 0,
                            lastError = null,
                            statusNote = if (remotePeers.isEmpty()) {
                                "Waiting for partner · ${formatRoomCodeDisplay(cur.roomCode)}"
                            } else {
                                "Live with ${remotePeers.values.first().name} (2/$MAX_PEERS)"
                            },
                        ),
                    )
                    onParticipantsChanged(remotePeers.values.toList())
                    flushPendingFramesLocked(webSocket)
                }
            }
            is CollabFrame.RoomError -> {
                synchronized(lock) {
                    if (webSocket !== activeSocket) return
                    val isFull = frame.code.equals("ROOM_FULL", ignoreCase = true)
                    val isTerminal = isFull ||
                        frame.code.equals("ROOM_LOCKED", ignoreCase = true) ||
                        frame.code.equals("INVALID_ROOM", ignoreCase = true)
                    if (isTerminal) {
                        intentionalClose = true
                        cancelReconnectLocked()
                        closeSocketLocked(1000, frame.code)
                        remotePeers.clear()
                        onParticipantsChanged(emptyList())
                    }
                    emitSessionLocked(
                        session.copy(
                            status = if (isFull) RoomSessionStatus.FULL else RoomSessionStatus.ERROR,
                            peerCount = if (isFull) MAX_PEERS else 0,
                            lastError = frame.message,
                            statusNote = frame.message,
                        ),
                    )
                }
            }
            is CollabFrame.PeerPresence -> {
                synchronized(lock) {
                    if (webSocket !== activeSocket) return
                    if (!remotePeers.containsKey(frame.peerId) && remotePeers.size >= MAX_PEERS - 1) {
                        return
                    }
                    val existing = remotePeers[frame.peerId]
                    val merged = CollabParticipant(
                        peerId = frame.peerId,
                        name = frame.displayName.ifBlank { existing?.name ?: "Partner" },
                        colorArgb = frame.colorArgb,
                        cursorX = if (frame.cursorX >= 0f) frame.cursorX else (existing?.cursorX ?: -1f),
                        cursorY = if (frame.cursorY >= 0f) frame.cursorY else (existing?.cursorY ?: -1f),
                        active = frame.active,
                        drawing = frame.drawing,
                    )
                    remotePeers[frame.peerId] = merged
                    val nextCount = (1 + remotePeers.size).coerceAtMost(MAX_PEERS)
                    if (nextCount != session.peerCount) {
                        emitSessionLocked(
                            session.copy(
                                peerCount = nextCount,
                                statusNote = "Live with ${merged.name} ($nextCount/$MAX_PEERS)",
                            ),
                        )
                    }
                    onParticipantsChanged(remotePeers.values.toList())
                }
            }
            is CollabFrame.PeerLeft -> {
                synchronized(lock) {
                    if (webSocket !== activeSocket) return
                    if (remotePeers.remove(frame.peerId) != null) {
                        val nextCount = (1 + remotePeers.size).coerceAtMost(MAX_PEERS)
                        emitSessionLocked(
                            session.copy(
                                peerCount = nextCount,
                                statusNote = "Partner left · Waiting (1/$MAX_PEERS)",
                            ),
                        )
                        onParticipantsChanged(remotePeers.values.toList())
                    }
                }
            }
            is CollabFrame.StrokeBatch -> onStrokeBatchReceived(frame)
            is CollabFrame.TileDirty -> onTileDirtyReceived(frame)
            is CollabFrame.Chat -> onChatReceived(
                CollabChatMessage(
                    sender = frame.sender,
                    text = frame.text,
                    timestampMs = frame.timestampMs,
                    colorArgb = frame.colorArgb,
                    isSelf = false,
                ),
            )
            is CollabFrame.Ping -> onPingReceived(
                CollabPingPulse(
                    id = frame.timestampMs,
                    sender = frame.sender,
                    colorArgb = frame.colorArgb,
                    x = frame.x,
                    y = frame.y,
                    createdAtMs = frame.timestampMs,
                ),
            )
            is CollabFrame.RoomLock -> onRoomLockChanged(frame.locked)
            else -> Unit
        }
    }
}

