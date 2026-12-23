import { ComponentFixture, TestBed } from '@angular/core/testing';

import { of } from 'rxjs';
import { environment } from 'src/environments/environment';
import { DoctorNoteComponent } from './doctor-note.component';

describe('DoctorNoteComponent', () => {
  let component: DoctorNoteComponent;
  let fixture: ComponentFixture<DoctorNoteComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [DoctorNoteComponent]
    });
    fixture = TestBed.createComponent(DoctorNoteComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('DoctorNoteComponent AI section flags', () => {
  const build = (aiLlm: any) =>
    new DoctorNoteComponent({ isMCCUser: () => false } as any, null, null, null, { ai_llm: aiLlm } as any, null, null);

  const cases: [string, string][] = [
    ['showAiAdvice', 'ai_ttx_advice'],
    ['showAiTests', 'ai_ttx_investigation'],
    ['showAiReferral', 'ai_ttx_referral'],
    ['showAiFollowUp', 'ai_ttx_followup']
  ];

  cases.forEach(([getter, key]) => {
    it(`${getter} is OFF when key is missing`, () => {
      expect(build({})[getter]).toBe(false);
      expect(build(undefined)[getter]).toBe(false);
    });

    it(`${getter} is ON when ${key} is true`, () => {
      expect(build({ [key]: true })[getter]).toBe(true);
    });

    it(`${getter} is OFF when ${key} is false`, () => {
      expect(build({ [key]: false })[getter]).toBe(false);
    });
  });
});

describe('DoctorNoteComponent Sakshama flags', () => {
  let savedList: any;
  beforeEach(() => savedList = (environment as any).featureList);
  afterEach(() => (environment as any).featureList = savedList);

  const voiceOn = { ai_llm_voice_transcript_section: true, ai_llm_voice_transcript: { record_transcribe_webapp: true } };
  const build = (flags: string[], config: any = voiceOn, core: any = null, abdm: any = null) => {
    (environment as any).featureList = flags;
    return new DoctorNoteComponent({ isMCCUser: () => false, recordingActive$: of(false), startStandaloneRecording: jasmine.createSpy('s') } as any, core, null, null, config, abdm, null);
  };
  const ready = (c: DoctorNoteComponent) => {
    c.patientUuid = 'p1';
    c.visitNoteUuid = 'n1';
    c.isVisitNoteProvider = true;
    c.visit = { uuid: 'v1' } as any;
  };

  it('flags default off when the feature list has no sakshama entries', () => {
    const c = build(['advice']);
    expect(c.sakshamaDiagnosisOnly).toBeFalse();
    expect(c.showHealthWorkerCall).toBeTrue();
    expect(c.standaloneRecordingEnabled).toBeFalse();
    expect(c.prescriptionImageUploadEnabled).toBeFalse();
  });

  it('standalone recording is unavailable with the flag off even when everything else is ready', () => {
    const c = build([]);
    ready(c);
    expect(c.canStartStandaloneRecording).toBeFalse();
  });

  it('standalone recording is available when flag, provider, note, and transcription are on', () => {
    const c = build(['sakshamaStudy']);
    expect(c.showHealthWorkerCall).toBeFalse();
    ready(c);
    expect(c.canStartStandaloneRecording).toBeTrue();
  });

  it('standalone recording respects each guard', () => {
    const cases: [string, (c: DoctorNoteComponent) => void, any?][] = [
      ['not note provider', c => c.isVisitNoteProvider = false],
      ['visit completed', c => c.visitCompleted = true],
      ['visit referred', c => c.visitReferred = true],
      ['no visit note', c => c.visitNoteUuid = ''],
      ['no patient', c => c.patientUuid = ''],
      ['transcription off', () => {}, { ai_llm_voice_transcript_section: false }],
      ['missing config', () => {}, null],
      ['malformed flags', () => {}, { ai_llm_voice_transcript_section: true, ai_llm_voice_transcript: '{bad' }]
    ];
    cases.forEach(([name, mutate, cfg]) => {
      const c = build(['sakshamaStudy'], cfg === undefined ? voiceOn : cfg);
      ready(c);
      mutate(c);
      expect(c.canStartStandaloneRecording).withContext(name).toBeFalse();
    });
  });

  it('startStandaloneRecording only calls the service when allowed', () => {
    const on = build(['sakshamaStudy']);
    ready(on);
    on.startStandaloneRecording();
    expect((on as any).v2Service.startStandaloneRecording).toHaveBeenCalledWith(on.visit);
    const off = build([]);
    ready(off);
    off.startStandaloneRecording();
    expect((off as any).v2Service.startStandaloneRecording).not.toHaveBeenCalled();
  });

  const shareHarness = (flags: string[]) => {
    const core: any = { showToast: jasmine.createSpy('showToast'), openSharePrescriptionConfirmModal: jasmine.createSpy('confirm').and.returnValue(of(false)) };
    const abdm: any = { resolveAbhaDetails: () => {}, selectHiTypes: () => of([]) };
    const c = build(flags, voiceOn, core, abdm);
    ready(c);
    c.addedDiagnoses = [{ name: 'Fever' } as any];
    const validate = jasmine.createSpy('validateForShare').and.returnValue(false);
    (c as any).namcoReferral = { validateForShare: validate, confirmedNamcoReferral: { speciality: 'x' } };
    return { c, core, validate };
  };

  it('diagnosis only: share proceeds with a diagnosis only and ignores the NAMCO referral section', () => {
    const { c, core, validate } = shareHarness(['sakshamaStudy']);
    c.sharePrescription();
    expect(validate).not.toHaveBeenCalled();
    expect(core.openSharePrescriptionConfirmModal).toHaveBeenCalledWith({ namcoReferral: null, mobilabBooking: null });
  });

  it('flag off: the NAMCO validation still blocks the share', () => {
    const { c, core, validate } = shareHarness([]);
    c.sharePrescription();
    expect(validate).toHaveBeenCalled();
    expect(core.openSharePrescriptionConfirmModal).not.toHaveBeenCalled();
  });

  it('diagnosis only: share without a diagnosis is still refused', () => {
    const { c, core } = shareHarness(['sakshamaStudy']);
    c.addedDiagnoses = [];
    c.sharePrescription();
    expect(core.showToast).toHaveBeenCalled();
    expect(core.openSharePrescriptionConfirmModal).not.toHaveBeenCalled();
  });
});
