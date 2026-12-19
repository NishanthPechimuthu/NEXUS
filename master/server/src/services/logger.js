const REDACTED_KEYS = new Set([
  'password',
  'passwordhash',
  'totp',
  'totpcode',
  'totpsecret',
  'totpsecretencrypted',
  'secret',
  'otp',
  'token',
  'pairingtoken',
  'refreshtoken',
  'accesstoken',
  'devicecredential',
  'credential',
  'hmacsecret',
  'signingsecret',
  'recoverycode',
  'recoverycodes',
  'authorization',
  'cookie',
  'smtp_app_password',
  'smtppassword',
  'mongodb_uri',
  'provisioninguri',
]);

function redact(value, depth = 0) {
  if (depth > 5 || value === null || value === undefined) return value;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Error) {
    return { name: value.name, message: value.message };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redact(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (REDACTED_KEYS.has(key.toLowerCase())) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redact(val, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

function write(level, message, meta = {}) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    service: 'nexus-master-server',
    msg: message,
    ...(Object.keys(meta).length > 0 ? { meta: redact(meta) } : {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

export const logger = {
  info: (msg, meta) => write('info', msg, meta),
  warn: (msg, meta) => write('warn', msg, meta),
  error: (msg, meta) => write('error', msg, meta),
  debug: (msg, meta) => {
    if (process.env.NODE_ENV !== 'production') {
      write('debug', msg, meta);
    }
  },
  redact,
};
