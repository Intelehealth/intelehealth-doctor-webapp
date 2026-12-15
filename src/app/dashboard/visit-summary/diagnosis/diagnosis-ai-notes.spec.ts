import { of, throwError } from 'rxjs';
import { DiagnosisComponent } from './diagnosis.component';

const VALUE = 'AI generated summary:\nfever 3 days';

function make(value: any, results: any[] | null = null): any {
  const c: any = Object.create(DiagnosisComponent.prototype);
  c.patientInteractionNotesForm = { value: { value }, patchValue: (v: any) => { c.patientInteractionNotesForm.value = { ...c.patientInteractionNotesForm.value, ...v }; } };
  c.aillmddxComponent = { getAIDiagnosis: jasmine.createSpy('getAIDiagnosis'), getAIDiagnosisWithRetry: jasmine.createSpy('getAIDiagnosisWithRetry') };
  c.visit = { patient: { uuid: 'p' }, encounters: [{ uuid: 'e', display: 'Visit Note 1', encounterType: { display: 'Visit Note' } }] };
  c.diagnosisService = { getObs: jasmine.createSpy('getObs').and.returnValue(results === null ? throwError(() => new Error('x')) : of({ results })) };
  return c;
}

describe('DiagnosisComponent AI notes', () => {
  it('aiNotes strips the prefix and tolerates null/undefined/non-string', () => {
    expect(make(VALUE).aiNotes).toBe('fever 3 days');
    expect(make(null).aiNotes).toBe('');
    expect(make(undefined).aiNotes).toBe('');
    expect(make(7).aiNotes).toBe('');
    expect(make('plain').aiNotes).toBe('plain');
  });

  it('aiNotes is empty when the form is missing', () => {
    const c: any = Object.create(DiagnosisComponent.prototype);
    c.patientInteractionNotesForm = undefined;
    expect(c.aiNotes).toBe('');
  });

  it('saveDDxNotes sends the stripped note to getAIDiagnosis', () => {
    const c = make(VALUE);
    c.saveDDxNotes();
    expect(c.aillmddxComponent.getAIDiagnosis).toHaveBeenCalledWith('fever 3 days');
  });

  it('checkIfNotePresent error path sends the stripped note to getAIDiagnosisWithRetry', () => {
    const c = make(VALUE, null);
    c.checkIfNotePresent();
    expect(c.aillmddxComponent.getAIDiagnosisWithRetry).toHaveBeenCalledWith('fever 3 days');
  });

  it('checkIfNotePresent success path never forwards the prefix', () => {
    const c = make(null, [{ uuid: 'o', value: VALUE, encounter: { uuid: 'zzz' } }]);
    c.checkIfNotePresent();
    const arg = c.aillmddxComponent.getAIDiagnosisWithRetry.calls.mostRecent().args[0];
    expect(arg).not.toMatch(/ai generated summary/i);
  });
});
