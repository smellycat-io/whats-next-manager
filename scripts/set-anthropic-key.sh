#!/usr/bin/env bash
# Stores the AI manager's Claude API key in Secrets Manager (docs/AI-MANAGER.md, Storage).
# Usage: scripts/set-anthropic-key.sh [stage|prod]   (default: stage)
# The key is read without echoing, so it stays out of the terminal and shell history.
set -euo pipefail

ENV_NAME="${1:-stage}"
SECRET_ID="life-dashboard-anthropic-${ENV_NAME}"
export AWS_REGION=us-east-1

echo "Account: $(aws sts get-caller-identity --query Account --output text), region: ${AWS_REGION}, secret: ${SECRET_ID}"
read -r -s -p "Paste the Claude API key, then press Return: " KEY
echo
KEY="$(printf '%s' "$KEY" | tr -d '[:space:]')"
if [[ "$KEY" != sk-ant-* ]]; then
  echo "That doesn't look like a Claude API key (they start with sk-ant-). Nothing was changed." >&2
  exit 1
fi

aws secretsmanager put-secret-value --secret-id "$SECRET_ID" --secret-string "$KEY" --query VersionId --output text >/dev/null
unset KEY
echo "Saved. Current version created $(aws secretsmanager describe-secret --secret-id "$SECRET_ID" --query LastChangedDate --output text)."
