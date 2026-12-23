export const REFERRAL_DECISION_NAMCO = 'NAMCO';
export const REFERRAL_DECISION_PHC = 'PHC';
export const REFERRAL_DECISION_NONE = 'No referral';

export const REFERRAL_DECISIONS: { value: string; label: string }[] = [
  { value: REFERRAL_DECISION_NAMCO, label: 'Refer to Namco' },
  { value: REFERRAL_DECISION_PHC, label: 'Refer to PHC' },
  { value: REFERRAL_DECISION_NONE, label: 'No referral needed' }
];

export const REFERRAL_CONSENT_YES = 'Yes';
export const REFERRAL_CONSENT_NO = 'No';
export const REFERRAL_CONSENT_OPTIONS: string[] = [REFERRAL_CONSENT_YES, REFERRAL_CONSENT_NO];

const NAMCO_PREFIX = 'namco';
const NAMCO_FACILITY = 'namco hospital';

/** Whether the given speciality name is a NAMCO doctor/specialization. */
export function isNamcoSpeciality(speciality: string | undefined | null): boolean {
  return (speciality || '').trim().toLowerCase().startsWith(NAMCO_PREFIX);
}

/** Whether the given facility name is the NAMCO Hospital facility. */
export function isNamcoFacility(facility: string | undefined | null): boolean {
  return (facility || '').trim().toLowerCase() === NAMCO_FACILITY;
}

/** Whether a referral targets NAMCO — i.e. would become "the" NAMCO referral for this visit. */
export function isNamcoReferralTarget(speciality: string | undefined | null, facility: string | undefined | null): boolean {
  return isNamcoSpeciality(speciality) && isNamcoFacility(facility);
}

const CARE_LEVEL_FACILITY_CODES: Record<string, string | null> = {
  PHC_IN_PERSON: 'PHC',
  HIGHER_CENTRE: null,
  SPECIALIST: null,
  TELEMEDICINE_OR_SELF_CARE: null
};

function splitWords(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
}

function splitDestinations(value: string): string[] {
  return value.split(/\/|,|;|\sor\s/i).map(p => p.trim()).filter(Boolean);
}

export function matchAiOption(options: string[], value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) { return null; }
  const list = (Array.isArray(options) ? options : []).filter(o => typeof o === 'string' && !!o.trim());
  const parts = splitDestinations(value);
  for (const part of parts) {
    const exact = list.find(o => o.trim().toLowerCase() === part.toLowerCase());
    if (exact) { return exact; }
  }
  for (const part of parts) {
    if (part.length < 3) { continue; }
    const partWords = splitWords(part);
    const found = list.find(o => {
      if (o.trim().length < 3) { return false; }
      const optionWords = splitWords(o);
      if (!optionWords.length || !partWords.length) { return false; }
      return optionWords.every(w => partWords.includes(w)) || partWords.every(w => optionWords.includes(w));
    });
    if (found) { return found; }
  }
  return null;
}

export function matchAiFacility(options: string[], value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) { return null; }
  const code = value.trim().toUpperCase();
  if (Object.prototype.hasOwnProperty.call(CARE_LEVEL_FACILITY_CODES, code)) {
    const mapped = CARE_LEVEL_FACILITY_CODES[code];
    const list = Array.isArray(options) ? options : [];
    return mapped && list.includes(mapped) ? mapped : null;
  }
  return matchAiOption(options, value);
}

const FACILITY_CODE_LABELS: Record<string, string> = {
  PHC_IN_PERSON: 'PHC',
  HIGHER_CENTRE: 'Higher Centre',
  SPECIALIST: 'Specialist',
  TELEMEDICINE_OR_SELF_CARE: 'Telemedicine / Self Care'
};

export function readableAiFacility(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) { return null; }
  const text = value.trim();
  const known = FACILITY_CODE_LABELS[text.toUpperCase()];
  if (known) { return known; }
  if (/^[A-Z0-9]+(_[A-Z0-9]+)+$/.test(text)) {
    return text.toLowerCase().split('_').filter(Boolean).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }
  return text;
}
