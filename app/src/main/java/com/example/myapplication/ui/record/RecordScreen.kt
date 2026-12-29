package com.example.myapplication.ui.record

import android.Manifest
import android.content.pm.PackageManager
import android.media.MediaRecorder
import android.os.SystemClock
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.compose.foundation.clickable
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.sp
import com.example.myapplication.R
import com.example.myapplication.data.network.ApiClient
import com.example.myapplication.data.network.ApiService
import com.example.myapplication.data.room.entities.PendingNoteEntity
import com.example.myapplication.data.repository.AppRepository
import com.example.myapplication.di.AppModule
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors

@Composable
fun RecordScreen(
    onCalendarClick: () -> Unit,
    onDayCardClick: (String) -> Unit,
    repository: AppRepository
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val repository: AppRepository = AppModule.repository
    val api: ApiService = ApiClient.create(context)

    var permissionGranted by remember { mutableStateOf(false) }
    val requestPermissionLauncher = rememberLauncherForActivityResult(
        RequestPermission(Manifest.permission.RECORD_AUDIO)
    ) { granted -> permissionGranted = granted }
    var isRecording by remember { mutableStateOf(false) }
    var mediaRecorder by remember { mutableStateOf<MediaRecorder?>(null) }
    var recordingStartTime by remember { mutableStateOf(0L) }
    var elapsedMillis by remember { mutableStateOf(0L) }
    var pendingNotes by remember { mutableStateOf<List<PendingNoteEntity>>(emptyList()) }
    var isUploading by remember { mutableStateOf(false) }

    fun statusIcon(status: String) = when (status) {
        "QUEUED" -> "🕒"; "SENDING" -> "📤"; "SENT" -> "✅"; "ERROR" -> "❌"; "SYNCED" -> "🔄"; else -> "❓"
    }
    fun statusColor(status: String) = when (status) {
        "QUEUED" -> Color(0xFFFFA000); "SENDING" -> Color(0xFF2196F3); "SENT" -> Color(0xFF4CAF50)
        "ERROR" -> Color(0xFFF44336); "SYNCED" -> Color(0xFF9C27B0); else -> Color(0xFF757575)
    }
    val timerText = remember(elapsedMillis) {
        val s = elapsedMillis / 1000
        String.format(Locale.getDefault(), "%02d:%02d", s / 60, s % 60)
    }

    fun startRecording() {
        if (!permissionGranted) { requestPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO); return }
        val dir = context.getExternalFilesDir(null) ?: context.cacheDir
        val file = File(dir, "voice_${SimpleDateFormat("yyyyMMdd_HHmmss", Locale.getDefault()).format(Date())}.m4a")
        MediaRecorder().apply {
            setAudioSource(MediaRecorder.AudioSource.MIC)
            setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            setOutputFile(file.absolutePath)
            prepare(); start()
        }.also { mediaRecorder = it }
        isRecording = true; recordingStartTime = SystemClock.elapsedRealtime()
        scope.launch { while (isRecording) { elapsedMillis = SystemClock.elapsedRealtime() - recordingStartTime; delay(500) } }
        scope.launch {
            repository.insertPendingNote(PendingNoteEntity(
                fileHash = "", filePath = file.absolutePath,
                recordedAt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.getDefault()).format(Date()),
                status = "QUEUED",
                createdAt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.getDefault()).format(Date())
            ))
            pendingNotes = repository.getAllPendingNotes()
        }
    }

    fun stopRecording() {
        mediaRecorder?.apply { stop(); reset(); release() }
        mediaRecorder = null; isRecording = false; elapsedMillis = 0L
    }

    fun sendAll() = scope.launch {
        isUploading = true
        val queued = repository.getQueuedPendingNotes()
        for (note in queued) {
            repository.updatePendingNoteStatus(note.id, "SENDING")
            pendingNotes = repository.getAllPendingNotes()
            try {
                val file = File(note.filePath)
                if (!file.exists()) {
                    repository.markPendingNoteError(note.id, "File not found")
                    pendingNotes = repository.getAllPendingNotes()
                    continue
                }
                val requestFile = file.asRequestBody("audio/m4a".toMediaType())
                val part = MultipartBody.Part.createFormData("file", file.name, requestFile)
                val recordedAt = RequestBody.create(note.recordedAt, "text/plain".toMediaType())
                val response = api.uploadAudio(part, recordedAt).execute()
                if (response.isSuccessful) {
                    val body = response.body()
                    repository.markPendingNoteSent(note.id, body?.message ?: "", body?.day?.toString() ?: "")
                    response.body()?.day?.let { day ->
                        repository.upsertDay(com.example.myapplication.data.room.entities.DayEntity(
                            logicalDate = day.date,
                            dayColor = day.dayColor,
                            microSummary = day.microSummary,
                            wakeUp = day.wakeUp?.let { w -> "{\"time\":\"${w.time}\",\"sleep_quality\":\"${w.sleepQuality}\",\"notes\":\"${w.notes}\"}" },
                            morning = day.morning,
                            afternoon = day.afternoon,
                            evening = day.evening,
                            hygiene = day.hygiene.joinToString(","),
                            location = day.location,
                            games = day.games.joinToString(",") { it.title },
                            expenses = day.expenses.joinToString(",") { it.item },
                            health = day.health.joinToString(",") { it.topic },
                            misc = day.misc,
                            needsReview = if (day.needsReview) 1 else 0,
                            factsToCheck = day.factsToCheck.joinToString(","),
                            dreams = day.dreams.joinToString(",") { it.text }
                        ))
                    }
                } else {
                    repository.markPendingNoteError(note.id, "HTTP ${response.code()}")
                }
            } catch (e: Exception) {
                repository.markPendingNoteError(note.id, e.message ?: "Unknown error")
            }
            pendingNotes = repository.getAllPendingNotes()
        }
        isUploading = false
    }

    LaunchedEffect(Unit) {
        scope.launch { pendingNotes = repository.getAllPendingNotes() }
    }

    Column(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Box(
            modifier = Modifier.width(120.dp).height(120.dp)
                .background(shape = CircleShape, color = if (isRecording) Color.Red else Color(0xFF4CAF50))
                .clickable { if (isRecording) stopRecording() else startRecording() },
            contentAlignment = Alignment.Center
        ) {
            Icon(Icons.Default.Mic, contentDescription = null, Modifier.size(32.dp), tint = Color.White)
            Text(if (isRecording) "Стоп" else "Записать",
                Color.White, fontSize = 14.sp, fontWeight = FontWeight.Bold)
        }
        if (isRecording) {
            Text(timerText, style = MaterialTheme.typography.displaySmall, color = MaterialTheme.colorScheme.onSurface)
        }
        Text(if (isRecording) "Запись в процессе…" else "Готово к записи",
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Divider()
        Text("Очередь на отправку", style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onSurface)
        LazyColumn(modifier = Modifier.fillMaxSize(), contentPadding = PaddingValues(vertical = 4.dp)) {
            items(items = pendingNotes, key = { it.id }) { note ->
                Row(modifier = Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp)
                    .background(color = MaterialTheme.colorScheme.surfaceVariant, shape = RoundedCornerShape(8.dp)),
                    verticalAlignment = Alignment.CenterVertically) {
                    Text("${statusIcon(note.status)}  ${note.recordedAt.take(16)}",
                        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
                    Spacer(modifier = Modifier.weight(1f))
                    Text(note.status, style = MaterialTheme.typography.bodySmall, color = statusColor(note.status))
                }
            }
        }
        if (pendingNotes.isEmpty()) {
            Text("Нет неотправленных записей", style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Button(onClick = { sendAll() },
            enabled = pendingNotes.any { it.status == "QUEUED" || it.status == "ERROR" } && !isUploading,
            modifier = Modifier.align(Alignment.CenterHorizontally)) {
            Text(if (isUploading) "Отправка…" else "Отправить все")
        }
        Spacer(modifier = Modifier.height(8.dp))
        Button(onClick = onCalendarClick, modifier = Modifier.align(Alignment.CenterHorizontally)) {
            Text("Календарь")
        }
    }
}
