package com.financier.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.financier.app.AppState
import com.financier.app.FinancierViewModel
import com.financier.app.finance.money
import java.time.LocalDate

@Composable
fun DashboardScreen(state: AppState, model: FinancierViewModel, onTransactions: () -> Unit, onAssistant: () -> Unit) {
    val ledger = state.ledger ?: return
    val today = LocalDate.now()
    val month = ledger.period(state.currency, today.withDayOfMonth(1), today.withDayOfMonth(today.lengthOfMonth()))
    val income = month.filter { it.income }.sumOf { it.amountMinor }
    val expense = month.filter { !it.income }.sumOf { it.amountMinor }
    Page {
        Column(Modifier.fillMaxWidth().background(Brush.linearGradient(listOf(Color(0xFF075B49), Color(0xFF119574))), RoundedCornerShape(24.dp)).padding(24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(state.text("TỔNG SỐ DƯ", "TOTAL BALANCE"), color = Color.White.copy(alpha = .8f), style = MaterialTheme.typography.labelLarge)
            Text(money(ledger.balance(state.currency), state.currency, state.english), color = Color.White, style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.Bold)
            Text(state.text("Tất cả tài khoản ${state.currency} · ${today.monthValue}/${today.year}", "All ${state.currency} accounts · ${today.monthValue}/${today.year}"), color = Color.White.copy(alpha = .8f))
        }
        Panel(state.text("Dòng tiền tháng này", "This month's cash flow")) {
            Metric(state.text("Thu nhập", "Income"), money(income, state.currency, state.english), MaterialTheme.colorScheme.primary)
            Metric(state.text("Chi tiêu", "Expenses"), money(expense, state.currency, state.english), MaterialTheme.colorScheme.error)
            Button(onClick = onTransactions, modifier = Modifier.fillMaxWidth()) { Text(state.text("Ghi chép giao dịch", "Record a transaction")) }
        }
        Panel(state.text("Chi tiêu 7 ngày", "7-day spending")) {
            val transactions = ledger.transactions(state.currency)
            val trend = (6 downTo 0).map { ago ->
                val day = today.minusDays(ago.toLong())
                day.dayOfMonth.toString() to transactions.filter { it.date == day && !it.income }.sumOf { it.amountMinor }
            }
            Bars(trend, trend.joinToString { "${it.first}: ${money(it.second, state.currency, state.english)}" })
            Text(state.text("Tổng 7 ngày: ", "7-day total: ") + money(trend.sumOf { it.second }, state.currency, state.english))
        }
        Panel(state.text("Tài khoản của bạn", "Your accounts")) {
            val accounts = ledger.accounts.filter { it.currency == state.currency }
            if (accounts.isEmpty()) Text(state.text("Chưa có tài khoản. Thêm Tiền mặt, Ngân hàng hoặc Ví điện tử trong Cài đặt.", "No accounts yet. Add cash, bank or e-wallet accounts in Settings."))
            accounts.forEach { account ->
                ListItem(headlineContent = { Text(account.name) }, supportingContent = { Text(account.kind) }, trailingContent = { Text(money(ledger.balance(account), account.currency, state.english)) })
            }
        }
        OutlinedButton(onClick = onAssistant, modifier = Modifier.fillMaxWidth()) { Text(state.text("Hỏi trợ lý AI về chi tiêu", "Ask AI about your spending")) }
        TextButton(onClick = model::refresh, enabled = !state.busy, modifier = Modifier.fillMaxWidth()) { Text(state.text("Làm mới từ máy chủ", "Refresh from server")) }
    }
}
