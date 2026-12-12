package com.financier.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.financier.app.AppState
import com.financier.app.finance.*
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.TemporalAdjusters

@Composable
fun ReportsScreen(state: AppState, onExport: (String, String, ByteArray) -> Unit) {
    val ledger = state.ledger ?: return
    var period by remember { mutableStateOf("month") }
    var anchor by remember { mutableStateOf(LocalDate.now()) }
    val start = when (period) { "week" -> anchor.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)); "year" -> anchor.withDayOfYear(1); else -> anchor.withDayOfMonth(1) }
    val end = when (period) { "week" -> start.plusDays(6); "year" -> start.plusYears(1).minusDays(1); else -> start.plusMonths(1).minusDays(1) }
    val transactions = ledger.period(state.currency, start, end).sortedByDescending { it.date }
    val income = transactions.filter { it.income }.sumOf { it.amountMinor }
    val expense = transactions.filter { !it.income }.sumOf { it.amountMinor }
    Page {
        Choice(state.text("Chu kỳ", "Period"), period, listOf("week" to state.text("Tuần", "Week"), "month" to state.text("Tháng", "Month"), "year" to state.text("Năm", "Year"))) { period = it }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            TextButton(onClick = { anchor = when (period) { "week" -> anchor.minusWeeks(1); "year" -> anchor.minusYears(1); else -> anchor.minusMonths(1) } }) { Text("‹") }
            Text("$start\n$end", style = MaterialTheme.typography.labelLarge)
            TextButton(onClick = { anchor = when (period) { "week" -> anchor.plusWeeks(1); "year" -> anchor.plusYears(1); else -> anchor.plusMonths(1) } }) { Text("›") }
        }
        Panel(state.text("So sánh thu chi", "Income vs expenses")) {
            Bars(listOf(state.text("Thu", "Income") to income, state.text("Chi", "Expenses") to expense), "Income $income, expenses $expense ${state.currency} minor units")
            Metric(state.text("Thu nhập", "Income"), money(income, state.currency, state.english))
            Metric(state.text("Chi tiêu", "Expenses"), money(expense, state.currency, state.english))
            Metric(state.text("Chênh lệch thu chi", "Net cash flow"), money(income - expense, state.currency, state.english))
        }
        Panel(state.text("Chi tiêu theo danh mục", "Expenses by category")) {
            val slices = categories.filter { !it.income }.map { category -> category to transactions.filter { it.categoryId == category.id }.sumOf { it.amountMinor } }.filter { it.second > 0 }
            if (slices.isEmpty()) Text(state.text("Chưa có chi tiêu trong kỳ này.", "No expenses in this period."))
            else {
                Canvas(Modifier.fillMaxWidth().height(180.dp).semantics { contentDescription = slices.joinToString { "${if (state.english) it.first.en else it.first.vi}: ${money(it.second, state.currency, state.english)}" } }) {
                    var angle = -90f
                    val diameter = size.minDimension - 28f
                    slices.forEachIndexed { index, (_, value) ->
                        val sweep = (value.toDouble() / expense * 360).toFloat()
                        drawArc(ChartColors[index % ChartColors.size], angle, sweep, false,
                            topLeft = androidx.compose.ui.geometry.Offset((size.width - diameter) / 2f, 14f), size = androidx.compose.ui.geometry.Size(diameter, diameter), style = Stroke(26f))
                        angle += sweep
                    }
                }
                slices.forEachIndexed { index, (category, amount) ->
                    Text("● ${if (state.english) category.en else category.vi} · ${money(amount, state.currency, state.english)}", color = ChartColors[index % ChartColors.size])
                }
            }
        }
        Panel(state.text("Xuất báo cáo", "Export report")) {
            Text(state.text("Tệp xuất chứa dữ liệu tài chính riêng tư. Chọn vị trí lưu an toàn; ứng dụng sẽ khóa khi mở trình chọn tệp.", "Exports contain private financial data. Choose a safe destination; opening the file picker locks the app."))
            Row(horizontalArrangement = Arrangement.SpaceEvenly, modifier = Modifier.fillMaxWidth()) {
                OutlinedButton(onClick = { onExport("text/csv", "financier-$start-${state.currency}.csv", csv(ledger, state.currency, transactions).toByteArray(Charsets.UTF_8)) }) { Text("CSV") }
                OutlinedButton(onClick = { onExport("application/pdf", "financier-$start-${state.currency}.pdf", pdfReport(ledger, state.currency, transactions, "$start — $end", state.english)) }) { Text("PDF") }
            }
        }
    }
}
