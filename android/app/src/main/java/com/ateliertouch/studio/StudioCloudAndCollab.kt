package com.ateliertouch.studio

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.Socket
import java.net.URI
import java.net.URL
import java.security.MessageDigest
import java.security.SecureRandom
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.Executors
import javax.net.ssl.SSLSocketFactory
import kotlin.concurrent.thread
import kotlin.math.roundToInt

/**
 * Pure Kotlin Firestore REST API Sync Client targeting Atelier Touch's provisioned Firestore DB.
 * Uses the exact schema defined in firebase-blueprint.json (/users/{uid}/artworks/{artworkId}).
 */
object FirestoreRestSyncClient {
    private const val PROJECT_ID = "gen-lang-client-0500557994"
    private const val DATABASE_ID = "ai-studio-ateliertouch-1377becc-f069-4359-8b15-e331ea5f90e5"
    private const val WEB_API_KEY = "AIzaSyCw6bEtdZj6mQrBTfAHkislg2ECX6_LF7k"

    private val firestoreBase =
        "https://firestore.googleapis.com/v1/projects/$PROJECT_ID/databases/$DATABASE_ID/documents"

    data class AuthResult(val ok: Boolean, val uid: String = "", val email: String = "", val idToken: String = "", val error: String = "")

    fun signInOrUp(email: String, password: String, createAccount: Boolean): AuthResult {
        val endpoint = if (createAccount) {
            "https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=$WEB_API_KEY"
        } else {
            "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=$WEB_API_KEY"
        }
        return try {
            val payload = JSONObject().apply {
                put("email", email.trim())
                put("password", password)
                put("returnSecureToken", true)
            }.toString()
            val (code, body) = httpJson("POST", endpoint, payload, null)
            val json = JSONObject(body.ifBlank { "{}" })
            if (code in 200..299) {
                AuthResult(
                    ok = true,
                    uid = json.optString("localId", ""),
                    email = json.optString("email", email.trim()),
                    idToken = json.optString("idToken", ""),
                )
            } else {
                val msg = json.optJSONObject("error")?.optString("message") ?: "Auth failed ($code)"
                AuthResult(ok = false, error = msg)
            }
        } catch (t: Throwable) {
            AuthResult(ok = false, error = t.message ?: "Network error")
        }
    }

    fun listArtworks(uid: String, idToken: String): Pair<List<CloudArtworkRecord>, String?> {
        return try {
            val url = "$firestoreBase/users/$uid/artworks"
            val (code, body) = httpJson("GET", url, null, idToken)
            if (code !in 200..299) return emptyList<CloudArtworkRecord>() to "Cloud read failed ($code)"
            val root = JSONObject(body.ifBlank { "{}" })
            val docs = root.optJSONArray("documents") ?: JSONArray()
            val out = mutableListOf<CloudArtworkRecord>()
            for (i in 0 until docs.length()) {
                val doc = docs.getJSONObject(i)
                val fullName = doc.optString("name", "")
                val id = fullName.substringAfterLast('/')
                val f = doc.optJSONObject("fields") ?: continue
                out.add(
                    CloudArtworkRecord(
                        id = id,
                        title = f.optJSONObject("title")?.optString("stringValue") ?: "Untitled",
                        width = f.optJSONObject("width")?.optString("integerValue")?.toIntOrNull() ?: 1440,
                        height = f.optJSONObject("height")?.optString("integerValue")?.toIntOrNull() ?: 2400,
                        updatedAt = f.optJSONObject("updatedAt")?.optString("timestampValue")
                            ?: f.optJSONObject("updatedAt")?.optString("stringValue") ?: "",
                        thumbnailDataUrl = f.optJSONObject("thumbnailDataUrl")?.optString("stringValue"),
                    ),
                )
            }
            out.sortedByDescending { it.updatedAt } to null
        } catch (t: Throwable) {
            emptyList<CloudArtworkRecord>() to (t.message ?: "Cloud error")
        }
    }

    fun uploadArtwork(
        uid: String,
        idToken: String,
        artworkId: String,
        title: String,
        width: Int,
        height: Int,
        previewBitmap: Bitmap,
    ): String? {
        return try {
            val baos = ByteArrayOutputStream()
            val thumb = Bitmap.createScaledBitmap(previewBitmap, 480, (480f * height / width.coerceAtLeast(1)).roundToInt().coerceIn(240, 720), true)
            thumb.compress(Bitmap.CompressFormat.JPEG, 82, baos)
            if (thumb != previewBitmap) thumb.recycle()
            val b64 = "data:image/jpeg;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
            val isoNow = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply {
                timeZone = TimeZone.getTimeZone("UTC")
            }.format(Date())

            val fields = JSONObject().apply {
                put("ownerId", JSONObject().put("stringValue", uid))
                put("title", JSONObject().put("stringValue", title.ifBlank { "Untitled Sketch" }))
                put("width", JSONObject().put("integerValue", width.toString()))
                put("height", JSONObject().put("integerValue", height.toString()))
                put("updatedAt", JSONObject().put("timestampValue", isoNow))
                put("thumbnailDataUrl", JSONObject().put("stringValue", b64))
            }
            val body = JSONObject().put("fields", fields).toString()
            val url = "$firestoreBase/users/$uid/artworks/$artworkId"
            val (code, resp) = httpJson("PATCH", url, body, idToken)
            if (code in 200..299) null else "Upload failed ($code): ${resp.take(120)}"
        } catch (t: Throwable) {
            t.message ?: "Upload failed"
        }
    }

    fun deleteArtwork(uid: String, idToken: String, artworkId: String): Boolean {
        return try {
            val url = "$firestoreBase/users/$uid/artworks/$artworkId"
            val (code, _) = httpJson("DELETE", url, null, idToken)
            code in 200..299
        } catch (_: Throwable) {
            false
        }
    }

    fun decodeThumbnailDataUrl(dataUrl: String?): Bitmap? {
        if (dataUrl.isNullOrBlank()) return null
        return try {
            val b64 = dataUrl.substringAfter("base64,", dataUrl)
            val bytes = Base64.decode(b64, Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        } catch (_: Throwable) {
            null
        }
    }

    private fun httpJson(method: String, urlStr: String, body: String?, bearerToken: String?): Pair<Int, String> {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = 12_000
            readTimeout = 15_000
            setRequestProperty("Accept", "application/json")
            if (bearerToken != null) setRequestProperty("Authorization", "Bearer $bearerToken")
            if (body != null) {
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
            }
        }
        if (body != null) {
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
        }
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else (conn.errorStream ?: conn.inputStream)
        val text = stream?.bufferedReader()?.use { it.readText() } ?: ""
        conn.disconnect()
        return code to text
    }
}

/**
 * Cloud Sync Modal (Firestore REST API).
 */
@Composable
fun CloudSyncModal(
    state: CloudSyncState,
    currentTitle: String,
    palette: StudioPalette,
    onSignIn: (String, String, Boolean) -> Unit,
    onSignOut: () -> Unit,
    onUploadCurrent: () -> Unit,
    onRefresh: () -> Unit,
    onRestoreArtwork: (CloudArtworkRecord) -> Unit,
    onDeleteArtwork: (String) -> Unit,
    onDismiss: () -> Unit,
) {
    var email by remember { mutableStateOf(state.signedInEmail ?: "") }
    var password by remember { mutableStateOf("") }

    StudioModalBackdrop(onDismiss = onDismiss) {
        Column(
            modifier = Modifier
                .widthIn(min = 320.dp, max = 450.dp)
                .heightIn(max = 580.dp)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            StudioModalHeader(
                title = "Atelier Cloud Sync",
                subtitle = state.statusMessage,
                palette = palette,
                onClose = onDismiss,
            )

            if (state.idToken == null) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("EMAIL", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = palette.textSecondary)
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.surfaceMuted)
                            .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                            .padding(horizontal = 10.dp, vertical = 9.dp),
                    ) {
                        BasicTextField(
                            value = email,
                            onValueChange = { email = it },
                            singleLine = true,
                            textStyle = TextStyle(color = palette.textPrimary, fontSize = 13.sp),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    Text("PASSWORD", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = palette.textSecondary)
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.surfaceMuted)
                            .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                            .padding(horizontal = 10.dp, vertical = 9.dp),
                    ) {
                        BasicTextField(
                            value = password,
                            onValueChange = { password = it },
                            singleLine = true,
                            visualTransformation = PasswordVisualTransformation(),
                            textStyle = TextStyle(color = palette.textPrimary, fontSize = 13.sp),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        StudioChip(
                            label = if (state.syncing) "Signing In..." else "Sign In",
                            selected = true,
                            palette = palette,
                            onClick = { if (!state.syncing && email.isNotBlank() && password.length >= 6) onSignIn(email, password, false) },
                            modifier = Modifier.weight(1f),
                        )
                        StudioChip(
                            label = "Create Account",
                            selected = false,
                            palette = palette,
                            onClick = { if (!state.syncing && email.isNotBlank() && password.length >= 6) onSignIn(email, password, true) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            } else {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        state.signedInEmail ?: "Signed In",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.textPrimary,
                    )
                    StudioChip(label = "Sign Out", selected = false, palette = palette, onClick = onSignOut)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StudioChip(
                        label = if (state.syncing) "Syncing..." else "Upload \"$currentTitle\"",
                        selected = true,
                        palette = palette,
                        onClick = onUploadCurrent,
                        modifier = Modifier.weight(1f),
                    )
                    StudioChip(label = "Refresh", selected = false, palette = palette, onClick = onRefresh)
                }
                Column(
                    modifier = Modifier.weight(1f).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (state.cloudArtworks.isEmpty()) {
                        Text(
                            "No cloud artworks yet. Tap Upload to back up your current painting.",
                            fontSize = 12.sp,
                            color = palette.textSecondary,
                        )
                    }
                    state.cloudArtworks.forEach { art ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(palette.surfaceMuted)
                                .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                                .padding(10.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(art.title, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text("${art.width}×${art.height} • ${art.updatedAt.take(10)}", fontSize = 10.sp, color = palette.textSecondary)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                StudioChip(label = "Load", selected = true, palette = palette, onClick = { onRestoreArtwork(art) })
                                StudioChip(label = "Del", selected = false, palette = palette, onClick = { onDeleteArtwork(art.id) })
                            }
                        }
                    }
                }
            }
        }
    }
}

/**
 * Pure Kotlin RFC 6455 WebSocket Client for Live Multiplayer Co-Drawing Rooms.
 * Uses a single dedicated ordered write executor (zero per-packet thread spawning)
 * and supports live strokes, cursors, attention pings, artist badge updates, and chat.
 */
class NativeCollabSocketClient(
    private val onConnected: (String) -> Unit,
    private val onDisconnected: (String) -> Unit,
    private val onPeerUpdate: (CollabParticipant) -> Unit,
    private val onRemoteStroke: (Int, Float, Float, Float, Float, Float, Float) -> Unit,
    private val onChat: (CollabChatMessage) -> Unit,
    private val onPeerLeft: (String) -> Unit = {},
    private val onPing: (CollabPingPulse) -> Unit = {},
    private val onRoomLockChanged: (Boolean) -> Unit = {},
) {
    @Volatile private var socket: Socket? = null
    @Volatile private var outStream: OutputStream? = null
    @Volatile private var running = false
    private val writeLock = Any()
    private val writeExecutor = Executors.newSingleThreadExecutor { r ->
        Thread(r, "AtelierCollabWrite").apply { isDaemon = true }
    }
    private val maskRng = SecureRandom()

    val isConnected: Boolean get() = running && socket?.isConnected == true

    fun connect(wsUrl: String, roomCode: String, displayName: String, colorArgb: Int) {
        disconnectSocketOnly()
        running = true
        thread(name = "AtelierCollabWS", isDaemon = true) {
            try {
                val uri = URI(wsUrl.trim())
                val secure = uri.scheme.equals("wss", ignoreCase = true)
                val host = uri.host ?: throw IllegalArgumentException("Invalid WebSocket host")
                val port = if (uri.port > 0) uri.port else if (secure) 443 else 80
                val path = (uri.rawPath?.ifEmpty { "/" } ?: "/") + (uri.rawQuery?.let { "?$it" } ?: "")

                val sock = if (secure) {
                    SSLSocketFactory.getDefault().createSocket(host, port)
                } else {
                    Socket(host, port)
                }
                sock.tcpNoDelay = true
                sock.soTimeout = 0
                socket = sock
                val os = sock.getOutputStream()
                outStream = os
                val ins = BufferedInputStream(sock.getInputStream())

                // RFC 6455 Upgrade Handshake
                val keyBytes = ByteArray(16).also { maskRng.nextBytes(it) }
                val secKey = Base64.encodeToString(keyBytes, Base64.NO_WRAP)
                val req = buildString {
                    append("GET $path HTTP/1.1\r\n")
                    append("Host: $host:$port\r\n")
                    append("Upgrade: websocket\r\n")
                    append("Connection: Upgrade\r\n")
                    append("Sec-WebSocket-Key: $secKey\r\n")
                    append("Sec-WebSocket-Version: 13\r\n\r\n")
                }
                os.write(req.toByteArray(Charsets.US_ASCII))
                os.flush()

                // Read HTTP response headers
                val headerBuf = StringBuilder()
                while (true) {
                    val b = ins.read()
                    if (b < 0) throw IllegalStateException("Server closed handshake")
                    headerBuf.append(b.toChar())
                    if (headerBuf.endsWith("\r\n\r\n")) break
                }
                val firstLine = headerBuf.toString().lineSequence().firstOrNull() ?: ""
                if (!firstLine.contains("101")) {
                    throw IllegalStateException("WebSocket upgrade rejected: $firstLine")
                }

                // Send join message
                val hexColor = String.format("#%06X", colorArgb and 0xFFFFFF)
                val normalizedRoom = roomCode.trim().uppercase(Locale.US)
                sendJson(
                    JSONObject().apply {
                        put("type", "join")
                        put("roomId", normalizedRoom)
                        put("name", displayName.ifBlank { "Artist" })
                        put("color", hexColor)
                    },
                )
                onConnected("Connected to room $normalizedRoom")

                // Frame read loop
                while (running) {
                    val frame = readTextFrame(ins) ?: break
                    handleIncomingJson(frame)
                }
                if (running) {
                    running = false
                    onDisconnected("Room disconnected")
                }
            } catch (t: Throwable) {
                running = false
                onDisconnected(t.message ?: "Could not connect to collab server")
            } finally {
                try { socket?.close() } catch (_: Throwable) {}
                socket = null
                outStream = null
            }
        }
    }

    fun sendCursor(x: Float, y: Float, drawing: Boolean = false) {
        if (!isConnected) return
        sendJson(JSONObject().apply {
            put("type", "cursor")
            put("x", x)
            put("y", y)
            put("drawing", drawing)
        })
    }

    fun sendLiveStrokeSegment(argb: Int, size: Float, opacity: Float, x0: Float, y0: Float, x1: Float, y1: Float) {
        if (!isConnected) return
        sendJson(JSONObject().apply {
            put("type", "stroke_live")
            put("color", String.format("#%06X", argb and 0xFFFFFF))
            put("size", size)
            put("opacity", opacity)
            put("x0", x0); put("y0", y0); put("x1", x1); put("y1", y1)
        })
    }

    fun sendChat(sender: String, text: String, colorArgb: Int = 0xFFE85D3F.toInt()) {
        if (!isConnected || text.isBlank()) return
        sendJson(JSONObject().apply {
            put("type", "chat")
            put("sender", sender)
            put("color", String.format("#%06X", colorArgb and 0xFFFFFF))
            put("text", text.trim())
        })
    }

    fun sendPing(sender: String, colorArgb: Int, x: Float, y: Float) {
        if (!isConnected) return
        sendJson(JSONObject().apply {
            put("type", "ping")
            put("sender", sender)
            put("color", String.format("#%06X", colorArgb and 0xFFFFFF))
            put("x", x)
            put("y", y)
        })
    }

    fun sendProfileUpdate(displayName: String, colorArgb: Int) {
        if (!isConnected) return
        sendJson(JSONObject().apply {
            put("type", "profile")
            put("name", displayName.ifBlank { "Artist" })
            put("color", String.format("#%06X", colorArgb and 0xFFFFFF))
        })
    }

    fun sendRoomLock(locked: Boolean) {
        if (!isConnected) return
        sendJson(JSONObject().apply {
            put("type", "room_lock")
            put("locked", locked)
        })
    }

    private fun disconnectSocketOnly() {
        running = false
        try { socket?.close() } catch (_: Throwable) {}
        socket = null
        outStream = null
    }

    fun disconnect() {
        if (isConnected) {
            sendJson(JSONObject().apply { put("type", "leave") })
        }
        disconnectSocketOnly()
    }

    private fun sendJson(obj: JSONObject) {
        val payload = obj.toString().toByteArray(Charsets.UTF_8)
        try {
            writeExecutor.execute {
                synchronized(writeLock) {
                    val os = outStream ?: return@synchronized
                    try {
                        writeMaskedFrame(os, 0x1, payload)
                    } catch (_: Throwable) {
                        running = false
                    }
                }
            }
        } catch (_: Throwable) {}
    }

    private fun writeMaskedFrame(os: OutputStream, opcode: Int, payload: ByteArray) {
        val mask = ByteArray(4).also { maskRng.nextBytes(it) }
        val baos = ByteArrayOutputStream(payload.size + 14)
        baos.write(0x80 or (opcode and 0x0F))
        val len = payload.size
        when {
            len < 126 -> baos.write(0x80 or len)
            len < 65536 -> {
                baos.write(0x80 or 126)
                baos.write((len ushr 8) and 0xFF)
                baos.write(len and 0xFF)
            }
            else -> {
                baos.write(0x80 or 127)
                for (shift in 56 downTo 0 step 8) baos.write(((len.toLong() ushr shift) and 0xFF).toInt())
            }
        }
        baos.write(mask)
        for (i in payload.indices) {
            baos.write((payload[i].toInt() xor mask[i and 3].toInt()) and 0xFF)
        }
        os.write(baos.toByteArray())
        os.flush()
    }

    private fun readTextFrame(ins: InputStream): String? {
        while (running) {
            val b0 = ins.read()
            if (b0 < 0) return null
            val b1 = ins.read()
            if (b1 < 0) return null
            val opcode = b0 and 0x0F
            val masked = (b1 and 0x80) != 0
            var len = (b1 and 0x7F).toLong()
            if (len == 126L) {
                val hi = ins.read(); val lo = ins.read()
                if (hi < 0 || lo < 0) return null
                len = ((hi shl 8) or lo).toLong()
            } else if (len == 127L) {
                len = 0
                for (i in 0 until 8) {
                    val v = ins.read()
                    if (v < 0) return null
                    len = (len shl 8) or v.toLong()
                }
            }
            val mask = if (masked) ByteArray(4).also { if (!readExact(ins, it)) return null } else null
            val payload = ByteArray(len.coerceAtMost(2_000_000L).toInt())
            if (!readExact(ins, payload)) return null
            if (mask != null) {
                for (i in payload.indices) payload[i] = (payload[i].toInt() xor mask[i and 3].toInt()).toByte()
            }
            when (opcode) {
                0x8 -> return null // Close
                0x9 -> synchronized(writeLock) { outStream?.let { writeMaskedFrame(it, 0xA, payload) } } // Ping -> Pong
                0x1 -> return String(payload, Charsets.UTF_8)
            }
        }
        return null
    }

    private fun readExact(ins: InputStream, dst: ByteArray): Boolean {
        var off = 0
        while (off < dst.size) {
            val n = ins.read(dst, off, dst.size - off)
            if (n < 0) return false
            off += n
        }
        return true
    }

    private fun handleIncomingJson(raw: String) {
        try {
            val obj = JSONObject(raw)
            when (obj.optString("type")) {
                "cursor", "cursor:update" -> {
                    val peerId = obj.optString("peerId", obj.optString("clientId", obj.optString("sender", "peer")))
                    val name = obj.optString("name", "Peer")
                    val color = parseHexColor(obj.optString("color", "#E85D3F"))
                    onPeerUpdate(
                        CollabParticipant(
                            peerId = peerId,
                            name = name,
                            colorArgb = color,
                            cursorX = obj.optDouble("x", -1.0).toFloat(),
                            cursorY = obj.optDouble("y", -1.0).toFloat(),
                            active = true,
                            drawing = obj.optBoolean("drawing", false),
                        ),
                    )
                }
                "stroke_live" -> {
                    val argb = parseHexColor(obj.optString("color", "#141418"))
                    val size = obj.optDouble("size", 16.0).toFloat()
                    val opacity = obj.optDouble("opacity", 0.9).toFloat()
                    val x0 = obj.optDouble("x0", 0.0).toFloat()
                    val y0 = obj.optDouble("y0", 0.0).toFloat()
                    val x1 = obj.optDouble("x1", x0.toDouble()).toFloat()
                    val y1 = obj.optDouble("y1", y0.toDouble()).toFloat()
                    onRemoteStroke(argb, size, opacity, x0, y0, x1, y1)
                }
                "chat" -> {
                    onChat(
                        CollabChatMessage(
                            sender = obj.optString("sender", "Peer"),
                            text = obj.optString("text", ""),
                            timestampMs = System.currentTimeMillis(),
                            colorArgb = parseHexColor(obj.optString("color", "#2563EB")),
                            isSelf = false,
                        ),
                    )
                }
                "ping", "cursor:ping" -> {
                    onPing(
                        CollabPingPulse(
                            id = System.currentTimeMillis(),
                            sender = obj.optString("sender", obj.optString("name", "Partner")),
                            colorArgb = parseHexColor(obj.optString("color", "#E85D3F")),
                            x = obj.optDouble("x", 0.5).toFloat(),
                            y = obj.optDouble("y", 0.5).toFloat(),
                            createdAtMs = System.currentTimeMillis(),
                        ),
                    )
                }
                "room_lock", "room:lock" -> {
                    onRoomLockChanged(obj.optBoolean("locked", false))
                }
                "peer_left", "leave" -> {
                    val peerId = obj.optString("peerId", obj.optString("clientId", ""))
                    if (peerId.isNotBlank()) onPeerLeft(peerId)
                }
                "peer_joined", "join", "profile" -> {
                    val peerId = obj.optString("peerId", obj.optString("clientId", obj.optString("name", "peer")))
                    val name = obj.optString("name", "Artist")
                    val color = parseHexColor(obj.optString("color", "#0EA5E9"))
                    onPeerUpdate(CollabParticipant(peerId = peerId, name = name, colorArgb = color, active = true))
                }
            }
        } catch (_: Throwable) {}
    }

    private fun parseHexColor(hex: String): Int {
        return try {
            val clean = hex.removePrefix("#")
            if (clean.length == 6) (0xFF000000L or clean.toLong(16)).toInt()
            else 0xFFE85D3F.toInt()
        } catch (_: Throwable) {
            0xFFE85D3F.toInt()
        }
    }
}

private val COLLAB_BADGE_SWATCHES = listOf(
    0xFFE85D3F.toInt(),
    0xFF2563EB.toInt(),
    0xFF10B981.toInt(),
    0xFF8B5CF6.toInt(),
    0xFFF59E0B.toInt(),
    0xFFEC4899.toInt(),
)

private val COLLAB_QUICK_CHATS = listOf(
    "Nice line!",
    "Look here",
    "Switching brush",
    "Ready!",
    "Undo that?",
)

/**
 * Live Multiplayer Co-Drawing ("Draw Together") Modal — Artist badge color,
 * Copy/Share Room Code, Cursor/Broadcast/Receive/Lock/Mute controls, Canvas Ping,
 * Quick Chat reactions, and collapsible Advanced Relay URL.
 */
@Composable
fun CollabRoomModal(
    state: CollabRoomState,
    palette: StudioPalette,
    onUpdateConfig: (String, String, String) -> Unit,
    onConnect: (String, String, String) -> Unit,
    onDisconnect: () -> Unit,
    onSendChat: (String) -> Unit,
    onDismiss: () -> Unit,
    onUpdateOptions: ((CollabRoomState) -> Unit)? = null,
    onSendPing: (() -> Unit)? = null,
    onClearChat: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    var serverUrl by remember(state.serverUrl) { mutableStateOf(state.serverUrl) }
    var roomCode by remember(state.roomCode) { mutableStateOf(state.roomCode) }
    var displayName by remember(state.selfName) { mutableStateOf(state.selfName) }
    var chatDraft by remember { mutableStateOf("") }
    var showAdvancedUrl by remember { mutableStateOf(false) }
    var copiedBadge by remember { mutableStateOf(false) }

    fun copyRoomCode() {
        val code = roomCode.trim().uppercase(Locale.US)
        if (code.isBlank()) return
        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        cm?.setPrimaryClip(ClipData.newPlainText("Atelier Room Code", code))
        copiedBadge = true
    }

    fun shareRoomInvite() {
        val code = roomCode.trim().uppercase(Locale.US)
        if (code.isBlank()) return
        try {
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_SUBJECT, "Draw Together in Atelier Touch")
                putExtra(
                    Intent.EXTRA_TEXT,
                    "Join my Atelier Touch live canvas! Room Code: $code",
                )
            }
            context.startActivity(Intent.createChooser(intent, "Invite Artist"))
        } catch (_: Throwable) {}
    }

    StudioModalBackdrop(onDismiss = onDismiss) {
        Column(
            modifier = Modifier
                .widthIn(min = 324.dp, max = 480.dp)
                .fillMaxWidth(0.94f)
                .fillMaxHeight(0.84f)
                .shadow(20.dp, RoundedCornerShape(22.dp))
                .clip(RoundedCornerShape(22.dp))
                .background(palette.panelStrong)
                .border(1.dp, palette.border, RoundedCornerShape(22.dp))
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(9.dp),
        ) {
            StudioModalHeader(
                title = "Draw Together",
                subtitle = if (state.connected) {
                    "Live · Room ${state.roomCode} · ${state.participants.size + 1}/${state.maxSeats} artists"
                } else state.statusNote,
                palette = palette,
                onClose = onDismiss,
            )

            // Room Code + Artist Name
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("ROOM CODE", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = palette.textSecondary)
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.surfaceMuted)
                            .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                    ) {
                        BasicTextField(
                            value = roomCode,
                            onValueChange = {
                                roomCode = it.uppercase(Locale.US).replace(Regex("[^A-Z0-9\\-]"), "").take(14)
                                onUpdateConfig(serverUrl, roomCode, displayName)
                            },
                            singleLine = true,
                            textStyle = TextStyle(color = palette.textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Bold),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("YOUR NAME", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = palette.textSecondary)
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.surfaceMuted)
                            .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                    ) {
                        BasicTextField(
                            value = displayName,
                            onValueChange = {
                                displayName = it.take(24)
                                onUpdateConfig(serverUrl, roomCode, displayName)
                            },
                            singleLine = true,
                            textStyle = TextStyle(color = palette.textPrimary, fontSize = 13.sp),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }

            // Artist Color Badge Row + Copy / Share / Advanced URL toggle
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("BADGE", fontSize = 9.sp, fontWeight = FontWeight.Bold, color = palette.textSecondary)
                    COLLAB_BADGE_SWATCHES.forEach { argb ->
                        val selected = state.selfColorArgb == argb
                        Box(
                            modifier = Modifier
                                .size(if (selected) 22.dp else 18.dp)
                                .clip(CircleShape)
                                .background(Color(argb))
                                .border(
                                    width = if (selected) 2.5.dp else 1.dp,
                                    color = if (selected) palette.textPrimary else Color.White.copy(alpha = 0.7f),
                                    shape = CircleShape,
                                )
                                .clickable {
                                    onUpdateOptions?.invoke(state.copy(selfColorArgb = argb))
                                },
                        )
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    StudioChip(
                        label = if (copiedBadge) "Copied" else "Copy",
                        selected = copiedBadge,
                        palette = palette,
                        onClick = { copyRoomCode() },
                    )
                    StudioChip(
                        label = "Share",
                        selected = false,
                        palette = palette,
                        onClick = { shareRoomInvite() },
                    )
                    StudioChip(
                        label = "Relay",
                        selected = showAdvancedUrl,
                        palette = palette,
                        onClick = { showAdvancedUrl = !showAdvancedUrl },
                    )
                }
            }

            // Collapsible Advanced Relay Server URL
            if (showAdvancedUrl) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("WEBSOCKET RELAY URL", fontSize = 9.sp, fontWeight = FontWeight.Bold, color = palette.textSecondary)
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .background(palette.surfaceMuted)
                            .border(1.dp, palette.border, RoundedCornerShape(10.dp))
                            .padding(horizontal = 10.dp, vertical = 7.dp),
                    ) {
                        BasicTextField(
                            value = serverUrl,
                            onValueChange = { serverUrl = it; onUpdateConfig(serverUrl, roomCode, displayName) },
                            singleLine = true,
                            textStyle = TextStyle(color = palette.textPrimary, fontSize = 11.sp),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }

            // Primary Room Connection Action Row
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                if (!state.connected) {
                    StudioChip(
                        label = if (state.connecting) "Connecting..." else "Join / Create Room",
                        selected = true,
                        palette = palette,
                        onClick = { onConnect(serverUrl, roomCode, displayName) },
                        modifier = Modifier.weight(1f),
                    )
                    StudioChip(
                        label = "New Code",
                        selected = false,
                        palette = palette,
                        onClick = {
                            roomCode = "ART-${(1000..9999).random()}"
                            copiedBadge = false
                            onUpdateConfig(serverUrl, roomCode, displayName)
                        },
                    )
                } else {
                    if (onSendPing != null) {
                        StudioChip(
                            label = "Ping Canvas",
                            selected = true,
                            palette = palette,
                            onClick = onSendPing,
                            modifier = Modifier.weight(1f),
                        )
                    }
                    StudioChip(
                        label = "Reconnect",
                        selected = false,
                        palette = palette,
                        onClick = { onConnect(serverUrl, roomCode, displayName) },
                    )
                    StudioChip(
                        label = "Leave",
                        selected = false,
                        palette = palette,
                        onClick = onDisconnect,
                    )
                }
            }

            // Live Session Sync & Permission Controls
            if (onUpdateOptions != null) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(palette.surfaceMuted)
                        .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                        .padding(8.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text("LIVE SESSION CONTROLS", fontSize = 9.sp, fontWeight = FontWeight.Bold, color = palette.textSecondary)
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        StudioChip(
                            label = if (state.showRemoteCursors) "Cursors: ON" else "Cursors: OFF",
                            selected = state.showRemoteCursors,
                            palette = palette,
                            onClick = { onUpdateOptions(state.copy(showRemoteCursors = !state.showRemoteCursors)) },
                        )
                        StudioChip(
                            label = if (state.broadcastMyStrokes) "Send: LIVE" else "View-Only",
                            selected = state.broadcastMyStrokes,
                            palette = palette,
                            onClick = { onUpdateOptions(state.copy(broadcastMyStrokes = !state.broadcastMyStrokes)) },
                        )
                        StudioChip(
                            label = if (state.receiveRemoteStrokes) "Sync: ON" else "Paused",
                            selected = state.receiveRemoteStrokes,
                            palette = palette,
                            onClick = { onUpdateOptions(state.copy(receiveRemoteStrokes = !state.receiveRemoteStrokes)) },
                        )
                        StudioChip(
                            label = if (state.roomLocked) "Locked" else "Open",
                            selected = state.roomLocked,
                            palette = palette,
                            onClick = { onUpdateOptions(state.copy(roomLocked = !state.roomLocked)) },
                        )
                        StudioChip(
                            label = if (state.muteChatToasts) "Alerts: Muted" else "Alerts: ON",
                            selected = !state.muteChatToasts,
                            palette = palette,
                            onClick = { onUpdateOptions(state.copy(muteChatToasts = !state.muteChatToasts)) },
                        )
                    }
                }
            }

            // Online Artists Presence Strip
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(9.dp))
                        .background(palette.accentSoft)
                        .padding(horizontal = 8.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Box(modifier = Modifier.size(8.dp).clip(CircleShape).background(Color(state.selfColorArgb)))
                    Text(
                        "${displayName.ifBlank { "Artist" }.take(12)} (You)",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.textPrimary,
                    )
                }
                state.participants.take(6).forEach { p ->
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(9.dp))
                            .background(palette.surfaceMuted)
                            .border(1.dp, palette.border, RoundedCornerShape(9.dp))
                            .padding(horizontal = 8.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Box(modifier = Modifier.size(8.dp).clip(CircleShape).background(Color(p.colorArgb)))
                        Text(
                            if (p.drawing) "${p.name.take(10)} · Drawing" else p.name.take(12),
                            fontSize = 10.sp,
                            color = palette.textPrimary,
                        )
                    }
                }
                if (state.connected && state.participants.isEmpty()) {
                    Text("Waiting for partner to join...", fontSize = 10.sp, color = palette.textSecondary)
                }
            }

            // Quick Studio Reaction Chips
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                COLLAB_QUICK_CHATS.forEach { preset ->
                    StudioChip(
                        label = preset,
                        selected = false,
                        palette = palette,
                        onClick = { if (state.connected) onSendChat(preset) },
                    )
                }
                if (onClearChat != null && state.messages.isNotEmpty()) {
                    StudioChip(
                        label = "Clear",
                        selected = false,
                        palette = palette,
                        onClick = onClearChat,
                    )
                }
            }

            // Room Chat Feed
            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(palette.surfaceMuted)
                    .border(1.dp, palette.border, RoundedCornerShape(12.dp))
                    .padding(10.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (state.messages.isEmpty()) {
                    Text("Room chat & live stroke sync feed.", fontSize = 11.sp, color = palette.textSecondary)
                }
                state.messages.forEach { msg ->
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = if (msg.isSelf) Arrangement.End else Arrangement.Start,
                    ) {
                        Column(
                            modifier = Modifier
                                .widthIn(max = 280.dp)
                                .clip(RoundedCornerShape(11.dp))
                                .background(if (msg.isSelf) palette.accent else palette.panelStrong)
                                .padding(horizontal = 9.dp, vertical = 6.dp),
                        ) {
                            Text(
                                msg.sender,
                                fontSize = 9.sp,
                                fontWeight = FontWeight.Bold,
                                color = if (msg.isSelf) Color.White.copy(alpha = 0.85f) else Color(msg.colorArgb),
                            )
                            Text(
                                msg.text,
                                fontSize = 12.sp,
                                color = if (msg.isSelf) Color.White else palette.textPrimary,
                            )
                        }
                    }
                }
            }

            Row(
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
                        Text("Write a room message...", fontSize = 11.sp, color = palette.textSecondary)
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
                    selected = state.connected,
                    palette = palette,
                    onClick = {
                        if (chatDraft.isNotBlank()) {
                            onSendChat(chatDraft)
                            chatDraft = ""
                        }
                    },
                )
            }
        }
    }
}
