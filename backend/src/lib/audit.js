const REDACTED_KEYS = new Set([
  'password',
  'currentpassword',
  'newpassword',
  'passwordhash',
  'password_hash',
  'token',
  'csrftoken',
  'csrf_token',
  'secret',
  'authorization',
  'cookie',
  'otp',
  'otphash',
  'otp_hash',
  'recoverycode',
  'recovery_code',
  'recoverycodes',
  'codehash',
  'code_hash',
  'smtppass',
  'smtp_pass',
]);

function sanitizeValue(value, depth = 0) {
  if (depth > 6) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const clean = {};
    for (const [key, entry] of Object.entries(value)) {
      if (REDACTED_KEYS.has(key.toLowerCase())) {
        clean[key] = '[REDACTED]';
      } else {
        clean[key] = sanitizeValue(entry, depth + 1);
      }
    }
    return clean;
  }
  return value;
}

export async function recordAuditEvent(executor, {
  actorUserId = null,
  action,
  entityType,
  entityId = null,
  requestId = null,
  beforeData = null,
  afterData = null,
}) {
  const safeBefore = beforeData === null || beforeData === undefined
    ? null
    : JSON.stringify(sanitizeValue(beforeData));
  const safeAfter = afterData === null || afterData === undefined
    ? null
    : JSON.stringify(sanitizeValue(afterData));

  await executor.execute(
    `INSERT INTO audit_events
      (actor_user_id, action, entity_type, entity_id, request_id, before_data, after_data)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      actorUserId,
      action,
      entityType,
      entityId === null || entityId === undefined ? null : String(entityId),
      requestId ? String(requestId).slice(0, 100) : null,
      safeBefore,
      safeAfter,
    ],
  );
}
