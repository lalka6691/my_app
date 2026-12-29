package com.example.myapplication.ui.weekly

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.example.myapplication.R

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WeeklySummaryScreen(
    onBack: () -> Unit,
    onCalendarClick: () -> Unit
) {
    Column(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(12.dp)
    ) {
        TopAppBar(
            title = { Text(text = stringResource(R.string.weekly_title)) },
            navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.Default.ArrowBack, contentDescription = "Назад") } },
            actions = { IconButton(onClick = onCalendarClick) { Icon(Icons.Default.CalendarToday, contentDescription = "Календарь") } }
        )

        Text(text = stringResource(R.string.entries_count_label), style = MaterialTheme.typography.titleMedium)
        Text(text = "0", style = MaterialTheme.typography.displayMedium)

        Row(modifier = Modifier.fillMaxWidth()) {
            Button(onClick = {}) { Text("Экспорт Excel") }
        }
    }
}