package com.financier.app.security

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import com.financier.app.finance.Currency
import com.financier.app.finance.Ledger
import java.time.LocalDate

class BudgetNotifications(private val context: Context) {
    private val preferences = context.getSharedPreferences("budget_notifications", Context.MODE_PRIVATE)
    private val manager = context.getSystemService(NotificationManager::class.java)
    private var alerted = emptySet<String>()
    var enabled: Boolean
        get() = preferences.getBoolean("enabled", false)
        set(value) { preferences.edit().putBoolean("enabled", value).apply() }

    fun check(ledger: Ledger) {
        if (!enabled || !manager.areNotificationsEnabled()) return
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        manager.createNotificationChannel(NotificationChannel("budget", "Financier — Budget", NotificationManager.IMPORTANCE_DEFAULT))
        val today = LocalDate.now()
        val month = today.toString().take(7)
        Currency.entries.forEach { currency ->
            val budget = ledger.budgets.firstOrNull { it.month == month && it.currency == currency } ?: return@forEach
            val expense = ledger.period(currency, today.withDayOfMonth(1), today.withDayOfMonth(today.lengthOfMonth())).filter { !it.income }.sumOf { it.amountMinor }
            val key = "${ledger.email}-$month-$currency"
            val exceeded = expense > budget.limitMinor
            if (exceeded && key !in alerted) {
                val notification = Notification.Builder(context, "budget").setSmallIcon(android.R.drawable.ic_dialog_info)
                    .setContentTitle("Financier").setContentText("Kiểm tra ngân sách tháng / Review your monthly budget")
                    .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).build()
                manager.notify(currency.ordinal + 1, notification)
            }
            alerted = if (exceeded) alerted + key else alerted - key
        }
    }
}
