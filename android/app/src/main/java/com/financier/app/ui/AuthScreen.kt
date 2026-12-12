package com.financier.app.ui

import android.app.Activity
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.financier.app.AppState
import com.financier.app.FinancierViewModel

@Composable
fun AuthScreen(state: AppState, model: FinancierViewModel, activity: Activity) {
    var mode by remember { mutableStateOf("login") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var code by remember { mutableStateOf("") }
    val title = when (mode) {
        "register" -> state.text("Tạo tài khoản", "Create account")
        "verify" -> state.text("Xác minh email", "Verify email")
        "forgot" -> state.text("Quên mật khẩu", "Forgot password")
        "reset" -> state.text("Đặt lại mật khẩu", "Reset password")
        else -> state.text("Chào mừng trở lại", "Welcome back")
    }
    Page {
        Text(state.text("Hiểu dòng tiền.\nChủ động tương lai.", "Know your money.\nOwn your future."), style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.Bold)
        Text(state.text("Ghi chép, lên kế hoạch và xây dựng thói quen chi tiêu tốt hơn.", "Track, plan and build healthier spending habits."), color = MaterialTheme.colorScheme.onSurfaceVariant)
        Panel(title) {
            OutlinedTextField(email, { email = it.take(254) }, label = { Text("Email") }, modifier = Modifier.fillMaxWidth(), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email))
            if (mode in listOf("login", "register", "reset")) {
                OutlinedTextField(password, { password = it.take(128) }, label = { Text(state.text("Mật khẩu (tối thiểu 12 ký tự)", "Password (at least 12 characters)")) }, modifier = Modifier.fillMaxWidth(), singleLine = true,
                    visualTransformation = PasswordVisualTransformation(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password))
            }
            if (mode == "verify" || mode == "reset") {
                Field(code, { code = it.filter(Char::isDigit).take(6) }, state.text("OTP 6 chữ số từ email", "6-digit email OTP"))
                Text(state.text("OTP hết hạn sau 10 phút; tối đa 5 lần nhập sai.", "OTP expires in 10 minutes; up to 5 incorrect attempts."), style = MaterialTheme.typography.bodySmall)
            }
            val valid = email.contains('@') && (mode !in listOf("login", "register", "reset") || password.length >= 12) && (mode !in listOf("verify", "reset") || code.length == 6)
            Button(onClick = {
                val submittedMode = mode
                model.auth(mode, email, password, code) {
                    password = ""; code = ""
                    mode = when (submittedMode) { "register" -> "verify"; "forgot" -> "reset"; else -> "login" }
                }
            }, enabled = valid && !state.busy, modifier = Modifier.fillMaxWidth()) { Text(if (mode == "login") state.text("Đăng nhập", "Sign in") else title) }
            if (mode == "verify") TextButton(onClick = { model.auth("resend", email, "", "") {} }, enabled = !state.busy) { Text(state.text("Gửi lại OTP (cách nhau 60 giây)", "Resend OTP (60-second cooldown)")) }
            if (mode == "login") {
                TextButton(onClick = { mode = "forgot"; password = "" }, enabled = !state.busy) { Text(state.text("Quên mật khẩu?", "Forgot password?")) }
                TextButton(onClick = { mode = "register"; password = "" }, enabled = !state.busy) { Text(state.text("Chưa có tài khoản? Đăng ký", "New here? Create an account")) }
                TextButton(onClick = { mode = "verify"; password = "" }, enabled = !state.busy) { Text(state.text("Đã đăng ký nhưng chưa xác minh email", "Already registered? Verify your email")) }
                if (state.biometric) OutlinedButton(onClick = { model.vault.authenticate(activity, null, model::unlock, model::message) }, modifier = Modifier.fillMaxWidth(), enabled = !state.busy) { Text(state.text("Mở khóa bằng sinh trắc học", "Unlock with biometrics")) }
            } else TextButton(onClick = { mode = "login"; password = ""; code = "" }, enabled = !state.busy) { Text(state.text("Quay lại đăng nhập", "Back to sign in")) }
        }
        Text(state.text("Mật khẩu không được lưu trên thiết bị. Dữ liệu chỉ hiển thị sau khi máy chủ xác thực phiên.", "Passwords are never saved on this device. Your data loads only after server authentication."), style = MaterialTheme.typography.bodySmall)
    }
}
