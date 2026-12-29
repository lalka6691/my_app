package com.example.myapplication.ui.record

import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.width
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import com.example.myapplication.R

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun IncidentMarker(
    modifier: Modifier = Modifier,
    showText: Boolean = true
) {
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            imageVector = androidx.compose.material3.Icons.Default.Warning,
            contentDescription = stringResource(R.string.incident_label),
            tint = androidx.compose.material3.Color.Red
        )
        Spacer(modifier = Modifier.width(4.dp))
        if (showText) {
            Text(
                text = stringResource(R.string.incident_label),
                color = androidx.compose.material3.Color.Red,
                fontWeight = androidx.compose.material3.FontWeight.Bold
            )
        }
    }
}