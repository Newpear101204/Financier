package com.financier.app

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import com.financier.app.data.Api
import com.financier.app.data.ApiException
import com.financier.app.data.json
import com.financier.app.finance.Currency
import com.financier.app.finance.Ledger
import com.financier.app.security.BiometricVault
import com.financier.app.security.BudgetNotifications
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.time.LocalDate

data class AppState(
    val ledger: Ledger? = null, val busy: Boolean = false, val message: String? = null,
    val english: Boolean = false, val dark: Boolean = false, val currency: Currency = Currency.VND,
    val biometric: Boolean = false, val answer: String = "", val notifications: Boolean = false, val lockVersion: Int = 0,
) {
    fun text(vi: String, en: String): String = if (english) en else vi
}

class FinancierViewModel(application: Application) : AndroidViewModel(application) {
    private val preferences = application.getSharedPreferences("appearance", 0)
    private val api = Api()
    val vault = BiometricVault(application)
    private val notifications = BudgetNotifications(application)
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var currentJob: Job? = null
    private val mutable = MutableStateFlow(AppState(english = preferences.getBoolean("english", false), dark = preferences.getBoolean("dark", false), biometric = vault.enabled, notifications = notifications.enabled))
    val state = mutable.asStateFlow()
    val sessionToken: String? get() = api.token

    fun message(message: String?) { mutable.value = mutable.value.copy(message = message) }
    fun appearance(english: Boolean = mutable.value.english, dark: Boolean = mutable.value.dark) {
        preferences.edit().putBoolean("english", english).putBoolean("dark", dark).apply()
        mutable.value = mutable.value.copy(english = english, dark = dark)
    }
    fun currency(value: Currency) { mutable.value = mutable.value.copy(currency = value) }
    fun biometricChanged() { mutable.value = mutable.value.copy(biometric = vault.enabled) }
    fun disableBiometric() { vault.clear(); biometricChanged() }
    fun notifications(enabled: Boolean) {
        notifications.enabled = enabled
        mutable.value = mutable.value.copy(notifications = enabled)
        mutable.value.ledger?.let(notifications::check)
    }
    private suspend fun loadLedger() {
        val ledger = api.ledger()
        mutable.value = mutable.value.copy(ledger = ledger)
        notifications.check(ledger)
    }
    fun lock() {
        currentJob?.cancel()
        api.token = null
        mutable.value = mutable.value.copy(ledger = null, busy = false, answer = "", message = null, lockVersion = mutable.value.lockVersion + 1)
    }

    private fun run(action: suspend () -> Unit) {
        if (mutable.value.busy) return
        mutable.value = mutable.value.copy(busy = true, message = null)
        currentJob = scope.launch {
            try { action() }
            catch (error: CancellationException) { throw error }
            catch (error: ApiException) {
                if (error.status == 401 && api.token != null) { api.token = null; vault.clear(); mutable.value = mutable.value.copy(ledger = null, answer = "", biometric = false) }
                message(if (mutable.value.english) when {
                    error.status == 429 -> "Too many requests. Please wait and try again."
                    error.code == "INVALID_LOGIN" -> "Invalid email/password, unverified account or temporarily locked."
                    error.code == "INVALID_OTP" -> "OTP is incorrect, expired, already used or has too many failed attempts."
                    error.code == "AI_UNAVAILABLE" -> "The AI assistant has not been configured on the server."
                    error.code == "VALIDATION" -> "Invalid input. Check your email, 12-character minimum password, amount and date."
                    error.code == "NOT_FOUND" -> "Account or transaction not found."
                    error.code == "FUTURE_DATE" -> "Transaction date cannot be in the future."
                    error.code == "ACCOUNT_LIMIT" -> "The course-project version supports up to 30 accounts."
                    error.code == "TRANSACTION_LIMIT" -> "The course-project version supports up to 5000 transactions per user."
                    else -> "Request failed. Please try again later."
                } else error.message)
            } catch (_: Exception) { message(mutable.value.text("Không kết nối được máy chủ. Kiểm tra API, mạng và adb reverse.", "Cannot reach the server. Check API, connection and adb reverse.")) }
            finally { mutable.value = mutable.value.copy(busy = false) }
        }
    }

    fun auth(mode: String, email: String, password: String, code: String, success: () -> Unit) = run {
        val body = when (mode) {
            "login", "register" -> json("email" to email.trim(), "password" to password)
            "verify" -> json("email" to email.trim(), "code" to code)
            "reset" -> json("email" to email.trim(), "code" to code, "password" to password)
            else -> json("email" to email.trim())
        }
        val response = api.request("/auth/$mode", "POST", body)
        if (mode == "login") {
            // A fresh password sign-in removes a previous user's biometric credential.
            vault.clear()
            api.token = response.getString("token")
            try { loadLedger(); biometricChanged() }
            catch (error: Exception) { api.token = null; throw error }
        }
        message(if (mutable.value.english) when (mode) {
            "register", "forgot", "resend" -> "If this email is eligible, an OTP has been sent. It expires in 10 minutes."
            "verify" -> "Email verified. You can now sign in."
            "reset" -> "Password changed. All previous sessions have been revoked."
            else -> null
        } else response.optString("message").takeIf { it.isNotEmpty() })
        success()
    }
    fun unlock(token: String) = run {
        api.token = token
        try { loadLedger() }
        catch (error: Exception) { api.token = null; vault.clear(); biometricChanged(); throw error }
    }
    fun refresh() = run { loadLedger() }
    fun mutate(path: String, method: String, body: JSONObject? = null, success: () -> Unit = {}) = run {
        api.request(path, method, body)
        loadLedger()
        success()
    }
    fun logout() = run {
        try { api.request("/auth/logout", "POST") }
        finally { api.token = null; vault.clear(); mutable.value = mutable.value.copy(ledger = null, biometric = false, answer = "") }
    }
    fun ask(message: String) = run {
        val response = api.request("/assistant", "POST", json("message" to message, "currency" to mutable.value.currency.name,
            "month" to LocalDate.now().toString().take(7), "language" to if (mutable.value.english) "en" else "vi", "consent" to true))
        mutable.value = mutable.value.copy(answer = response.getString("answer"))
    }
    override fun onCleared() { scope.cancel(); vault.cancel(); super.onCleared() }
}
