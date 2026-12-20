// Web Push with nothing but WebCrypto, so the same file runs in Supabase Edge
// Functions (Deno) and in the Node tests.
//   * Payload encryption: RFC 8291 (aes128gcm, RFC 8188), one record.
//   * Sender identity: VAPID, RFC 8292 (an ES256 JWT for the push service).
// Keys are base64url strings: the public key is the 65-byte uncompressed point
// (what the browser's applicationServerKey takes), the private key is the
// 32-byte "d" value. `npm run push:keys` makes a pair.

const enc = new TextEncoder();
const subtle = globalThis.crypto.subtle;

export const b64url = (bytes) => {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export const fromB64url = (str) => {
  const s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};

const hkdf = async (salt, ikm, info, length) => {
  const key = await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
};

// The biggest payload that fits one 4096-byte record (minus padding and tag).
export const MAX_PAYLOAD = 3993;

// Encrypts `plaintext` (bytes) for one browser subscription ({ p256dh, auth }).
// Returns the request body.
export const encryptPayload = async (plaintext, { p256dh, auth }) => {
  if (plaintext.length > MAX_PAYLOAD) throw new Error('Push payload too large');
  const uaPublic = fromB64url(p256dh);
  const authSecret = fromB64url(auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error('Bad device key');
  if (authSecret.length !== 16) throw new Error('Bad device secret');

  const local = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await subtle.exportKey('raw', local.publicKey));
  const uaKey = await subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));

  const ikm = await hkdf(authSecret, shared, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const key = await subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // 0x02 marks the last (and only) record.
  const sealed = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(plaintext, new Uint8Array([2]))));
  const header = new Uint8Array(21);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  return concat(header, asPublic, sealed);
};

// "vapid t=<jwt>, k=<public key>" for the Authorization header.
export const vapidAuthHeader = async (endpoint, { publicKey, privateKey, subject }) => {
  const pub = fromB64url(publicKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('VAPID public key must be the 65-byte uncompressed point');
  const jwk = { kty: 'EC', crv: 'P-256', d: privateKey, x: b64url(pub.subarray(1, 33)), y: b64url(pub.subarray(33, 65)), ext: true };
  const key = await subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const head = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64url(enc.encode(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: subject || 'mailto:hello@worldofideas.earth',
  })));
  const sig = new Uint8Array(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`)));
  return `vapid t=${head}.${body}.${b64url(sig)}, k=${publicKey}`;
};

// Sends one alert to one device. `message` is the JSON the service worker
// shows ({ title, body, link, tag }). Returns { ok, status, gone } where gone
// means the device unsubscribed (404/410) and should be forgotten.
export const sendPush = async (device, message, vapid, { ttl = 86400, urgency = 'normal', timeoutMs = 10000 } = {}) => {
  const body = await encryptPayload(enc.encode(JSON.stringify(message)), device);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(device.endpoint, {
      method: 'POST',
      headers: {
        Authorization: await vapidAuthHeader(device.endpoint, vapid),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(ttl),
        Urgency: urgency,
      },
      body,
      signal: ctrl.signal,
    });
    await res.body?.cancel?.();
    return { ok: res.status >= 200 && res.status < 300, status: res.status, gone: res.status === 404 || res.status === 410 };
  } catch (e) {
    return { ok: false, status: 0, gone: false, error: String(e?.message || e) };
  } finally {
    clearTimeout(timer);
  }
};

// A new VAPID key pair: { publicKey, privateKey } as base64url.
export const generateVapidKeys = async () => {
  const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await subtle.exportKey('jwk', pair.privateKey);
  const pub = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  return { publicKey: b64url(pub), privateKey: jwk.d };
};
