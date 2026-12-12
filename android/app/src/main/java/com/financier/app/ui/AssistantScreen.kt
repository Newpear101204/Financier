package com.financier.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import com.financier.app.AppState
import com.financier.app.FinancierViewModel

@Composable
fun AssistantScreen(state: AppState, model: FinancierViewModel) {
    var question by remember { mutableStateOf("") }
    var consent by remember { mutableStateOf(false) }
    Page {
        Panel(state.text("Cùng nhìn lại chi tiêu", "Reflect on your spending")) {
            Text(state.text("Trợ lý dùng tổng thu/chi, số dư, ngân sách và tổng theo danh mục của tháng hiện tại (${state.currency}). Email, tên tài khoản và ghi chú giao dịch không được đưa vào ngữ cảnh.", "The assistant uses this month's income, expenses, balances, budget and category totals (${state.currency}). Context excludes your email, account names and transaction notes."))
            Row {
                Checkbox(checked = consent, onCheckedChange = { consent = it })
                Text(state.text("Tôi đồng ý gửi câu hỏi và số liệu tổng hợp này đến Google Gemini. Không nhập thông tin định danh hay mật khẩu.", "I agree to send my question and these aggregates to Google Gemini. Do not include personal identifiers or passwords."))
            }
            OutlinedTextField(question, { question = it.take(1000) }, modifier = Modifier.fillMaxWidth(), label = { Text(state.text("Ví dụ: Tôi nên giảm chi tiêu ở đâu?", "Example: Where could I reduce spending?")) }, minLines = 3)
            Button(onClick = { model.ask(question) }, enabled = consent && question.isNotBlank() && !state.busy, modifier = Modifier.fillMaxWidth()) { Text(state.text("Gửi câu hỏi", "Send question")) }
        }
        if (state.answer.isNotBlank()) Panel("Gemini") { Text(state.answer) }
        Text(state.text("Gợi ý AI có thể sai. Hãy đối chiếu dữ liệu trước khi quyết định.", "AI suggestions can be incorrect. Check your data before making decisions."), style = MaterialTheme.typography.bodySmall)
    }
}
