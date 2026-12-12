package com.financier.app

import com.financier.app.finance.*
import org.junit.Assert.*
import org.junit.Test
import java.time.LocalDate

class FinanceTest {
    @Test fun `amounts preserve cents and reject invalid precision`() {
        assertEquals(1234L, parseMoney("12.34", Currency.USD))
        assertEquals(12000L, parseMoney("12000", Currency.VND))
        assertNull(parseMoney("12.345", Currency.USD))
        assertNull(parseMoney("1.5", Currency.VND))
        assertNull(parseMoney("-100", Currency.VND))
        assertNull(parseMoney("0", Currency.VND))
        assertEquals(0L, parseMoney("0", Currency.VND, true))
        assertNull(parseMoney("1000000000001", Currency.VND))
    }

    @Test fun `ledgers isolate currencies and date ranges without losing negative balances`() {
        val vnd = Account("v", "Cash", "cash", Currency.VND, 1000)
        val usd = Account("u", "Bank", "bank", Currency.USD, 99900)
        val day = LocalDate.of(2026, 11, 29)
        val ledger = Ledger(accounts = listOf(vnd, usd), transactions = listOf(
            Transaction("1", "v", "food", 1200, day, ""),
            Transaction("2", "u", "salary", 100, day, ""),
        ))
        assertEquals(-200L, ledger.balance(Currency.VND))
        assertEquals(100000L, ledger.balance(Currency.USD))
        assertEquals(1, ledger.period(Currency.VND, day, day).size)
        assertTrue(ledger.period(Currency.VND, day.minusDays(1), day.minusDays(1)).isEmpty())
    }

    @Test fun `csv quotes delimiters and neutralizes spreadsheet formulas`() {
        val account = Account("v", "=IMPORTDATA(1)", "cash", Currency.VND, 0)
        val transaction = Transaction("t", "v", "food", 100, LocalDate.of(2026, 11, 29), "@SUM(1),\"x\"")
        val result = csv(Ledger(accounts = listOf(account)), Currency.VND, listOf(transaction))
        assertTrue(result.startsWith("\uFEFFdate"))
        assertTrue(result.contains("\"'=IMPORTDATA(1)\""))
        assertTrue(result.contains("\"'@SUM(1),\"\"x\"\"\""))
    }

    @Test fun `forecast respects leap years and zero spending`() {
        assertEquals(2900L, forecast(100, LocalDate.of(2024, 2, 1)))
        assertEquals(0L, forecast(0, LocalDate.of(2026, 11, 29)))
        assertEquals(1241L, forecast(1200, LocalDate.of(2026, 11, 29)))
    }
}
