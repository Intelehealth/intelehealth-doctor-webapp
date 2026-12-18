export interface FollowUpValueParts { date: string; time: string; reason: string; type: string; }

export function parseFollowUpValue(value: unknown): FollowUpValueParts {
  const out: FollowUpValueParts = { date: '', time: '', reason: '', type: '' };
  if (typeof value !== 'string' || !value.trim()) { return out; }
  const firstComma = value.indexOf(',');
  out.date = (firstComma === -1 ? value : value.slice(0, firstComma)).trim();
  const markers: { key: 'time' | 'reason' | 'type'; start: number; end: number }[] = [];
  const re = /,\s*(Time|Remark|Type):/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(value)) !== null) {
    const key = m[1] === 'Time' ? 'time' : m[1] === 'Remark' ? 'reason' : 'type';
    markers.push({ key, start: m.index, end: m.index + m[0].length });
  }
  const seen: { [k: string]: boolean } = {};
  markers.forEach((mk, i) => {
    if (seen[mk.key]) { return; }
    seen[mk.key] = true;
    const stop = i + 1 < markers.length ? markers[i + 1].start : value.length;
    out[mk.key] = value.slice(mk.end, stop).trim();
  });
  return out;
}
