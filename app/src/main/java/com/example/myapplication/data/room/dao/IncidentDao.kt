package com.example.myapplication.data.room.dao

import androidx.room.*
import com.example.myapplication.data.room.entities.IncidentEntity

@Dao
interface IncidentDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(incident: IncidentEntity): Long

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAll(incidents: List<IncidentEntity>)

    @Query("UPDATE incidents SET isResolved = 1 WHERE id = :id")
    suspend fun markResolved(id: Int)

    @Query("DELETE FROM incidents WHERE id = :id")
    suspend fun deleteById(id: Int)

    @Query("SELECT * FROM incidents WHERE logicalDate = :date ORDER BY createdAt DESC")
    suspend fun getIncidentsForDay(date: String): List<IncidentEntity>

    @Query("SELECT * FROM incidents ORDER BY createdAt DESC")
    suspend fun getAllIncidents(): List<IncidentEntity>

    @Query("SELECT * FROM incidents WHERE isResolved = 0 ORDER BY createdAt DESC")
    suspend fun getUnresolvedIncidents(): List<IncidentEntity>

    @Query("SELECT * FROM incidents WHERE pendingNoteId = :noteId")
    suspend fun getIncidentByNoteId(noteId: Int): IncidentEntity?
}