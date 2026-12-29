package com.example.myapplication.utils

import android.content.Context
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.example.myapplication.di.AppModule
import com.example.myapplication.data.network.ApiClient
import com.example.myapplication.data.network.ApiService
import com.example.myapplication.data.room.entities.DayEntity
import com.example.myapplication.data.repository.AppRepository
import okhttp3.MediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody
import java.io.File
import kotlinx.coroutines.runBlocking

class SyncWorker(context: Context, params: WorkerParameters) : Worker(context, params) {

    override fun doWork(): Result {
        return runBlocking {
            try {
                AppModule.init(applicationContext)
                val repository = AppModule.repository
                val api: ApiService = ApiClient.create(applicationContext)

                val health = api.health().execute()
                if (!health.isSuccessful || health.body()?.status != "ok") {
                    return@runBlocking Result.failure()
                }

                val queued = repository.getQueuedPendingNotes()
                for (note in queued) {
                    repository.updatePendingNoteStatus(note.id, "SENDING")
                    try {
                        val file = File(note.filePath)
                        if (!file.exists()) {
                            repository.markPendingNoteError(note.id, "File not found")
                            continue
                        }
                        val requestFile = RequestBody.create(@Suppress("DEPRECATION") MediaType.parse("audio/m4a")!!, file)
                        val part = MultipartBody.Part.createFormData("file", file.name, requestFile)
                        val recordedAt = RequestBody.create(@Suppress("DEPRECATION") MediaType.parse("text/plain")!!, note.recordedAt)
                        val response = api.uploadAudio(part, recordedAt).execute()
                        if (response.isSuccessful) {
                            val body = response.body()
                            repository.markPendingNoteSent(note.id, body?.message ?: "", body?.day?.toString() ?: "")
                            response.body()?.day?.let { day ->
                                repository.upsertDay(DayEntity(
                                    logicalDate = day.date,
                                    dayColor = day.dayColor,
                                    microSummary = day.microSummary,
                                    wakeUp = day.wakeUp?.let { w ->
                                        "{\"time\":\"${w.time}\",\"sleep_quality\":\"${w.sleepQuality}\",\"notes\":\"${w.notes}\"}"
                                    },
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

                api.processInbox().execute()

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

                return@runBlocking Result.success()
            } catch (e: Exception) {
                return@runBlocking Result.failure()
            }
        }
    }
}
