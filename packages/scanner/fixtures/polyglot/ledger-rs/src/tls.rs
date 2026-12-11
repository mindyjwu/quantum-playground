use openssl::ssl::{SslAcceptor, SslMethod, SslVersion};
use ring::{agreement, signature};

pub fn acceptor() -> SslAcceptor {
    let mut b = SslAcceptor::mozilla_intermediate(SslMethod::tls()).unwrap();
    b.set_min_proto_version(Some(SslVersion::TLS1_1)).unwrap();
    b.build()
}

pub fn session_key() -> agreement::EphemeralPrivateKey {
    let rng = ring::rand::SystemRandom::new();
    agreement::EphemeralPrivateKey::generate(&agreement::X25519, &rng).unwrap()
}

pub fn verify_partner(pk: &[u8], msg: &[u8], sig: &[u8]) -> bool {
    signature::UnparsedPublicKey::new(&signature::RSA_PKCS1_2048_8192_SHA256, pk).verify(msg, sig).is_ok()
}

pub fn pq_session() -> ml_kem::MlKem768 { todo!() }
