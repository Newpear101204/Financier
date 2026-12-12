package com.financier.app.data

import com.financier.app.BuildConfig
import com.financier.app.finance.Account
import com.financier.app.finance.Budget
import com.financier.app.finance.Currency
import com.financier.app.finance.Ledger
import com.financier.app.finance.Transaction
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URI
import java.io.ByteArrayOutputStream
import java.time.LocalDate

class ApiException(val status: Int, message: String, val code: String = "REQUEST_FAILED") : Exception(message)
class Api {
    @Volatile var token: String? = null
    suspend fun request(path: String, method: String = "GET", body: JSONObject? = null): JSONObject = withContext(Dispatchers.IO) {
        val uri = URI(BuildConfig.API_URL)
        require(uri.scheme == "https" || (BuildConfig.DEBUG && uri.scheme == "http" && uri.host == "127.0.0.1"))
        val connection = URI("${BuildConfig.API_URL}$path").toURL().openConnection() as HttpURLConnection
        try {
            connection.requestMethod = method
            connection.connectTimeout = 10_000
            connection.readTimeout = 35_000
            connection.instanceFollowRedirects = false
            connection.setRequestProperty("Accept", "application/json")
            token?.let { connection.setRequestProperty("Authorization", "Bearer $it") }
            body?.let {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                connection.outputStream.use { stream -> stream.write(it.toString().toByteArray(Charsets.UTF_8)) }
            }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val bytes = stream?.use { input ->
                val output = ByteArrayOutputStream()
                val buffer = ByteArray(8192)
                var read = input.read(buffer)
                while (read >= 0) {
                    if (output.size() + read > 8_000_000) throw ApiException(502, "Phản hồi quá lớn / Response too large")
                    output.write(buffer, 0, read)
                    read = input.read(buffer)
                }
                output.toByteArray()
            } ?: byteArrayOf()
            val json = runCatching { JSONObject(String(bytes, Charsets.UTF_8)) }.getOrElse { throw ApiException(502, "Phản hồi không hợp lệ / Invalid response") }
            if (status !in 200..299) throw ApiException(status, json.optString("message", "Yêu cầu thất bại / Request failed"), json.optString("code", "REQUEST_FAILED"))
            json
        } finally { connection.disconnect() }
    }
    suspend fun ledger(): Ledger {
        val state = request("/state")
        return Ledger(state.getString("email"), state.getJSONArray("accounts").objects { item ->
            Account(item.getString("id"), item.getString("name"), item.getString("kind"), Currency.valueOf(item.getString("currency")), item.getLong("openingMinor"))
        }, state.getJSONArray("transactions").objects { item ->
            Transaction(item.getString("id"), item.getString("accountId"), item.getString("categoryId"), item.getLong("amountMinor"), LocalDate.parse(item.getString("date")), item.getString("note"))
        }, state.getJSONArray("budgets").objects { item ->
            Budget(item.getString("month"), Currency.valueOf(item.getString("currency")), item.getLong("limitMinor"))
        })
    }
}
private fun <T> JSONArray.objects(transform: (JSONObject) -> T): List<T> = List(length()) { transform(getJSONObject(it)) }
fun json(vararg fields: Pair<String, Any>): JSONObject = JSONObject().apply { fields.forEach { (key, value) -> put(key, value) } }
