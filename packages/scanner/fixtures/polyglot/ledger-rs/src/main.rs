//! Ledger signer. The old design used RsaPrivateKey::new(&mut rng, 1024); see ADR-12.
use rand::rngs::OsRng;
use rsa::{Pkcs1v15Encrypt, RsaPrivateKey};
use p256::ecdsa::{signature::Signer, Signature, SigningKey};
use sha1::Sha1;
use sha2::{Digest, Sha256};

/* Legacy, removed in 2025:
   let k = Md5::new();
*/
fn label<'a>(name: &'a str) -> &'a str { name } // 'a is a lifetime, not a string: Sha1::new() here is a comment

pub fn new_ledger_key() -> RsaPrivateKey {
    let mut rng = OsRng;
    RsaPrivateKey::new(&mut rng, 2048).expect("keygen")
}

pub fn wrap(key: &RsaPrivateKey, data: &[u8]) -> Vec<u8> {
    key.to_public_key().encrypt(&mut OsRng, Pkcs1v15Encrypt, data).unwrap()
}

pub fn sign_entry(entry: &[u8]) -> Signature {
    let sk = SigningKey::random(&mut OsRng);
    sk.sign(entry)
}

pub fn legacy_checksum(entry: &[u8]) -> Vec<u8> {
    let mut h = Sha1::new();
    h.update(entry);
    h.finalize().to_vec()
}

pub fn entry_id(entry: &[u8]) -> Vec<u8> {
    Sha256::digest(entry).to_vec()
}
