/**
 * Reversible masking of a visit uuid, used as the Mobilab booking id so Mobilab never sees our
 * real visit id. The 16 uuid bytes are XOR-ed with a fixed key and written as URL-safe base64
 * (22 chars), prefixed with "IH-". decodeVisitId() turns it back into the visit uuid.
 *
 * The key comes from MOBILAB_VISIT_ID_KEY in .env (environment.mobilabVisitIdKey). It keeps the key
 * out of git and lets each server use its own, but it still ships in the webapp bundle: this is
 * masking, not encryption. Keep the key unchanged once bookings exist, or their ids can't be decoded.
 */
import { environment } from 'src/environments/environment';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The masking key; throws when it isn't configured (an empty key would leave the uuid unmasked). */
function visitIdKey(): string {
  const key = `${(environment as any).mobilabVisitIdKey || ''}`.trim();
  if (!key || key === 'undefined') {
    throw new Error('Mobilab visit id key is not configured (MOBILAB_VISIT_ID_KEY).');
  }
  return key;
}

function xorWithKey(bytes: number[]): number[] {
  const key = visitIdKey();
  return bytes.map((b, i) => b ^ key.charCodeAt(i % key.length));
}

/** Prefix that marks a booking id as ours: "IH-<masked id>". */
export const VISIT_ID_PREFIX = 'IH-';

/**
 * Visit uuid → masked id, e.g. "66c24881-230a-4629-a177-d2e2e5dbbdfc" → "IH-" + 22 URL-safe characters.
 * @param {string} uuid - Visit uuid
 * @return {string} - Masked id; throws when the value isn't a uuid
 */
export function encodeVisitId(uuid: string): string {
  const value = `${uuid ?? ''}`.trim();
  if (!UUID_RE.test(value)) { throw new Error(`Not a visit uuid: ${uuid}`); }
  const bytes = value.replace(/-/g, '').match(/../g)!.map(h => parseInt(h, 16));
  return VISIT_ID_PREFIX + btoa(String.fromCharCode(...xorWithKey(bytes)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Masked id → visit uuid. Accepts a booking id with a "-<n>" suffix (2nd, 3rd booking of a visit),
 * and ids with or without the "IH-" prefix (bookings made before the prefix was added have none).
 * @param {string} code - Masked id or booking id
 * @return {string | null} - Visit uuid, or null when the value can't be decoded
 */
export function decodeVisitId(code: string): string | null {
  const raw = `${code ?? ''}`.trim();
  visitIdKey(); // a missing key is a setup error, not an undecodable id
  // An old unprefixed id can itself start with "IH-", so fall back to the whole value
  if (raw.startsWith(VISIT_ID_PREFIX)) {
    return decodeMaskedId(raw.slice(VISIT_ID_PREFIX.length)) ?? decodeMaskedId(raw);
  }
  return decodeMaskedId(raw);
}

/** Decodes "<22-char masked id>" or "<22-char masked id>-<n>" (no prefix). */
function decodeMaskedId(raw: string): string | null {
  // The masked id is always 22 chars, so anything longer is "<id>-<n>" (the id may itself contain "-")
  const value = raw.length > 22 ? raw.replace(/-\d+$/, '') : raw;
  if (value.length !== 22) { return null; }
  try {
    const bin = atob(value.replace(/-/g, '+').replace(/_/g, '/') + '==');
    if (bin.length !== 16) { return null; }
    const hex = xorWithKey(Array.from(bin, c => c.charCodeAt(0)))
      .map(b => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  } catch {
    return null;
  }
}

/**
 * Masked phone number sent to Mobilab instead of the real one: "+91", eight "X", then the last two
 * digits of the patient's number ("9876543282" -> "+91XXXXXXXX82"). Spaces, dashes and a +91 / 0
 * prefix in the stored number don't matter: only its last two digits are used.
 * @param {string} phone - The patient's phone number (Telephone Number attribute)
 * @return {string | null} - Masked number, or null when the number has fewer than two digits
 */
export function maskPhoneNumber(phone: string): string | null {
  const digits = `${phone ?? ''}`.replace(/\D/g, '');
  return digits.length >= 2 ? `9100000000${digits.slice(-2)}` : null;
}
