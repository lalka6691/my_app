package com.example.myapplication.data.room.entities

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "days")
data class DayEntity(
    @PrimaryKey
    val logicalDate: String,
    val dayColor: String? = null,
    val microSummary: String? = null,
    val wakeUp: String? = null,
    val morning: String? = null,
    val afternoon: String? = null,
    val evening: String? = null,
    val hygiene: String? = null,
    val location: String? = null,
    val games: String? = null,
    val expenses: String? = null,
    val health: String? = null,
    val misc: String? = null,
    val needsReview: Int = 0,
    val factsToCheck: String? = null,
    val dreams: String? = null,
    val updatedAt: String = java.time.Instant.now().toString()
)