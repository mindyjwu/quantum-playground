import 'dart:convert';
import 'dart:typed_data';

import 'package:crypto/crypto.dart';
import 'package:cryptography/cryptography.dart' as cg;
import 'package:dart_jsonwebtoken/dart_jsonwebtoken.dart';
import 'package:encrypt/encrypt.dart' as enc;
import 'package:pointycastle/export.dart';

/// Token and device-key helpers for the wallet (fictional).
class TokenService {
  String deviceId(String serial) => sha1.convert(utf8.encode(serial)).toString();

  String bodyHash(List<int> body) => sha256.convert(body).toString();

  AsymmetricKeyPair generateRsa(SecureRandom rnd) {
    final gen = RSAKeyGenerator()
      ..init(ParametersWithRandom(RSAKeyGeneratorParameters(BigInt.parse('65537'), 2048, 64), rnd));
    return gen.generateKeyPair();
  }

  Signer receiptSigner() => Signer('SHA-256/RSA');

  Future<cg.SimpleKeyPair> pairingKey() => cg.Ed25519().newKeyPair();

  enc.Encrypter cardCache(enc.Key key) => enc.Encrypter(enc.AES(key, mode: enc.AESMode.ecb));

  String session(Map<String, dynamic> claims, RSAPrivateKey key) =>
      JWT(claims).sign(key as dynamic, algorithm: JWTAlgorithm.RS256);

  // Signer('SHA-1/RSA') was the 2021 format; see docs/migration.md.
  void note() => print("We moved off Signer('SHA-1/DSA') and md5.convert in 2022.");
}
