import { createCipheriv, createHash, createSign, generateKeyPairSync, webcrypto } from "node:crypto";
import jwt from "jsonwebtoken";
import https from "node:https";

// generateKeyPairSync("dsa") in a comment is not a finding.
/* createHash("md5") inside a block comment is not a finding either. */

export function newSessionKeys() {
  return generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
}

export function signStatement(key: string, body: string) {
  return createSign("RSA-SHA256").update(body).sign(key, "base64");
}

export function etag(body: string) {
  return createHash("sha1").update(body).digest("hex");
}

export function seal(key: Buffer, iv: Buffer) {
  return createCipheriv("aes-256-gcm", key, iv);
}

export async function deviceKey() {
  return webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
}

export function mobileToken(claims: object, key: string) {
  return jwt.sign(claims, key, { algorithm: "ES256" });
}

export const legacyAgent = new https.Agent({ minVersion: "TLSv1" });
