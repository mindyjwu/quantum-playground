<?php
use Firebase\JWT\JWT;
use Firebase\JWT\Key;

/*
 * openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_DSA]) is not allowed.
 */
function new_portal_key() {
    return openssl_pkey_new([
        'private_key_bits' => 2048,
        'private_key_type' => OPENSSL_KEYTYPE_RSA,
    ]);
}

function encrypt_export(string $data, string $key, string $iv): string {
    return openssl_encrypt($data, 'aes-128-ecb', $key);
}

function issue_token(array $claims, $privateKey): string {
    return JWT::encode($claims, $privateKey, 'RS256');
}

function partner_stream() {
    return stream_context_create(['ssl' => ['crypto_method' => STREAM_CRYPTO_METHOD_TLSv1_0_CLIENT]]);
}
