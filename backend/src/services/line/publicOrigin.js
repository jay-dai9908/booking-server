/**
 * Resolve public HTTPS origin for LINE Messaging API image URLs & webhook URLs.
 * Priority:
 *  1) process.env.PUBLIC_SITE_URL (must be https://)
 *  2) process.env.FRONTEND_URL (must be https://)
 *  3) req headers x-forwarded-proto === 'https' + x-forwarded-host/host
 * Returns origin string (without trailing slash) or null if no HTTPS origin is available.
 */
export function resolveLinePublicHttpsOrigin(req = null) {
  const candidates = [process.env.PUBLIC_SITE_URL, process.env.FRONTEND_URL];
  for (const raw of candidates) {
    const trimmed = String(raw || '').trim();
    if (!trimmed || !trimmed.toLowerCase().startsWith('https://')) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' && parsed.origin) {
        return parsed.origin.replace(/\/+$/, '');
      }
    } catch {
      // Ignore malformed env URL
    }
  }

  if (req && typeof req.get === 'function') {
    const forwardedProto = String(req.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
    const proto = forwardedProto || (req.secure ? 'https' : String(req.protocol || '').toLowerCase());
    if (proto === 'https') {
      const rawHost = String(req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
      if (rawHost && /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost)) {
        return `https://${rawHost}`;
      }
    }
  }

  return null;
}
