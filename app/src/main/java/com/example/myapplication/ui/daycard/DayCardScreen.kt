package com.example.myapplication.ui.daycard

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.example.myapplication.R
import com.example.myapplication.data.network.ApiClient
import com.example.myapplication.data.network.ApiService
import com.example.myapplication.di.AppModule
import kotlinx.coroutines.launch

@Composable
fun DayCardScreen(
    date: String,
    onBack: () -> Unit,
    onCalendarClick: () -> Unit,
    onWeeklyClick: () -> Unit,
    onSearchClick: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val repository: AppRepository = AppModule.repository
    val api: ApiService = ApiClient.create(context)
    val day by remember { mutableStateOf<DayResponse?>(null) }
    val isLoading by remember { mutableStateOf(false) }
    val wakeUpTime by remember { mutableStateOf("") }
    val wakeUpQuality by remember { mutableStateOf("") }
    val wakeUpNotes by remember { mutableStateOf("") }

    LaunchedEffect(date) {
        scope.launch {
            isLoading = true
            try {
                val response = api.getDay(date).execute()
                if (response.isSuccessful && response.body() != null) {
                    day.value = response.body()
                    wakeUpTime.value = response.body()!!.wakeUp?.time ?: ""
                    wakeUpQuality.value = response.body()!!.wakeUp?.sleepQuality ?: ""
                    wakeUpNotes.value = response.body()!!.wakeUp?.notes ?: ""
                }
            } catch (e: Exception) {
                e.printStackTrace()
            }
            isLoading = false
        }
    }

    Column(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(12.dp)
    ) {
        TopAppBar(
            title = { Text(text = stringResource(R.string.day_card_title)) },
            navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.Default.ArrowBack, contentDescription = "Назад") } },
            actions = {
                IconButton(onClick = onCalendarClick) { Icon(Icons.Default.CalendarToday, contentDescription = "Календарь") }
            }
        )

        if (isLoading) {
            CircularProgressIndicator(modifier = Modifier.align(Alignment.CenterHorizontally))
        } else if (day != null) {
            val d = day!!
            Text(text = d.date, style = MaterialTheme.typography.titleLarge)

            Row(modifier = Modifier.fillMaxWidth()) {
                Text(stringResource(R.string.day_color_label), style = MaterialTheme.typography.bodyMedium)
                Spacer(modifier = Modifier.width(8.dp))
                Button(onClick = {}) { Text("Green") }
                Button(onClick = {}) { Text("Blue") }
                Button(onClick = {}) { Text("Yellow") }
                Button(onClick = {}) { Text("Red") }
            }

            TextField(
                value = d.microSummary ?: "",
                onValueChange = {},
                label = { Text(stringResource(R.string.micro_summary_label)) },
                modifier = Modifier.fillMaxWidth()
            )

            Text(stringResource(R.string.wake_up_label), style = MaterialTheme.typography.bodyMedium)
            Row {
                TextField(value = wakeUpTime, onValueChange = { wakeUpTime = it }, label = { Text("Время") }, modifier = Modifier.weight(1f))
                Spacer(modifier = Modifier.width(8.dp))
                TextField(value = wakeUpQuality, onValueChange = { wakeUpQuality = it }, label = { Text("Качество сна") }, modifier = Modifier.weight(1f))
            }
            TextField(value = wakeUpNotes, onValueChange = { wakeUpNotes = it }, label = { Text("Заметки") }, modifier = Modifier.fillMaxWidth())

            TextField(value = d.morning ?: "", onValueChange = {}, label = { Text(stringResource(R.string.morning_label)) }, modifier = Modifier.fillMaxWidth())
            TextField(value = d.afternoon ?: "", onValueChange = {}, label = { Text(stringResource(R.string.afternoon_label)) }, modifier = Modifier.fillMaxWidth())
            TextField(value = d.evening ?: "", onValueChange = {}, label = { Text(stringResource(R.string.evening_label)) }, modifier = Modifier.fillMaxWidth())

            Divider()

            Text(stringResource(R.string.hygiene_label), style = MaterialTheme.typography.bodyMedium)
            TextField(value = d.hygiene.joinToString(","), onValueChange = {}, label = { Text("Теги через запятую") }, modifier = Modifier.fillMaxWidth())

            Text(stringResource(R.string.location_label), style = MaterialTheme.typography.bodyMedium)
            TextField(value = d.location ?: "", onValueChange = {}, label = { Text("Местоположение") }, modifier = Modifier.fillMaxWidth())

            Divider()

            Text(stringResource(R.string.games_label), style = MaterialTheme.typography.bodyMedium)
            Text(stringResource(R.string.expenses_label), style = MaterialTheme.typography.bodyMedium)
            Text(stringResource(R.string.health_label), style = MaterialTheme.typography.bodyMedium)
            Text(stringResource(R.string.misc_label), style = MaterialTheme.typography.bodyMedium)
            TextField(value = d.misc ?: "", onValueChange = {}, label = { Text(stringResource(R.string.misc_label)) }, modifier = Modifier.fillMaxWidth())

            Divider()

            Text(stringResource(R.string.facts_to_check_label), style = MaterialTheme.typography.bodyMedium)
            Text(d.factsToCheck.joinToString("\n"), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)

            Text(stringResource(R.string.dreams_label), style = MaterialTheme.typography.bodyMedium)
            TextField(value = d.dreams.joinToString { it.text ?: "" }, onValueChange = {}, label = { Text("Текст сна") }, modifier = Modifier.fillMaxWidth())

            Spacer(modifier = Modifier.height(16.dp))

            Button(
                onClick = {},
                modifier = Modifier.fillMaxWidth(),
                colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.primary)
            ) {
                Text(text = stringResource(R.string.save_button), color = Color.White)
            }

            Button(
                onClick = onCalendarClick,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(text = stringResource(R.string.back_button))
            }
        }
    }
}
