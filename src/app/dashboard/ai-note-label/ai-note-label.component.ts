import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { ToastrService } from 'ngx-toastr';
import { AppConfigService } from 'src/app/services/app-config.service';
import { VoicedocService } from 'src/app/services/voicedoc.service';
import { isAiGeneratedNote, isAiNoteLabelVisible } from 'src/app/utils/voice-transcript';
import { AiNoteFlagDialogComponent } from './ai-note-flag-dialog.component';

@Component({
  selector: 'app-ai-note-label',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatIconModule],
  templateUrl: './ai-note-label.component.html',
  styleUrls: ['./ai-note-label.component.scss']
})
export class AiNoteLabelComponent {
  @Input() value: unknown;
  @Input() obsUuid: string | null | undefined;
  @Input() visitUuid: string | null | undefined;
  helpfulSent = false;
  sending = false;

  constructor(
    private appConfigService: AppConfigService,
    private voicedocService: VoicedocService,
    private dialog: MatDialog,
    private toastr: ToastrService
  ) {}

  get visible(): boolean {
    return isAiGeneratedNote(this.value) && isAiNoteLabelVisible(this.appConfigService);
  }

  get canSend(): boolean {
    return !!this.visitUuid;
  }

  flag(): void {
    if (!this.canSend) return;
    this.dialog.open(AiNoteFlagDialogComponent, {
      panelClass: ['modal-md', 'ai-note-flag-panel'],
      width: '480px',
      data: { visitUuid: this.visitUuid, noteObsUuid: this.obsUuid || undefined }
    });
  }

  helpful(): void {
    if (!this.canSend || this.sending || this.helpfulSent) return;
    this.sending = true;
    this.voicedocService.sendFeedback({
      visitUuid: this.visitUuid as string,
      noteObsUuid: this.obsUuid || undefined,
      rating: 'helpful'
    }).subscribe({
      next: () => {
        this.sending = false;
        this.helpfulSent = true;
        this.toastr.success('Thanks for the feedback.');
      },
      error: err => {
        this.sending = false;
        this.toastr.error(err?.status === 403 ? 'Feedback is not enabled.' : 'Could not send feedback. Try again.');
      }
    });
  }
}
