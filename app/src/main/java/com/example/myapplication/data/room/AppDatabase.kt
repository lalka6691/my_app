package com.example.myapplication.data.room

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import com.example.myapplication.data.room.dao.IncidentDao
import com.example.myapplication.data.room.dao.DayDao
import com.example.myapplication.data.room.dao.NoteDao
import com.example.myapplication.data.room.dao.PendingNoteDao
import com.example.myapplication.data.room.entities.DayEntity
import com.example.myapplication.data.room.entities.IncidentEntity
import com.example.myapplication.data.room.entities.NoteEntity
import com.example.myapplication.data.room.entities.PendingNoteEntity

@Database(
    entities = [PendingNoteEntity::class, DayEntity::class, NoteEntity::class, IncidentEntity::class],
    version = 2,
    exportSchema = false
)
abstract class AppDatabase : RoomDatabase() {
    abstract fun pendingNoteDao(): PendingNoteDao
    abstract fun dayDao(): DayDao
    abstract fun noteDao(): NoteDao
    abstract fun incidentDao(): IncidentDao

    companion object {
        @Volatile
        private var INSTANCE: AppDatabase? = null

        fun getDatabase(context: Context): AppDatabase {
            return INSTANCE ?: synchronized(this) {
                val instance = Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    "voicelife_database"
                )
                    .fallbackToDestructiveMigration()
                    .build()
                INSTANCE = instance
                instance
            }
        }
    }
}