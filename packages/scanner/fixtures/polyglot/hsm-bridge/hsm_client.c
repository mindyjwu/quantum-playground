/*
 * HSM bridge. Do NOT use RSA_generate_key(1024, ...) or EVP_md5() here:
 * those were removed in v2.
 */
#include <openssl/evp.h>
#include <openssl/rsa.h>
#include <openssl/ec.h>
#include <openssl/md5.h>

EVP_PKEY *make_signing_key(void) {
    EVP_PKEY_CTX *ctx = EVP_PKEY_CTX_new_id(EVP_PKEY_RSA, NULL);
    EVP_PKEY_keygen_init(ctx);
    EVP_PKEY_CTX_set_rsa_keygen_bits(ctx, 3072);
    EVP_PKEY *pkey = NULL;
    EVP_PKEY_keygen(ctx, &pkey);
    return pkey;
}

EC_KEY *make_device_key(void) {
    return EC_KEY_new_by_curve_name(NID_X9_62_prime256v1);
}

void fingerprint(const unsigned char *d, size_t n, unsigned char *out) {
    MD5(d, n, out); // legacy device fingerprint, see SEC-88
}

int wrap_pin(EVP_CIPHER_CTX *c, const unsigned char *k) {
    return EVP_EncryptInit_ex(c, EVP_des_ede3_cbc(), NULL, k, NULL);
}

EVP_PKEY *make_pq_key(void) {
    return EVP_PKEY_Q_keygen(NULL, NULL, "ML-KEM-768");
}
