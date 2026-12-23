import { of } from 'rxjs';
import { NamcoReferralOutComponent } from './namco-referral-out.component';
import { matchAiFacility, matchAiOption } from './namco-referral-out.constants';

describe('NamcoReferralOutComponent AI referral', () => {
  const ai = [{ speciality: 'Cardiology', facility: 'PHC A', priority: '', reason: 'r' }];
  const build = (saved: any) => {
    const service: any = {
      getReferralSpecialities: () => ['Namco Cardiology', 'Cardiology', 'Dermatology', 'General Physician'],
      loadReferralConsent: jasmine.createSpy().and.returnValue(of(saved)),
      saveReferralConsent: jasmine.createSpy().and.returnValue(of({ uuid: 'u1' })),
      saveReferral: jasmine.createSpy().and.returnValue(of({ uuid: 'r1' }))
    };
    const core: any = { showToast: jasmine.createSpy() };
    const c = new NamcoReferralOutComponent(service, core);
    c.patientUuid = 'p'; c.visitUuid = 'v'; c.visitNoteUuid = 'n';
    c.showAiReferral = true;
    c.ngOnInit();
    return { c, service, core };
  };
  const init = (c: NamcoReferralOutComponent) => c.ngOnChanges({ visitUuid: {} as any });
  const setAi = (c: NamcoReferralOutComponent, v: any) => { c.aiReferrals = v; c.ngOnChanges({ aiReferrals: {} as any }); };

  it('does not auto-select on load with AI referrals', () => {
    const { c, service } = build(null);
    c.aiReferrals = ai;
    init(c);
    setAi(c, ai);
    expect(c.decision).toBeNull();
    expect(service.saveReferralConsent).not.toHaveBeenCalled();
  });
  it('shows block with no decision, No referral, unlocked Namco, PHC', () => {
    const { c } = build(null);
    init(c);
    setAi(c, ai);
    expect(c.showAiReferralChips).toBeTrue();
    c.decision = 'No referral';
    expect(c.showAiReferralChips).toBeTrue();
    c.decision = 'NAMCO';
    expect(c.showAiReferralChips).toBeTrue();
    c.consent = 'Yes';
    expect(c.showAiReferralChips).toBeTrue();
    c.decision = 'PHC';
    c.consent = null;
    expect(c.showAiReferralChips).toBeTrue();
  });
  it('hides block when locked non-PHC, shared, referred, gate off or no suggestions', () => {
    const { c } = build(null);
    init(c);
    setAi(c, ai);
    c.decision = 'NAMCO';
    c.referrals = [{ speciality: 'x', facility: '', priority: '', reason: '' } as any];
    expect(c.showAiReferralChips).toBeFalse();
    c.referrals = [];
    c.prescriptionShared = true;
    expect(c.showAiReferralChips).toBeFalse();
    c.prescriptionShared = false;
    c.visitReferred = true;
    expect(c.showAiReferralChips).toBeFalse();
    c.visitReferred = false;
    c.showAiReferral = false;
    expect(c.showAiReferralChips).toBeFalse();
    c.showAiReferral = true;
    setAi(c, []);
    expect(c.showAiReferralChips).toBeFalse();
  });
  it('keeps block visible under PHC once a referral is added', () => {
    const { c } = build(null);
    init(c);
    setAi(c, ai);
    c.decision = 'PHC';
    c.referrals = [{ speciality: 'x', facility: '', priority: '', reason: '' } as any];
    expect(c.showAiReferralChips).toBeTrue();
  });
  it('hides block under PHC when shared or referred', () => {
    const { c } = build(null);
    init(c);
    setAi(c, ai);
    c.decision = 'PHC';
    c.prescriptionShared = true;
    expect(c.showAiReferralChips).toBeFalse();
    c.prescriptionShared = false;
    c.visitReferred = true;
    expect(c.showAiReferralChips).toBeFalse();
  });
  it('hides block for locked NAMCO', () => {
    const { c } = build(null);
    init(c);
    setAi(c, ai);
    c.decision = 'NAMCO';
    c.referrals = [{ speciality: 'x', facility: '', priority: '', reason: '' } as any];
    expect(c.showAiReferralChips).toBeFalse();
  });
  it('chip is added when referrals contain resolved speciality, case-insensitive', () => {
    const { c } = build(null);
    init(c);
    setAi(c, ai);
    c.decision = 'PHC';
    c.refreshOptions();
    c.referrals = [{ speciality: ' cardiology ', facility: '', priority: '', reason: '' } as any];
    expect(c.isAiReferralAdded(ai[0])).toBeTrue();
    expect(c.isAiReferralAdded({ speciality: 'Dermatology', facility: '', priority: '', reason: '' })).toBeFalse();
  });
  it('raw fallback speciality shows as added', () => {
    const { c } = build(null);
    init(c);
    c.decision = 'PHC';
    c.refreshOptions();
    c.referrals = [{ speciality: 'Dentist', facility: '', priority: '', reason: '' } as any];
    expect(c.isAiReferralAdded({ speciality: 'dentist', facility: '', priority: '', reason: '' })).toBeTrue();
  });
  it('click on added chip removes the row', () => {
    const { c, service } = build(null);
    service.deleteObs = jasmine.createSpy().and.returnValue(of({}));
    init(c);
    setAi(c, ai);
    c.decision = 'PHC';
    c.refreshOptions();
    c.referrals = [{ speciality: 'Cardiology', facility: '', priority: '', reason: '', uuid: 'r9' } as any];
    c.toggleAiReferral(ai[0]);
    expect(service.deleteObs).toHaveBeenCalledWith('r9');
    expect(c.referrals.length).toBe(0);
  });
  it('click on not-added chip under PHC with another referral saves', () => {
    const { c, service } = build(null);
    init(c);
    setAi(c, ai);
    c.decision = 'PHC';
    c.refreshOptions();
    c.referrals = [{ speciality: 'Dermatology', facility: '', priority: '', reason: '' } as any];
    c.toggleAiReferral(ai[0]);
    expect(service.saveReferral).toHaveBeenCalled();
    expect(c.referrals.length).toBe(2);
  });
  ['No referral', 'NAMCO'].forEach(d => {
    it('chip click from ' + d + ' switches to PHC and saves', () => {
      const { c, service } = build({ decision: d, consent: '', uuid: 'x' });
      init(c);
      setAi(c, ai);
      const emitted: any[] = [];
      c.decisionChange.subscribe(e => emitted.push(e));
      c.applyAiReferral({ speciality: 'Cardiology', facility: 'x', priority: '', reason: 'chest' });
      expect(c.decision).toBe('PHC');
      expect(emitted.length).toBe(1);
      expect(service.saveReferralConsent).toHaveBeenCalled();
      expect(service.saveReferral).toHaveBeenCalledWith('p', 'n', jasmine.objectContaining({ speciality: 'Cardiology' }));
    });
  });
  it('chip click from no decision switches to PHC and saves', () => {
    const { c, service } = build(null);
    init(c);
    setAi(c, ai);
    c.applyAiReferral({ speciality: 'Cardiology', facility: '', priority: '', reason: '' });
    expect(c.decision).toBe('PHC');
    expect(service.saveReferral).toHaveBeenCalled();
  });
  it('locked non-PHC chip click warns, does not switch or save', () => {
    const { c, service, core } = build({ decision: 'NAMCO', consent: 'Yes', uuid: 'x' });
    init(c);
    setAi(c, ai);
    c.referrals = [{ speciality: 'x', facility: '', priority: '', reason: '' } as any];
    c.applyAiReferral({ speciality: 'Cardiology', facility: '', priority: '', reason: '' });
    expect(c.decision).toBe('NAMCO');
    expect(core.showToast).toHaveBeenCalled();
    expect(service.saveReferral).not.toHaveBeenCalled();
  });
  it('adds referral on chip click with matched options', () => {
    const { c, service } = build(null);
    init(c);
    setAi(c, ai);
    c.applyAiReferral({ speciality: 'cardiology', facility: 'x', priority: '', reason: 'chest' });
    expect(service.saveReferral).toHaveBeenCalledWith('p', 'n', jasmine.objectContaining({ speciality: 'Cardiology', reason: 'chest' }));
    expect(c.referrals.length).toBe(1);
  });
  it('warns and does not save when speciality unmatched', () => {
    const { c, service, core } = build(null);
    spyOn(console, 'warn');
    init(c);
    setAi(c, ai);
    c.applyAiReferral({ speciality: 'Namco_ENT', facility: '', priority: '', reason: 'x' });
    expect(service.saveReferral).not.toHaveBeenCalled();
    expect(core.showToast).toHaveBeenCalled();
    expect(c.newReferral.reason).toBe('x');
    expect(c.newReferral.facility).toBeNull();
  });
  [null, '', 123].forEach(v => {
    it('no save and toast for referral_to ' + JSON.stringify(v), () => {
      const { c, service, core } = build(null);
      spyOn(console, 'warn');
      init(c);
      setAi(c, ai);
      c.applyAiReferral({ speciality: v as any, facility: 'SPECIALIST', priority: '', reason: 'x' });
      expect(service.saveReferral).not.toHaveBeenCalled();
      expect(core.showToast).toHaveBeenCalled();
    });
  });
  [
    ['Dentist', 'SPECIALIST', 'Dentist', 'Specialist'],
    ['General Physician / CHO', 'PHC_IN_PERSON', 'General Physician', 'PHC'],
    ['Cardiology', 'HIGHER_CENTRE', 'Cardiology', 'Higher Centre'],
    ['Dentist', 'SOME_NEW_CODE', 'Dentist', 'Some New Code'],
    ['Dentist', 'Clinic X', 'Dentist', 'Clinic X'],
    ['Dentist', 'TELEMEDICINE_OR_SELF_CARE', 'Dentist', 'Telemedicine / Self Care'],
    ['Dentist', '', 'Dentist', ''],
    ['Dentist', 'Namco Hospital', 'Dentist', '']
  ].forEach(([sp, fac, expSp, expFac]) => {
    it('saves ' + sp + ' / ' + fac + ' as ' + expSp + ' / ' + expFac, () => {
      const { c, service } = build(null);
      spyOn(console, 'warn');
      init(c);
      setAi(c, ai);
      c.applyAiReferral({ speciality: sp, facility: fac, priority: '', reason: 'rm' });
      expect(service.saveReferral).toHaveBeenCalledWith('p', 'n', jasmine.objectContaining({ speciality: expSp, facility: expFac, reason: 'rm' }));
    });
  });
  it('never matches a Namco speciality', () => {
    const { c, service } = build(null);
    spyOn(console, 'warn');
    init(c);
    setAi(c, ai);
    c.applyAiReferral({ speciality: 'Namco Cardiology', facility: '', priority: '', reason: '' });
    expect(service.saveReferral).toHaveBeenCalledWith('p', 'n', jasmine.objectContaining({ speciality: 'Cardiology' }));
  });
});

describe('AI referral option matching', () => {
  const sp = ['CHO', 'General Physician', 'Obstetrician & Gynecologist', 'General Surgeon', 'Eye Specialist', 'Orthopaedic'];
  const fac = ['NAMCO Hospital', 'HSC', 'PHC', 'CHC', 'SDH', 'DH', 'TH', 'GH', 'RH', 'Anganwadi Center', 'HWC', 'Government District Hospital'];
  const cases: [any, string | null][] = [
    ['General Physician / Emergency Service', 'General Physician'],
    ['General Physician / CHO', 'General Physician'],
    ['Eye Specialist / General Physician', 'Eye Specialist'],
    ['General Surgeon / General Physician', 'General Surgeon'],
    ['Dentist', null],
    ['Psychologist', null],
    ['Cardiology, General Surgeon', 'General Surgeon'],
    ['general physician', 'General Physician'],
    [null, null], [undefined, null], [123, null], ['', null]
  ];
  cases.forEach(([input, expected]) => {
    it('speciality ' + JSON.stringify(input) + ' -> ' + expected, () => {
      expect(matchAiOption(sp, input)).toBe(expected);
    });
  });
  const facCases: [any, string | null][] = [
    ['PHC_IN_PERSON', 'PHC'],
    ['HIGHER_CENTRE', null],
    ['SPECIALIST', null],
    ['TELEMEDICINE_OR_SELF_CARE', null],
    ['chc', 'CHC'],
    [null, null], [42, null], ['', null]
  ];
  facCases.forEach(([input, expected]) => {
    it('facility ' + JSON.stringify(input) + ' -> ' + expected, () => {
      expect(matchAiFacility(fac, input)).toBe(expected);
    });
  });
  it('PHC_IN_PERSON gives null when PHC is not an option', () => {
    expect(matchAiFacility(['CHC'], 'PHC_IN_PERSON')).toBeNull();
  });
});
