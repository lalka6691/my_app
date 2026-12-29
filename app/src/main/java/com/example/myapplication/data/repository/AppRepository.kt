package com.example.myapplication.data.repository

import com.example.myapplication.data.room.AppDatabase
import com.example.myapplication.data.room.dao.DayDao
import com.example.myapplication.data.room.dao.IncidentDao
import com.example.myapplication.data.room.dao.NoteDao
import com.example.myapplication.data.room.dao.PendingNoteDao
import com.example.myapplication.data.room.entities.DayEntity
import com.example.myapplication.data.room.entities.IncidentEntity
import com.example.myapplication.data.room.entities.NoteEntity
import com.example.myapplication.data.room.entities.PendingNoteEntity
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow

class AppRepository(
    private val pendingNoteDao: PendingNoteDao,
    private val dayDao: DayDao,
    private val noteDao: NoteDao,
    private val incidentDao: IncidentDao
) {

    // --- Pending notes ---

    suspend fun insertPendingNote(note: PendingNoteEntity): Long =
        pendingNoteDao.insert(note)

    suspend fun updatePendingNoteStatus(id: Int, status: String) =
        pendingNoteDao.updateStatus(id, status)

    suspend fun markPendingNoteSent(id: Int, transcript: String, response: String) =
        pendingNoteDao.markSent(id, transcript, response)

    suspend fun markPendingNoteError(id: Int, response: String) =
        pendingNoteDao.markError(id, response)

    suspend fun deletePendingNote(id: Int) =
        pendingNoteDao.deleteById(id)

    suspend fun deleteSyncedPendingNotes() =
        pendingNoteDao.deleteSynced()

    suspend fun getAllPendingNotes(): List<PendingNoteEntity> =
        pendingNoteDao.getAll()

    suspend fun getQueuedPendingNotes(): List<PendingNoteEntity> =
        pendingNoteDao.getQueued()

    suspend fun countUnsyncedPendingNotes(): Int =
        pendingNoteDao.countUnsynced()

    val pendingNotesFlow: Flow<List<PendingNoteEntity>> = flow {
        emit(pendingNoteDao.getAll())
    }

    // --- Days ---

    suspend fun upsertDay(day: DayEntity) =
        dayDao.upsert(day)

    suspend fun upsertDays(days: List<DayEntity>) =
        dayDao.upsertAll(days)

    suspend fun getDay(date: String): DayEntity? =
        dayDao.getDay(date)

    suspend fun getAllDays(): List<DayEntity> =
        dayDao.getAllDays()

    suspend fun getDaysInRange(startDate: String, endDate: String): List<DayEntity> =
        dayDao.getDaysInRange(startDate, endDate)

    suspend fun deleteAllDays() =
        dayDao.deleteAll()

    val allDaysFlow: Flow<List<DayEntity>> = flow {
        emit(dayDao.getAllDays())
    }

    // --- Notes ---

    suspend fun insertNote(note: NoteEntity): Long =
        noteDao.insert(note)

    suspend fun insertNotes(notes: List<NoteEntity>) =
        noteDao.insertAll(notes)

    suspend fun getNotesForDay(date: String): List<NoteEntity> =
        noteDao.getNotesForDay(date)

    suspend fun deleteAllNotes() =
        noteDao.deleteAll()

    // --- Incidents ---

    suspend fun insertIncident(incident: IncidentEntity): Long =
        incidentDao.insert(incident)

    suspend fun insertIncidents(incidents: List<IncidentEntity>) =
        incidentDao.insertAll(incidents)

    suspend fun getIncidentsForDay(date: String): List<IncidentEntity> =
        incidentDao.getIncidentsForDay(date)

    suspend fun getAllIncidents(): List<IncidentEntity> =
        incidentDao.getAllIncidents()

    suspend fun getUnresolvedIncidents(): List<IncidentEntity> =
        incidentDao.getUnresolvedIncidents()

    suspend fun markIncidentResolved(id: Int) =
        incidentDao.markResolved(id)

    suspend fun deleteIncident(id: Int) =
        incidentDao.deleteById(id)

    suspend fun getIncidentByNoteId(noteId: Int): IncidentEntity? =
        incidentDao.getIncidentByNoteId(noteId)

    companion object {
        fun create(database: AppDatabase): AppRepository =
            AppRepository(
                pendingNoteDao = database.pendingNoteDao(),
                dayDao = database.dayDao(),
                noteDao = database.noteDao(),
                incidentDao = database.incidentDao()
            )
    }
}