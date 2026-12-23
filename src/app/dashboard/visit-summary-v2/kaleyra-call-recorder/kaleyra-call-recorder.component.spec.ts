import { ComponentFixture, TestBed, discardPeriodicTasks, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { ToastrService } from 'ngx-toastr';
import { CoreService } from 'src/app/services/core/core.service';
import { AppConfigService } from 'src/app/services/app-config.service';
import { VoicedocRecorderService, VoicedocRecorderState } from 'src/app/services/voicedoc-recorder.service';
import { VisitSummaryV2Service } from '../visit-summary-v2.service';
import { KaleyraCallContext } from '../visit-summary-v2.models';
import { KaleyraCallRecorderComponent } from './kaleyra-call-recorder.component';

describe('KaleyraCallRecorderComponent', () => {
  let fixture: ComponentFixture<KaleyraCallRecorderComponent>;
  let component: KaleyraCallRecorderComponent;
  let calls: Subject<KaleyraCallContext>;
  let standalone: Subject<KaleyraCallContext>;
  let active: BehaviorSubject<boolean>;
  let state: BehaviorSubject<VoicedocRecorderState>;
  let recorder: jasmine.SpyObj<VoicedocRecorderService>;
  let core: jasmine.SpyObj<CoreService>;
  let toastr: jasmine.SpyObj<ToastrService>;
  let config: any;
  let micAccess: jasmine.Spy;
  const call: KaleyraCallContext = { visitUuid: 'v1', patientUuid: 'p1', doctorUuid: 'd1', chwUuid: 'c1' };
  const button = (id: string): HTMLButtonElement => fixture.nativeElement.querySelector(`[data-test-id="${id}"]`);

  beforeEach(() => {
    calls = new Subject<KaleyraCallContext>();
    standalone = new Subject<KaleyraCallContext>();
    active = new BehaviorSubject<boolean>(false);
    state = new BehaviorSubject<VoicedocRecorderState>('idle');
    recorder = jasmine.createSpyObj<VoicedocRecorderService>('VoicedocRecorderService', ['start', 'pause', 'resume', 'stop']);
    (recorder as any).state$ = state;
    recorder.start.and.callFake(() => { state.next('recording'); return Promise.resolve(); });
    recorder.pause.and.callFake(() => state.next('paused'));
    recorder.resume.and.callFake(() => state.next('recording'));
    recorder.stop.and.callFake(() => { state.next('idle'); return Promise.resolve(); });
    core = jasmine.createSpyObj<CoreService>('CoreService', ['openConfirmationDialog']);
    toastr = jasmine.createSpyObj<ToastrService>('ToastrService', ['success', 'error', 'info']);
    config = { ai_llm_voice_transcript_section: true, ai_llm_voice_transcript: { record_transcribe_webapp: true } };

    TestBed.configureTestingModule({
      declarations: [KaleyraCallRecorderComponent],
      providers: [
        { provide: VisitSummaryV2Service, useValue: { kaleyraCallStarted$: calls, standaloneRecordingRequested$: standalone, recordingActive$: active } },
        { provide: AppConfigService, useFactory: () => config },
        { provide: CoreService, useValue: core },
        { provide: ToastrService, useValue: toastr }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    }).overrideComponent(KaleyraCallRecorderComponent, {
      set: { providers: [{ provide: VoicedocRecorderService, useValue: recorder }] }
    });
    fixture = TestBed.createComponent(KaleyraCallRecorderComponent);
    component = fixture.componentInstance;
    micAccess = spyOn(component, 'requestMicAccess').and.resolveTo('granted');
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('auto starts recording on call start without showing the modal', () => {
    calls.next(call);
    fixture.detectChanges();
    expect(recorder.start).toHaveBeenCalledTimes(1);
    expect(recorder.start).toHaveBeenCalledWith({ visitUuid: 'v1', patientUuid: 'p1', doctorUuid: 'd1', chwUuid: 'c1' }, 'mic');
    expect(fixture.nativeElement.querySelector('[data-test-id="kaleyraCallRecorder"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('.kcr-bar')).toBeTruthy();
  });

  it('shows the recording bar immediately in a starting state before the mic is ready', () => {
    recorder.start.and.callFake(() => Promise.resolve());
    calls.next(call);
    fixture.detectChanges();
    expect(component.phase).toBe('starting');
    expect(fixture.nativeElement.querySelector('[data-test-id="kaleyraCallRecorder"]')).toBeNull();
    const bar = fixture.nativeElement.querySelector('[data-test-id="kaleyraCallRecorderBar"]');
    expect(bar).toBeTruthy();
    expect(bar.textContent).toContain('Recording starting');
    expect(bar.querySelector('.kcr-dot-live')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-test-id="kaleyraRecordingNotice"]').textContent).toContain('Recording started when you placed the call');
    expect(button('btnKaleyraRecordStop').disabled).toBeTrue();
  });

  it('moves from starting to recording and keeps the indicator visible in shadow mode', () => {
    config.ai_llm_voice_transcript = { record_transcribe_webapp: true, shadow_mode: true };
    calls.next(call);
    fixture.detectChanges();
    expect(component.phase).toBe('recording');
    expect(fixture.nativeElement.querySelector('[data-test-id="kaleyraCallRecorderBar"]').textContent).toContain('Recording');
  });

  it('returns from starting to the fallback modal when the mic fails', () => {
    recorder.start.and.callFake(() => { state.next('error'); return Promise.resolve(); });
    calls.next(call);
    fixture.detectChanges();
    expect(component.phase).toBe('ready');
    expect(fixture.nativeElement.querySelector('[data-test-id="kaleyraCallRecorderBar"]')).toBeNull();
  });

  it('does not start when web call transcription is off', () => {
    config.ai_llm_voice_transcript = { record_transcribe_webapp: false };
    calls.next(call);
    fixture.detectChanges();
    expect(recorder.start).not.toHaveBeenCalled();
  });

  it('shows the fallback modal when auto start fails and retries on click', () => {
    recorder.start.and.callFake(() => { state.next('error'); return Promise.resolve(); });
    calls.next(call);
    fixture.detectChanges();
    const modal = fixture.nativeElement.querySelector('[data-test-id="kaleyraCallRecorder"]');
    expect(modal).toBeTruthy();
    expect(modal.textContent).toContain('Recording could not start automatically');
    expect(toastr.info).not.toHaveBeenCalled();
    button('btnKaleyraRecordStart').click();
    expect(recorder.start).toHaveBeenCalledTimes(2);
  });

  it('shows the info toast once on first recording, not after pause and resume', () => {
    calls.next(call);
    fixture.detectChanges();
    expect(toastr.info).toHaveBeenCalledTimes(1);
    button('btnKaleyraRecordPause').click();
    fixture.detectChanges();
    button('btnKaleyraRecordResume').click();
    fixture.detectChanges();
    expect(toastr.info).toHaveBeenCalledTimes(1);
  });

  it('closes the fallback modal on Not now', () => {
    recorder.start.and.callFake(() => { state.next('error'); return Promise.resolve(); });
    calls.next(call);
    fixture.detectChanges();
    button('btnKaleyraRecordLater').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.kcr-backdrop')).toBeNull();
  });

  it('stays hidden when web call transcription is turned off', () => {
    config.ai_llm_voice_transcript = { record_transcribe_webapp: false };
    calls.next(call);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.kcr-backdrop, .kcr-bar')).toBeNull();
  });

  it('starts a mic recording session for the visit, pauses, resumes and counts only recorded time', fakeAsync(() => {
    calls.next(call);
    fixture.detectChanges();
    expect(recorder.start).toHaveBeenCalledWith({ visitUuid: 'v1', patientUuid: 'p1', doctorUuid: 'd1', chwUuid: 'c1' }, 'mic');
    tick(3000);
    fixture.detectChanges();
    button('btnKaleyraRecordPause').click();
    expect(recorder.pause).toHaveBeenCalled();
    tick(5000);
    fixture.detectChanges();
    expect(component.elapsedLabel).toBe('00:03');
    button('btnKaleyraRecordResume').click();
    tick(2000);
    fixture.detectChanges();
    expect(component.elapsedLabel).toBe('00:05');
    fixture.destroy();
  }));

  it('stops only after the doctor confirms', fakeAsync(() => {
    calls.next(call);
    fixture.detectChanges();
    core.openConfirmationDialog.and.returnValue({ afterClosed: () => of(false) } as any);
    button('btnKaleyraRecordStop').click();
    expect(recorder.stop).not.toHaveBeenCalled();
    core.openConfirmationDialog.and.returnValue({ afterClosed: () => of(true) } as any);
    button('btnKaleyraRecordStop').click();
    tick();
    fixture.detectChanges();
    expect(recorder.stop).toHaveBeenCalled();
    expect(toastr.success).toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.kcr-backdrop, .kcr-bar')).toBeNull();
    fixture.destroy();
  }));

  it('closes with an error toast when recording is disabled server-side', () => {
    calls.next(call);
    fixture.detectChanges();
    state.next('disabled');
    fixture.detectChanges();
    expect(recorder.stop).toHaveBeenCalled();
    expect(toastr.error).toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('.kcr-backdrop, .kcr-bar')).toBeNull();
  });

  it('returns to the start button with an error toast when the mic is unavailable', () => {
    calls.next(call);
    fixture.detectChanges();
    state.next('error');
    fixture.detectChanges();
    expect(toastr.error).toHaveBeenCalled();
    expect(button('btnKaleyraRecordStart')).toBeTruthy();
  });

  it('standalone request opens the modal with standalone wording and does not auto-start', () => {
    standalone.next(call);
    fixture.detectChanges();
    expect(recorder.start).not.toHaveBeenCalled();
    expect(component.standaloneStart).toBeTrue();
    const modal = fixture.nativeElement.querySelector('[data-test-id="kaleyraCallRecorder"]');
    expect(modal).toBeTruthy();
    expect(modal.textContent).toContain('Record this consultation');
    expect(modal.textContent).not.toContain('call');
    expect(modal.textContent).not.toContain('Kaleyra');
  });

  it('standalone Start recording starts the recorder, shows the bar and stops through the confirm', fakeAsync(() => {
    standalone.next(call);
    fixture.detectChanges();
    button('btnKaleyraRecordStart').click();
    flushMicrotasks();
    expect(recorder.start).toHaveBeenCalledWith({ visitUuid: 'v1', patientUuid: 'p1', doctorUuid: 'd1', chwUuid: 'c1' }, 'mic');
    state.next('recording');
    fixture.detectChanges();
    expect(toastr.info).toHaveBeenCalledWith('Recording started.');
    const bar = fixture.nativeElement.querySelector('[data-test-id="kaleyraCallRecorderBar"]');
    expect(bar.textContent).not.toContain('call');
    expect(fixture.nativeElement.querySelector('.kcr-hint')).toBeNull();
    expect(active.value).toBeTrue();
    core.openConfirmationDialog.and.returnValue({ afterClosed: () => of(true) } as any);
    component.confirmStop();
    tick();
    expect(recorder.stop).toHaveBeenCalled();
    expect(active.value).toBeFalse();
  }));

  it('standalone Not now closes the modal without recording', () => {
    standalone.next(call);
    fixture.detectChanges();
    button('btnKaleyraRecordLater').click();
    fixture.detectChanges();
    expect(recorder.start).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[data-test-id="kaleyraCallRecorder"]')).toBeNull();
  });

  it('kaleyra start still auto-starts with the original wording', () => {
    calls.next(call);
    fixture.detectChanges();
    expect(recorder.start).toHaveBeenCalledTimes(1);
    expect(component.standaloneStart).toBeFalse();
    expect(toastr.info).toHaveBeenCalledWith('Recording started automatically. Put your phone on speaker near your computer.');
  });

  it('publishes the active state while recording and clears it after stop', fakeAsync(() => {
    standalone.next(call);
    component.start();
    flushMicrotasks();
    state.next('recording');
    expect(active.value).toBeTrue();
    core.openConfirmationDialog.and.returnValue({ afterClosed: () => of(true) } as any);
    component.confirmStop();
    tick();
    expect(active.value).toBeFalse();
  }));

  it('shows an error toast and does not start a standalone recording when transcription is off', () => {
    config.ai_llm_voice_transcript_section = false;
    standalone.next(call);
    expect(recorder.start).not.toHaveBeenCalled();
    expect(toastr.error).toHaveBeenCalled();
  });

  it('ignores a malformed standalone context without throwing', () => {
    expect(() => standalone.next(null as any)).not.toThrow();
    expect(() => standalone.next({} as any)).not.toThrow();
    expect(recorder.start).not.toHaveBeenCalled();
  });

  it('does not start a second recording while one is active', fakeAsync(() => {
    standalone.next(call);
    component.start();
    flushMicrotasks();
    standalone.next(call);
    component.start();
    flushMicrotasks();
    expect(recorder.start).toHaveBeenCalledTimes(1);
    discardPeriodicTasks();
  }));

  it('standalone start waits for microphone permission before recording', fakeAsync(() => {
    let grant: (value: any) => void = () => {};
    micAccess.and.returnValue(new Promise(resolve => grant = resolve));
    standalone.next(call);
    fixture.detectChanges();
    button('btnKaleyraRecordStart').click();
    fixture.detectChanges();
    expect(component.phase).toBe('mic-waiting');
    expect(recorder.start).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[data-test-id="kaleyraMicWaiting"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-test-id="kaleyraCallRecorderBar"]')).toBeNull();
    grant('granted');
    flushMicrotasks();
    expect(recorder.start).toHaveBeenCalledTimes(1);
    discardPeriodicTasks();
  }));

  it('standalone shows the blocked prompt when the microphone is denied and retries on Try again', fakeAsync(() => {
    micAccess.and.resolveTo('denied');
    standalone.next(call);
    component.start();
    flushMicrotasks();
    fixture.detectChanges();
    expect(component.phase).toBe('mic-blocked');
    expect(recorder.start).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('[data-test-id="kaleyraCallRecorderBar"]')).toBeNull();
    const blocked = fixture.nativeElement.querySelector('[data-test-id="kaleyraMicBlocked"]');
    expect(blocked.textContent).toContain('blocked the microphone');
    micAccess.and.resolveTo('granted');
    button('btnKaleyraMicRetry').click();
    flushMicrotasks();
    expect(recorder.start).toHaveBeenCalledTimes(1);
    discardPeriodicTasks();
  }));

  it('standalone shows the no-microphone message', fakeAsync(() => {
    micAccess.and.resolveTo('no-device');
    standalone.next(call);
    component.start();
    flushMicrotasks();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-test-id="kaleyraMicBlocked"]').textContent).toContain('No microphone found');
    expect(button('btnKaleyraMicRetry')).toBeTruthy();
  }));

  it('standalone hides Try again when the browser cannot record', fakeAsync(() => {
    micAccess.and.resolveTo('unsupported');
    standalone.next(call);
    component.start();
    flushMicrotasks();
    fixture.detectChanges();
    expect(component.phase).toBe('mic-blocked');
    expect(button('btnKaleyraMicRetry')).toBeNull();
  }));

  it('standalone cancel while waiting for permission does not start recording later', fakeAsync(() => {
    let grant: (value: any) => void = () => {};
    micAccess.and.returnValue(new Promise(resolve => grant = resolve));
    standalone.next(call);
    component.start();
    fixture.detectChanges();
    button('btnKaleyraMicCancel').click();
    grant('granted');
    flushMicrotasks();
    expect(recorder.start).not.toHaveBeenCalled();
    expect(component.phase).toBe('ready');
    expect(active.value).toBeFalse();
  }));

  it('standalone recorder error after permission shows the blocked prompt instead of a toast', fakeAsync(() => {
    recorder.start.and.callFake(() => { state.next('error'); return Promise.resolve(); });
    standalone.next(call);
    component.start();
    flushMicrotasks();
    fixture.detectChanges();
    expect(component.phase).toBe('mic-blocked');
    expect(component.micBlockedReason).toBe('failed');
    expect(toastr.error).not.toHaveBeenCalled();
  }));

  it('kaleyra auto start does not use the permission check', () => {
    calls.next(call);
    expect(micAccess).not.toHaveBeenCalled();
    expect(recorder.start).toHaveBeenCalledTimes(1);
  });
});
