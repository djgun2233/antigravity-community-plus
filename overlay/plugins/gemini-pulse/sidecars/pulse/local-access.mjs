import { timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';

const secretFile = new URL('./pulse-key.txt', import.meta.url);
const localOrigin = /^https?:\/\/(?:127\.0\.0\.1|localhost)(?::[1-9]\d{0,4})?$/;
const keyFormat = /^[0-9a-f]{64}$/;

function deny(res, status) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Restricted to the local Antigravity window');
  return null;
}

export function authorizeRequest(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const authority = '127.0.0.1:' + req.socket.localPort;
  if (req.headers.host !== authority || !req.url?.startsWith('/') || req.url.startsWith('//')) return deny(res, 403);

  const origin = req.headers.origin;
  if (origin && !localOrigin.test(origin)) return deny(res, 403);

  const url = new URL(req.url, 'http://' + authority);
  if (url.host !== authority) return deny(res, 403);
  const presented = url.searchParams.get('access') || '';
  let expected = '';
  try { expected = readFileSync(secretFile, 'utf8').trim(); } catch {}
  if (!keyFormat.test(presented) || !keyFormat.test(expected) ||
      !timingSafeEqual(Buffer.from(presented, 'hex'), Buffer.from(expected, 'hex'))) return deny(res, 403);

  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.headers['access-control-request-private-network'] === 'true') {
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return null;
  }
  if (!['GET', 'POST'].includes(req.method)) return deny(res, 405);
  if (req.method === 'POST' && !/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return deny(res, 415);
  return url;
}
