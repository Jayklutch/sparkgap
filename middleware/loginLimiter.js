// Simple in-memory limiter for failed login attempts, keyed by client IP.
//
// - Only FAILED attempts count, so staff logging in normally are never slowed.
// - After MAX_FAILURES failures inside WINDOW_MS, that IP is blocked from
//   trying again until the window (counted from its first failure) expires.
// - A successful login clears the counter for that IP.
//
// State lives in memory, so it resets when the app restarts. That's fine for
// a single small EC2 instance; it is not shared across multiple servers.
//
// Relies on `app.set('trust proxy', 1)` in server.js so req.ip is the real
// client address passed through by nginx, not 127.0.0.1.

const MAX_FAILURES = Number(process.env.LOGIN_MAX_FAILURES) || 10;
const WINDOW_MS = (Number(process.env.LOGIN_WINDOW_MINUTES) || 15) * 60 * 1000;

const attempts = new Map(); // ip -> { count, first }

function entryFor(ip, now) {
  const entry = attempts.get(ip);
  if (entry && now - entry.first >= WINDOW_MS) {
    attempts.delete(ip);
    return null;
  }
  return entry || null;
}

// Middleware: stop the request early if this IP is already over the limit.
function checkLoginLimit(req, res, next) {
  const now = Date.now();
  const entry = entryFor(req.ip, now);
  if (entry && entry.count >= MAX_FAILURES) {
    const minutes = Math.ceil((entry.first + WINDOW_MS - now) / 60000);
    res.set('Retry-After', String(Math.ceil((entry.first + WINDOW_MS - now) / 1000)));
    return res.status(429).render('login', {
      title: 'Log In',
      error: `Too many failed login attempts. Please try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
    });
  }
  next();
}

function recordFailure(ip) {
  const now = Date.now();
  const entry = entryFor(ip, now);
  if (entry) entry.count += 1;
  else attempts.set(ip, { count: 1, first: now });
}

function recordSuccess(ip) {
  attempts.delete(ip);
}

// Drop expired entries every few minutes so the map can't grow forever.
setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of attempts) {
    if (now - entry.first >= WINDOW_MS) attempts.delete(ip);
  }
}, 5 * 60 * 1000).unref();

module.exports = { checkLoginLimit, recordFailure, recordSuccess };
