package com.example.myapplication.data.room.entities

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "pending_notes")
data class PendingNoteEntity(
    @PrimaryKey(autoGenerate = true)
    val id: Int = 0,
    val fileHash: String,
    val filePath: String,
    val recordedAt: String,
    val transcript: String? = null,
    val status: String = "QUEUED",
    val createdAt: String = java.time.Instant.now().toString(),
    val serverResponse: String? = null
)