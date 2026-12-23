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

describe('DoctorNoteComponent diagnosis removal', () => {
  let v2: any;
  let c: DoctorNoteComponent;
  let savedFeatures: any;

  beforeEach(() => {
    savedFeatures = environment.featureList;
    v2 = {
      isMCCUser: () => false,
      deleteObs: jasmine.createSpy('deleteObs').and.returnValue(of({})),
      removeManualDiagnoses: jasmine.createSpy('removeManualDiagnoses').and.returnValue(of(null)),
      removeDraftItem(list: any[], index: number, uuid?: string, cb?: () => void) {
        const item = list[index];
        if (!item) { return; }
        if (!uuid) { list.splice(index, 1); cb?.(); return; }
        this.deleteObs(uuid).subscribe(() => { list.splice(list.indexOf(item), 1); cb?.(); });
      }
    };
    c = new DoctorNoteComponent(v2, null, null, null, {} as any, null, null);
    c.visitUuid = 'visit-1';
  });

  afterEach(() => { environment.featureList = savedFeatures; });

  it('delete of saved item calls remove after deleteObs', () => {
    c.addedDiagnoses = [{ name: 'Asthma', uuid: 'u1' } as any];
    c.deleteDiagnosis(0, 'u1');
    expect(v2.deleteObs).toHaveBeenCalledWith('u1');
    expect(v2.removeManualDiagnoses).toHaveBeenCalledWith('visit-1', ['Asthma']);
    expect(c.addedDiagnoses.length).toBe(0);
  });

  it('delete of unsaved item does not call remove', () => {
    c.addedDiagnoses = [{ name: 'Asthma' } as any];
    c.deleteDiagnosis(0);
    expect(v2.removeManualDiagnoses).not.toHaveBeenCalled();
    expect(c.addedDiagnoses.length).toBe(0);
  });

  it('edit of saved item calls remove', () => {
    c.addedDiagnoses = [{ name: 'Asthma', uuid: 'u1', type: 'Primary', status: 'Confirmed' } as any];
    c.editDiagnosis(0);
    expect(v2.removeManualDiagnoses).toHaveBeenCalledWith('visit-1', ['Asthma']);
  });

  it('dp_diagnosis_secondary on makes no call', () => {
    environment.featureList = ['dp_diagnosis_secondary'];
    c.addedDiagnoses = [{ name: 'Asthma', uuid: 'u1' } as any, { name: 'Flu', uuid: 'u2', type: 'Primary', status: 'Confirmed' } as any];
    c.deleteDiagnosis(0, 'u1');
    c.editDiagnosis(0);
    expect(v2.deleteObs).toHaveBeenCalledTimes(2);
    expect(v2.removeManualDiagnoses).not.toHaveBeenCalled();
  });
});
