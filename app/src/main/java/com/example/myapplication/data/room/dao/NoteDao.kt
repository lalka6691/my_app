package com.example.myapplication.data.room.dao

import androidx.room.*
import com.example.myapplication.data.room.entities.NoteEntity

@Dao
interface NoteDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(note: NoteEntity): Long

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAll(notes: List<NoteEntity>)

    @Query("SELECT * FROM notes WHERE logicalDate = :date ORDER BY recorded_at DESC")
    suspend fun getNotesForDay(date: String): List<NoteEntity>

    @Query("DELETE FROM notes")
    suspend fun deleteAll()
}