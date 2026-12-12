package com.financier.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.financier.app.AppState
import com.financier.app.FinancierViewModel
import com.financier.app.data.json
import com.financier.app.finance.*
import java.time.LocalDate

@Composable
fun TransactionsScreen(state: AppState, model: FinancierViewModel) {
    val ledger = state.ledger ?: return
    var query by remember { mutableStateOf("") }
    var start by remember { mutableStateOf(LocalDate.now().withDayOfMonth(1).toString()) }
    var end by remember { mutableStateOf(LocalDate.now().withDayOfMonth(LocalDate.now().lengthOfMonth()).toString()) }
    var accountId by remember(state.currency) { mutableStateOf("") }
    var editor by remember { mutableStateOf(false) }
    var editing by remember { mutableStateOf<Transaction?>(null) }
    var deleting by remember { mutableStateOf<Transaction?>(null) }
    var shown by remember(query, start, end, accountId, state.currency) { mutableIntStateOf(50) }
    val from = runCatching { LocalDate.parse(start) }.getOrNull()
    val to = runCatching { LocalDate.parse(end) }.getOrNull()
    val validRange = from != null && to != null && from <= to
    val filtered = if (!validRange) emptyList() else ledger.period(state.currency, requireNotNull(from), requireNotNull(to)).filter { transaction ->
        val category = categories.firstOrNull { it.id == transaction.categoryId }
        (accountId.isEmpty() || transaction.accountId == accountId) &&
            (transaction.note.contains(query, true) || (if (state.english) category?.en else category?.vi).orEmpty().contains(query, true))
    }.sortedByDescending { it.date }
    Page {
        Button(onClick = { editing = null; editor = true }, modifier = Modifier.fillMaxWidth(), enabled = !state.busy && ledger.accounts.any { it.currency == state.currency }) { Text(state.text("+ Thêm giao dịch", "+ Add transaction")) }
        if (ledger.accounts.none { it.currency == state.currency }) Text(state.text("Hãy thêm tài khoản ${state.currency} trong Cài đặt trước.", "Add a ${state.currency} account in Settings first."))
        Panel(state.text("Tìm kiếm và lọc", "Search and filter")) {
            Field(query, { query = it.take(200) }, state.text("Tìm ghi chú hoặc danh mục", "Search notes or categories"))
            Field(start, { start = it.take(10) }, state.text("Từ ngày (YYYY-MM-DD)", "From (YYYY-MM-DD)"))
            Field(end, { end = it.take(10) }, state.text("Đến ngày (YYYY-MM-DD)", "To (YYYY-MM-DD)"))
            Choice(state.text("Tài khoản", "Account"), accountId, listOf("" to state.text("Tất cả", "All")) + ledger.accounts.filter { it.currency == state.currency }.map { it.id to it.name }) { accountId = it }
            if (!validRange) Text(state.text("Khoảng ngày không hợp lệ.", "Invalid date range."), color = MaterialTheme.colorScheme.error)
        }
        Text(state.text("${filtered.size} giao dịch", "${filtered.size} transactions"), style = MaterialTheme.typography.titleMedium)
        if (filtered.isEmpty() && validRange) Text(state.text("Chưa có giao dịch phù hợp. Thêm giao dịch hoặc thay đổi bộ lọc.", "No matching transactions. Add one or change your filters."))
        filtered.take(shown).forEach { transaction ->
            val category = categories.firstOrNull { it.id == transaction.categoryId }
            Panel(if (state.english) category?.en.orEmpty() else category?.vi.orEmpty()) {
                Text((if (transaction.income) "+" else "−") + money(transaction.amountMinor, state.currency, state.english), color = if (transaction.income) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error, style = MaterialTheme.typography.titleLarge)
                Text("${transaction.date} · ${ledger.accounts.firstOrNull { it.id == transaction.accountId }?.name.orEmpty()}")
                if (transaction.note.isNotBlank()) Text(transaction.note)
                Row {
                    TextButton(onClick = { editing = transaction; editor = true }, enabled = !state.busy) { Text(state.text("Sửa", "Edit")) }
                    TextButton(onClick = { deleting = transaction }, enabled = !state.busy) { Text(state.text("Xóa", "Delete")) }
                }
            }
        }
        if (shown < filtered.size) TextButton(onClick = { shown += 50 }, modifier = Modifier.fillMaxWidth()) { Text(state.text("Xem thêm giao dịch", "Show more transactions")) }
    }
    if (editor) TransactionEditor(state, model, editing, onDismiss = { editor = false })
    deleting?.let { transaction ->
        AlertDialog(onDismissRequest = { deleting = null }, title = { Text(state.text("Xóa giao dịch?", "Delete transaction?")) },
            text = { Text(state.text("Số dư, ngân sách và báo cáo sẽ được tính lại.", "Balances, budgets and reports will be recalculated.")) },
            confirmButton = { TextButton(onClick = { model.mutate("/transactions/${transaction.id}", "DELETE") { deleting = null } }, enabled = !state.busy) { Text(state.text("Xóa", "Delete")) } },
            dismissButton = { TextButton(onClick = { deleting = null }) { Text(state.text("Hủy", "Cancel")) } })
    }
}

@Composable
private fun TransactionEditor(state: AppState, model: FinancierViewModel, editing: Transaction?, onDismiss: () -> Unit) {
    val accounts = state.ledger?.accounts?.filter { it.currency == state.currency }.orEmpty()
    var account by remember { mutableStateOf(editing?.accountId ?: accounts.firstOrNull()?.id.orEmpty()) }
    var income by remember { mutableStateOf(editing?.income ?: false) }
    var category by remember { mutableStateOf(editing?.categoryId ?: "food") }
    var amount by remember { mutableStateOf(editing?.let { rawMoney(it.amountMinor, state.currency) }.orEmpty()) }
    var date by remember { mutableStateOf(editing?.date?.toString() ?: LocalDate.now().toString()) }
    var note by remember { mutableStateOf(editing?.note.orEmpty()) }
    val minor = parseMoney(amount, state.currency)
    val day = runCatching { LocalDate.parse(date) }.getOrNull()
    AlertDialog(onDismissRequest = onDismiss, title = { Text(state.text("Ghi chép giao dịch", "Record transaction")) }, text = {
        Column(Modifier.heightIn(max = 500.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row { FilterChip(selected = !income, onClick = { income = false; category = "food" }, label = { Text(state.text("Chi tiêu", "Expense")) }); Spacer(Modifier.width(8.dp)); FilterChip(selected = income, onClick = { income = true; category = "salary" }, label = { Text(state.text("Thu nhập", "Income")) }) }
            Choice(state.text("Tài khoản", "Account"), account, accounts.map { it.id to it.name }) { account = it }
            Choice(state.text("Danh mục", "Category"), category, categories.filter { it.income == income }.map { it.id to if (state.english) it.en else it.vi }) { category = it }
            Field(amount, { amount = it.take(16) }, state.text("Số tiền (${state.currency})", "Amount (${state.currency})"))
            if (state.currency == Currency.USD) Text(state.text("Dùng dấu chấm cho phần thập phân, ví dụ 12.50", "Use a decimal point, e.g. 12.50"), style = MaterialTheme.typography.bodySmall)
            Field(date, { date = it.take(10) }, state.text("Ngày (YYYY-MM-DD)", "Date (YYYY-MM-DD)"))
            Field(note, { note = it.take(200) }, state.text("Ghi chú", "Note"))
        }
    }, confirmButton = {
        TextButton(onClick = {
            val body = json("accountId" to account, "categoryId" to category, "amountMinor" to requireNotNull(minor), "date" to requireNotNull(day).toString(), "note" to note)
            model.mutate(if (editing == null) "/transactions" else "/transactions/${editing.id}", if (editing == null) "POST" else "PUT", body, onDismiss)
        }, enabled = minor != null && day != null && accounts.any { it.id == account } && !state.busy) { Text(state.text("Lưu", "Save")) }
    }, dismissButton = { TextButton(onClick = onDismiss) { Text(state.text("Hủy", "Cancel")) } })
}
