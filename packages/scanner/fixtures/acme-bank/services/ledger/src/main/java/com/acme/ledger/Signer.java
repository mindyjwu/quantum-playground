package com.acme.ledger;

import java.security.*;
import java.security.spec.ECGenParameterSpec;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;

/**
 * Ledger signing (demo). Javadoc mentions Signature.getInstance("SHA1withRSA") but that is prose.
 */
public class Signer {
    // KeyPairGenerator.getInstance("DSA") in a comment is not a finding.

    KeyPair batchKey() throws Exception {
        KeyPairGenerator kpg = KeyPairGenerator.getInstance("RSA");
        kpg.initialize(1024);
        return kpg.generateKeyPair();
    }

    KeyPair deviceKey() throws Exception {
        KeyPairGenerator kpg = KeyPairGenerator.getInstance("EC");
        kpg.initialize(new ECGenParameterSpec("secp384r1"));
        return kpg.generateKeyPair();
    }

    byte[] signLegacy(PrivateKey k, byte[] data) throws Exception {
        Signature s = Signature.getInstance("SHA1withRSA");
        s.initSign(k);
        s.update(data);
        return s.sign();
    }

    Cipher statementCipher() throws Exception {
        return Cipher.getInstance("AES");
    }

    Cipher transportCipher() throws Exception {
        return Cipher.getInstance("AES/GCM/NoPadding");
    }

    KeyAgreement agreement() throws Exception {
        return KeyAgreement.getInstance("ECDH");
    }

    byte[] digest(byte[] data) throws Exception {
        return MessageDigest.getInstance("SHA-256").digest(data);
    }
}
