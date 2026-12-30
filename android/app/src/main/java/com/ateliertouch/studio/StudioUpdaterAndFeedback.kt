package com.ateliertouch.studio

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

const val DEFAULT_GITHUB_REPO = "Kitsunetsuki97/Atelier-Touch1"
const val FEEDBACK_EMAIL_ADDRESS = "kutaiba.fox@gmail.com"
const val UPDATE_AUTO_CHECK_COOLDOWN_MS = 5L * 60L * 1000L

enum class UpdateCheckStatus {
    IDLE,
    CHECKING,
    UPDATE_AVAILABLE,
    UP_TO_DATE,
    UNCONFIGURED,
    ERROR,
}

data class AppUpdateInfo(
    val repo: String,
    val commitSha: String,
    val shortSha: String,
    val buildNumber: Int,
    val versionName: String,
    val builtAt: String,
    val releaseNotes: String,
    val apkUrl: String,
    val releaseUrl: String,
    val assetSizeBytes: Long,
    val updateKey: String,
)

data class UpdateCheckResult(
    val status: UpdateCheckStatus,
    val update: AppUpdateInfo?,
    val message: String,
)

data class FeedbackOption(
    val id: String,
    val label: String,
)

val FEEDBACK_CATEGORIES: List<FeedbackOption> = listOf(
    FeedbackOption("brushes", "Brushes"),
    FeedbackOption("spen", "S Pen & Gestures"),
    FeedbackOption("mobile_ui", "Menus & Scale"),
    FeedbackOption("canvas", "Canvas & Guides"),
    FeedbackOption("layers", "Layers & Masks"),
    FeedbackOption("performance", "Speed"),
    FeedbackOption("import_export", "Import / Export"),
    FeedbackOption("feature_idea", "Feature Idea"),
)

val FEEDBACK_PRIORITIES: List<FeedbackOption> = listOf(
    FeedbackOption("fix_bug", "Fix a bug"),
    FeedbackOption("drawing_feel", "Drawing feel"),
    FeedbackOption("mobile_menus", "Polish menus"),
    FeedbackOption("performance", "Boost speed"),
    FeedbackOption("new_tool", "New tool"),
)

data class LocalFeedbackEntry(
    val id: String,
    val categories: List<String>,
    val rating: Int,
    val priority: String,
    val notes: String,
    val appContext: String,
    val sentVia: String,
    val createdAtMs: Long,
) {
    fun toJson(): JSONObject = JSONObject().apply {
        put("id", id)
        put("categories", JSONArray(categories))
        put("rating", rating)
        put("priority", priority)
        put("notes", notes)
        put("appContext", appContext)
        put("sentVia", sentVia)
        put("createdAtMs", createdAtMs)
    }

    companion object {
        fun fromJson(obj: JSONObject): LocalFeedbackEntry {
            val catArr = obj.optJSONArray("categories")
            val cats = mutableListOf<String>()
            if (catArr != null) {
                for (i in 0 until catArr.length()) {
                    val v = catArr.optString(i).trim()
                    if (v.isNotEmpty()) cats.add(v)
                }
            }
            return LocalFeedbackEntry(
                id = obj.optString("id", "fb_${System.currentTimeMillis()}"),
                categories = if (cats.isEmpty()) listOf("feature_idea") else cats,
                rating = obj.optInt("rating", 4).coerceIn(1, 5),
                priority = obj.optString("priority", "drawing_feel"),
                notes = obj.optString("notes", ""),
                appContext = obj.optString("appContext", ""),
                sentVia = obj.optString("sentVia", "Saved"),
                createdAtMs = obj.optLong("createdAtMs", System.currentTimeMillis()),
            )
        }
    }
}

fun normalizeGithubRepo(raw: String): String {
    val trimmed = raw.trim()
    if (trimmed.isEmpty()) return ""
    val urlRegex = Regex("""github\.com/([^/\s]+)/([^/\s#?]+)""", RegexOption.IGNORE_CASE)
    urlRegex.find(trimmed)?.let { m ->
        val owner = m.groupValues[1]
        val repo = m.groupValues[2].removeSuffix(".git")
        return "$owner/$repo"
    }
    val slugRegex = Regex("""^([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)$""")
    slugRegex.find(trimmed)?.let { m ->
        return "${m.groupValues[1]}/${m.groupValues[2].removeSuffix(".git")}"
    }
    return ""
}

fun formatBuildSizeBytes(bytes: Long): String {
    if (bytes <= 0L) return ""
    val mb = bytes.toDouble() / (1024.0 * 1024.0)
    return if (mb >= 1.0) String.format(Locale.US, "%.1f MB", mb)
    else "${(bytes / 1024L).coerceAtLeast(1L)} KB"
}

fun buildFeedbackBodyText(entry: LocalFeedbackEntry): String {
    val catLabels = entry.categories.map { id ->
        FEEDBACK_CATEGORIES.firstOrNull { it.id == id }?.label ?: id
    }.joinToString(", ")
    val prioLabel = FEEDBACK_PRIORITIES.firstOrNull { it.id == entry.priority }?.label ?: entry.priority
    return buildString {
        appendLine("Rating: ${entry.rating}/5")
        appendLine("Focus: $catLabels")
        appendLine("Priority: $prioLabel")
        if (entry.appContext.isNotBlank()) {
            appendLine("App Context: ${entry.appContext}")
        }
        appendLine()
        appendLine(entry.notes.ifBlank { "(No extra notes)" })
    }
}

fun buildFeedbackGithubIssueUrl(repo: String, entry: LocalFeedbackEntry): String {
    val safeRepo = normalizeGithubRepo(repo).ifEmpty { DEFAULT_GITHUB_REPO }
    val prioLabel = FEEDBACK_PRIORITIES.firstOrNull { it.id == entry.priority }?.label ?: "Feedback"
    val snippet = entry.notes.trim().replace('\n', ' ').take(48)
    val title = if (snippet.isNotEmpty()) "[Native] $prioLabel: $snippet" else "[Native] $prioLabel (${entry.rating}/5)"
    val body = buildFeedbackBodyText(entry)
    return "https://github.com/$safeRepo/issues/new?title=${URLEncoder.encode(title, "UTF-8")}&body=${URLEncoder.encode(body, "UTF-8")}"
}

private fun httpGetText(urlString: String, acceptHeader: String): Pair<Int, String> {
    var conn: HttpURLConnection? = null
    return try {
        conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 9000
            readTimeout = 12000
            instanceFollowRedirects = true
            setRequestProperty("Accept", acceptHeader)
            setRequestProperty("User-Agent", "AtelierTouch-Native-Android")
        }
        val code = conn.responseCode
        val stream = if (code in 200..299) conn.inputStream else conn.errorStream
        val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
        code to text
    } finally {
        conn?.disconnect()
    }
}

private fun parseVersionJson(raw: String, repo: String): AppUpdateInfo? {
    return try {
        val obj = JSONObject(raw)
        val versionName = obj.optString("versionName", "").trim()
        val buildNumber = obj.optInt("buildNumber", 0)
        val commitSha = obj.optString("commitSha", "").trim()
        if (versionName.isEmpty() && buildNumber <= 0 && commitSha.isEmpty()) return null
        val shortSha = obj.optString("shortSha", "").trim().ifEmpty { commitSha.take(7) }.take(7)
        val resolvedVersion = versionName.ifEmpty { if (buildNumber > 0) "1.0.$buildNumber" else "latest" }
        val builtAt = obj.optString("builtAt", "").trim()
        val notes = obj.optString("releaseNotes", "").trim().ifEmpty { "A newer native APK build is ready to install." }
        val defaultApk = "https://github.com/$repo/releases/download/latest/atelier-touch-native-$resolvedVersion.apk"
        val apkCandidate = obj.optString("apkUrl", "").trim()
        val apkUrl = if (apkCandidate.startsWith("https://github.com/")) apkCandidate else defaultApk
        val relCandidate = obj.optString("releaseUrl", "").trim()
        val releaseUrl = if (relCandidate.startsWith("https://github.com/")) relCandidate else "https://github.com/$repo/releases/tag/latest"
        val sizeBytes = obj.optLong("assetSizeBytes", 0L).coerceAtLeast(0L)
        val key = commitSha.ifEmpty { "$resolvedVersion-${if (buildNumber > 0) buildNumber else builtAt.ifEmpty { "latest" }}" }
        AppUpdateInfo(
            repo = repo,
            commitSha = commitSha,
            shortSha = shortSha,
            buildNumber = buildNumber,
            versionName = resolvedVersion,
            builtAt = builtAt,
            releaseNotes = notes,
            apkUrl = apkUrl,
            releaseUrl = releaseUrl,
            assetSizeBytes = sizeBytes,
            updateKey = key,
        )
    } catch (_: Throwable) {
        null
    }
}

private fun parseReleaseJson(raw: String, repo: String): AppUpdateInfo? {
    return try {
        val obj = JSONObject(raw)
        val body = obj.optString("body", "")
        val commitMatch = Regex("""\*\*Commit:\*\*\s*`([0-9a-f]{7,40})`""", RegexOption.IGNORE_CASE).find(body)
        val buildMatch = Regex("""\*\*Build:\*\*\s*`?#?(\d+)`?""", RegexOption.IGNORE_CASE).find(body)
        val verMatch = Regex("""\*\*Version:\*\*\s*`([^`]+)`""", RegexOption.IGNORE_CASE).find(body)
        val builtMatch = Regex("""\*\*Built:\*\*\s*`([^`]+)`""", RegexOption.IGNORE_CASE).find(body)
        val commitSha = commitMatch?.groupValues?.get(1)?.trim() ?: ""
        val buildNumber = buildMatch?.groupValues?.get(1)?.toIntOrNull() ?: 0
        val versionName = verMatch?.groupValues?.get(1)?.trim()
            ?: if (buildNumber > 0) "1.0.$buildNumber" else obj.optString("tag_name", "latest")
        val builtAt = builtMatch?.groupValues?.get(1)?.trim() ?: obj.optString("published_at", "")
        val assets = obj.optJSONArray("assets")
        var apkUrl = "https://github.com/$repo/releases/download/latest/atelier-touch-native-$versionName.apk"
        var apkSize = 0L
        var versionJsonUrl: String? = null
        if (assets != null) {
            for (i in 0 until assets.length()) {
                val a = assets.optJSONObject(i) ?: continue
                val name = a.optString("name", "")
                val dl = a.optString("browser_download_url", "")
                if (name.equals("version.json", ignoreCase = true) && dl.startsWith("https://")) {
                    versionJsonUrl = dl
                } else if (name.lowercase(Locale.US).endsWith(".apk") && dl.startsWith("https://")) {
                    apkUrl = dl
                    apkSize = a.optLong("size", 0L).coerceAtLeast(0L)
                }
            }
        }
        if (versionJsonUrl != null) {
            val (vc, vt) = httpGetText(versionJsonUrl, "application/json")
            if (vc in 200..299) {
                parseVersionJson(vt, repo)?.let { return it }
            }
        }
        val notes = body.lineSequence()
            .map { it.trim() }
            .firstOrNull { it.isNotEmpty() && !it.startsWith("- **") }
            ?: "A newer native APK build is ready to install."
        val releaseUrl = obj.optString("html_url", "https://github.com/$repo/releases/tag/latest")
        val key = commitSha.ifEmpty { "$versionName-${if (buildNumber > 0) buildNumber else builtAt.ifEmpty { "latest" }}" }
        AppUpdateInfo(
            repo = repo,
            commitSha = commitSha,
            shortSha = commitSha.take(7),
            buildNumber = buildNumber,
            versionName = versionName,
            builtAt = builtAt,
            releaseNotes = notes,
            apkUrl = apkUrl,
            releaseUrl = releaseUrl,
            assetSizeBytes = apkSize,
            updateKey = key,
        )
    } catch (_: Throwable) {
        null
    }
}

private fun isUpdateNewer(latest: AppUpdateInfo, currentCode: Int, currentName: String): Boolean {
    if (latest.buildNumber > 0 && currentCode > 0) {
        return latest.buildNumber > currentCode
    }
    if (latest.versionName.isNotEmpty() && currentName.isNotEmpty()) {
        return compareSemver(latest.versionName, currentName) > 0
    }
    return false
}

private fun compareSemver(a: String, b: String): Int {
    val pa = a.removePrefix("v").split(".").map { it.takeWhile(Char::isDigit).toIntOrNull() ?: 0 }
    val pb = b.removePrefix("v").split(".").map { it.takeWhile(Char::isDigit).toIntOrNull() ?: 0 }
    val len = maxOf(pa.size, pb.size)
    for (i in 0 until len) {
        val va = pa.getOrElse(i) { 0 }
        val vb = pb.getOrElse(i) { 0 }
        if (va != vb) return va.compareTo(vb)
    }
    return 0
}

fun checkForNativeAppUpdate(
    rawRepo: String,
    currentVersionCode: Int,
    currentVersionName: String,
): UpdateCheckResult {
    val repo = normalizeGithubRepo(rawRepo)
    if (repo.isEmpty()) {
        return UpdateCheckResult(
            status = UpdateCheckStatus.UNCONFIGURED,
            update = null,
            message = "Enter a GitHub repository (owner/repo) to check for updates.",
        )
    }
    return try {
        val directUrl = "https://github.com/$repo/releases/download/latest/version.json"
        val (dc, dt) = httpGetText(directUrl, "application/json")
        if (dc in 200..299) {
            val info = parseVersionJson(dt, repo)
            if (info != null) {
                val newer = isUpdateNewer(info, currentVersionCode, currentVersionName)
                return if (newer) {
                    UpdateCheckResult(
                        status = UpdateCheckStatus.UPDATE_AVAILABLE,
                        update = info,
                        message = "New native build v${info.versionName} (#${info.buildNumber}) is ready.",
                    )
                } else {
                    UpdateCheckResult(
                        status = UpdateCheckStatus.UP_TO_DATE,
                        update = null,
                        message = "Up to date · v$currentVersionName (#$currentVersionCode)",
                    )
                }
            }
        }

        val apiUrl = "https://api.github.com/repos/$repo/releases/latest"
        val (ac, at) = httpGetText(apiUrl, "application/vnd.github+json")
        if (ac == 403) {
            return UpdateCheckResult(
                status = UpdateCheckStatus.ERROR,
                update = null,
                message = "GitHub rate limit reached. Try again shortly.",
            )
        }
        if (ac == 404) {
            return UpdateCheckResult(
                status = UpdateCheckStatus.ERROR,
                update = null,
                message = "No GitHub release found yet for $repo.",
            )
        }
        if (ac !in 200..299) {
            return UpdateCheckResult(
                status = UpdateCheckStatus.ERROR,
                update = null,
                message = "Update check failed (HTTP $ac).",
            )
        }
        val relInfo = parseReleaseJson(at, repo)
            ?: return UpdateCheckResult(
                status = UpdateCheckStatus.UP_TO_DATE,
                update = null,
                message = "No release metadata found yet.",
            )
        val newer = isUpdateNewer(relInfo, currentVersionCode, currentVersionName)
        if (newer) {
            UpdateCheckResult(
                status = UpdateCheckStatus.UPDATE_AVAILABLE,
                update = relInfo,
                message = "New native build v${relInfo.versionName} (#${relInfo.buildNumber}) is ready.",
            )
        } else {
            UpdateCheckResult(
                status = UpdateCheckStatus.UP_TO_DATE,
                update = null,
                message = "Up to date · v$currentVersionName (#$currentVersionCode)",
            )
        }
    } catch (_: Throwable) {
        UpdateCheckResult(
            status = UpdateCheckStatus.ERROR,
            update = null,
            message = "Could not reach GitHub. Check your connection.",
        )
    }
}

fun downloadApkToFile(
    apkUrl: String,
    outFile: File,
    onProgress: (Float) -> Unit,
): Boolean {
    var conn: HttpURLConnection? = null
    return try {
        outFile.parentFile?.mkdirs()
        conn = (URL(apkUrl).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 15000
            readTimeout = 30000
            instanceFollowRedirects = true
            setRequestProperty("User-Agent", "AtelierTouch-Native-Android")
        }
        if (conn.responseCode !in 200..299) return false
        val total = conn.contentLengthLong.coerceAtLeast(0L)
        var readTotal = 0L
        var lastPct = -1
        BufferedInputStream(conn.inputStream).use { input ->
            FileOutputStream(outFile).use { output ->
                val buf = ByteArray(16 * 1024)
                while (true) {
                    val n = input.read(buf)
                    if (n <= 0) break
                    output.write(buf, 0, n)
                    readTotal += n
                    if (total > 0L) {
                        val frac = (readTotal.toFloat() / total.toFloat()).coerceIn(0f, 1f)
                        val pct = (frac * 100f).toInt()
                        if (pct != lastPct) {
                            lastPct = pct
                            onProgress(frac)
                        }
                    }
                }
            }
        }
        onProgress(1f)
        outFile.exists() && outFile.length() > 100_000L
    } catch (_: Throwable) {
        false
    } finally {
        conn?.disconnect()
    }
}

// ---------- UI Components ----------

@Composable
fun AppUpdateBanner(
    update: AppUpdateInfo,
    palette: StudioPalette,
    downloading: Boolean,
    downloadProgress: Float,
    onUpdateNow: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val sizeLabel = formatBuildSizeBytes(update.assetSizeBytes)
    val meta = listOfNotNull(
        update.shortSha.takeIf { it.isNotEmpty() },
        sizeLabel.takeIf { it.isNotEmpty() },
    ).joinToString(" · ").ifEmpty { update.repo }

    Column(
        modifier = modifier
            .fillMaxWidth(0.92f)
            .shadow(16.dp, RoundedCornerShape(18.dp))
            .clip(RoundedCornerShape(18.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(18.dp))
            .padding(12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                    modifier = Modifier
                        .size(10.dp)
                        .clip(CircleShape)
                        .background(palette.accent),
                )
                Text(
                    "Update Available",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.textPrimary,
                )
                Text(
                    "v${update.versionName}",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = palette.accent,
                )
            }
            Text(
                "×",
                fontSize = 16.sp,
                color = palette.textSecondary,
                modifier = Modifier.clickable(onClick = onDismiss).padding(horizontal = 4.dp),
            )
        }
        Spacer(Modifier.height(4.dp))
        Text(
            update.releaseNotes,
            fontSize = 11.5.sp,
            color = palette.textSecondary,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        if (downloading) {
            Spacer(Modifier.height(8.dp))
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(4.dp)
                    .clip(RoundedCornerShape(4.dp))
                    .background(palette.sliderTrack),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth(downloadProgress.coerceIn(0.03f, 1f))
                        .height(4.dp)
                        .clip(RoundedCornerShape(4.dp))
                        .background(palette.accent),
                )
            }
        }
        Spacer(Modifier.height(8.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                if (downloading) "Downloading ${(downloadProgress * 100f).toInt()}%…" else meta,
                fontSize = 10.sp,
                color = palette.textSecondary,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                StudioChip(
                    label = "Later",
                    selected = false,
                    palette = palette,
                    onClick = onDismiss,
                    modifier = Modifier,
                )
                StudioChip(
                    label = if (downloading) "Installing…" else "Update Now",
                    selected = true,
                    palette = palette,
                    onClick = { if (!downloading) onUpdateNow() },
                    modifier = Modifier,
                )
            }
        }
    }
}

@Composable
fun AppUpdateModal(
    state: StudioUiState,
    palette: StudioPalette,
    onCheckNow: () -> Unit,
    onSaveRepo: (String) -> Unit,
    onUpdateNow: (AppUpdateInfo) -> Unit,
    onOpenReleasePage: (String) -> Unit,
    onClose: () -> Unit,
) {
    var repoDraft by remember(state.githubRepo) { mutableStateOf(state.githubRepo) }
    val upd = state.availableUpdate

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 18.dp)
            .clip(RoundedCornerShape(22.dp))
            .background(palette.panelStrong)
            .border(1.dp, palette.border, RoundedCornerShape(22.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column {
                Text("App Updates", fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                Text(
                    "Installed: v${state.appVersionName} (Build #${state.appVersionCode})",
                    fontSize = 11.sp,
                    color = palette.textSecondary,
                )
            }
            Text(
                "Done",
                color = palette.accent,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.clickable(onClick = onClose).padding(6.dp),
            )
        }

        // Status Card
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(14.dp))
                .background(palette.surfaceMuted)
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Text(
                when {
                    state.updateChecking -> "Checking GitHub Releases…"
                    state.updateStatus == UpdateCheckStatus.UPDATE_AVAILABLE && upd != null ->
                        "Update v${upd.versionName} (#${upd.buildNumber}) Ready"
                    state.updateStatus == UpdateCheckStatus.UP_TO_DATE -> "You're up to date"
                    state.updateStatus == UpdateCheckStatus.ERROR -> "Check failed"
                    else -> "Ready to check for updates"
                },
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = if (state.updateStatus == UpdateCheckStatus.UPDATE_AVAILABLE) palette.accent else palette.textPrimary,
            )
            if (state.updateMessage.isNotBlank()) {
                Text(state.updateMessage, fontSize = 11.sp, color = palette.textSecondary)
            }
            if (upd != null) {
                Text(upd.releaseNotes, fontSize = 11.5.sp, color = palette.textPrimary)
                val sz = formatBuildSizeBytes(upd.assetSizeBytes)
                if (sz.isNotEmpty() || upd.shortSha.isNotEmpty()) {
                    Text(
                        listOfNotNull(upd.shortSha.takeIf { it.isNotEmpty() }, sz.takeIf { it.isNotEmpty() }).joinToString(" · "),
                        fontSize = 10.sp,
                        color = palette.textSecondary,
                    )
                }
                if (state.updateDownloading) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(4.dp)
                            .clip(RoundedCornerShape(4.dp))
                            .background(palette.sliderTrack),
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(state.updateDownloadProgress.coerceIn(0.03f, 1f))
                                .height(4.dp)
                                .clip(RoundedCornerShape(4.dp))
                                .background(palette.accent),
                        )
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    StudioChip(
                        label = if (state.updateDownloading) "Downloading ${(state.updateDownloadProgress * 100f).toInt()}%" else "Update Now",
                        selected = true,
                        palette = palette,
                        onClick = { if (!state.updateDownloading) onUpdateNow(upd) },
                        modifier = Modifier.weight(1f),
                    )
                    StudioChip(
                        label = "Release Page",
                        selected = false,
                        palette = palette,
                        onClick = { onOpenReleasePage(upd.releaseUrl) },
                    )
                }
            }
        }

        // Repo Config
        Text("GitHub Release Repo", fontSize = 12.sp, fontWeight = FontWeight.Medium, color = palette.textPrimary)
        OutlinedTextField(
            value = repoDraft,
            onValueChange = { repoDraft = it },
            singleLine = true,
            placeholder = { Text(DEFAULT_GITHUB_REPO, fontSize = 12.sp) },
            modifier = Modifier.fillMaxWidth(),
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            StudioChip(
                label = "Save Repo",
                selected = false,
                palette = palette,
                onClick = { onSaveRepo(repoDraft) },
                modifier = Modifier.weight(0.8f),
            )
            StudioChip(
                label = if (state.updateChecking) "Checking…" else "Check Now",
                selected = true,
                palette = palette,
                onClick = {
                    if (repoDraft.trim() != state.githubRepo.trim()) onSaveRepo(repoDraft)
                    if (!state.updateChecking) onCheckNow()
                },
                modifier = Modifier.weight(1f),
            )
        }
    }
}

@Composable
fun StudioFeedbackModal(
    state: StudioUiState,
    palette: StudioPalette,
    appContextSummary: String,
    onCaptureCanvas: () -> Unit,
    onSaveAndSendEmail: (LocalFeedbackEntry) -> Unit,
    onSaveAndOpenGithub: (LocalFeedbackEntry) -> Unit,
    onSaveOnly: (LocalFeedbackEntry) -> Unit,
    onDeleteEntry: (String) -> Unit,
    onClose: () -> Unit,
) {
    var tab by remember { mutableStateOf("form") }
    var selectedCats by remember { mutableStateOf(setOf("brushes")) }
    var rating by remember { mutableIntStateOf(4) }
    var priority by remember { mutableStateOf("drawing_feel") }
    var notes by remember { mutableStateOf("") }
    var sentBanner by remember { mutableStateOf(false) }

    val dateFmt = remember { SimpleDateFormat("MMM d, h:mm a", Locale.getDefault()) }

    val cardSpecs = remember {
        listOf(
            Triple("brushes", "Brushes & Blending", "Stroke feel, wet paint, smudge"),
            Triple("spen", "S Pen & Gestures", "Pressure, tilt, palm rejection"),
            Triple("mobile_ui", "Menus & Scale", "Button layout, settings, scale"),
            Triple("canvas", "Canvas & Guides", "Zoom/rotate locks, grid, ruler"),
            Triple("layers", "Layers & Masks", "Blend modes, clipping, masks"),
            Triple("performance", "Speed & Smoothness", "Lag, frame rate, load time"),
            Triple("import_export", "Import & Export", "Brush bundles, PSD, PNG, JPG"),
            Triple("feature_idea", "New Feature Idea", "Tools or workflows you want"),
        )
    }

    val sheetShape = RoundedCornerShape(topStart = 26.dp, topEnd = 26.dp)
    val coralBg = if (palette.isDark) palette.accentSoft else Color(0xFFFCEEE9)
    val coralBorder = if (palette.isDark) palette.accent else Color(0xFFF29F85)
    val cardUnselectedBg = if (palette.isDark) palette.surfaceMuted else Color(0xFFFAFAFC)
    val ctaBg = if (palette.isDark) Color(0xFFF4F4F6) else Color(0xFF141418)
    val ctaFg = if (palette.isDark) Color(0xFF141418) else Color.White

    fun makeEntry(via: String) = LocalFeedbackEntry(
        id = "fb_${System.currentTimeMillis()}",
        categories = selectedCats.toList().ifEmpty { listOf("feature_idea") },
        rating = rating,
        priority = priority,
        notes = notes.trim().take(1000),
        appContext = appContextSummary.take(240),
        sentVia = via,
        createdAtMs = System.currentTimeMillis(),
    )

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .widthIn(max = 520.dp)
            .shadow(22.dp, sheetShape)
            .clip(sheetShape)
            .background(palette.panelStrong)
            .border(1.dp, palette.border, sheetShape)
            .clickable(remember { MutableInteractionSource() }, null) {}
            .navigationBarsPadding(),
    ) {
        // Centered grab handle
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 10.dp, bottom = 6.dp),
            contentAlignment = Alignment.Center,
        ) {
            Box(
                modifier = Modifier
                    .width(42.dp)
                    .height(4.dp)
                    .clip(CircleShape)
                    .background(if (palette.isDark) palette.border else Color(0xFFD2D2D8)),
            )
        }

        // Header: Chat-Plus icon + Studio Feedback + New|Sent segmented pill + X
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 18.dp, end = 14.dp, top = 4.dp, bottom = 12.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.weight(1f),
            ) {
                FeedbackChatPlusGlyph(color = palette.accent, modifier = Modifier.size(20.dp))
                Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                    Text(
                        "Studio Feedback",
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        color = palette.textPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        "Tell us what to improve next",
                        fontSize = 11.5.sp,
                        color = palette.textSecondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    modifier = Modifier
                        .clip(RoundedCornerShape(14.dp))
                        .background(palette.surfaceMuted)
                        .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                        .padding(3.dp),
                    horizontalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    listOf("form" to "New", "history" to "Sent").forEach { (id, label) ->
                        val active = tab == id
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(11.dp))
                                .then(if (active) Modifier.shadow(2.dp, RoundedCornerShape(11.dp)) else Modifier)
                                .background(if (active) palette.panelStrong else Color.Transparent)
                                .clickable { tab = id }
                                .padding(horizontal = 13.dp, vertical = 6.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                label,
                                fontSize = 12.sp,
                                fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                                color = if (active) palette.textPrimary else palette.textSecondary,
                            )
                        }
                    }
                }
                Box(
                    modifier = Modifier
                        .size(32.dp)
                        .clip(CircleShape)
                        .clickable(onClick = onClose),
                    contentAlignment = Alignment.Center,
                ) {
                    FeedbackCloseGlyph(color = palette.textSecondary, modifier = Modifier.size(16.dp))
                }
            }
        }

        Box(Modifier.fillMaxWidth().height(1.dp).background(palette.border))

        if (tab == "form") {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 420.dp)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 18.dp, vertical = 14.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                if (sentBanner) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(coralBg)
                            .border(1.dp, coralBorder, RoundedCornerShape(12.dp))
                            .padding(horizontal = 12.dp, vertical = 9.dp),
                    ) {
                        Text(
                            "Feedback saved to history — thank you!",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.accent,
                        )
                    }
                }

                // Section 1: 2x4 Category cards
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "1. What would you like improved?",
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.textPrimary,
                    )
                    Text(
                        "${selectedCats.size}/6 selected",
                        fontSize = 12.sp,
                        color = palette.textSecondary,
                    )
                }

                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    cardSpecs.chunked(2).forEach { rowSpecs ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            rowSpecs.forEach { (id, title, subtitle) ->
                                val isSel = id in selectedCats
                                Column(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(15.dp))
                                        .background(if (isSel) coralBg else cardUnselectedBg)
                                        .border(
                                            width = if (isSel) 1.2.dp else 1.dp,
                                            color = if (isSel) coralBorder else palette.border,
                                            shape = RoundedCornerShape(15.dp),
                                        )
                                        .clickable {
                                            selectedCats = if (isSel) {
                                                if (selectedCats.size > 1) selectedCats - id else selectedCats
                                            } else {
                                                if (selectedCats.size < 6) selectedCats + id else selectedCats
                                            }
                                        }
                                        .padding(horizontal = 12.dp, vertical = 10.dp),
                                    verticalArrangement = Arrangement.spacedBy(3.dp),
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            title,
                                            fontSize = 12.5.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = palette.textPrimary,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.weight(1f),
                                        )
                                        if (isSel) {
                                            Text(
                                                "✓",
                                                fontSize = 13.sp,
                                                fontWeight = FontWeight.Bold,
                                                color = palette.accent,
                                                modifier = Modifier.padding(start = 4.dp),
                                            )
                                        }
                                    }
                                    Text(
                                        subtitle,
                                        fontSize = 11.sp,
                                        color = palette.textSecondary,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }
                    }
                }

                // Section 2: Smoothness star rating cards
                Spacer(Modifier.height(2.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        "2. How smooth does the app feel right now?",
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.textPrimary,
                    )
                    Text(
                        "$rating/5",
                        fontSize = 12.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        fontFamily = FontFamily.Monospace,
                        color = palette.accent,
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    for (s in 1..5) {
                        val active = s <= rating
                        Row(
                            modifier = Modifier
                                .weight(1f)
                                .height(46.dp)
                                .clip(RoundedCornerShape(13.dp))
                                .background(if (active) coralBg else cardUnselectedBg)
                                .border(
                                    width = if (active) 1.2.dp else 1.dp,
                                    color = if (active) coralBorder else palette.border,
                                    shape = RoundedCornerShape(13.dp),
                                )
                                .clickable { rating = s },
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            FeedbackStarGlyph(
                                filled = active,
                                color = if (active) palette.accent else palette.textSecondary,
                                modifier = Modifier.size(15.dp),
                            )
                            Spacer(Modifier.width(4.dp))
                            Text(
                                "$s",
                                fontSize = 12.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (active) palette.accent else palette.textPrimary,
                            )
                        }
                    }
                }

                // Section 3 (below the fold): Priority, notes, snapshot & secondary send options
                Spacer(Modifier.height(4.dp))
                Text(
                    "3. Top Priority & Details (Optional)",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = palette.textPrimary,
                )
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    FEEDBACK_PRIORITIES.forEach { opt ->
                        StudioChip(
                            label = opt.label,
                            selected = priority == opt.id,
                            palette = palette,
                            onClick = { priority = opt.id },
                            modifier = Modifier,
                        )
                    }
                }

                OutlinedTextField(
                    value = notes,
                    onValueChange = { if (it.length <= 1000) notes = it },
                    minLines = 3,
                    maxLines = 5,
                    placeholder = {
                        Text(
                            "Tell us what feels great, what broke, or what tool you want next…",
                            fontSize = 12.sp,
                        )
                    },
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        if (state.feedbackCaptureBitmap != null) "Canvas snapshot attached" else "Optional canvas snapshot",
                        fontSize = 11.5.sp,
                        color = palette.textSecondary,
                    )
                    StudioChip(
                        label = if (state.feedbackCaptureBitmap != null) "Retake" else "Capture Canvas",
                        selected = state.feedbackCaptureBitmap != null,
                        palette = palette,
                        onClick = onCaptureCanvas,
                        modifier = Modifier,
                    )
                }

                state.feedbackCaptureBitmap?.let { bmp ->
                    Image(
                        bitmap = bmp.asImageBitmap(),
                        contentDescription = "Canvas snapshot",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(110.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .border(1.dp, palette.border, RoundedCornerShape(12.dp)),
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    StudioChip(
                        label = "GitHub Issue",
                        selected = false,
                        palette = palette,
                        onClick = {
                            onSaveAndOpenGithub(makeEntry("GitHub"))
                            notes = ""
                            sentBanner = true
                        },
                        modifier = Modifier.weight(1f),
                    )
                    StudioChip(
                        label = "Save Locally",
                        selected = false,
                        palette = palette,
                        onClick = {
                            onSaveOnly(makeEntry("Saved"))
                            notes = ""
                            sentBanner = true
                        },
                        modifier = Modifier.weight(1f),
                    )
                }

                Text(
                    appContextSummary,
                    fontSize = 10.sp,
                    color = palette.textSecondary,
                )
            }

            // Sticky footer with dark solid pill CTA matching screenshot
            Box(Modifier.fillMaxWidth().height(1.dp).background(palette.border))
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 18.dp, vertical = 14.dp),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(ctaBg)
                        .clickable {
                            onSaveAndSendEmail(makeEntry("Email"))
                            notes = ""
                            sentBanner = true
                        },
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    FeedbackSendGlyph(color = ctaFg, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(8.dp))
                    Text(
                        "Send Studio Feedback",
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = ctaFg,
                    )
                }
            }
        } else {
            // Sent tab matching 121806
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 460.dp)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 18.dp, vertical = 16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (state.feedbackHistory.isEmpty()) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(18.dp))
                            .background(cardUnselectedBg)
                            .border(1.dp, palette.border, RoundedCornerShape(18.dp))
                            .padding(horizontal = 24.dp, vertical = 26.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        Text(
                            "No feedback sent from this device yet.\nShare what you want improved next.",
                            fontSize = 13.5.sp,
                            color = palette.textSecondary,
                            textAlign = TextAlign.Center,
                            lineHeight = 19.sp,
                        )
                        Row(
                            modifier = Modifier
                                .height(44.dp)
                                .clip(RoundedCornerShape(14.dp))
                                .background(ctaBg)
                                .clickable { tab = "form" }
                                .padding(horizontal = 22.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            FeedbackSendGlyph(color = ctaFg, modifier = Modifier.size(15.dp))
                            Spacer(Modifier.width(8.dp))
                            Text(
                                "Write Studio Feedback",
                                fontSize = 13.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = ctaFg,
                            )
                        }
                    }
                } else {
                    state.feedbackHistory.forEach { item ->
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(cardUnselectedBg)
                                .border(1.dp, palette.border, RoundedCornerShape(14.dp))
                                .padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    "${"★".repeat(item.rating)} · ${item.sentVia} · ${dateFmt.format(Date(item.createdAtMs))}",
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = palette.textPrimary,
                                )
                                Text(
                                    "Delete",
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Medium,
                                    color = palette.danger,
                                    modifier = Modifier.clickable { onDeleteEntry(item.id) }.padding(4.dp),
                                )
                            }
                            if (item.notes.isNotBlank()) {
                                Text(item.notes, fontSize = 12.sp, color = palette.textPrimary)
                            }
                            Text(
                                item.categories.joinToString(" · "),
                                fontSize = 10.5.sp,
                                color = palette.accent,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun FeedbackChatPlusGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val sw = w * 0.09f
        val path = Path().apply {
            moveTo(w * 0.14f, h * 0.18f)
            lineTo(w * 0.86f, h * 0.18f)
            lineTo(w * 0.86f, h * 0.72f)
            lineTo(w * 0.42f, h * 0.72f)
            lineTo(w * 0.22f, h * 0.88f)
            lineTo(w * 0.22f, h * 0.72f)
            lineTo(w * 0.14f, h * 0.72f)
            close()
        }
        drawPath(path, color = color, style = Stroke(width = sw, cap = StrokeCap.Round, join = StrokeJoin.Round))
        // Plus inside bubble
        drawLine(color, Offset(w * 0.50f, h * 0.33f), Offset(w * 0.50f, h * 0.57f), sw, StrokeCap.Round)
        drawLine(color, Offset(w * 0.38f, h * 0.45f), Offset(w * 0.62f, h * 0.45f), sw, StrokeCap.Round)
    }
}

@Composable
private fun FeedbackCloseGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val sw = w * 0.11f
        drawLine(color, Offset(w * 0.22f, h * 0.22f), Offset(w * 0.78f, h * 0.78f), sw, StrokeCap.Round)
        drawLine(color, Offset(w * 0.78f, h * 0.22f), Offset(w * 0.22f, h * 0.78f), sw, StrokeCap.Round)
    }
}

@Composable
private fun FeedbackStarGlyph(filled: Boolean, color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val cx = size.width * 0.5f
        val cy = size.height * 0.52f
        val outerR = size.minDimension * 0.44f
        val innerR = outerR * 0.44f
        val path = Path()
        for (i in 0 until 10) {
            val angle = Math.toRadians(-90.0 + i * 36.0)
            val r = if (i % 2 == 0) outerR else innerR
            val x = cx + (r * kotlin.math.cos(angle)).toFloat()
            val y = cy + (r * kotlin.math.sin(angle)).toFloat()
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        path.close()
        if (filled) {
            drawPath(path, color = color, style = Fill)
        } else {
            drawPath(path, color = color, style = Stroke(width = size.minDimension * 0.09f, join = StrokeJoin.Round))
        }
    }
}

@Composable
private fun FeedbackSendGlyph(color: Color, modifier: Modifier = Modifier) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val sw = w * 0.10f
        // Bracket + arrow right icon matching the CTA glyph
        val bracket = Path().apply {
            moveTo(w * 0.52f, h * 0.18f)
            lineTo(w * 0.82f, h * 0.18f)
            lineTo(w * 0.82f, h * 0.82f)
            lineTo(w * 0.52f, h * 0.82f)
        }
        drawPath(bracket, color = color, style = Stroke(width = sw, cap = StrokeCap.Round, join = StrokeJoin.Round))
        drawLine(color, Offset(w * 0.16f, h * 0.50f), Offset(w * 0.62f, h * 0.50f), sw, StrokeCap.Round)
        val arrow = Path().apply {
            moveTo(w * 0.45f, h * 0.32f)
            lineTo(w * 0.63f, h * 0.50f)
            lineTo(w * 0.45f, h * 0.68f)
        }
        drawPath(arrow, color = color, style = Stroke(width = sw, cap = StrokeCap.Round, join = StrokeJoin.Round))
    }
}

