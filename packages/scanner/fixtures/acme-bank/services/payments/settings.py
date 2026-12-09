import os

# DEMO ONLY: AWS's documented example credentials, planted to test secret masking.
AWS_ACCESS_KEY_ID = "AKIAIOSFODNN7EXAMPLE"
aws_secret_access_key = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"
DATABASE_URL = "postgres://ledger_app:Demo-Only-Pa55word@db.internal:5432/ledger"

# References to secrets are fine:
DB_PASSWORD = os.environ["DB_PASSWORD"]
API_KEY = "${API_KEY}"
