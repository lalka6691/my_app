package com.example.myapplication.di

import android.content.Context
import com.example.myapplication.data.room.AppDatabase
import com.example.myapplication.data.repository.AppRepository

object AppModule {
    private lateinit var appRepository: AppRepository

    fun init(context: Context) {
        val db = AppDatabase.getDatabase(context.applicationContext)
        appRepository = AppRepository.create(db)
    }

    val repository: AppRepository
        get() = appRepository
}