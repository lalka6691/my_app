package com.example.myapplication.data.room.dao

import androidx.room.*
import com.example.myapplication.data.room.entities.DayEntity

@Dao
interface DayDao {
    @Upsert
    suspend fun upsert(day: DayEntity)

    @Upsert
    suspend fun upsertAll(days: List<DayEntity>)

    @Query("SELECT * FROM days WHERE logicalDate = :date")
    suspend fun getDay(date: String): DayEntity?

    @Query("SELECT * FROM days ORDER BY logicalDate DESC")
    suspend fun getAllDays(): List<DayEntity>

    @Query("DELETE FROM days")
    suspend fun deleteAll()

    @Query("SELECT * FROM days WHERE logicalDate BETWEEN :startDate AND :endDate ORDER BY logicalDate DESC")
    suspend fun getDaysInRange(startDate: String, endDate: String): List<DayEntity>

    @Query("SELECT COUNT(*) FROM days")
    suspend fun countDays(): Int
}