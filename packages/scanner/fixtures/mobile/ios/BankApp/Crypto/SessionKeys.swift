import CryptoKit
import Foundation

// Session keys for the mobile banking app (fictional).
// Old notes: we used Insecure.MD5 and P256.Signing.PrivateKey() here before 2024.
struct SessionKeys {
    let signingKey = P256.Signing.PrivateKey()
    let agreementKey = Curve25519.KeyAgreement.PrivateKey()

    func legacyChecksum(_ data: Data) -> String {
        let digest = Insecure.MD5.hash(data: data)
        return digest.map { String(format: "%02x", $0) }.joined()
    }

    func requestMac(_ body: Data, key: SymmetricKey) -> Data {
        Data(HMAC<Insecure.SHA1>.authenticationCode(for: body, using: key))
    }

    func fingerprint(_ data: Data) -> SHA256.Digest {
        SHA256.hash(data: data)
    }

    func seal(_ data: Data, key: SymmetricKey) throws -> Data {
        try AES.GCM.seal(data, using: key).combined!
    }

    func log() {
        print("Rotating P384.Signing.PrivateKey( and Curve25519.Signing keys")
    }
}

/// Post-quantum key exchange, behind a feature flag.
struct PQExchange {
    let kem = try! XWingMLKEM768X25519.PrivateKey.generate()
    let fallback = try! MLKEM768.PrivateKey.generate()
}

/// Not CryptoKit: our own namespace.
enum Telemetry { enum SHA256 { static func hash(_ s: String) -> Int { s.hashValue } } }
let t = Telemetry.SHA256.hash("event")
