package com.financier.app.ui

import android.app.Activity
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.financier.app.FinancierViewModel
import com.financier.app.finance.Currency
import com.financier.app.ui.theme.FinancierTheme
import kotlinx.coroutines.delay

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FinancierApp(model: FinancierViewModel, activity: Activity, onExport: (String, String, ByteArray) -> Unit) {
    val state by model.state.collectAsState()
    var screen by remember { mutableStateOf(0) }
    val snackbar = remember { SnackbarHostState() }
    LaunchedEffect(state.message) { state.message?.let { snackbar.showSnackbar(it); model.message(null) } }
    LaunchedEffect(state.ledger == null) { if (state.ledger == null) screen = 0 }
    LaunchedEffect(state.ledger != null) {
        if (state.ledger != null) while (true) { delay(30_000); model.refresh() }
    }
    val labels = listOf(state.text("Tổng quan", "Overview"), state.text("Giao dịch", "Activity"), state.text("Ngân sách", "Budget"), state.text("Báo cáo", "Reports"), state.text("Cài đặt", "Settings"))
    FinancierTheme(darkTheme = state.dark) {
        Scaffold(
            snackbarHost = { SnackbarHost(snackbar) },
            topBar = {
                TopAppBar(title = { Column { Text("financier", fontWeight = FontWeight.Bold); Text(state.text("Tài chính trong tầm tay", "Your money, in perspective"), style = MaterialTheme.typography.labelMedium) } },
                    actions = { TextButton(onClick = { model.appearance(english = !state.english) }) { Text(if (state.english) "VI" else "EN") } })
            },
            bottomBar = {
                if (state.ledger != null) NavigationBar {
                    val symbols = listOf("◉", "⇄", "◎", "▥", "⚙")
                    labels.forEachIndexed { index, label ->
                        NavigationBarItem(selected = screen == index, onClick = { screen = index }, icon = { Text(symbols[index]) }, label = { Text(label, maxLines = 1) })
                    }
                }
            },
        ) { padding ->
            Column(Modifier.padding(padding).fillMaxSize()) {
                if (state.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                if (state.ledger == null) key(state.lockVersion) { AuthScreen(state, model, activity) }
                else {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(if (screen == 5) state.text("Trợ lý AI", "AI assistant") else labels[screen], style = MaterialTheme.typography.headlineSmall)
                        Row {
                            Currency.entries.forEach { currency -> TextButton(onClick = { model.currency(currency) }) { Text(if (state.currency == currency) "● ${currency.name}" else currency.name) } }
                        }
                    }
                    when (screen) {
                        0 -> DashboardScreen(state, model, onTransactions = { screen = 1 }, onAssistant = { screen = 5 })
                        1 -> TransactionsScreen(state, model)
                        2 -> BudgetScreen(state, model)
                        3 -> ReportsScreen(state, onExport)
                        4 -> SettingsScreen(state, model, activity)
                        5 -> AssistantScreen(state, model)
                    }
                }
            }
        }
    }
}
