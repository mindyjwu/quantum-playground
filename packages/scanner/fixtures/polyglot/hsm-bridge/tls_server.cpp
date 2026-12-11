#include <openssl/ssl.h>
#include <sodium.h>

// SSL_CTX_set_min_proto_version(ctx, TLS1_VERSION) was the old setting.
SSL_CTX *make_ctx() {
    SSL_CTX *ctx = SSL_CTX_new(TLS_server_method());
    SSL_CTX_set_min_proto_version(ctx, TLS1_2_VERSION);
    SSL_CTX_set1_groups_list(ctx, "X25519MLKEM768:X25519:P-256");
    return ctx;
}

void device_keys(unsigned char *pk, unsigned char *sk) {
    crypto_sign_keypair(pk, sk);
}
