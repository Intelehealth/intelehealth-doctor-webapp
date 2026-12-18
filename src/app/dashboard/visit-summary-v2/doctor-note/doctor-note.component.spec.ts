import { of, throwError } from 'rxjs';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { DoctorNoteComponent } from './doctor-note.component';
import { followUpDateToString } from '../follow-up-date';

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

describe('DoctorNoteComponent follow-up blocked rule', () => {
  const build = () => new DoctorNoteComponent({ isMCCUser: () => false } as any, null, null, null, {} as any, null, null);
  const cases: [boolean, string | null, string | null, boolean][] = [
    [true, 'NAMCO', 'Yes', true],
    [true, 'NAMCO', 'No', false],
    [true, 'NAMCO', null, false],
    [true, 'PHC', null, false],
    [true, 'PHC', 'Yes', false],
    [true, 'No referral', null, false],
    [true, null, null, false],
    [false, 'NAMCO', 'Yes', false]
  ];
  cases.forEach(([enabled, decision, consent, expected]) => {
    it(`enabled=${enabled} decision=${decision} consent=${consent} -> ${expected}`, () => {
      const c: any = build();
      c.namcoReferralEnabled = enabled;
      c.onNamcoDecisionChange({ decision, consent });
      expect(c.isFollowUpBlocked).toBe(expected);
    });
  });

  it('tolerates malformed state', () => {
    const c: any = build();
    c.namcoReferralEnabled = true;
    c.onNamcoDecisionChange(null);
    expect(c.isFollowUpBlocked).toBe(false);
    c.onNamcoDecisionChange({ decision: 5, consent: {} });
    expect(c.isFollowUpBlocked).toBe(false);
  });
});

describe('DoctorNoteComponent applyAiFollowUp', () => {
  const build = (saved: { uuid: string; yes: boolean } | null, deleteResult: any = of({})) => {
    const v2: any = { isMCCUser: () => false, deleteObs: jasmine.createSpy('deleteObs').and.returnValue(deleteResult), getFollowUpTimeSlots: jasmine.createSpy('slots').and.returnValue(['10:00']) };
    const core: any = { showToast: jasmine.createSpy('showToast') };
    const c: any = new DoctorNoteComponent(v2, core, null, null, {} as any, null, null);
    c.patientUuid = 'p';
    c.visitNoteUuid = 'n';
    if (saved) { c.followUpUuid = saved.uuid; c.savedFollowUpYes = saved.yes; c.wantFollowUp = saved.yes; }
    return { c, v2, core };
  };
  const ymd = (d: number) => {
    const t = new Date();
    t.setDate(t.getDate() + d);
    return followUpDateToString(t);
  };

  it('saved No: deletes obs then opens prefilled Yes form', () => {
    const { c, v2 } = build({ uuid: 'u1', yes: false });
    c.applyAiFollowUp({ required: true, duration: '5 days', reason: ' Review BP ' });
    expect(v2.deleteObs).toHaveBeenCalledWith('u1');
    expect(c.followUpUuid).toBe('');
    expect(c.wantFollowUp).toBe(true);
    expect(c.followUpReason).toBe('Review BP');
    expect(c.followUpDate).toBe(ymd(5));
    expect(v2.getFollowUpTimeSlots).toHaveBeenCalledWith(ymd(5));
    expect(c.followUpTimeSlots).toEqual(['10:00']);
  });

  it('saved No: delete error leaves state unchanged', () => {
    const { c } = build({ uuid: 'u1', yes: false }, throwError(() => new Error('x')));
    c.followUpReason = 'old';
    c.applyAiFollowUp({ required: true, duration: '5 days', reason: 'new' });
    expect(c.followUpUuid).toBe('u1');
    expect(c.followUpReason).toBe('old');
    expect(c.wantFollowUp).toBe(false);
  });

  it('saved Yes: no field change, warning toast', () => {
    const { c, v2, core } = build({ uuid: 'u1', yes: true });
    c.followUpReason = 'old';
    c.followUpDate = '2030-01-01';
    c.applyAiFollowUp({ required: true, duration: '5 days', reason: 'new' });
    expect(c.followUpReason).toBe('old');
    expect(c.followUpDate).toBe('2030-01-01');
    expect(v2.deleteObs).not.toHaveBeenCalled();
    expect(core.showToast).toHaveBeenCalledWith('warning', 'Remove the saved follow-up to use this suggestion.', jasmine.any(String), jasmine.any(String));
  });

  it('nothing saved: prefilled without delete', () => {
    const { c, v2 } = build(null);
    c.applyAiFollowUp({ required: true, duration: '2 weeks', reason: 'r' });
    expect(v2.deleteObs).not.toHaveBeenCalled();
    expect(c.wantFollowUp).toBe(true);
    expect(c.followUpDate).toBe(ymd(14));
  });

  it('does not override an existing date', () => {
    const { c } = build(null);
    c.followUpDate = ymd(3);
    c.applyAiFollowUp({ required: true, duration: '2 weeks', reason: 'r' });
    expect(c.followUpDate).toBe(ymd(3));
  });

  it('blocked, shared, no followUp or cannot write: nothing', () => {
    const a = build(null);
    a.c.namcoReferralEnabled = true; a.c.namcoDecision = 'NAMCO'; a.c.namcoConsent = 'Yes';
    a.c.applyAiFollowUp({ required: true, duration: '5 days', reason: 'r' });
    expect(a.c.wantFollowUp).toBeNull();
    const b = build(null);
    b.c.prescriptionShared = true;
    b.c.applyAiFollowUp({ required: true, duration: '5 days', reason: 'r' });
    expect(b.c.wantFollowUp).toBeNull();
    const d = build(null);
    d.c.applyAiFollowUp(null);
    d.c.visitNoteUuid = '';
    d.c.applyAiFollowUp({ required: true, duration: '5 days', reason: 'r' });
    expect(d.c.wantFollowUp).toBeNull();
  });

  it('parses durations', () => {
    const { c } = build(null);
    const days = (duration: any) => c.parseFollowUpDays({ required: true, duration, reason: '' });
    expect(days('5 days')).toBe(5);
    expect(days('2 weeks')).toBe(14);
    expect(days('1 month')).toBe(30);
    expect(days('as advised')).toBeNull();
    expect(days(undefined)).toBeNull();
  });

  it('as advised: no date set', () => {
    const { c } = build(null);
    c.applyAiFollowUp({ required: true, duration: 'as advised', reason: 'r' });
    expect(c.followUpDate).toBe('');
    expect(c.wantFollowUp).toBe(true);
  });

  it('isAiFollowUpAdded: matches saved Yes reason, case and space insensitive', () => {
    const { c } = build({ uuid: 'u1', yes: true });
    c.followUpReason = ' review bp ';
    c.canWrite = () => true;
    expect(c.isAiFollowUpAdded({ required: true, duration: '5 days', reason: 'Review BP' })).toBe(true);
    expect(c.isAiFollowUpAdded({ required: true, duration: '5 days', reason: 'Other' })).toBe(false);
    expect(c.isAiFollowUpAdded({ required: true, duration: '5 days', reason: '' })).toBe(false);
    expect(c.isAiFollowUpAdded({ required: true, duration: '5 days', reason: null as any })).toBe(false);
    expect(c.isAiFollowUpAdded(null)).toBe(false);
  });

  it('isAiFollowUpAdded: false for saved No or nothing saved', () => {
    const no = build({ uuid: 'u1', yes: false }).c;
    no.followUpReason = 'r';
    expect(no.isAiFollowUpAdded({ required: true, duration: '', reason: 'r' })).toBe(false);
    const none = build(null).c;
    none.followUpReason = 'r';
    expect(none.isAiFollowUpAdded({ required: true, duration: '', reason: 'r' })).toBe(false);
  });

  it('toggleAiFollowUp: added suggestion deletes the saved follow-up', () => {
    const { c, v2 } = build({ uuid: 'u1', yes: true });
    c.followUpReason = 'r';
    c.canWrite = () => true;
    c.toggleAiFollowUp({ required: true, duration: '5 days', reason: 'r' });
    expect(v2.deleteObs).toHaveBeenCalledWith('u1');
    expect(c.followUpUuid).toBe('');
    expect(c.wantFollowUp).toBeNull();
  });

  it('toggleAiFollowUp: no delete when prescription shared', () => {
    const { c, v2 } = build({ uuid: 'u1', yes: true });
    c.followUpReason = 'r';
    c.canWrite = () => true;
    c.prescriptionShared = true;
    c.toggleAiFollowUp({ required: true, duration: '5 days', reason: 'r' });
    expect(v2.deleteObs).not.toHaveBeenCalled();
  });

  it('toggleAiFollowUp: different saved Yes keeps the warning path', () => {
    const { c, v2, core } = build({ uuid: 'u1', yes: true });
    c.followUpReason = 'old';
    c.canWrite = () => true;
    c.toggleAiFollowUp({ required: true, duration: '5 days', reason: 'new' });
    expect(v2.deleteObs).not.toHaveBeenCalled();
    expect(core.showToast).toHaveBeenCalled();
  });
});
