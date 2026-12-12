package com.financier.app.ui

import android.app.Activity
import android.Manifest
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.unit.dp
import com.financier.app.AppState
import com.financier.app.FinancierViewModel
import com.financier.app.data.json
import com.financier.app.finance.*

@Composable
fun SettingsScreen(state: AppState, model: FinancierViewModel, activity: Activity) {
    val ledger = state.ledger ?: return
    var showAccount by remember { mutableStateOf(false) }
    val notificationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { allowed ->
        model.notifications(allowed)
        if (!allowed) model.message(state.text("Bạn vẫn có thể xem cảnh báo trong Ngân sách.", "You can still view warnings in Budget."))
    }
    Page {
        Panel(state.text("Cá nhân hóa", "Personalization")) {
            Text(ledger.email)
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text(state.text("Giao diện tối", "Dark mode")); Switch(checked = state.dark, onCheckedChange = { model.appearance(dark = it) })
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("English"); Switch(checked = state.english, onCheckedChange = { model.appearance(english = it) })
            }
            Text(state.text("VND và USD được theo dõi riêng. Không tự động quy đổi tỷ giá.", "VND and USD are tracked separately. No automatic currency conversion."))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text(state.text("Thông báo ngân sách", "Budget notifications"))
                Switch(checked = state.notifications, onCheckedChange = { enabled ->
                    if (enabled && Build.VERSION.SDK_INT >= 33) notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
                    else model.notifications(enabled)
                })
            }
        }
        Panel(state.text("Bảo mật", "Security")) {
            Text(state.text("Ứng dụng khóa khi chuyển sang nền. Mật khẩu không được lưu trên thiết bị.", "The app locks in the background. Your password is never stored on the device."))
            Text(state.text("Sinh trắc học mở khóa phiên đã đăng nhập, không thay thế việc kiểm tra phiên trên máy chủ.", "Biometrics unlock an existing session; the server still validates that session."))
            if (state.biometric) OutlinedButton(onClick = model::disableBiometric, enabled = !state.busy) { Text(state.text("Tắt sinh trắc học", "Disable biometrics")) }
            else Button(onClick = {
                model.sessionToken?.let { token -> model.vault.authenticate(activity, token, { model.biometricChanged(); model.message(state.text("Đã bật sinh trắc học.", "Biometrics enabled.")) }, model::message) }
            }, enabled = !state.busy) { Text(state.text("Bật sinh trắc học", "Enable biometrics")) }
        }
        Panel(state.text("Tài khoản tiền", "Money accounts")) {
            ledger.accounts.forEach { account ->
                Metric("${account.name} · ${account.currency}", money(ledger.balance(account), account.currency, state.english))
            }
            OutlinedButton(onClick = { showAccount = true }, enabled = !state.busy, modifier = Modifier.fillMaxWidth()) { Text(state.text("+ Thêm tài khoản", "+ Add account")) }
        }
        OutlinedButton(onClick = model::logout, enabled = !state.busy, modifier = Modifier.fillMaxWidth()) { Text(state.text("Đăng xuất", "Sign out")) }
    }
    if (showAccount) AccountEditor(state, model) { showAccount = false }
}

@Composable
private fun AccountEditor(state: AppState, model: FinancierViewModel, onDismiss: () -> Unit) {
    var name by remember { mutableStateOf("") }
    var kind by remember { mutableStateOf("cash") }
    var currency by remember { mutableStateOf(state.currency) }
    var opening by remember { mutableStateOf("0") }
    val amount = parseMoney(opening, currency, allowZero = true)
    AlertDialog(onDismissRequest = onDismiss, title = { Text(state.text("Tài khoản mới", "New account")) }, text = {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Field(name, { name = it.take(60) }, state.text("Tên tài khoản", "Account name"))
            Choice(state.text("Loại", "Kind"), kind, listOf("cash" to state.text("Tiền mặt", "Cash"), "bank" to state.text("Ngân hàng", "Bank"), "ewallet" to state.text("Ví điện tử", "E-wallet"))) { kind = it }
            Choice(state.text("Tiền tệ", "Currency"), currency.name, Currency.entries.map { it.name to it.name }) { currency = Currency.valueOf(it); opening = "0" }
            Field(opening, { opening = it.take(16) }, state.text("Số dư ban đầu", "Opening balance"))
        }
    }, confirmButton = {
        TextButton(onClick = { model.mutate("/accounts", "POST", json("name" to name.trim(), "kind" to kind, "currency" to currency.name, "openingMinor" to requireNotNull(amount)), onDismiss) }, enabled = name.isNotBlank() && amount != null && !state.busy) { Text(state.text("Thêm", "Add")) }
    }, dismissButton = { TextButton(onClick = onDismiss) { Text(state.text("Hủy", "Cancel")) } })
}
