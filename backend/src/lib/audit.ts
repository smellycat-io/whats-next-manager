/**
 * A security audit event, as one JSON line in the Lambda's logs (SECURITY.md,
 * Audit logging): who did what, when, never secrets or content. CloudWatch
 * keeps them for the logs' retention period, where they can be searched by
 * `audit` name.
 */
export function audit(event: string, fields: Record<string, unknown>): void {
  console.log(JSON.stringify({ audit: event, at: new Date().toISOString(), ...fields }));
}
