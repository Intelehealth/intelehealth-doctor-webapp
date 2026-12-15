import { ComponentFixture, TestBed } from '@angular/core/testing';

import { VideoCallComponent } from './video-call.component';
import { VoicedocRecorderService } from 'src/app/services/voicedoc-recorder.service';

describe('VideoCallComponent', () => {
  let component: VideoCallComponent;
  let fixture: ComponentFixture<VideoCallComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [ VideoCallComponent ],
      providers: [
        { provide: VoicedocRecorderService, useValue: { start: () => Promise.resolve(), stop: () => Promise.resolve() } }
      ]
    })
    .compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(VideoCallComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('VideoCallComponent recording indicator', () => {
  const proto = VideoCallComponent.prototype;
  let stop: jasmine.Spy;
  let instance: any;

  beforeEach(() => {
    stop = jasmine.createSpy('stop');
    instance = Object.create(proto);
    instance.voicedocRecorder = { stop };
    instance.dialogRef = { close: jasmine.createSpy('close') };
    instance.recordingIndicator = true;
    instance.transcriptionStarted = false;
  });

  it('hides the indicator when the call is cancelled before connecting without stopping a recorder that never started', () => {
    instance.stopTranscription();
    expect(instance.recordingIndicator).toBeFalse();
    expect(stop).not.toHaveBeenCalled();
  });

  it('hides the indicator and stops the recorder when the call ends after recording started', () => {
    instance.transcriptionStarted = true;
    instance.stopTranscription();
    expect(instance.recordingIndicator).toBeFalse();
    expect(instance.transcriptionStarted).toBeFalse();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('hides the indicator when the dialog is closed', () => {
    instance.close();
    expect(instance.recordingIndicator).toBeFalse();
    expect(instance.dialogRef.close).toHaveBeenCalledWith(true);
  });
});
