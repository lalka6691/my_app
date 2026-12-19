package com.example.myapplication.data.network

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class DayResponse(
    @SerialName("date") val date: String,
    @SerialName("day_color") val dayColor: String,
    @SerialName("micro_summary") val microSummary: String,
    @SerialName("wake_up") val wakeUp: WakeUp?,
    @SerialName("morning") val morning: String?,
    @SerialName("afternoon") val afternoon: String?,
    @SerialName("evening") val evening: String?,
    @SerialName("hygiene") val hygiene: List<String>,
    @SerialName("location") val location: String?,
    @SerialName("games") val games: List<Game>,
    @SerialName("expenses") val expenses: List<Expense>,
    @SerialName("health") val health: List<HealthItem>,
    @SerialName("misc") val misc: String?,
    @SerialName("needs_review") val needsReview: Boolean,
    @SerialName("facts_to_check") val factsToCheck: List<String>,
    @SerialName("dreams") val dreams: List<Dream>
) {
    @Serializable
    data class WakeUp(
        @SerialName("time") val time: String?,
        @SerialName("sleep_quality") val sleepQuality: String?,
        @SerialName("notes") val notes: String?
    )

    @Serializable
    data class Game(
        @SerialName("title") val title: String,
        @SerialName("status") val status: String?,
        @SerialName("with_whom") val withWhom: String?,
        @SerialName("impression") val impression: String?
    )

    @Serializable
    data class Expense(
        @SerialName("item") val item: String,
        @SerialName("cost") val cost: String?,
        @SerialName("note") val note: String?
    )

    @Serializable
    data class HealthItem(
        @SerialName("topic") val topic: String,
        @SerialName("details") val details: String?
    )

    @Serializable
    data class Dream(
        @SerialName("text") val text: String,
        @SerialName("lucid") val lucid: Boolean?,
        @SerialName("emotions") val emotions: String?
    )
}

@Serializable
data class UploadResponse(
    @SerialName("status") val status: String,
    @SerialName("message") val message: String?,
    @SerialName("day") val day: DayResponse?
)

@Serializable
data class HealthResponse(
    @SerialName("status") val status: String
)