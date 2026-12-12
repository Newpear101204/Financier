package com.financier.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import android.view.WindowManager
import androidx.lifecycle.ViewModelProvider
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import com.financier.app.ui.FinancierApp

class MainActivity : ComponentActivity() {
    private lateinit var model: FinancierViewModel
    private var pendingExport: ByteArray? = null
    private val csvExport = registerForActivityResult(ActivityResultContracts.CreateDocument("text/csv")) { saveExport(it) }
    private val pdfExport = registerForActivityResult(ActivityResultContracts.CreateDocument("application/pdf")) { saveExport(it) }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        model = ViewModelProvider(this)[FinancierViewModel::class.java]
        enableEdgeToEdge()
        setContent {
            FinancierApp(model, this) { mime, name, bytes ->
                pendingExport = bytes
                if (mime == "application/pdf") pdfExport.launch(name) else csvExport.launch(name)
            }
        }
    }

    override fun onStop() {
        model.vault.cancel()
        model.lock()
        super.onStop()
    }

    private fun saveExport(uri: android.net.Uri?) {
        val bytes = pendingExport
        pendingExport = null
        if (uri == null || bytes == null) { bytes?.fill(0); return }
        lifecycleScope.launch {
            try {
                withContext(Dispatchers.IO) {
                    val stream = contentResolver.openOutputStream(uri) ?: error("Cannot open destination")
                    stream.use { it.write(bytes) }
                }
                model.message("Đã lưu báo cáo / Report saved")
            } catch (error: kotlinx.coroutines.CancellationException) { throw error }
            catch (_: Exception) { model.message("Không lưu được báo cáo / Could not save report") }
            finally { bytes.fill(0) }
        }
    }

    override fun onDestroy() {
        pendingExport?.fill(0)
        pendingExport = null
        super.onDestroy()
    }
}
