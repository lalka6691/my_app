package com.example.myapplication.data.room.entities

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "notes")
data class NoteEntity(
    @PrimaryKey(autoGenerate = true)
    val id: Int = 0,
    val logicalDate: String,
    val recordedAt: String,
    val transcript: String,
    val audioUrl: String? = null
)