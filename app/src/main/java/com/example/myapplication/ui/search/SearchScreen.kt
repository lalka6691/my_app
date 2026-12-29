package com.example.myapplication.ui.search

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Icons
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.example.myapplication.R
import com.example.myapplication.data.repository.AppRepository
import com.example.myapplication.data.room.entities.IncidentEntity
import com.example.myapplication.di.AppModule

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SearchScreen(
    onDayCardClick: (String) -> Unit,
    onBack: () -> Unit,
    repository: AppRepository = AppModule.repository
) {
    val scope = rememberCoroutineScope()
    var query by remember { mutableStateOf("") }
    var showIncidentsOnly by remember { mutableStateOf(false) }
    var searchResults by remember { mutableStateOf<List<IncidentEntity>>(emptyList()) }

    LaunchedEffect(Unit) {
        scope.launch {
            searchResults = repository.getAllIncidents()
        }
    }

    val filteredResults = searchResults.filter { incident ->
        query.isEmpty() || (incident.title ?: "").contains(query, ignoreCase = true) ||
            (incident.description ?: "").contains(query, ignoreCase = true)
    }.filter {
        !showIncidentsOnly || !it.isResolved
    }

    Column(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(12.dp)
    ) {
        TopAppBar(
            title = { Text(text = stringResource(R.string.search_title)) },
            navigationIcon = { IconButton(onClick = onBack) { Icon(Icons.Default.ArrowBack, contentDescription = "Назад") } }
        )

        TextField(
            value = query,
            onValueChange = { query = it },
            label = { Text(stringResource(R.string.search_hint)) },
            modifier = Modifier.fillMaxWidth(),
            trailingIcon = {
                if (query.isNotEmpty()) {
                    IconButton(onClick = { query = "" }) { Icon(Icons.Default.Clear, contentDescription = "Очистить") }
                }
            }
        )

        // Фильтр только инциденты
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Checkbox(
                checked = showIncidentsOnly,
                onCheckedChange = { showIncidentsOnly = it }
            )
            Text(
                text = stringResource(R.string.incidents_section),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurface
            )
        }

        // Результаты поиска
        if (filteredResults.isEmpty() && query.isNotEmpty()) {
            Text(
                text = stringResource(R.string.no_search_results),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.align(Alignment.CenterHorizontally)
            )
        } else {
            filteredResults.forEach { incident ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 8.dp)
                        .background(
                            color = MaterialTheme.colorScheme.surfaceVariant,
                            shape = androidx.compose.foundation.shape.RoundedCornerShape(8.dp)
                        ),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = Icons.Default.Warning,
                        contentDescription = stringResource(R.string.incident_label),
                        tint = Color.Red
                    )
                    Spacer(modifier = Modifier.width(8.dp))
                    Column {
                        Text(
                            text = incident.title ?: stringResource(R.string.incident_label),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurface
                        )
                        Text(
                            text = "${incident.logicalDate}  •  ${incident.description ?: ""}",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    Spacer(modifier = Modifier.weight(1f))
                    if (incident.isResolved) {
                        Text(
                            text = stringResource(R.string.incident_resolved),
                            style = MaterialTheme.typography.bodySmall,
                            color = Color(0xFF4CAF50)
                        )
                    }
                }
            }
        }
    }
}