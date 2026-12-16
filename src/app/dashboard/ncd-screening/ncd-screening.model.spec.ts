import { EncounterModel } from 'src/app/model/model';
import { ncdPhotoObsUuids, parseNcdScreening } from './ncd-screening.model';

/** NCD Screening encounter as recorded by the health worker app. */
function ncdEncounter(overrides: { [concept: string]: any } = {}, datetime = '2026-11-26T14:24:21.000+0530'): EncounterModel {
  const values: { [concept: string]: any } = {
    'NCD Consent': '26-11-2026 14:24:21 | 2853ae70-f050-4e20-8825-f4712fa46ea7 | en | active | NAS-mobile',
    'CBAC Questionnaire': '{"age":40,"tobacco":"Daily","alcohol":"Yes","waistCm":95.0,"waistBand":"90-100 cm","physicalActivity":"Less than 150 minutes","familyHistory":"Yes"}',
    'NCD Eligibility': '{"multimorbidity":"No","knownCase":"No (new case)","urgentSymptoms":[],"result":"Eligible"}',
    'CBAC Score': 9,
    'NCD Screening Outcome': '{"result":"Eligible for camp","conditions":["Hypertension"]}',
    ...overrides
  };
  const uuids: { [concept: string]: string } = {
    'NCD Consent': 'cff4c05f-6ec3-48b2-a6b7-e1b6137679f5',
    'CBAC Questionnaire': 'a710ee70-870f-49e0-8da1-27d4b7de5552',
    'NCD Eligibility': 'd4d9427f-2699-4c16-92c7-544822b6e014',
    'CBAC Score': '56e0692b-6c07-40d4-8c3e-44b426a5463b',
    'NCD Screening Outcome': 'b986dd07-699c-4672-a77e-92320f797d35'
  };
  return {
    uuid: 'bd46263f-b060-419a-9a06-0d6e3e8dd87c',
    display: 'NCD Screening 11/26/2026',
    encounterDatetime: datetime,
    encounterType: { display: 'NCD Screening' },
    obs: Object.keys(values)
      .filter(concept => values[concept] !== undefined)
      .map(concept => ({ uuid: concept, value: values[concept], concept: { uuid: uuids[concept], display: concept } }))
  };
}

describe('parseNcdScreening', () => {
  it('returns null when the visit has no NCD Screening encounter', () => {
    expect(parseNcdScreening([{ encounterType: { display: 'Vitals' }, obs: [] }])).toBeNull();
    expect(parseNcdScreening([])).toBeNull();
  });

  it('builds the summary from the NCD Screening encounter', () => {
    const ncd = parseNcdScreening([{ encounterType: { display: 'Vitals' }, obs: [] }, ncdEncounter()])!;

    expect(ncd.outcome).toBe('Eligible for camp');
    expect(ncd.conditionChecks).toEqual([
      { label: 'Diabetes Confirmation', status: 'not-eligible' },
      { label: 'Hypertension Confirmation', status: 'eligible' }
    ]);
    expect(ncd.cbacScore).toBe(9);
    expect(ncd.cbacMaxScore).toBe(11);
    expect(ncd.cbacHighRisk).toBeTrue();
    expect(ncd.screeningQuestions).toEqual([
      { prefix: '', label: 'Consent for NCD screening', value: 'Given' },
      { prefix: 'Q1.', label: 'Do you have any serious illness, multiple health conditions or are you bedridden?', value: 'No' },
      { prefix: 'Q2.', label: 'Do you already have diabetes or hypertension?', value: 'No (new case)' },
      { prefix: 'Q3.', label: 'Any Urgent symptoms?', value: 'None' }
    ]);
    expect(ncd.cbacQuestions.map(q => `${q.prefix} ${q.value}`)).toEqual([
      '1. 40 years', '2. Daily', '3. Yes', '4. 95 cm (90-100 cm)', '5. Less than 150 minutes', '6. Yes'
    ]);
  });

  it('shows the pregnancy question first when it is recorded, and lists urgent symptoms', () => {
    const ncd = parseNcdScreening([ncdEncounter({
      'NCD Eligibility': '{"pregnant":"No","multimorbidity":"No","knownCase":"No","urgentSymptoms":["Chest pain","Breathlessness"],"result":"Eligible"}'
    })])!;
    expect(ncd.screeningQuestions.slice(1).map(q => `${q.prefix} ${q.value}`)).toEqual([
      'Q1. No', 'Q2. No', 'Q3. No', 'Q4. Chest pain, Breathlessness'
    ]);
  });

  it('is low risk at or below the threshold, and marks unknown eligibility without an outcome', () => {
    const ncd = parseNcdScreening([ncdEncounter({ 'CBAC Score': 4, 'NCD Screening Outcome': undefined })])!;
    expect(ncd.cbacHighRisk).toBeFalse();
    expect(ncd.conditionChecks.every(c => c.status === 'unknown')).toBeTrue();
  });

  it('marks consent as not given for a non-active consent', () => {
    const ncd = parseNcdScreening([ncdEncounter({ 'NCD Consent': '26-11-2026 14:24:21 | abc | en | revoked | NAS-mobile' })])!;
    expect(ncd.screeningQuestions[0].value).toBe('Not given');
  });

  it('uses the latest NCD Screening encounter and survives malformed JSON', () => {
    const older = ncdEncounter({ 'CBAC Score': 2 }, '2026-11-20T10:00:00.000+0530');
    const latest = ncdEncounter({ 'CBAC Score': 7, 'CBAC Questionnaire': '{not json' }, '2026-11-26T10:00:00.000+0530');
    const ncd = parseNcdScreening([older, latest])!;
    expect(ncd.cbacScore).toBe(7);
    expect(ncd.cbacQuestions).toEqual([]);
  });

  describe('medicine photos', () => {
    const PHYSICAL_EXAM = '200b7a45-77bc-4986-b879-cc727f5f7d5b';
    const photo = (uuid: string, comment: string) => ({ uuid, comment, value: { display: 'raw file' }, concept: { uuid: PHYSICAL_EXAM, display: null } });

    it('lists the Physical Examination images of the NCD encounter, captioned from the comment', () => {
      const enc = ncdEncounter();
      enc.obs!.push(photo('p1', 'NCD medicine photo: Yes, Hypertension only') as any, photo('p2', '') as any);
      const ncd = parseNcdScreening([enc], 'https://host/openmrs/ws/rest/v1')!;
      expect(ncd.medicinePhotos).toEqual([
        { src: 'https://host/openmrs/ws/rest/v1/obs/p1/value', caption: 'Yes, Hypertension only' },
        { src: 'https://host/openmrs/ws/rest/v1/obs/p2/value', caption: '' }
      ]);
    });

    it('has no photos when none were taken', () => {
      expect(parseNcdScreening([ncdEncounter()])!.medicinePhotos).toEqual([]);
    });

    it('ncdPhotoObsUuids only picks photos from NCD Screening encounters', () => {
      const enc = ncdEncounter();
      enc.obs!.push(photo('p1', 'NCD medicine photo: Yes') as any);
      const eye = { encounterType: { display: 'Vitals' }, obs: [photo('eye1', 'Eye') as any] };
      expect(Array.from(ncdPhotoObsUuids([enc, eye]))).toEqual(['p1']);
    });
  });
});
