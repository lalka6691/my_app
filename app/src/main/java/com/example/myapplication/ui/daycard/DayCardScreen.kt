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

@Composable
fun DayCardScreen(
    date: String,
    onBack: () -> Unit,
    onCalendarClick: () -> Unit,
    onWeeklyClick: () -> Unit,
    onSearchClick: () -> Unit
) {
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

        Text(text = date, style = MaterialTheme.typography.titleLarge)

        // Day color selector
        Row(modifier = Modifier.fillMaxWidth()) {
            Text(stringResource(R.string.day_color_label), style = MaterialTheme.typography.bodyMedium)
            Spacer(modifier = Modifier.width(8.dp))
            Button(onClick = {}) { Text("Green") }
            Button(onClick = {}) { Text("Blue") }
            Button(onClick = {}) { Text("Yellow") }
            Button(onClick = {}) { Text("Red") }
        }

        // Micro summary
        TextField(
            value = "",
            onValueChange = {},
            label = { Text(stringResource(R.string.micro_summary_label)) },
            modifier = Modifier.fillMaxWidth()
        )

        // Wake up section
        Text(stringResource(R.string.wake_up_label), style = MaterialTheme.typography.bodyMedium)
        Row {
            TextField(value = "", onValueChange = {}, label = { Text("Время") }, modifier = Modifier.weight(1f))
            Spacer(modifier = Modifier.width(8.dp))
            TextField(value = "", onValueChange = {}, label = { Text("Качество сна") }, modifier = Modifier.weight(1f))
        }
        TextField(value = "", onValueChange = {}, label = { Text("Заметки") }, modifier = Modifier.fillMaxWidth())

        // Morning / Afternoon / Evening
        TextField(value = "", onValueChange = {}, label = { Text(stringResource(R.string.morning_label)) }, modifier = Modifier.fillMaxWidth())
        TextField(value = "", onValueChange = {}, label = { Text(stringResource(R.string.afternoon_label)) }, modifier = Modifier.fillMaxWidth())
        TextField(value = "", onValueChange = {}, label = { Text(stringResource(R.string.evening_label)) }, modifier = Modifier.fillMaxWidth())

        Divider()

        Text(stringResource(R.string.hygiene_label), style = MaterialTheme.typography.bodyMedium)
        TextField(value = "", onValueChange = {}, label = { Text("Теги через запятую") }, modifier = Modifier.fillMaxWidth())

        Text(stringResource(R.string.location_label), style = MaterialTheme.typography.bodyMedium)
        TextField(value = "", onValueChange = {}, label = { Text("Местоположение") }, modifier = Modifier.fillMaxWidth())

        Divider()

        Text(stringResource(R.string.games_label), style = MaterialTheme.typography.bodyMedium)
        Text(stringResource(R.string.expenses_label), style = MaterialTheme.typography.bodyMedium)
        Text(stringResource(R.string.health_label), style = MaterialTheme.typography.bodyMedium)
        Text(stringResource(R.string.misc_label), style = MaterialTheme.typography.bodyMedium)
        TextField(value = "", onValueChange = {}, label = { Text(stringResource(R.string.misc_label)) }, modifier = Modifier.fillMaxWidth())

        Divider()

        Text(stringResource(R.string.facts_to_check_label), style = MaterialTheme.typography.bodyMedium)
        Text("Числа для проверки (только чтение)", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)

        Text(stringResource(R.string.dreams_label), style = MaterialTheme.typography.bodyMedium)
        TextField(value = "", onValueChange = {}, label = { Text("Текст сна") }, modifier = Modifier.fillMaxWidth())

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