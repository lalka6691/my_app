package com.example.myapplication.data.room.entities

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey

@Entity(
    tableName = "incidents",
    foreignKeys = [
        ForeignKey(
            entity = PendingNoteEntity::class,
            parentColumns = ["id"],
            childColumns = ["pendingNoteId"],
            onDelete = ForeignKey.CASCADE
        )
    ],
    indices = [Index("pendingNoteId"), Index("logicalDate")]
)
data class IncidentEntity(
    @PrimaryKey(autoGenerate = true)
    val id: Int = 0,
    val pendingNoteId: Int,
    val logicalDate: String,
    val title: String? = null,
    val description: String? = null,
    val createdAt: String = java.time.Instant.now().toString(),
    val isResolved: Boolean = false
)