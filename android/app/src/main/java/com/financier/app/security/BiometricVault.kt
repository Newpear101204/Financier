package com.financier.app.security

import android.app.Activity
import android.content.Context
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.CancellationSignal
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import java.util.concurrent.Executor
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** The only persisted credential is encrypted with a biometric-auth-per-use Keystore key. */
class BiometricVault(context: Context) {
    private val preferences = context.getSharedPreferences("biometric_vault", Context.MODE_PRIVATE)
    private val alias = "financier_biometric_session_v1"
    private var cancellation: CancellationSignal? = null
    val enabled: Boolean get() = preferences.contains("ciphertext")

    fun clear() {
        cancel()
        preferences.edit().clear().commit()
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        if (store.containsAlias(alias)) store.deleteEntry(alias)
    }
    fun cancel() { cancellation?.cancel(); cancellation = null }

    @Suppress("DEPRECATION")
    fun authenticate(activity: Activity, tokenToSave: String?, onSuccess: (String) -> Unit, onError: (String) -> Unit) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) {
            onError("Sinh trắc học cần Android 9 trở lên / Requires Android 9+")
            return
        }
        try {
            val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            if (tokenToSave != null) {
                clear()
                val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
                val spec = KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setUserAuthenticationRequired(true).setInvalidatedByBiometricEnrollment(true)
                if (Build.VERSION.SDK_INT >= 30) spec.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
                else spec.setUserAuthenticationValidityDurationSeconds(-1)
                generator.init(spec.build())
                cipher.init(Cipher.ENCRYPT_MODE, generator.generateKey())
            } else {
                val key = store.getKey(alias, null) as? SecretKey ?: error("Missing biometric key")
                val iv = Base64.decode(preferences.getString("iv", ""), Base64.NO_WRAP)
                cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
            }
            cancellation = CancellationSignal()
            val executor = Executor { activity.runOnUiThread(it) }
            val prompt = BiometricPrompt.Builder(activity).setTitle("Financier")
                .setSubtitle("Xác thực để mở khóa / Authenticate to unlock")
                .setNegativeButton("Hủy / Cancel", executor) { _, _ -> cancel() }.build()
            prompt.authenticate(BiometricPrompt.CryptoObject(cipher), requireNotNull(cancellation), executor, object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    try {
                        val authenticated = requireNotNull(result.cryptoObject?.cipher)
                        if (tokenToSave != null) {
                            val encrypted = authenticated.doFinal(tokenToSave.toByteArray(Charsets.UTF_8))
                            check(preferences.edit().putString("ciphertext", Base64.encodeToString(encrypted, Base64.NO_WRAP))
                                .putString("iv", Base64.encodeToString(authenticated.iv, Base64.NO_WRAP)).commit())
                            onSuccess(tokenToSave)
                        } else {
                            val encrypted = Base64.decode(preferences.getString("ciphertext", ""), Base64.NO_WRAP)
                            onSuccess(String(authenticated.doFinal(encrypted), Charsets.UTF_8))
                        }
                    } catch (_: Exception) { clear(); onError("Không thể mở khóa. Đăng nhập bằng mật khẩu / Please sign in with your password") }
                }
                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) { onError(errString.toString()) }
            })
        } catch (_: Exception) {
            clear()
            onError("Sinh trắc học chưa sẵn sàng. Kiểm tra vân tay trong cài đặt / Set up device biometrics first")
        }
    }
}
