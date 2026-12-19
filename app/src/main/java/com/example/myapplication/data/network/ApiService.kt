package com.example.myapplication.data.network

import okhttp3.MultipartBody
import okhttp3.RequestBody
import retrofit2.Call
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.Multipart
import retrofit2.http.PART
import retrofit2.http.PUT
import retrofit2.http.Path
import retrofit2.http.Query

interface ApiService {

    @GET("/health")
    fun health(): Call<HealthResponse>

    @Multipart
    @POST("/upload")
    fun uploadAudio(
        @PART file: MultipartBody.Part,
        @PART recordedAt: RequestBody
    ): Call<UploadResponse>

    @POST("/process")
    fun processInbox(): Call<Void>

    @GET("/days")
    fun getDays(): Call<List<DayResponse>>

    @GET("/days/{date}")
    fun getDay(@Path("date") date: String): Call<DayResponse>

    @PUT("/days/{date}")
    fun updateDay(
        @Path("date") date: String,
        @Body body: DayResponse
    ): Call<Void>

    @DELETE("/days/{date}")
    fun deleteDay(@Path("date") date: String): Call<Void>
}