import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { TranslateModule } from '@ngx-translate/core';
import { finalize } from 'rxjs/operators';
import { DoctorFeedbackService, DoctorIntakeFeedbackPayload } from 'src/app/services/doctor-feedback.service';
import {
  DOCTOR_INTAKE_FEEDBACK_QUESTIONS,
  FeedbackQuestion,
  OTHER_OPTION,
  OTHER_TEXT_MAX_LENGTH,
} from './doctor-intake-feedback.constants';

export interface DoctorIntakeFeedbackDialogData {
  visitUuid: string;
  patientUuid: string;
  doctorUuid: string;
}

/**
 * Turn: optional doctor intake-satisfaction feedback, shown after the prescription is shared and
 * before the success popup. Single choice per question; closes with true once the answers are
 * saved, or with false on Cancel (nothing saved).
 */
@Component({
  selector: 'app-doctor-intake-feedback',
  templateUrl: './doctor-intake-feedback.component.html',
  styleUrls: ['./doctor-intake-feedback.component.scss'],
  // Standalone: opened from CoreService via MatDialog, so it brings its own template
  // dependencies (ngFor/ngIf, ngModel, translate pipe) instead of relying on a module.
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule],
})
export class DoctorIntakeFeedbackComponent {
  readonly questions = DOCTOR_INTAKE_FEEDBACK_QUESTIONS;
  readonly OTHER = OTHER_OPTION;
  readonly otherMaxLength = OTHER_TEXT_MAX_LENGTH;

  // Selected option code per question key, and the "Other" text per question key.
  answers: Record<string, string> = {};
  otherText: Record<string, string> = {};
  saving = false;
  errorMsg = '';
  /** Set when Submit is clicked with required answers missing: highlights those questions. */
  showMissing = false;

  constructor(
    @Inject(MAT_DIALOG_DATA) public data: DoctorIntakeFeedbackDialogData,
    private dialogRef: MatDialogRef<DoctorIntakeFeedbackComponent, boolean>,
    private doctorFeedbackService: DoctorFeedbackService,
  ) { }

  select(key: string, code: string): void {
    this.answers[key] = code;
    this.errorMsg = '';
  }

  /** Valid when answered (or optional and left blank), and a chosen "Other" has its text. */
  isValid(q: FeedbackQuestion): boolean {
    const value = this.answers[q.key];
    if (!value) return !q.mandatory;
    return value !== OTHER_OPTION || !!this.otherText[q.key]?.trim();
  }

  get canSubmit(): boolean {
    return this.questions.every((q) => this.isValid(q));
  }

  /** Answers as the API expects: one field per question, plus `<key>_other` for "Other". */
  private buildPayload(): DoctorIntakeFeedbackPayload {
    const payload: Record<string, string | number> = {
      visit_uuid: this.data.visitUuid,
      patient_uuid: this.data.patientUuid,
      doctor_uuid: this.data.doctorUuid,
    };
    for (const q of this.questions) {
      const value = this.answers[q.key];
      if (!value) continue;
      payload[q.key] = q.numeric ? Number(value) : value;
      if (value === OTHER_OPTION) payload[`${q.key}_other`] = this.otherText[q.key].trim();
    }
    return payload as unknown as DoctorIntakeFeedbackPayload;
  }

  submit(): void {
    if (this.saving) return;
    // Submit stays clickable (shown lighter until complete): point out what is still missing.
    if (!this.canSubmit) {
      this.showMissing = true;
      this.errorMsg = 'Please answer all required questions (*) before submitting.';
      return;
    }
    this.showMissing = false;
    this.saving = true;
    this.errorMsg = '';
    this.doctorFeedbackService.save(this.buildPayload())
      .pipe(finalize(() => (this.saving = false)))
      .subscribe({
        next: () => this.dialogRef.close(true),
        // Stay open so the doctor can retry, or Cancel to skip.
        error: (err) => (this.errorMsg = err?.error?.message || 'Could not save feedback. Please try again.'),
      });
  }

  /** Feedback is optional: close without saving; the share success popup still follows. */
  cancel(): void {
    if (!this.saving) this.dialogRef.close(false);
  }
}
