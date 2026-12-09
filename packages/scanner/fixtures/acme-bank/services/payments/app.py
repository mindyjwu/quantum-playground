"""Payments service (demo).

Docstrings are prose, not code: rsa.generate_private_key(key_size=1024) here must not be reported.
"""
import hashlib
import hmac

import jwt
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec, rsa

# TODO: migrate off RSA and ECDSA (comment only, not a finding)


def new_signing_key():
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


def new_device_key():
    return ec.generate_private_key(ec.SECP256R1())


def sign_receipt(key, data: bytes) -> bytes:
    return key.sign(data, ec.ECDSA(hashes.SHA256()))


def legacy_receipt_id(data: bytes) -> str:
    return hashlib.md5(data).hexdigest()


def cache_key(data: bytes) -> str:
    # Not a security use, and marked as such.
    return hashlib.md5(data, usedforsecurity=False).hexdigest()


def fingerprint(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def webhook_signature(secret: bytes, body: bytes) -> str:
    return hmac.new(secret, body, hashlib.sha1).hexdigest()


def issue_token(claims, private_key):
    return jwt.encode(claims, private_key, algorithm="RS256")
