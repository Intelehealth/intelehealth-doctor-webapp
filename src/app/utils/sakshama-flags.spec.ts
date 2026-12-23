import { isSakshamaStudyOn } from './sakshama-flags';

describe('isSakshamaStudyOn', () => {
  it('is off for missing, empty or malformed lists', () => {
    expect(isSakshamaStudyOn(undefined)).toBeFalse();
    expect(isSakshamaStudyOn(null)).toBeFalse();
    expect(isSakshamaStudyOn([])).toBeFalse();
    expect(isSakshamaStudyOn('sakshamaStudy')).toBeFalse();
    expect(isSakshamaStudyOn({ sakshamaStudy: true })).toBeFalse();
  });

  it('is on only when sakshamaStudy is listed exactly', () => {
    expect(isSakshamaStudyOn(['advice', 'sakshamaStudy'])).toBeTrue();
    expect(isSakshamaStudyOn(['advice', 'sakshamaDiagnosisOnly', 'standaloneRecording'])).toBeFalse();
    expect(isSakshamaStudyOn(['sakshamaStudyX'])).toBeFalse();
  });
});
