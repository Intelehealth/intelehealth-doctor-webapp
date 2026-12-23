import { HttpClient } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { TranslateService } from '@ngx-translate/core';
import { VisitSummaryHelperService } from 'src/app/services/visit-summary-helper.service';
import { environment } from 'src/environments/environment';
import { VisitSummaryV2Service, CurrentVisitData } from './visit-summary-v2.service';

describe('VisitSummaryV2Service - visit note doctor', () => {
  const visitNote = (encounterProviders: any[]) => ({
    uuid: 'note-1',
    display: 'Visit Note 14/10/2026',
    encounterType: { display: 'Visit Note' },
    obs: [],
    encounterProviders
  });

  const buildService = (encounters: any[]) => {
    const visit = { uuid: 'visit-1', patient: { uuid: 'patient-1' }, encounters };
    const visitService: any = {
      fetchVisitDetails: jasmine.createSpy('fetchVisitDetails').and.returnValue(of(visit)),
      patientInfo: jasmine.createSpy('patientInfo').and.returnValue(of({ person: {}, identifiers: [] }))
    };
    const diagnosisService: any = { getObs: jasmine.createSpy('getObs').and.returnValue(of({ results: [] })) };
    const appointmentService: any = { getAppointment: jasmine.createSpy('getAppointment').and.returnValue(of(null)) };
    const appConfigService: any = { patient_vitals: [] };
    const helper = new VisitSummaryHelperService({} as HttpClient, visitService, {} as TranslateService);

    return new VisitSummaryV2Service(
      visitService, diagnosisService, appointmentService, {} as any, {} as any,
      helper, appConfigService, {} as any, {} as any, {} as any, {} as any, {} as any, {} as any
    );
  };

  const load = (encounters: any[]): CurrentVisitData => {
    let data: CurrentVisitData;
    buildService(encounters).loadCurrentVisit('visit-1').subscribe((d) => (data = d));
    return data;
  };

  it('exposes the name of the doctor on the visit note without a leading "Dr."', () => {
    const data = load([
      visitNote([{ display: 'Jane Doe: Doctor', provider: { uuid: 'doc-1', person: { display: 'Dr. Jane Doe' } } }])
    ]);

    expect(data.visitNoteExists).toBeTrue();
    expect(data.visitNoteProviderUuids).toEqual(['doc-1']);
    expect(data.visitNoteDoctorName).toBe('Jane Doe');
  });

  it('falls back to the encounter provider label when the person name is missing', () => {
    const data = load([visitNote([{ display: 'Jane Doe: Doctor', provider: { uuid: 'doc-1' } }])]);

    expect(data.visitNoteDoctorName).toBe('Jane Doe');
  });

  it('has no doctor name when the visit has no visit note', () => {
    const data = load([]);

    expect(data.visitNoteExists).toBeFalse();
    expect(data.visitNoteProviderUuids).toEqual([]);
    expect(data.visitNoteDoctorName).toBe('');
  });

  it('flags a visit as completed only when a Visit Complete encounter exists', () => {
    const completeEncounter = { uuid: 'enc-2', display: 'Visit Complete 14/10/2026', encounterType: { display: 'Visit Complete' }, obs: [], encounterProviders: [] };

    expect(load([visitNote([])]).visitCompleted).toBeFalse();
    expect(load([visitNote([]), completeEncounter]).visitCompleted).toBeTrue();
  });

  it('only reads the visit note provider, not other encounters', () => {
    const nurseEncounter = {
      uuid: 'enc-1',
      display: 'Vitals 14/10/2026',
      encounterType: { display: 'Vitals' },
      obs: [],
      encounterProviders: [{ display: 'Nurse Joy: Nurse', provider: { uuid: 'nurse-1', person: { display: 'Nurse Joy' } } }]
    };
    const data = load([nurseEncounter, visitNote([{ provider: { uuid: 'doc-1', person: { display: 'Jane Doe' } } }])]);

    expect(data.visitNoteDoctorName).toBe('Jane Doe');
  });
});

describe('VisitSummaryV2Service - Kaleyra call', () => {
  const visit: any = { uuid: 'visit-1', patient: { uuid: 'patient-1' }, location: { display: 'Clinic' } };
  let providerService: any;
  let toastr: any;
  let service: VisitSummaryV2Service;
  let started: any[];

  beforeEach(() => {
    localStorage.setItem('provider', JSON.stringify({ uuid: 'doc-1', attributes: [{ display: 'phoneNumber: 9999999999', value: '9999999999' }] }));
    localStorage.setItem('patientVisitProvider', JSON.stringify({ provider: { uuid: 'chw-1' } }));
    providerService = { kaleyraClick2Call: jasmine.createSpy('kaleyraClick2Call').and.returnValue(of({})) };
    toastr = jasmine.createSpyObj('ToastrService', ['success', 'error', 'info']);
    const helper: any = { userId: 'user-1' };
    service = new VisitSummaryV2Service(
      {} as any, {} as any, {} as any, {} as any, {} as any,
      helper, {} as any, {} as any, {} as any, providerService, {} as any, toastr, { logEvent: () => {} } as any
    );
    started = [];
    service.kaleyraCallStarted$.subscribe(call => started.push(call));
  });

  afterEach(() => {
    localStorage.removeItem('provider');
    localStorage.removeItem('patientVisitProvider');
  });

  it('announces the started call so the recorder can open', () => {
    service.startKaleyraCall(visit, '8888888888');

    expect(providerService.kaleyraClick2Call).toHaveBeenCalledWith('9999999999', '8888888888', 'doc-1:patient-1', '0', 'visit-1:chw-1');
    expect(started).toEqual([{ visitUuid: 'visit-1', patientUuid: 'patient-1', doctorUuid: 'doc-1', chwUuid: 'chw-1' }]);
  });

  it('does not announce a call that failed to start', () => {
    providerService.kaleyraClick2Call.and.returnValue(throwError(() => new Error('down')));

    service.startKaleyraCall(visit, '8888888888');

    expect(started).toEqual([]);
    expect(toastr.error).toHaveBeenCalled();
  });
});

describe('VisitSummaryV2Service - Sakshama mock call and standalone recording', () => {
  const visit: any = { uuid: 'visit-1', patient: { uuid: 'patient-1' }, location: { display: 'Clinic' } };
  let providerService: any;
  let toastr: any;
  let service: VisitSummaryV2Service;
  let started: any[];
  let standalone: any[];
  let savedList: any;

  beforeEach(() => {
    savedList = (environment as any).featureList;
    localStorage.setItem('provider', JSON.stringify({ uuid: 'doc-1', attributes: [] }));
    localStorage.setItem('patientVisitProvider', JSON.stringify({ provider: { uuid: 'chw-1' } }));
    providerService = { kaleyraClick2Call: jasmine.createSpy('kaleyraClick2Call').and.returnValue(of({})) };
    toastr = jasmine.createSpyObj('ToastrService', ['success', 'error', 'info']);
    service = new VisitSummaryV2Service(
      {} as any, {} as any, {} as any, {} as any, {} as any,
      { userId: 'user-1' } as any, {} as any, {} as any, {} as any, providerService, {} as any, toastr, { logEvent: () => {} } as any
    );
    started = [];
    standalone = [];
    service.kaleyraCallStarted$.subscribe(c => started.push(c));
    service.standaloneRecordingRequested$.subscribe(c => standalone.push(c));
  });

  afterEach(() => {
    (environment as any).featureList = savedList;
    localStorage.removeItem('provider');
    localStorage.removeItem('patientVisitProvider');
  });

  it('kaleyra call is unchanged: missing phone numbers block it even with other flags on', () => {
    (environment as any).featureList = ['sakshamaStudy'];
    service.startKaleyraCall(visit, '');
    expect(toastr.error).toHaveBeenCalled();
    expect(providerService.kaleyraClick2Call).not.toHaveBeenCalled();
    expect(started).toEqual([]);
    expect(standalone).toEqual([]);
  });

  it('standalone recording emits a context built from visit, doctor and chw', () => {
    service.startStandaloneRecording(visit);
    expect(standalone).toEqual([{ visitUuid: 'visit-1', patientUuid: 'patient-1', doctorUuid: 'doc-1', chwUuid: 'chw-1' }]);
  });

  it('standalone recording tolerates missing cache and malformed visit', () => {
    localStorage.removeItem('provider');
    localStorage.removeItem('patientVisitProvider');
    service.startStandaloneRecording({ uuid: 'visit-1' } as any);
    expect(standalone).toEqual([{ visitUuid: 'visit-1', patientUuid: '', doctorUuid: '', chwUuid: '' }]);
    service.startStandaloneRecording(null as any);
    service.startStandaloneRecording({} as any);
    expect(standalone.length).toBe(1);
    expect(toastr.error).toHaveBeenCalledTimes(2);
  });
});

describe('VisitSummaryV2Service AI note prefix', () => {
  function build(): any {
    const svc: any = Object.create(VisitSummaryV2Service.prototype);
    svc.aiddxService = {
      getDDxPayload: jasmine.createSpy('getDDxPayload').and.returnValue({}),
      getAIDiagnosis: jasmine.createSpy('getAIDiagnosis').and.returnValue(of({}))
    };
    return svc;
  }

  it('loadAiDiagnosis strips the prefix before building the payload', () => {
    const svc = build();
    svc.loadAiDiagnosis({}, { uuid: 'v' }, 'AI generated summary:\nfever', false, true).subscribe();
    expect(svc.aiddxService.getDDxPayload.calls.mostRecent().args[2]).toBe('fever');
  });

  it('loadAiDiagnosis does not force recompute for a bare prefix and handles non-strings', () => {
    const svc = build();
    svc.loadAiDiagnosis({}, { uuid: 'v' }, 'AI generated summary:', false, true).subscribe();
    expect(svc.aiddxService.getAIDiagnosis.calls.mostRecent().args[3]).toBe(false);
    svc.loadAiDiagnosis({}, { uuid: 'v' }, null as any, false, true).subscribe();
    expect(svc.aiddxService.getDDxPayload.calls.mostRecent().args[2]).toBe('');
  });
});

describe('VisitSummaryV2Service AI diagnosis groups', () => {
  const svc: any = Object.create(VisitSummaryV2Service.prototype);
  const flat = [
    { diagnosis: 'upper respiratory tract infection', likelihood: 'High', probability: 0.8587 },
    { diagnosis: 'viral fever', likelihood: 'Low-Moderate', probability: 0.1181 },
    { diagnosis: 'acute bronchitis', likelihood: 'Low', probability: 0.0058 }
  ];
  const groups = [
    { rank: 1, family: 'Upper respiratory infection', family_probability: 0.1851, less_likely: false,
      diagnoses: [
        { diagnosis: 'acute nasopharyngitis', probability_in_family: 0.2939 },
        { diagnosis: 'Upper Respiratory Tract Infection ', why_above_next: 'cough', probability_in_family: 0.7061 }
      ],
      why_family: ['cough', 'night sweats'],
      to_separate: [{ ask: 'absent: fever', rate: '49% vs 24%', favours: 'upper respiratory tract infection' }] },
    { rank: 2, family: 'Lower respiratory infection', family_probability: 0.1485, less_likely: false,
      diagnoses: [{ diagnosis: 'acute bronchitis', probability_in_family: 0.5 }] },
    { rank: 3, family: 'Fever', family_probability: 0.0083, less_likely: true,
      diagnoses: [{ diagnosis: 'viral fever', probability_in_family: 1 }] }
  ];

  function run(input: any, result: any[] = flat): any {
    return svc.buildAiDiagnosisResult({ result: { data: { result, differential_groups: input } } });
  }

  beforeEach(() => spyOn(console, 'warn'));

  it('orders families by family_probability and reuses the flat suggestion objects', () => {
    const out = run([groups[2], groups[1], groups[0]]);
    expect(out.groups.map((g: any) => g.family)).toEqual(['Upper respiratory infection', 'Lower respiratory infection', 'Fever']);
    const first = out.groups[0];
    expect(first.familyPercent).toBe(19);
    expect(first.members.map((m: any) => m.suggestion.name)).toEqual(['upper respiratory tract infection', 'acute nasopharyngitis']);
    expect(first.members.map((m: any) => m.inFamilyPercent)).toEqual([71, 29]);
    expect(first.members[0].whyAboveNext).toBe('cough');
    expect(first.members[0].suggestion).toBe(out.suggestions[0]);
    expect(out.groups[1].members[0].suggestion).toBe(out.suggestions[2]);
    expect(out.groups[2].members[0].suggestion).toBe(out.suggestions[1]);
    expect(first.whyFamily).toEqual(['cough', 'night sweats']);
    expect(out.groups[2].lessLikely).toBe(true);
    expect(first.lessLikely).toBe(false);
  });

  it('rounds and clamps familyPercent and inFamilyPercent', () => {
    const out = run([
      { family: 'A', family_probability: 0.1851, diagnoses: [{ diagnosis: 'a', probability_in_family: 0.705 }] },
      { family: 'B', family_probability: 1.7, diagnoses: [{ diagnosis: 'b', probability_in_family: 3 }] },
      { family: 'C', family_probability: -0.4, diagnoses: [{ diagnosis: 'c', probability_in_family: -1 }] }
    ]);
    const by = (f: string) => out.groups.find((g: any) => g.family === f);
    expect(by('A').familyPercent).toBe(19);
    expect(by('A').members[0].inFamilyPercent).toBe(71);
    expect(by('B').familyPercent).toBe(100);
    expect(by('B').members[0].inFamilyPercent).toBe(100);
    expect(by('C').familyPercent).toBe(0);
    expect(by('C').members[0].inFamilyPercent).toBe(0);
  });

  it('sets inFamilyPercent null on missing, NaN and junk values', () => {
    const out = run([{ family: 'A', family_probability: 0.5, diagnoses: [
      { diagnosis: 'm1' }, { diagnosis: 'm2', probability_in_family: NaN }, { diagnosis: 'm3', probability_in_family: 'abc' },
      { diagnosis: 'm4', probability_in_family: null }, { diagnosis: 'm5', probability_in_family: {} }, { diagnosis: 'm6', probability_in_family: Infinity },
      { diagnosis: 'm7', probability_in_family: '0.4' }
    ] }]);
    const m = out.groups[0].members;
    expect(m[0].suggestion.name).toBe('m7');
    expect(m[0].inFamilyPercent).toBe(40);
    expect(m.slice(1).every((x: any) => x.inFamilyPercent === null)).toBe(true);
    expect(console.warn).toHaveBeenCalled();
  });

  it('defaults familyPercent to 0 when family_probability is missing or junk', () => {
    const out = run([{ family: 'A', diagnoses: [{ diagnosis: 'x' }] }, { family: 'B', family_probability: 'zzz', diagnoses: [{ diagnosis: 'y' }] }]);
    expect(out.groups.map((g: any) => g.familyPercent)).toEqual([0, 0]);
  });

  it('breaks family ties by API rank then original position', () => {
    const out = run([
      { rank: 4, family: 'Fever', family_probability: 0.11, diagnoses: [{ diagnosis: 'f' }] },
      { rank: 3, family: 'Anaemia', family_probability: 0.11, diagnoses: [{ diagnosis: 'a' }] },
      { family: 'NoRank1', family_probability: 0.11, diagnoses: [{ diagnosis: 'n1' }] },
      { family: 'NoRank2', family_probability: 0.11, diagnoses: [{ diagnosis: 'n2' }] }
    ]);
    expect(out.groups.map((g: any) => g.family)).toEqual(['Anaemia', 'Fever', 'NoRank1', 'NoRank2']);
  });

  it('orders members by in-family percent and breaks ties by flat confidence', () => {
    const out = run([{ family: 'A', family_probability: 0.5, diagnoses: [
      { diagnosis: 'not flat', probability_in_family: 0.9 },
      { diagnosis: 'acute bronchitis', probability_in_family: 0.05 },
      { diagnosis: 'viral fever', probability_in_family: 0.05 }
    ] }]);
    expect(out.groups[0].members.map((m: any) => m.suggestion.name)).toEqual(['not flat', 'viral fever', 'acute bronchitis']);
  });

  it('creates a neutral non-flat member', () => {
    const member = run(groups).groups[0].members[1].suggestion;
    expect(member.name).toBe('acute nasopharyngitis');
    expect(member.likelihood).toBe('Less');
    expect(member.confidence).toBeNull();
    expect(member.reasons).toEqual([]);
  });

  it('matches the real ttxai sample order', () => {
    const sample = [
      { rank: 1, family: 'Upper respiratory infection', family_probability: 0.1851, diagnoses: [{ diagnosis: 'u', probability_in_family: 0.7061 }] },
      { rank: 2, family: 'Lower respiratory infection', family_probability: 0.1485, diagnoses: [{ diagnosis: 'l', probability_in_family: 0.5283 }] },
      { rank: 3, family: 'Anaemia / nutrition', family_probability: 0.1117, diagnoses: [{ diagnosis: 'an', probability_in_family: 0.6 }] },
      { rank: 4, family: 'Fever / systemic infection', family_probability: 0.1083, diagnoses: [{ diagnosis: 'fe', probability_in_family: 1 }] },
      { rank: 5, family: 'Gastritis / acid', family_probability: 0.075, diagnoses: [{ diagnosis: 'g', probability_in_family: 1 }] }
    ];
    const out = run([sample[4], sample[3], sample[2], sample[1], sample[0]]);
    expect(out.groups.map((g: any) => g.familyPercent)).toEqual([19, 15, 11, 11, 8]);
    expect(out.groups.map((g: any) => g.family)).toEqual(sample.map(x => x.family));
  });

  it('uses why_above_next as the reason of a non-flat member', () => {
    const out = run([{ family: 'A', family_probability: 1, diagnoses: [{ diagnosis: 'x', why_above_next: 'because', probability_in_family: 1 }] }]);
    expect(out.groups[0].members[0].suggestion.reasons).toEqual(['because']);
    expect(out.groups[0].members[0].whyAboveNext).toBe('because');
  });

  it('passes the absent: ask through unchanged', () => {
    expect(run(groups).groups[0].toSeparate[0]).toEqual({ ask: 'absent: fever', favours: 'upper respiratory tract infection', rate: '49% vs 24%' });
  });

  it('keeps suggestions and raw unchanged', () => {
    const out = run(groups);
    expect(out.raw).toBe(flat);
    expect(out.suggestions.length).toBe(3);
  });

  [null, undefined, '', 5, {}, 'not json', '{bad'].forEach(input => {
    it(`returns no groups for ${JSON.stringify(input)}`, () => {
      expect(run(input).groups).toEqual([]);
    });
  });

  it('parses stringified JSON', () => {
    expect(run(JSON.stringify(groups)).groups.length).toBe(3);
  });

  it('drops null items, missing family and non-array diagnoses', () => {
    const out = run([null, 3, { family: '', diagnoses: [{ diagnosis: 'a' }] }, { family: 'B', diagnoses: 'x' }, groups[1]]);
    expect(out.groups.length).toBe(1);
    expect(out.groups[0].family).toBe('Lower respiratory infection');
    expect(console.warn).toHaveBeenCalled();
  });

  it('drops invalid members and groups left without members', () => {
    const out = run([
      { family: 'Empty', family_probability: 1, diagnoses: [null, {}, { diagnosis: 5 }, { diagnosis: '  ' }] },
      { family: 'Ok', family_probability: 0.5, diagnoses: [null, { diagnosis: 'viral fever', probability_in_family: 1 }] }
    ]);
    expect(out.groups.map((g: any) => g.family)).toEqual(['Ok']);
    expect(out.groups[0].members.length).toBe(1);
  });

  it('accepts numbers as strings and survives NaN', () => {
    const out = run([
      { family: 'Low', family_probability: '0.1', diagnoses: [{ diagnosis: 'p', probability_in_family: 'abc' }, { diagnosis: 'q', probability_in_family: '0.9' }] },
      { family: 'High', family_probability: '0.7', diagnoses: [{ diagnosis: 'r', probability_in_family: NaN }] },
      { family: 'Nan', family_probability: NaN, diagnoses: [{ diagnosis: 's', probability_in_family: 1 }] }
    ]);
    expect(out.groups.map((g: any) => g.family)).toEqual(['High', 'Low', 'Nan']);
    expect(out.groups[1].members.map((m: any) => m.suggestion.name)).toEqual(['q', 'p']);
  });

  it('defaults missing why_family and to_separate and bad less_likely', () => {
    const g = run([{ family: 'A', less_likely: 'yes', diagnoses: [{ diagnosis: 'x' }], why_family: 'x', to_separate: [null, { favours: 'f' }] }]).groups[0];
    expect(g.whyFamily).toEqual([]);
    expect(g.toSeparate).toEqual([]);
    expect(g.lessLikely).toBe(false);
    const h = run([{ family: 'A', diagnoses: [{ diagnosis: 'x' }] }]).groups[0];
    expect(h.whyFamily).toEqual([]);
    expect(h.toSeparate).toEqual([]);
  });

  it('tidies finding tokens', () => {
    const t = (x: any) => svc.tidyFinding(x);
    expect(t('age: adult')).toBeNull();
    expect(t(' Age: 5')).toBeNull();
    expect(t('Pregnancy: Not Pregnant')).toBeNull();
    expect(t('allergies: no known allergies')).toBeNull();
    expect(t('')).toBeNull();
    expect(t('   ')).toBeNull();
    expect(t(null)).toBeNull();
    expect(t(5)).toBeNull();
    expect(t({})).toBeNull();
    expect(t('vital:bp: normal')).toBe('BP normal');
    expect(t('vital:spo2: 98%')).toBe('SPO2 98%');
    expect(t('vital:temperature: high')).toBe('Temperature high');
    expect(t('tuberculosis: mother')).toBe('tuberculosis (mother)');
    expect(t('cough')).toBe('cough');
    expect(t('denies chest pain')).toBe('denies chest pain');
    expect(t('night sweats')).toBe('night sweats');
  });

  it('tidies and dedupes whyFamily and whyAboveNext from the real sample tokens', () => {
    const out = run([
      { family: 'A', family_probability: 0.5,
        why_family: ['cough', 'tuberculosis: mother', 'Cough', 'night sweats', 'denies chest pain', 'vital:bp: normal', 'age: adult', 'pregnancy: not pregnant', 'allergies: no known allergies', null, 7, {}],
        diagnoses: [{ diagnosis: 'x', why_above_next: 'cough; tuberculosis: mother' }, { diagnosis: 'y', why_above_next: 'age: adult; pregnancy: not pregnant' }, { diagnosis: 'z', why_above_next: 5 }] },
      { family: 'B', family_probability: 0.2, why_family: ['age: adult'], diagnoses: [{ diagnosis: 'w' }] }
    ]).groups;
    expect(out[0].whyFamily).toEqual(['cough', 'tuberculosis (mother)', 'night sweats', 'denies chest pain', 'BP normal']);
    const why = out[0].members.map((m: any) => m.whyAboveNext).sort();
    expect(why).toEqual(['', '', 'cough, tuberculosis (mother)']);
    expect(out[1].whyFamily).toEqual([]);
  });
});
