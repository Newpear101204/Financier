package com.financier.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import com.financier.app.AppState
import com.financier.app.FinancierViewModel
import com.financier.app.data.json
import com.financier.app.finance.*
import java.time.LocalDate

@Composable
fun BudgetScreen(state: AppState, model: FinancierViewModel) {
    val ledger = state.ledger ?: return
    val today = LocalDate.now()
    val month = today.toString().take(7)
    val budget = ledger.budgets.firstOrNull { it.month == month && it.currency == state.currency }
    val expense = ledger.period(state.currency, today.withDayOfMonth(1), today.withDayOfMonth(today.lengthOfMonth())).filter { !it.income }.sumOf { it.amountMinor }
    var limit by remember(state.currency, budget?.limitMinor) { mutableStateOf(budget?.let { rawMoney(it.limitMinor, state.currency) }.orEmpty()) }
    val amount = parseMoney(limit, state.currency)
    Page {
        Panel(state.text("Kế hoạch tháng $month", "Plan for $month")) {
            Field(limit, { limit = it.take(16) }, state.text("Hạn mức (${state.currency})", "Limit (${state.currency})"))
            Button(onClick = { model.mutate("/budgets", "PUT", json("month" to month, "currency" to state.currency.name, "limitMinor" to requireNotNull(amount))) }, enabled = amount != null && !state.busy, modifier = Modifier.fillMaxWidth()) { Text(state.text("Lưu ngân sách", "Save budget")) }
        }
        Panel(state.text("Tiến độ chi tiêu", "Spending progress")) {
            Metric(state.text("Đã chi", "Spent"), money(expense, state.currency, state.english))
            if (budget == null) Text(state.text("Đặt hạn mức để theo dõi tiến độ.", "Set a limit to track progress."))
            else {
                val fraction = expense.toFloat() / budget.limitMinor
                LinearProgressIndicator(progress = { fraction.coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth(), color = if (fraction >= 1) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
                Text("${(fraction * 100).toInt()}% · " + money(budget.limitMinor, state.currency, state.english))
                val exceeded = expense > budget.limitMinor
                Text(if (exceeded) state.text("Đã vượt ngân sách: ", "Over budget: ") + money(expense - budget.limitMinor, state.currency, state.english)
                    else state.text("Còn lại: ", "Remaining: ") + money(budget.limitMinor - expense, state.currency, state.english), color = if (exceeded) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary)
            }
        }
        Panel(state.text("Dự báo cuối tháng", "End-of-month forecast")) {
            val projection = forecast(expense, today)
            Text(money(projection, state.currency, state.english), style = MaterialTheme.typography.headlineMedium)
            Text(state.text("Ước tính tuyến tính = chi tiêu hiện tại ÷ ${today.dayOfMonth} ngày × ${today.lengthOfMonth()} ngày. Đây là dự báo, không phải số dư thực tế.", "Linear estimate = spending so far ÷ ${today.dayOfMonth} days × ${today.lengthOfMonth()} days. This is a projection, not your actual balance."))
            if (budget != null && projection > budget.limitMinor) Text(state.text("Với tốc độ này, bạn có thể vượt hạn mức tháng.", "At this pace, you may exceed your monthly limit."), color = MaterialTheme.colorScheme.error)
        }
    }
}
