package com.financier.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

@Composable
fun Page(content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp), content = content)
}

@Composable
fun Panel(title: String, content: @Composable ColumnScope.() -> Unit) {
    Card(Modifier.fillMaxWidth(), shape = RoundedCornerShape(20.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
        Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            content()
        }
    }
}

@Composable
fun Choice(label: String, selected: String, options: List<Pair<String, String>>, onSelect: (String) -> Unit) {
    var expanded by remember { mutableStateOf(false) }
    Box {
        OutlinedButton(onClick = { expanded = true }, modifier = Modifier.fillMaxWidth()) {
            Text("$label: ${options.firstOrNull { it.first == selected }?.second.orEmpty()}")
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
            options.forEach { (key, text) -> DropdownMenuItem(text = { Text(text) }, onClick = { onSelect(key); expanded = false }) }
        }
    }
}

@Composable
fun Field(value: String, onChange: (String) -> Unit, label: String, modifier: Modifier = Modifier) {
    OutlinedTextField(value, onChange, modifier = modifier.fillMaxWidth(), label = { Text(label) }, singleLine = true, shape = RoundedCornerShape(12.dp))
}

@Composable
fun Metric(label: String, value: String, color: Color = MaterialTheme.colorScheme.onSurface) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.titleLarge, color = color, fontWeight = FontWeight.Bold)
    }
}

val ChartColors = listOf(Color(0xFF087F64), Color(0xFFDB9252), Color(0xFF719ECE), Color(0xFFB283C6), Color(0xFFBD6575), Color(0xFF7C9C57), Color(0xFF54A9A8), Color(0xFFA7A157), Color(0xFF677AC5), Color(0xFF9F7C68))

@Composable
fun Bars(values: List<Pair<String, Long>>, description: String) {
    val color = MaterialTheme.colorScheme.primary
    val maximum = (values.maxOfOrNull { it.second } ?: 0).coerceAtLeast(1)
    Canvas(Modifier.fillMaxWidth().height(125.dp).semantics { contentDescription = description }) {
        if (values.isEmpty()) return@Canvas
        val step = size.width / values.size
        values.forEachIndexed { index, (_, value) ->
            val height = (value.toDouble() / maximum * size.height).toFloat()
            drawRoundRect(color, topLeft = androidx.compose.ui.geometry.Offset(step * index + step * .2f, size.height - height),
                size = androidx.compose.ui.geometry.Size(step * .6f, height), cornerRadius = androidx.compose.ui.geometry.CornerRadius(6f))
        }
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        values.forEach { (label, _) -> Text(label, style = MaterialTheme.typography.labelSmall) }
    }
}
