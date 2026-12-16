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
  templateUrl: './ai-note-flag-dialog.component.html',
  styleUrls: ['./ai-note-flag-dialog.component.scss']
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
