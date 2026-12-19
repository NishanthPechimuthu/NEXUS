/**
 * Dependency-free sliding-window in-memory rate limiter.
 * For horizontal multi-instance scaling on Render, back with Redis if needed.
 */
export function createRateLimiter({ windowMs = 60_000, max = 60, keyPrefix = 'global', message = 'Too many requests. Please try again later.' } = {}) {
  const buckets = new Map();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets.entries()) {
      if (entry.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, Math.max(windowMs, 30_000));
  cleanup.unref();

  return (req, res, next) => {
    const identifier = req.ip || req.socket?.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${identifier}`;
    const now = Date.now();

    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message,
          retryAfterSeconds: retryAfter,
        },
      });
    }

    return next();
  };
}

export const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60_000,
  max: 30,
  keyPrefix: 'auth',
  message: 'Too many authentication attempts. Try again in a few minutes.',
});

export const otpRateLimiter = createRateLimiter({
  windowMs: 10 * 60_000,
  max: 10,
  keyPrefix: 'otp',
  message: 'Too many OTP verification attempts. Please wait before retrying.',
});

export const pairingRateLimiter = createRateLimiter({
  windowMs: 10 * 60_000,
  max: 20,
  keyPrefix: 'pairing',
  message: 'Too many device pairing attempts. Please wait before retrying.',
});

export const apiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 240,
  keyPrefix: 'api',
});
