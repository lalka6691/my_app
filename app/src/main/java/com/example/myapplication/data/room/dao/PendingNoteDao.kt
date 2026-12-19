package com.example.myapplication.data.room.dao

import androidx.room.*
import com.example.myapplication.data.room.entities.PendingNoteEntity

@Dao
interface PendingNoteDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(pendingNote: PendingNoteEntity): Long

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAll(pendingNotes: List<PendingNoteEntity>)

    @Query("UPDATE pending_notes SET status = :status WHERE id = :id")
    suspend fun updateStatus(id: Int, status: String)

    @Query("UPDATE pending_notes SET transcript = :transcript, serverResponse = :response, status = 'SENT' WHERE id = :id")
    suspend fun markSent(id: Int, transcript: String, response: String)

    @Query("UPDATE pending_notes SET status = 'ERROR', serverResponse = :response WHERE id = :id")
    suspend fun markError(id: Int, response: String)

    @Query("DELETE FROM pending_notes WHERE id = :id")
    suspend fun deleteById(id: Int)

    @Query("DELETE FROM pending_notes WHERE status = 'SYNCED'")
    suspend fun deleteSynced()

    @Query("SELECT * FROM pending_notes ORDER BY created_at DESC")
    suspend fun getAll(): List<PendingNoteEntity>

    @Query("SELECT * FROM pending_notes WHERE status = 'QUEUED' ORDER BY created_at ASC")
    suspend fun getQueued(): List<PendingNoteEntity>

    @Query("SELECT COUNT(*) FROM pending_notes WHERE status != 'SYNCED'")
    suspend fun countUnsynced(): Int
}