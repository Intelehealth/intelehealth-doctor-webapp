import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatRadioModule } from '@angular/material/radio';
import { ToastrService } from 'ngx-toastr';
import { VoicedocService } from 'src/app/services/voicedoc.service';
import { VoiceFeedbackReason, VOICE_FEEDBACK_COMMENT_MAX, VOICE_FEEDBACK_REASONS } from 'src/app/utils/voice-transcript';

export interface AiNoteFlagDialogData {
  visitUuid: string;
  noteObsUuid?: string;
}

@Component({
  selector: 'app-ai-note-flag-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatRadioModule],
  template: `
    <h2 mat-dialog-title>Flag this AI-generated note</h2>
    <mat-dialog-content>
      <mat-radio-group class="d-flex flex-column" [(ngModel)]="reason" data-test-id="aiFlagReasons">
        <mat-radio-button *ngFor="let r of reasons" [value]="r.value">{{ r.label }}</mat-radio-button>
      </mat-radio-group>
      <textarea class="form-control mt-3" rows="3" [attr.maxlength]="maxComment" [(ngModel)]="comment" placeholder="Comment (optional)" data-test-id="aiFlagComment"></textarea>
      <div class="text-muted small text-right">{{ comment.length }}/{{ maxComment }}</div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button type="button" mat-button (click)="cancel()" data-test-id="btnAiFlagCancel">Cancel</button>
      <button type="button" mat-flat-button color="primary" [disabled]="!reason || sending" (click)="submit()" data-test-id="btnAiFlagSubmit">Submit</button>
    </mat-dialog-actions>
  `
})
export class AiNoteFlagDialogComponent {
  reasons = VOICE_FEEDBACK_REASONS;
  maxComment = VOICE_FEEDBACK_COMMENT_MAX;
  reason: VoiceFeedbackReason | null = null;
  comment = '';
  sending = false;

  constructor(
    @Inject(MAT_DIALOG_DATA) public data: AiNoteFlagDialogData,
    private dialogRef: MatDialogRef<AiNoteFlagDialogComponent>,
    private voicedocService: VoicedocService,
    private toastr: ToastrService
  ) {}

  cancel(): void {
    this.dialogRef.close(false);
  }

  submit(): void {
    if (!this.reason || this.sending) return;
    this.sending = true;
    const comment = (this.comment || '').trim().slice(0, VOICE_FEEDBACK_COMMENT_MAX);
    this.voicedocService.sendFeedback({
      visitUuid: this.data?.visitUuid,
      noteObsUuid: this.data?.noteObsUuid,
      rating: 'flag',
      reason: this.reason,
      comment: comment || undefined
    }).subscribe({
      next: () => {
        this.sending = false;
        this.toastr.success('Thanks, your feedback was sent.');
        this.dialogRef.close(true);
      },
      error: err => {
        this.sending = false;
        this.toastr.error(err?.status === 403 ? 'Feedback is not enabled.' : 'Could not send feedback. Try again.');
      }
    });
  }
}
