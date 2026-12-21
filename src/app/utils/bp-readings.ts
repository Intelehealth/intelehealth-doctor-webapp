/** Systolic / Diastolic BP concepts (Vitals encounter). */
export const BP_SYSTOLIC_CONCEPT = '5085AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
export const BP_DIASTOLIC_CONCEPT = '5086AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

export interface BpReading { label: string; value: string; }

/**
 * NCD: BP Reading 1..3 + Final Reading, the same as the Visit Summary V2 "Blood Pressure" block.
 * The SBP/DBP obs on the Vitals encounter carry the reading number in their comment ("1", "2",
 * "3"); the highest number is the final reading. Empty for a normal single-reading visit (no comment).
 * @param {any[]} vitalObs - Obs of the Vitals encounter
 * @return {BpReading[]}
 */
export function buildBpReadings(vitalObs: any[] = []): BpReading[] {
  const readings: { [n: number]: { sbp?: any; dbp?: any } } = {};
  (vitalObs || []).forEach(o => {
    const n = Number(o?.comment);
    if (!n) { return; }
    const value = typeof o.value === 'object' ? o.value?.display : o.value;
    if (o.concept?.uuid === BP_SYSTOLIC_CONCEPT) { readings[n] = { ...readings[n], sbp: value }; }
    if (o.concept?.uuid === BP_DIASTOLIC_CONCEPT) { readings[n] = { ...readings[n], dbp: value }; }
  });
  const numbers = Object.keys(readings).map(Number);
  if (!numbers.length) { return []; }
  const bp = (n: number) => readings[n] ? `${readings[n].sbp ?? '-'}/${readings[n].dbp ?? '-'} mmHg` : 'Not taken';
  return [
    ...[1, 2, 3].map(n => ({ label: `BP Reading ${n}`, value: bp(n) })),
    { label: 'Final Reading', value: bp(Math.max(...numbers)) }
  ];
}

/** Whether the vital is the single SBP / DBP field, which the BP readings replace. */
export function isBpVital(uuid: string): boolean {
  return uuid === BP_SYSTOLIC_CONCEPT || uuid === BP_DIASTOLIC_CONCEPT;
}
