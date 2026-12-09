import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
import { ToastrService } from 'ngx-toastr';
import { AppConfigService } from 'src/app/services/app-config.service';
import { VoicedocService } from 'src/app/services/voicedoc.service';
import { AiNoteLabelComponent } from './ai-note-label.component';
import { AiNoteFlagDialogComponent } from './ai-note-flag-dialog.component';

describe('AiNoteLabelComponent', () => {
  let fixture: ComponentFixture<AiNoteLabelComponent>;
  let component: AiNoteLabelComponent;
  let config: any;
  let voicedoc: jasmine.SpyObj<VoicedocService>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let toastr: jasmine.SpyObj<ToastrService>;
  const el = (id: string): HTMLElement => fixture.nativeElement.querySelector(`[data-test-id="${id}"]`);

  function create(value: unknown, visitUuid: string | null = 'v1') {
    fixture = TestBed.createComponent(AiNoteLabelComponent);
    component = fixture.componentInstance;
    component.value = value;
    component.obsUuid = 'obs1';
    component.visitUuid = visitUuid;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    config = { ai_llm_voice_transcript_section: true, ai_llm_voice_transcript: { record_transcribe_webapp: true } };
    voicedoc = jasmine.createSpyObj<VoicedocService>('VoicedocService', ['sendFeedback']);
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    toastr = jasmine.createSpyObj<ToastrService>('ToastrService', ['success', 'error']);
    await TestBed.configureTestingModule({
      imports: [AiNoteLabelComponent],
      providers: [
        { provide: AppConfigService, useFactory: () => config },
        { provide: VoicedocService, useValue: voicedoc },
        { provide: ToastrService, useValue: toastr }
      ]
    }).overrideComponent(AiNoteLabelComponent, {
      set: { providers: [{ provide: MatDialog, useValue: dialog }] }
    }).compileComponents();
  });

  it('shows the chip and actions for an AI generated note', () => {
    create('AI generated summary:\nFever for two days');
    expect(el('aiNoteChip').textContent).toContain('AI-generated, please verify');
    expect(el('btnAiNoteFlag')).toBeTruthy();
    expect(el('btnAiNoteHelpful')).toBeTruthy();
  });

  it('matches with leading whitespace and lowercase', () => {
    create('  \n ai generated summary: x');
    expect(el('aiNoteChip')).toBeTruthy();
  });

  it('shows nothing for null, empty, non-string and ordinary notes', () => {
    [null, undefined, '', '   ', 42, { a: 1 }, 'Plain doctor note'].forEach(v => {
      create(v);
      expect(el('aiNoteLabel')).toBeNull();
    });
  });

  it('shows nothing in shadow mode', () => {
    config.ai_llm_voice_transcript = { record_transcribe_webapp: true, shadow_mode: 'true' };
    create('AI generated summary: x');
    expect(el('aiNoteLabel')).toBeNull();
  });

  it('shows nothing when the voice transcript section is off', () => {
    config.ai_llm_voice_transcript_section = false;
    create('AI generated summary: x');
    expect(el('aiNoteLabel')).toBeNull();
  });

  it('hides the actions but keeps the chip when there is no visit uuid', () => {
    create('AI generated summary: x', null);
    expect(el('aiNoteChip')).toBeTruthy();
    expect(el('btnAiNoteFlag')).toBeNull();
    component.flag();
    component.helpful();
    expect(dialog.open).not.toHaveBeenCalled();
    expect(voicedoc.sendFeedback).not.toHaveBeenCalled();
  });

  it('opens the flag dialog with visit and obs uuids', () => {
    create('AI generated summary: x');
    el('btnAiNoteFlag').click();
    expect(dialog.open).toHaveBeenCalledWith(AiNoteFlagDialogComponent, jasmine.objectContaining({ data: { visitUuid: 'v1', noteObsUuid: 'obs1' } }));
  });

  it('sends helpful feedback once and toasts success', () => {
    voicedoc.sendFeedback.and.returnValue(of({ success: true, data: { id: 'f' } }));
    create('AI generated summary: x');
    component.helpful();
    component.helpful();
    expect(voicedoc.sendFeedback).toHaveBeenCalledOnceWith({ visitUuid: 'v1', noteObsUuid: 'obs1', rating: 'helpful' });
    expect(toastr.success).toHaveBeenCalledTimes(1);
  });

  it('toasts an error on 403 and on other failures and allows retry', () => {
    voicedoc.sendFeedback.and.returnValue(throwError({ status: 403 }));
    create('AI generated summary: x');
    component.helpful();
    expect(toastr.error).toHaveBeenCalledWith('Feedback is not enabled.');
    voicedoc.sendFeedback.and.returnValue(throwError({ status: 400 }));
    component.helpful();
    expect(toastr.error).toHaveBeenCalledWith('Could not send feedback. Try again.');
    expect(component.helpfulSent).toBeFalse();
    expect(component.sending).toBeFalse();
  });
});

describe('AiNoteFlagDialogComponent', () => {
  let component: AiNoteFlagDialogComponent;
  let voicedoc: jasmine.SpyObj<VoicedocService>;
  let toastr: jasmine.SpyObj<ToastrService>;
  let ref: { close: jasmine.Spy };

  function build(data: any = { visitUuid: 'v1', noteObsUuid: 'obs1' }) {
    voicedoc = jasmine.createSpyObj<VoicedocService>('VoicedocService', ['sendFeedback']);
    toastr = jasmine.createSpyObj<ToastrService>('ToastrService', ['success', 'error']);
    ref = { close: jasmine.createSpy('close') };
    component = new AiNoteFlagDialogComponent(data, ref as any, voicedoc, toastr);
  }

  it('does not submit without a reason', () => {
    build();
    component.submit();
    expect(voicedoc.sendFeedback).not.toHaveBeenCalled();
  });

  it('submits a flag with reason and trimmed comment and closes on success', () => {
    build();
    voicedoc.sendFeedback.and.returnValue(of({ success: true, data: { id: 'f' } }));
    component.reason = 'not_said';
    component.comment = '  wrong  ';
    component.submit();
    expect(voicedoc.sendFeedback).toHaveBeenCalledOnceWith({ visitUuid: 'v1', noteObsUuid: 'obs1', rating: 'flag', reason: 'not_said', comment: 'wrong' });
    expect(toastr.success).toHaveBeenCalled();
    expect(ref.close).toHaveBeenCalledWith(true);
  });

  it('caps the comment at 1000 characters and omits an empty comment', () => {
    build();
    voicedoc.sendFeedback.and.returnValue(of({ success: true, data: { id: 'f' } }));
    component.reason = 'other';
    component.comment = 'a'.repeat(1500);
    component.submit();
    expect(voicedoc.sendFeedback.calls.mostRecent().args[0].comment!.length).toBe(1000);
    build();
    voicedoc.sendFeedback.and.returnValue(of({ success: true, data: { id: 'f' } }));
    component.reason = 'other';
    component.comment = '   ';
    component.submit();
    expect(voicedoc.sendFeedback.calls.mostRecent().args[0].comment).toBeUndefined();
  });

  it('keeps the dialog open and toasts on 403 and 400', () => {
    build();
    component.reason = 'unsafe';
    voicedoc.sendFeedback.and.returnValue(throwError({ status: 403 }));
    component.submit();
    expect(toastr.error).toHaveBeenCalledWith('Feedback is not enabled.');
    voicedoc.sendFeedback.and.returnValue(throwError({ status: 400 }));
    component.submit();
    expect(toastr.error).toHaveBeenCalledWith('Could not send feedback. Try again.');
    expect(ref.close).not.toHaveBeenCalled();
    expect(component.sending).toBeFalse();
  });

  it('tolerates missing dialog data without throwing', () => {
    build(null);
    voicedoc.sendFeedback.and.returnValue(throwError({ status: 400 }));
    component.reason = 'missing';
    expect(() => component.submit()).not.toThrow();
  });
});

describe('AiNoteFlagDialogComponent template', () => {
  let fixture: ComponentFixture<AiNoteFlagDialogComponent>;
  let ref: { close: jasmine.Spy };
  const q = (id: string): HTMLButtonElement => fixture.nativeElement.querySelector(`[data-test-id="${id}"]`);

  beforeEach(async () => {
    ref = { close: jasmine.createSpy('close') };
    await TestBed.configureTestingModule({
      imports: [AiNoteFlagDialogComponent, NoopAnimationsModule],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: { visitUuid: 'v1', noteObsUuid: 'obs1' } },
        { provide: MatDialogRef, useValue: ref },
        { provide: VoicedocService, useValue: jasmine.createSpyObj('VoicedocService', ['sendFeedback']) },
        { provide: ToastrService, useValue: jasmine.createSpyObj('ToastrService', ['success', 'error']) }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(AiNoteFlagDialogComponent);
    fixture.detectChanges();
  });

  it('uses the standard modal classes', () => {
    expect(fixture.nativeElement.querySelector('.intel-con-modal')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.modal-con h6')).toBeTruthy();
    expect(q('btnAiFlagCancel').classList).toContain('modal-btn');
    expect(q('btnAiFlagCancel').classList).toContain('white-btn');
    expect(q('btnAiFlagSubmit').classList).toContain('modal-btn');
    expect(q('btnAiFlagSubmit').classList).toContain('blue-btn');
  });

  it('keeps Submit disabled until a reason is chosen', () => {
    expect(q('btnAiFlagSubmit').disabled).toBeTrue();
    fixture.componentInstance.reason = 'not_said';
    fixture.detectChanges();
    expect(q('btnAiFlagSubmit').disabled).toBeFalse();
  });

  it('closes with false from the close button and Cancel', () => {
    q('btnAiFlagClose').click();
    expect(ref.close).toHaveBeenCalledWith(false);
    ref.close.calls.reset();
    q('btnAiFlagCancel').click();
    expect(ref.close).toHaveBeenCalledWith(false);
  });
});
