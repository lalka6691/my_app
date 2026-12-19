package com.example.myapplication.utils

import android.content.Context
import androidx.work.ListenableWorker
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.example.myapplication.di.AppModule
import com.example.myapplication.data.network.ApiClient
import com.example.myapplication.data.network.ApiService
import com.example.myapplication.data.room.AppDatabase
import com.example.myapplication.data.room.entities.DayEntity
import com.example.myapplication.data.repository.AppRepository
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody
import java.io.File

class SyncWorker(context: Context, params: WorkerParameters) : Worker(context, params) {

    override fun doWork(): Result {
        try {
            AppModule.init(applicationContext)
            val repository = AppModule.repository
            val api: ApiService = ApiClient.create(applicationContext)

            // 1. Ping health
            val health = api.health().execute()
            if (!health.isSuccessful || health.body()?.status != "ok") {
                return Result.failure()
            }

            // 2. Upload queued notes
            val queued = repository.getQueuedPendingNotes()
            for (note in queued) {
                repository.updatePendingNoteStatus(note.id, "SENDING")
                try {
                    val file = File(note.filePath)
                    if (!file.exists()) {
                        repository.markPendingNoteError(note.id, "File not found")
                        continue
                    }
                    val requestFile = file.asRequestBody("audio/m4a".toMediaType())
                    val part = MultipartBody.Part.createFormData("file", file.name, requestFile)
                    val recordedAt = RequestBody.create(note.recordedAt, "text/plain".toMediaType())
                    val response = api.uploadAudio(part, recordedAt).execute()
                    if (response.isSuccessful) {
                        val body = response.body()
                        repository.markPendingNoteSent(note.id, body?.message ?: "", body?.day?.toString() ?: "")
                        // Save day to local DB if server returned one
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
            }

            // 3. Process inbox on server
            api.processInbox().execute()

            // 4. Refresh days from server
            val days = api.getDays().execute()
            if (days.isSuccessful) {
                days.body()?.forEach { dayResponse ->
                    repository.upsertDay(DayEntity(
                        logicalDate = dayResponse.date,
                        dayColor = dayResponse.dayColor,
                        microSummary = dayResponse.microSummary,
                        wakeUp = dayResponse.wakeUp?.let { w ->
                            "{\"time\":\"${w.time}\",\"sleep_quality\":\"${w.sleepQuality}\",\"notes\":\"${w.notes}\"}"
                        },
                        morning = dayResponse.morning,
                        afternoon = dayResponse.afternoon,
                        evening = dayResponse.evening,
                        hygiene = dayResponse.hygiene.joinToString(","),
                        location = dayResponse.location,
                        games = dayResponse.games.joinToString(",") { it.title },
                        expenses = dayResponse.expenses.joinToString(",") { it.item },
                        health = dayResponse.health.joinToString(",") { it.topic },
                        misc = dayResponse.misc,
                        needsReview = if (dayResponse.needsReview) 1 else 0,
                        factsToCheck = dayResponse.factsToCheck.joinToString(","),
                        dreams = dayResponse.dreams.joinToString(",") { it.text }
                    ))
                }
            }

            return Result.success()
        } catch (e: Exception) {
            return Result.failure()
        }
    }
}