package com.financier.app.finance

import android.graphics.Color
import android.graphics.Paint
import android.graphics.pdf.PdfDocument
import java.io.ByteArrayOutputStream

fun pdfReport(ledger: Ledger, currency: Currency, transactions: List<Transaction>, period: String, english: Boolean): ByteArray {
    val document = PdfDocument()
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.BLACK; textSize = 11f }
    val pages = transactions.chunked(22).ifEmpty { listOf(emptyList()) }
    try {
        pages.forEachIndexed { index, rows ->
            val page = document.startPage(PdfDocument.PageInfo.Builder(595, 842, index + 1).create())
            val canvas = page.canvas
            paint.textSize = 24f
            canvas.drawText("Financier", 36f, 52f, paint)
            paint.textSize = 11f
            canvas.drawText("$period · ${currency.name} · ${index + 1}/${pages.size}", 36f, 78f, paint)
            canvas.drawText((if (english) "Income: " else "Thu nhập: ") + money(transactions.filter { it.income }.sumOf { it.amountMinor }, currency, english), 36f, 102f, paint)
            canvas.drawText((if (english) "Expenses: " else "Chi tiêu: ") + money(transactions.filter { !it.income }.sumOf { it.amountMinor }, currency, english), 36f, 124f, paint)
            rows.forEachIndexed { rowIndex, row ->
                val y = 160f + rowIndex * 28f
                val category = categories.firstOrNull { it.id == row.categoryId }
                val label = if (english) category?.en else category?.vi
                canvas.drawText("${row.date} · $label", 36f, y, paint)
                canvas.drawText((if (row.income) "+" else "−") + money(row.amountMinor, currency, english), 360f, y, paint)
                paint.textSize = 9f
                val account = ledger.accounts.firstOrNull { it.id == row.accountId }?.name.orEmpty()
                canvas.drawText("$account · ${row.note}".replace('\n', ' ').replace('\r', ' ').take(90), 36f, y + 12f, paint)
                paint.textSize = 11f
            }
            canvas.drawText(if (english) "Private financial report. Store and share carefully." else "Báo cáo tài chính cá nhân. Hãy lưu và chia sẻ cẩn thận.", 36f, 800f, paint)
            document.finishPage(page)
        }
        return ByteArrayOutputStream().use { output -> document.writeTo(output); output.toByteArray() }
    } finally { document.close() }
}
