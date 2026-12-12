package com.financier.app.finance

import java.math.BigDecimal
import java.math.RoundingMode
import java.text.NumberFormat
import java.time.LocalDate
import java.util.Locale

enum class Currency(val decimals: Int) { VND(0), USD(2) }
data class Category(val id: String, val vi: String, val en: String, val income: Boolean = false)
val categories = listOf(
    Category("food", "Ăn uống", "Food"), Category("transport", "Di chuyển", "Transport"),
    Category("shopping", "Mua sắm", "Shopping"), Category("housing", "Nhà ở", "Housing"),
    Category("bills", "Hóa đơn", "Bills"), Category("health", "Sức khỏe", "Health"),
    Category("education", "Giáo dục", "Education"), Category("entertainment", "Giải trí", "Entertainment"),
    Category("travel", "Du lịch", "Travel"), Category("other", "Khác", "Other"),
    Category("salary", "Lương", "Salary", true), Category("bonus", "Thưởng", "Bonus", true),
)
data class Account(val id: String, val name: String, val kind: String, val currency: Currency, val openingMinor: Long)
data class Transaction(val id: String, val accountId: String, val categoryId: String, val amountMinor: Long, val date: LocalDate, val note: String) {
    val income: Boolean get() = categories.firstOrNull { it.id == categoryId }?.income == true
}
data class Budget(val month: String, val currency: Currency, val limitMinor: Long)
data class Ledger(val email: String = "", val accounts: List<Account> = emptyList(), val transactions: List<Transaction> = emptyList(), val budgets: List<Budget> = emptyList()) {
    fun transactions(currency: Currency): List<Transaction> {
        val ids = accounts.filter { it.currency == currency }.map { it.id }.toSet()
        return transactions.filter { it.accountId in ids }
    }
    fun balance(account: Account): Long = account.openingMinor + transactions.filter { it.accountId == account.id }.sumOf { if (it.income) it.amountMinor else -it.amountMinor }
    fun balance(currency: Currency): Long = accounts.filter { it.currency == currency }.sumOf(::balance)
    fun period(currency: Currency, start: LocalDate, end: LocalDate): List<Transaction> = transactions(currency).filter { it.date >= start && it.date <= end }
}

fun parseMoney(text: String, currency: Currency, allowZero: Boolean = false): Long? = runCatching {
    if (!text.matches(Regex(if (currency == Currency.VND) "[0-9]{1,13}" else "[0-9]{1,13}(\\.[0-9]{1,2})?"))) return null
    BigDecimal(text).movePointRight(currency.decimals).longValueExact().takeIf { it >= (if (allowZero) 0 else 1) && it <= 1_000_000_000_000L }
}.getOrNull()
fun money(amountMinor: Long, currency: Currency, english: Boolean): String {
    val format = NumberFormat.getCurrencyInstance(if (english) Locale.US else Locale.forLanguageTag("vi-VN"))
    format.currency = java.util.Currency.getInstance(currency.name)
    format.maximumFractionDigits = currency.decimals
    format.minimumFractionDigits = currency.decimals
    return format.format(BigDecimal.valueOf(amountMinor, currency.decimals))
}
fun rawMoney(amountMinor: Long, currency: Currency): String = BigDecimal.valueOf(amountMinor, currency.decimals).toPlainString()
fun forecast(expenseMinor: Long, date: LocalDate): Long = BigDecimal.valueOf(expenseMinor)
    .multiply(BigDecimal.valueOf(date.lengthOfMonth().toLong()))
    .divide(BigDecimal.valueOf(date.dayOfMonth.toLong()), 0, RoundingMode.HALF_UP).longValueExact()
fun csv(ledger: Ledger, currency: Currency, transactions: List<Transaction>): String {
    fun cell(value: String): String {
        val safe = if (value.trimStart().firstOrNull() in listOf('=', '+', '-', '@', '\t', '\r')) "'$value" else value
        return "\"${safe.replace("\"", "\"\"")}\""
    }
    val rows = transactions.map { transaction ->
        listOf(transaction.date.toString(), ledger.accounts.firstOrNull { it.id == transaction.accountId }?.name.orEmpty(), transaction.categoryId,
            if (transaction.income) "income" else "expense", rawMoney(transaction.amountMinor, currency), currency.name, transaction.note).joinToString(",", transform = ::cell)
    }
    return "\uFEFFdate,account,category,type,amount,currency,note\r\n" + rows.joinToString("\r\n")
}
