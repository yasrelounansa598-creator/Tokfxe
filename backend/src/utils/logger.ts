const SENSITIVE_KEY_PATTERN =
  /pass(word|phrase)?|secret|token|auth(orization)?|cookie|api[-_]?key|database[-_]?url|connection[-_]?string|credential|private[-_]?key|jwt/i;

export function sanitizeString(input: string): string {
  return input
    .replace(/postgres(?:ql)?:\/\/[^\s'"`]+/gi, 'postgresql://[REDACTED_CONNECTION]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(
      /\b(password|passwd|pwd|secret|token|api_key|apikey|connectionString)\s*[:=]\s*([^\s,;'"`]+)/gi,
      '$1=[REDACTED]'
    );
}

export function redactSensitive(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    return sanitizeString(value);
  }

  if (typeof value !== 'object') {
    return value;
  }

  if (value instanceof Error) {
    const errorObj: Record<string, unknown> = {
      name: value.name,
      message: sanitizeString(value.message),
    };
    if (value.stack) {
      errorObj.stack = sanitizeString(value.stack);
    }
    const extra = value as unknown as Record<string, unknown>;
    for (const key of Object.keys(extra)) {
      if (key === 'name' || key === 'message' || key === 'stack') continue;
      errorObj[key] = SENSITIVE_KEY_PATTERN.test(key)
        ? '[REDACTED]'
        : redactSensitive(extra[key], seen);
    }
    return errorObj;
  }

  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitive(item, seen));
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = '[REDACTED]';
    } else {
      sanitized[key] = redactSensitive(val, seen);
    }
  }
  return sanitized;
}

type LogLevel = 'info' | 'warn' | 'error';

function writeLog(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
  const entry: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    level,
    service: 'tokfxe-backend',
    message: sanitizeString(message),
  };

  if (meta && Object.keys(meta).length > 0) {
    entry.meta = redactSensitive(meta);
  }

  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  info: (message: string, meta?: Record<string, unknown>) => writeLog('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => writeLog('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => writeLog('error', message, meta),
};
