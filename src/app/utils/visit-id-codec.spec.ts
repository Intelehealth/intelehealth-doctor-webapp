import { environment } from 'src/environments/environment';
import { decodeVisitId, encodeVisitId, maskPhoneNumber } from './visit-id-codec';

describe('visit-id-codec', () => {
  const uuid = '66c24881-230a-4629-a177-d2e2e5dbbdfc';
  const env = environment as any;
  let savedKey: string;

  beforeEach(() => {
    savedKey = env.mobilabVisitIdKey;
    env.mobilabVisitIdKey = 'test-visit-id-key';
  });

  afterEach(() => {
    env.mobilabVisitIdKey = savedKey;
  });

  it('throws a clear error when MOBILAB_VISIT_ID_KEY is not configured', () => {
    env.mobilabVisitIdKey = '';
    expect(() => encodeVisitId(uuid)).toThrowError(/MOBILAB_VISIT_ID_KEY/);
    expect(() => decodeVisitId('A'.repeat(22))).toThrowError(/MOBILAB_VISIT_ID_KEY/);
  });

  it('gives a different id for a different key', () => {
    const a = encodeVisitId(uuid);
    env.mobilabVisitIdKey = 'another-key';
    expect(encodeVisitId(uuid)).not.toBe(a);
  });

  it('masks a visit uuid into "IH-" + a uuid-shaped id that is not the uuid', () => {
    const code = encodeVisitId(uuid);
    expect(code).toMatch(/^IH-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(code).not.toContain(uuid);
  });

  it('still decodes the older base64 booking ids, with or without "IH-"', () => {
    // How booking ids were made before the uuid layout: XOR-ed bytes as URL-safe base64
    const key = env.mobilabVisitIdKey;
    const bytes = uuid.replace(/-/g, '').match(/../g)!.map((h, i) => parseInt(h, 16) ^ key.charCodeAt(i % key.length));
    const old = btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(decodeVisitId(`IH-${old}`)).toBe(uuid);
    expect(decodeVisitId(`IH-${old}-2`)).toBe(uuid);
    expect(decodeVisitId(old)).toBe(uuid);
    expect(decodeVisitId(`${old}-2`)).toBe(uuid);
  });

  it('decodes back to the same visit uuid, with or without a "-<n>" suffix', () => {
    expect(decodeVisitId(encodeVisitId(uuid))).toBe(uuid);
    expect(decodeVisitId(`${encodeVisitId(uuid)}-2`)).toBe(uuid);
    expect(decodeVisitId(`${encodeVisitId(uuid)}-12`)).toBe(uuid);
  });

  it('round-trips many uuids', () => {
    for (let i = 0; i < 200; i++) {
      const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
      const u = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
      expect(decodeVisitId(encodeVisitId(u))).toBe(u);
      expect(decodeVisitId(`${encodeVisitId(u)}-3`)).toBe(u);
    }
  });

  it('rejects values that are not uuids / codes', () => {
    expect(() => encodeVisitId('not-a-uuid')).toThrow();
    expect(decodeVisitId('')).toBeNull();
    expect(decodeVisitId('abc')).toBeNull();
  });

  it('masks a phone number as "+91XXXXXXXX" + its last two digits', () => {
    expect(maskPhoneNumber('9876543282')).toBe('+91XXXXXXXX82');
    expect(maskPhoneNumber('+91 98765 43282')).toBe('+91XXXXXXXX82');
    expect(maskPhoneNumber('098765-43207')).toBe('+91XXXXXXXX07');
  });

  it('gives null when there is no usable phone number', () => {
    expect(maskPhoneNumber('')).toBeNull();
    expect(maskPhoneNumber(undefined as any)).toBeNull();
    expect(maskPhoneNumber('NA')).toBeNull();
    expect(maskPhoneNumber('5')).toBeNull();
  });
});
