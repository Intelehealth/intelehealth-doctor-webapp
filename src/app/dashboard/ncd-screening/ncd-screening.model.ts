import { EncounterModel, ObsModel } from 'src/app/model/model';
import { conceptIds, visitTypes } from 'src/config/constant';
import { environment } from 'src/environments/environment';

/** CBAC (Community Based Assessment Checklist) maximum score. */
export const CBAC_MAX_SCORE = 11;
/** A CBAC score above this is high risk. */
export const CBAC_HIGH_RISK_THRESHOLD = 4;

export type NcdEligibilityStatus = 'eligible' | 'not-eligible' | 'unknown';

export interface NcdQuestionRow {
  /** Numbering shown before the question, e.g. "Q1." or "1." — kept apart so the label can be translated. */
  prefix: string;
  label: string;
  value: string;
}

export interface NcdConditionCheck {
  label: string;
  status: NcdEligibilityStatus;
}

/** A medicine photo taken during NCD screening (Physical Examination image obs in the NCD Screening encounter). */
export interface NcdPhoto {
  src: string;
  caption: string;
}

export interface NcdScreening {
  /** Diabetes / Hypertension confirmation, from the NCD Screening Outcome conditions. */
  conditionChecks: NcdConditionCheck[];
  outcome: string;
  cbacScore: number | null;
  cbacMaxScore: number;
  cbacHighRisk: boolean;
  screeningQuestions: NcdQuestionRow[];
  cbacQuestions: NcdQuestionRow[];
  medicinePhotos: NcdPhoto[];
}

/** Eligibility JSON keys, in display order, with the question shown to the doctor. */
const ELIGIBILITY_QUESTIONS: { keys: string[]; label: string }[] = [
  { keys: ['pregnant', 'pregnancy', 'isPregnant'], label: 'Are you currently pregnant?' },
  { keys: ['multimorbidity'], label: 'Do you have any serious illness, multiple health conditions or are you bedridden?' },
  { keys: ['knownCase'], label: 'Do you already have diabetes or hypertension?' },
  { keys: ['urgentSymptoms'], label: 'Any Urgent symptoms?' }
];

const CONDITIONS: { label: string; match: RegExp }[] = [
  { label: 'Diabetes Confirmation', match: /diabet|\bdm\b/i },
  { label: 'Hypertension Confirmation', match: /hypertens|\bhtn\b/i }
];

/** The encounter is an NCD Screening encounter. */
export function isNcdScreeningEncounter(encounter: EncounterModel | undefined): boolean {
  return encounter?.encounterType?.display === visitTypes.NCD_SCREENING;
}

/**
 * Uuids of the NCD medicine photos in a visit: Physical Examination image obs saved in an NCD
 * Screening encounter. Used to keep them out of the Physical Examination images.
 */
export function ncdPhotoObsUuids(encounters: EncounterModel[] = []): Set<string> {
  const uuids = new Set<string>();
  (encounters || []).filter(isNcdScreeningEncounter).forEach(e => (e.obs || [])
    .filter(o => o?.concept?.uuid === conceptIds.conceptPhysicalExamination && !!o.uuid)
    .forEach(o => uuids.add(o.uuid)));
  return uuids;
}

/**
 * Build the NCD Screening summary from a visit's encounters — the latest "NCD Screening"
 * encounter recorded by the health worker app.
 * @param {EncounterModel[]} encounters - Visit encounters
 * @param {string} baseURL - OpenMRS REST base URL, for the medicine photo links
 * @return {NcdScreening | null} - null when the visit has no NCD Screening encounter
 */
export function parseNcdScreening(encounters: EncounterModel[] = [], baseURL: string = environment.baseURL): NcdScreening | null {
  const encounter = (encounters || [])
    .filter(isNcdScreeningEncounter)
    .sort((a, b) => toTime(b.encounterDatetime) - toTime(a.encounterDatetime))[0];
  if (!encounter) { return null; }

  const obs = encounter.obs || [];
  const consentObs = findObs(obs, conceptIds.conceptNcdConsent, 'NCD Consent');
  const eligibility = parseJson(findObs(obs, conceptIds.conceptNcdEligibility, 'NCD Eligibility')?.value);
  const cbac = parseJson(findObs(obs, conceptIds.conceptCbacQuestionnaire, 'CBAC Questionnaire')?.value);
  const outcomeObs = findObs(obs, conceptIds.conceptNcdScreeningOutcome, 'NCD Screening Outcome');
  const outcome = parseJson(outcomeObs?.value);
  const cbacScore = toNumber(findObs(obs, conceptIds.conceptCbacScore, 'CBAC Score')?.value);

  return {
    conditionChecks: buildConditionChecks(outcomeObs ? outcome : null),
    outcome: text(outcome?.result),
    cbacScore,
    cbacMaxScore: CBAC_MAX_SCORE,
    cbacHighRisk: cbacScore !== null && cbacScore > CBAC_HIGH_RISK_THRESHOLD,
    screeningQuestions: buildScreeningQuestions(consentObs, eligibility),
    cbacQuestions: buildCbacQuestions(cbac),
    medicinePhotos: buildMedicinePhotos(obs, baseURL)
  };
}

/**
 * The visit's NCD screening found the patient eligible for Diabetes or Hypertension. The Mobilab
 * Test section is only for these patients; everyone else gets the Investigations section.
 * @param {EncounterModel[]} encounters - Visit encounters
 * @return {boolean} - false when there is no NCD screening, no outcome, or neither condition
 */
export function isNcdEligible(encounters: EncounterModel[] = []): boolean {
  return (parseNcdScreening(encounters)?.conditionChecks || []).some(c => c.status === 'eligible');
}

/** Physical Examination image obs of the NCD encounter; the caption is the comment after its "…:" label. */
function buildMedicinePhotos(obs: ObsModel[], baseURL: string): NcdPhoto[] {
  return obs
    .filter(o => o?.concept?.uuid === conceptIds.conceptPhysicalExamination && !!o.uuid)
    .map(o => {
      const comment = text(o.comment);
      const i = comment.indexOf(':');
      return { src: `${baseURL}/obs/${o.uuid}/value`, caption: (i >= 0 ? comment.slice(i + 1) : comment).trim() };
    });
}

function buildConditionChecks(outcome: any): NcdConditionCheck[] {
  const conditions: string[] = Array.isArray(outcome?.conditions) ? outcome.conditions.map(text) : [];
  return CONDITIONS.map(c => ({
    label: c.label,
    status: !outcome ? 'unknown' : (conditions.some(name => c.match.test(name)) ? 'eligible' : 'not-eligible')
  }));
}

function buildScreeningQuestions(consentObs: ObsModel | undefined, eligibility: any): NcdQuestionRow[] {
  const rows: NcdQuestionRow[] = [];
  if (consentObs) {
    rows.push({ prefix: '', label: 'Consent for NCD screening', value: consentGiven(consentObs.value) ? 'Given' : 'Not given' });
  }
  if (!eligibility) { return rows; }
  let n = 0;
  ELIGIBILITY_QUESTIONS.forEach(q => {
    const key = q.keys.find(k => eligibility[k] !== undefined && eligibility[k] !== null);
    if (!key) { return; }
    rows.push({ prefix: `Q${++n}.`, label: q.label, value: answer(eligibility[key]) });
  });
  return rows;
}

function buildCbacQuestions(cbac: any): NcdQuestionRow[] {
  if (!cbac) { return []; }
  const waist = cbac.waistBand
    ? (cbac.waistCm != null && cbac.waistCm !== '' ? `${formatNumber(cbac.waistCm)} cm (${cbac.waistBand})` : text(cbac.waistBand))
    : (cbac.waistCm != null && cbac.waistCm !== '' ? `${formatNumber(cbac.waistCm)} cm` : '');
  const rows: { label: string; value: string }[] = [
    { label: 'Age', value: cbac.age != null && cbac.age !== '' ? `${formatNumber(cbac.age)} years` : '' },
    { label: 'Do you smoke or consume smokeless products such as gutka or khaini?', value: text(cbac.tobacco) },
    { label: 'Do you consume alcohol?', value: text(cbac.alcohol) },
    { label: 'Waist measurement', value: waist },
    { label: 'Do you undertake any physical activities for minimum of 150 minutes in a week (minimum 30 minutes per day, five days a week)?', value: text(cbac.physicalActivity) },
    { label: 'Family history of diabetes, high BP, or heart disease in parents or siblings?', value: text(cbac.familyHistory) }
  ];
  return rows
    .filter(r => !!r.value)
    .map((r, i) => ({ prefix: `${i + 1}.`, label: r.label, value: r.value }));
}

/**
 * Consent obs value: "<date> | <provider uuid> | <lang> | <status> | <source>".
 * Given when the status is "active" (or, for an older/simpler value, anything other than a refusal).
 */
function consentGiven(value: any): boolean {
  const raw = text(value);
  if (!raw) { return false; }
  const parts = raw.split('|').map(p => p.trim().toLowerCase());
  if (parts.length >= 4) { return parts[3] === 'active'; }
  return !/^(no|not given|declined|refused|false)$/i.test(raw.trim());
}

function answer(value: any): string {
  if (Array.isArray(value)) {
    const items = value.map(text).filter(Boolean);
    return items.length ? items.join(', ') : 'None';
  }
  if (typeof value === 'boolean') { return value ? 'Yes' : 'No'; }
  return text(value) || 'None';
}

function findObs(obs: ObsModel[], conceptUuid: string, conceptName: string): ObsModel | undefined {
  return obs.find(o => o?.concept?.uuid === conceptUuid)
    || obs.find(o => o?.concept?.display === conceptName);
}

function parseJson(value: any): any {
  if (value && typeof value === 'object') { return value; }
  if (typeof value !== 'string' || !value.trim()) { return null; }
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function toNumber(value: any): number | null {
  if (value === null || value === undefined || value === '') { return null; }
  const num = Number(typeof value === 'object' ? value?.display : value);
  return isNaN(num) ? null : num;
}

/** 95.0 → "95", 95.5 → "95.5". */
function formatNumber(value: any): string {
  const num = Number(value);
  return isNaN(num) ? text(value) : `${num}`;
}

function text(value: any): string {
  if (value === null || value === undefined) { return ''; }
  if (typeof value === 'object') { return `${value.display ?? ''}`.trim(); }
  return `${value}`.trim();
}

function toTime(d: any): number {
  const t = new Date(d).getTime();
  return isNaN(t) ? 0 : t;
}
