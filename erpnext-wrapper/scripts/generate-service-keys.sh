#!/usr/bin/env bash
# Generates an Ed25519 key pair for service-to-service auth (ADR-012).
# Private key -> the CALLER (Main Backend) only. Public key -> the Wrapper.
# Output goes to ./keys (git-ignored). Never commit private keys.
set -euo pipefail
mkdir -p keys
openssl genpkey -algorithm ed25519 -out keys/main-backend.private.pem
openssl pkey -in keys/main-backend.private.pem -pubout -out keys/main-backend.public.pem
chmod 600 keys/main-backend.private.pem
echo "Public key for erpnext-wrapper/.env (SERVICE_AUTH_PUBLIC_KEY_MAIN_BACKEND):"
awk 'NF {sub(/\r/, ""); printf "%s\\n",$0;}' keys/main-backend.public.pem; echo
echo
echo "Private key for backend/.env (ACCOUNTING_ENGINE_PRIVATE_KEY): see keys/main-backend.private.pem (escape newlines as \\n)"
