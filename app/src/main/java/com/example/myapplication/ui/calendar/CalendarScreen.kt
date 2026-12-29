package com.example.myapplication.ui.calendar

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Icons
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.example.myapplication.R
import com.example.myapplication.data.repository.AppRepository
import com.example.myapplication.data.room.entities.DayEntity
import com.example.myapplication.data.room.entities.IncidentEntity
import com.example.myapplication.di.AppModule
import com.example.myapplication.ui.theme.colorFromDayColor
import java.time.LocalDate
import java.time.format.DateTimeFormatter
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CalendarScreen(
    onDayClick: (String) -> Unit,
    onWeeklyClick: () -> Unit,
    onSearchClick: () -> Unit,
    onBack: () -> Unit,
    selectedDate: String? = null,
    repository: AppRepository = AppModule.repository
) {
    val scope = rememberCoroutineScope()
    var allIncidents by remember { mutableStateOf<List<IncidentEntity>>(emptyList()) }
    var allDays by remember { mutableStateOf<List<DayEntity>>(emptyList()) }

    LaunchedEffect(Unit) {
        scope.launch {
            allIncidents = repository.getAllIncidents()
            allDays = repository.getAllDays()
        }
    }

    val today = LocalDate.now()
    val monthStart = today.withDayOfMonth(1)
    val monthEnd = today.withDayOfMonth(today.lengthOfMonth())
    val firstDayOfWeek = monthStart.dayOfWeek.value
    val daysInMonth = monthEnd.dayOfMonth

    Column(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        TopAppBar(
            title = { Text(text = stringResource(R.string.calendar_title)) },
            navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.Default.ArrowBack, contentDescription = "Назад") } },
            actions = {
                IconButton(onClick = onSearchClick) { Icon(Icons.Default.Search, contentDescription = "Поиск") }
                IconButton(onClick = onWeeklyClick) { Icon(Icons.Default.Timeline, contentDescription = "Итоги недели") }
            }
        )

        Text(
            text = monthStart.month.displayName(java.time.format.TextStyle.FULL, java.util.Locale.forLanguageTag("ru")) + " " + monthStart.year,
            style = MaterialTheme.typography.titleLarge,
            modifier = Modifier.align(Alignment.CenterHorizontally)
        )

        Row(modifier = Modifier.fillMaxWidth()) {
            repeat(7) { i ->
                val dayName = java.time.DayOfWeek.of(i + 1).displayName(java.time.format.TextStyle.SHORT, java.util.Locale.forLanguageTag("ru"))
                Text(
                    text = dayName,
                    style = MaterialTheme.typography.labelMedium,
                    modifier = Modifier.weight(1f).padding(vertical = 8.dp).align(Alignment.CenterHorizontally)
                )
            }
        }

        val totalCells = (firstDayOfWeek - 1) + daysInMonth
        val rows = (totalCells + 6) / 7
        repeat(rows) { row ->
            Row(modifier = Modifier.fillMaxWidth()) {
                repeat(7) { col ->
                    val index = row * 7 + col
                    if (index < (firstDayOfWeek - 1)) {
                        Spacer(modifier = Modifier.weight(1f))
                    } else {
                        val dayNum = index - (firstDayOfWeek - 1) + 1
                        if (dayNum > daysInMonth) {
                            Spacer(modifier = Modifier.weight(1f))
                        } else {
                            val date = LocalDate.of(today.year, today.month, dayNum)
                            val dateStr = date.format(DateTimeFormatter.ISO_LOCAL_DATE)
                            val isToday = date == today
                            DayCell(
                                day = dayNum,
                                date = dateStr,
                                isToday = isToday,
                                isSelected = selectedDate == dateStr,
                                onClick = { onDayClick(dateStr) },
                                hasIncident = allIncidents.any { it.logicalDate == dateStr && !it.isResolved },
                                dayColorString = allDays.firstOrNull { it.logicalDate == dateStr }?.dayColor
                            )
                        }
                    }
                }
            }
        }

        Spacer(modifier = Modifier.height(16.dp))

        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Box(modifier = Modifier.size(8.dp).background(Color.Red, shape = CircleShape), contentAlignment = Alignment.Center)
            Text(text = stringResource(R.string.unsent_indicator), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun DayCell(
    day: Int,
    date: String,
    isToday: Boolean,
    isSelected: Boolean,
    onClick: () -> Unit,
    hasIncident: Boolean = false,
    dayColorString: String? = null
) {
    val dayColor = colorFromDayColor(dayColorString)
    Box(
        modifier = Modifier
            .weight(1f)
            .height(56.dp)
            .background(
                color = if (isSelected) dayColor.copy(alpha = 0.3f) else Color.Unspecified,
                shape = RoundedCornerShape(8.dp)
            )
            .border(
                if (isToday) 2.dp else 0.dp,
                MaterialTheme.colorScheme.primary,
                shape = RoundedCornerShape(8.dp)
            )
            .clickable { onClick() },
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Text(
                text = day.toString(),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurface
            )
            if (hasIncident) {
                Box(
                    modifier = Modifier
                        .size(10.dp)
                        .background(Color.Red, shape = CircleShape)
                        .align(Alignment.BottomEnd),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = Icons.Default.Warning,
                        contentDescription = stringResource(R.string.incident_label),
                        tint = Color.White,
                        modifier = Modifier.size(6.dp)
                    )
                }
            } else {
                Box(
                    modifier = Modifier.size(6.dp).background(dayColor, shape = CircleShape)
                )
            }
        }
    }
}