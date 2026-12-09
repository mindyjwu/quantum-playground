resource "aws_kms_key" "statement_signing" {
  description              = "Signs monthly statements"
  key_usage                = "SIGN_VERIFY"
  customer_master_key_spec = "RSA_2048"
}

resource "aws_kms_key" "data" {
  description = "Encrypts customer data"
  # customer_master_key_spec = "RSA_4096"  (commented out)
  key_spec = "SYMMETRIC_DEFAULT"
}

resource "aws_kms_key" "pq_signing" {
  key_usage = "SIGN_VERIFY"
  key_spec  = "ML_DSA_65"
}

resource "tls_private_key" "bootstrap" {
  algorithm = "RSA"
  rsa_bits  = 4096
}

resource "azurerm_key_vault_key" "app" {
  name     = "app-key"
  key_type = "EC"
  curve    = "P-256"
  key_opts = ["sign", "verify"]
}

resource "google_kms_crypto_key" "tokens" {
  name = "tokens"
  version_template {
    algorithm = "EC_SIGN_P256_SHA256"
  }
}

resource "aws_lb_listener" "https" {
  port       = 443
  protocol   = "HTTPS"
  ssl_policy = "ELBSecurityPolicy-2016-08"
}
