#!/usr/bin/env bash
# Makes the Web Push (VAPID) keys for desktop notifications and stores them
# in Secrets Manager (docs/CHAT.md, Notifications).
# Usage: scripts/set-web-push-keys.sh [stage|prod] [contact]   (default: stage, https://whatsnext.locker)
# The keys are made here and go straight into the secret, never printed.
# Making new keys stops every browser's existing subscription from
# working, so people turn notifications on again; it refuses to replace
# keys that are already set unless you pass --replace.
set -euo pipefail

ENV_NAME="${1:-stage}"
CONTACT="${2:-https://whatsnext.locker}"
SECRET_ID="life-dashboard-web-push-${ENV_NAME}"
export AWS_REGION=us-east-1
cd "$(dirname "$0")/../backend"

echo "Account: $(aws sts get-caller-identity --query Account --output text), region: ${AWS_REGION}, secret: ${SECRET_ID}"
CURRENT="$(aws secretsmanager get-secret-value --secret-id "$SECRET_ID" --query SecretString --output text 2>/dev/null || true)"
if [[ "$CURRENT" == *publicKey* && "${3:-}" != "--replace" ]]; then
  echo "Keys are already set. Pass --replace as the third argument to make new ones (everyone turns notifications on again)." >&2
  exit 1
fi

VALUE="$(CONTACT="$CONTACT" node --input-type=module -e '
import { generateVAPIDKeys } from "web-push";
process.stdout.write(JSON.stringify({ ...generateVAPIDKeys(), subject: process.env.CONTACT }));
')"
aws secretsmanager put-secret-value --secret-id "$SECRET_ID" --secret-string "$VALUE" --query VersionId --output text >/dev/null
unset VALUE CURRENT
echo "Saved. The API picks the keys up on its next cold start."
