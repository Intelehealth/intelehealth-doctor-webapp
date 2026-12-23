import { Component, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { ToastrService } from 'ngx-toastr';
import { CoreService } from 'src/app/services/core/core.service';
import { AppConfigService } from 'src/app/services/app-config.service';
import { VoicedocRecorderService, VoicedocRecorderState } from 'src/app/services/voicedoc-recorder.service';
import { isVoiceTranscriptEnabled } from 'src/app/utils/voice-transcript';
import { VisitSummaryV2Service } from '../visit-summary-v2.service';
import { KaleyraCallContext } from '../visit-summary-v2.models';

export type KaleyraRecorderPhase = 'ready' | 'mic-waiting' | 'mic-blocked' | 'starting' | 'recording' | 'paused';
export type MicAccessResult = 'granted' | 'denied' | 'no-device' | 'unsupported' | 'failed';

@Component({
  selector: 'app-kaleyra-call-recorder',
  templateUrl: './kaleyra-call-recorder.component.html',
  styleUrls: ['./kaleyra-call-recorder.component.scss'],
  providers: [VoicedocRecorderService]
})
export class KaleyraCallRecorderComponent implements OnInit, OnDestroy {
  call: KaleyraCallContext | null = null;
  private currentPhase: KaleyraRecorderPhase = 'ready';
  get phase(): KaleyraRecorderPhase {
    return this.currentPhase;
  }
  set phase(value: KaleyraRecorderPhase) {
    this.currentPhase = value;
    this.v2Service.recordingActive$.next(value !== 'ready');
  }
  elapsedSec = 0;
  stopping = false;
  private timer: any = null;
  private startToastPending = false;
  standaloneStart = false;
  micBlockedReason: MicAccessResult = 'denied';
  private micPermissionStatus: any = null;
  private subs = new Subscription();

  constructor(
    private v2Service: VisitSummaryV2Service,
    private recorder: VoicedocRecorderService,
    private appConfigService: AppConfigService,
    private coreService: CoreService,
    private toastr: ToastrService
  ) {}

  ngOnInit(): void {
    this.subs.add(this.v2Service.kaleyraCallStarted$.subscribe(call => this.onCallStarted(call)));
    this.subs.add(this.v2Service.standaloneRecordingRequested$.subscribe(call => this.onCallStarted(call, true)));
    this.subs.add(this.recorder.state$.subscribe(state => this.onRecorderState(state)));
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    this.clearTimer();
    this.unwatchMicPermission();
    this.recorder.stop();
    this.v2Service.recordingActive$.next(false);
  }

  get elapsedLabel(): string {
    const minutes = Math.floor(this.elapsedSec / 60);
    const seconds = this.elapsedSec % 60;
    return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  get showModal(): boolean {
    return this.phase === 'ready' || this.phase === 'mic-waiting' || this.phase === 'mic-blocked';
  }

  start(): void {
    if (!this.call) return;
    if (this.standaloneStart) {
      if (this.phase === 'ready' || this.phase === 'mic-blocked') this.requestMicThenStart();
      return;
    }
    if (this.phase !== 'ready' && this.phase !== 'starting') return;
    this.beginRecording();
  }

  requestMicAccess(): Promise<MicAccessResult> {
    const media: any = typeof navigator !== 'undefined' ? navigator.mediaDevices : null;
    if (!media || typeof media.getUserMedia !== 'function') return Promise.resolve('unsupported');
    return media.getUserMedia({ audio: true }).then((stream: any) => {
      try {
        stream?.getTracks?.().forEach((track: any) => track.stop());
      } catch {
        console.warn('recorder: could not release the permission check stream');
      }
      return 'granted' as MicAccessResult;
    }).catch((error: any) => {
      const name = error?.name;
      console.warn('recorder: microphone access failed', name);
      if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied' as MicAccessResult;
      if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'no-device' as MicAccessResult;
      return 'failed' as MicAccessResult;
    });
  }

  private requestMicThenStart(): void {
    this.unwatchMicPermission();
    this.phase = 'mic-waiting';
    this.requestMicAccess().then(result => {
      if (this.phase !== 'mic-waiting' || !this.call) return;
      if (result === 'granted') {
        this.beginRecording();
        return;
      }
      this.showMicBlocked(result);
    });
  }

  private showMicBlocked(reason: MicAccessResult): void {
    this.micBlockedReason = reason;
    this.phase = 'mic-blocked';
    if (reason === 'denied') this.watchMicPermission();
  }

  private watchMicPermission(): void {
    const permissions: any = typeof navigator !== 'undefined' ? (navigator as any).permissions : null;
    if (!permissions || typeof permissions.query !== 'function') return;
    permissions.query({ name: 'microphone' }).then((status: any) => {
      if (!status || this.phase !== 'mic-blocked') return;
      this.micPermissionStatus = status;
      status.onchange = () => {
        if (status.state === 'granted' && this.phase === 'mic-blocked') this.requestMicThenStart();
      };
    }).catch(() => console.warn('recorder: microphone permission query not supported'));
  }

  private unwatchMicPermission(): void {
    if (this.micPermissionStatus) this.micPermissionStatus.onchange = null;
    this.micPermissionStatus = null;
  }

  private beginRecording(): void {
    if (!this.call) return;
    this.phase = 'starting';
    this.elapsedSec = 0;
    this.recorder.start({
      visitUuid: this.call.visitUuid,
      patientUuid: this.call.patientUuid,
      doctorUuid: this.call.doctorUuid,
      chwUuid: this.call.chwUuid
    }, 'mic');
  }

  pause(): void {
    this.recorder.pause();
  }

  resume(): void {
    this.recorder.resume();
  }

  confirmStop(): void {
    if (this.showModal || this.phase === 'starting' || this.stopping) return;
    this.coreService.openConfirmationDialog({
      confirmationMsg: this.standaloneStart ? 'Stop recording this consultation? The recording will be sent for transcription and cannot be resumed.' : 'Stop recording this call? The recording will be sent for transcription and cannot be resumed.',
      cancelBtnText: 'Cancel',
      confirmBtnText: 'Stop recording'
    }).afterClosed().subscribe((confirmed: boolean) => {
      if (!confirmed || this.phase === 'ready') return;
      this.stopping = true;
      this.recorder.stop().then(() => {
        this.stopping = false;
        this.close();
        this.toastr.success('Recording stopped. The transcript will be ready shortly.');
      });
    });
  }

  dismiss(): void {
    if (this.showModal) this.close();
  }

  private onCallStarted(call: KaleyraCallContext, standalone = false): void {
    if (!isVoiceTranscriptEnabled(this.appConfigService, 'webapp')) {
      if (standalone) this.toastr.error('Recording is turned off. Contact your administrator.');
      return;
    }
    if (this.phase !== 'ready' || this.stopping) return;
    if (!call?.visitUuid) {
      console.warn('recorder: call context missing visit uuid, not starting');
      return;
    }
    this.standaloneStart = standalone;
    this.call = call;
    this.startToastPending = true;
    if (!standalone) this.start();
  }

  private onRecorderState(state: VoicedocRecorderState): void {
    if (state === 'recording' || state === 'paused') {
      this.phase = state;
      this.startTimer();
      if (state === 'recording' && this.startToastPending) {
        this.startToastPending = false;
        this.toastr.info(this.standaloneStart ? 'Recording started.' : 'Recording started automatically. Put your phone on speaker near your computer.');
      }
      return;
    }
    this.clearTimer();
    if (state === 'disabled') {
      this.recorder.stop();
      this.close();
      this.toastr.error(this.standaloneStart ? 'Recording is turned off. Contact your administrator.' : 'Call recording is turned off. Contact your administrator.');
    } else if (state === 'error' && this.standaloneStart) {
      this.showMicBlocked('failed');
    } else if (state === 'error') {
      this.phase = 'ready';
      this.toastr.error(this.standaloneStart ? 'Microphone is not available. Allow microphone access to record the consultation.' : 'Microphone is not available. Allow microphone access to record the call.');
    }
  }

  private close(): void {
    this.clearTimer();
    this.unwatchMicPermission();
    this.call = null;
    this.startToastPending = false;
    this.standaloneStart = false;
    this.phase = 'ready';
    this.elapsedSec = 0;
  }

  private startTimer(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (this.phase === 'recording') this.elapsedSec++;
    }, 1000);
  }

  private clearTimer(): void {
    clearInterval(this.timer);
    this.timer = null;
  }
}
