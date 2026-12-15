package com.acme.mobile

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyPairGenerator
import java.security.spec.ECGenParameterSpec
import javax.crypto.Cipher
import javax.crypto.KeyGenerator

// Device binding keys in Android Keystore (fictional app).
object KeyStoreHelper {
    fun deviceKey() {
        val kpg = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore")
        kpg.initialize(
            KeyGenParameterSpec.Builder("device", KeyProperties.PURPOSE_SIGN)
                .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256, KeyProperties.DIGEST_SHA1)
                .build()
        )
        kpg.generateKeyPair()
    }

    fun transportKey() {
        val kpg = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_RSA, "AndroidKeyStore")
        kpg.initialize(
            KeyGenParameterSpec.Builder("transport", KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(2048)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_RSA_OAEP)
                .build()
        )
        kpg.generateKeyPair()
    }

    fun legacyPinKey() = KeyGenerator.getInstance("DESede")

    fun unwrap(data: ByteArray): Cipher = Cipher.getInstance("RSA/ECB/PKCS1Padding")

    // KeyProperties.BLOCK_MODE_ECB was removed in 3.2.
    fun localCipher(): Cipher = Cipher.getInstance("AES/GCM/NoPadding")
}
