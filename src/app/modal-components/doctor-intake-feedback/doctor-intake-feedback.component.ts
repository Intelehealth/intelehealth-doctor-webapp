import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { TranslateModule } from '@ngx-translate/core';
import { DoctorFeedbackService, DoctorIntakeFeedbackPayload } from 'src/app/services/doctor-feedback.service';

export interface DoctorIntakeFeedbackDialogData {
  visitUuid: string;
  patientUuid: string;
  doctorUuid: string;
}

interface FeedbackOption {
  code: string;
  label: string;
}

interface FeedbackQuestion {
  key: 'intake_completeness' | 'ai_recommendation' | 'time_effort' | 'overall_satisfaction';
  label: string;
  mandatory: boolean;
  options: FeedbackOption[];
}

/**
 * Turn: optional doctor intake-satisfaction feedback, shown after the prescription is shared and
 * before the success popup. Single choice per question; closes with true once the answers are
 * saved, or with false on Cancel (nothing saved). Option codes must match the backend's
 * services/doctor-feedback.service.js.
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
  readonly questions: FeedbackQuestion[] = [
    {
      key: 'intake_completeness',
      label: 'How would you describe the completeness of the information provided before the consultation?',
      mandatory: true,
      options: [
        { code: 'all_available', label: 'All essential information required for the consultation was available.' },
        { code: 'most_available', label: 'Most relevant information was available, with a few details missing' },
        { code: 'inaccurate_patient_input', label: 'Information was inaccurate because the patient had entered incorrect or incomplete information.' },
        { code: 'unclear_insufficient', label: "The information provided was unclear or insufficient to understand the patient's concern" },
        { code: 'other', label: 'Other (please specify)' },
      ],
    },
    {
      key: 'ai_recommendation',
      label: "How relevant and useful were the AI-generated recommendations/summary for understanding and assessing the patient's health concern?",
      mandatory: true,
      options: [
        { code: 'relevant_aligned', label: "Recommendations were relevant and aligned with the patient's reported symptoms." },
        { code: 'identified_important', label: 'Recommendations helped identify important symptoms or possible health concerns.' },
        { code: 'partly_relevant', label: 'Recommendations were partly relevant but missed some important symptoms or context.' },
        { code: 'not_relevant', label: "Recommendations were not relevant to the patient's actual health concern." },
        { code: 'inaccurate_patient_input', label: 'Recommendations were inaccurate because the patient had entered incorrect or incomplete information' },
        { code: 'inaccurate_ayu_insufficient', label: 'Recommendations were inaccurate because the information collected by Ayu was insufficient or incorrect' },
        { code: 'not_referred', label: 'I did not refer to the recommendations while making my assessment' },
        { code: 'other', label: 'Other (please specify)' },
      ],
    },
    {
      key: 'time_effort',
      label: 'How did the information provided by Ayu affect the time and effort required to conduct the consultation?',
      mandatory: false,
      options: [
        { code: 'reduced_history_time', label: "Reduced the time needed to collect the patient's history." },
        { code: 'reduced_questions', label: 'Reduced the number of questions I needed to ask the patient.' },
        { code: 'focus_assessment', label: 'Helped me focus more on assessment and clinical decision-making.' },
        { code: 'reduced_repetition', label: 'Reduced the need to repeat information already collected by Ayu.' },
        { code: 'no_difference', label: 'No significant difference; I had to collect most information again.' },
        { code: 'increased_verify', label: 'Increased time and effort because I had to verify or correct the information.' },
        { code: 'increased_incomplete', label: 'Increased time and effort because the information was incomplete or difficult to interpret.' },
        { code: 'other', label: 'Other (please specify)' },
      ],
    },
    {
      key: 'overall_satisfaction',
      label: 'Overall, how satisfied are you with the information and support provided by Ayu for conducting the consultation?',
      mandatory: true,
      options: [
        { code: '1', label: 'Very satisfied' },
        { code: '2', label: 'Satisfied' },
        { code: '3', label: 'Neither satisfied nor dissatisfied' },
        { code: '4', label: 'Dissatisfied' },
        { code: '5', label: 'Very dissatisfied' },
      ],
    },
  ];

  // Selected option code per question key, and the "Other" text per question key.
  answers: { [key: string]: string } = {};
  otherText: { [key: string]: string } = {};
  saving = false;
  errorMsg = '';

  constructor(
    @Inject(MAT_DIALOG_DATA) public data: DoctorIntakeFeedbackDialogData,
    private dialogRef: MatDialogRef<DoctorIntakeFeedbackComponent>,
    private doctorFeedbackService: DoctorFeedbackService,
  ) { }

  select(key: string, code: string): void {
    this.answers[key] = code;
    this.errorMsg = '';
  }

  isAnswered(q: FeedbackQuestion): boolean {
    const value = this.answers[q.key];
    if (!value) return false;
    return value !== 'other' || !!this.otherText[q.key]?.trim();
  }

  /** Mandatory questions answered, and every chosen "Other" has its text. */
  get canSubmit(): boolean {
    return this.questions.every(q => {
      if (q.mandatory) return this.isAnswered(q);
      return !this.answers[q.key] || this.isAnswered(q);
    });
  }

  submit(): void {
    if (!this.canSubmit || this.saving) return;
    const otherOf = (key: string) => this.answers[key] === 'other' ? this.otherText[key].trim() : undefined;
    const payload: DoctorIntakeFeedbackPayload = {
      visit_uuid: this.data.visitUuid,
      patient_uuid: this.data.patientUuid,
      doctor_uuid: this.data.doctorUuid,
      intake_completeness: this.answers.intake_completeness,
      intake_completeness_other: otherOf('intake_completeness'),
      ai_recommendation: this.answers.ai_recommendation,
      ai_recommendation_other: otherOf('ai_recommendation'),
      time_effort: this.answers.time_effort || undefined,
      time_effort_other: otherOf('time_effort'),
      overall_satisfaction: Number(this.answers.overall_satisfaction),
    };

    this.saving = true;
    this.errorMsg = '';
    this.doctorFeedbackService.save(payload).subscribe({
      next: () => {
        this.saving = false;
        this.dialogRef.close(true);
      },
      error: (err) => {
        // Stay open so the doctor can retry, or Cancel to skip.
        this.saving = false;
        this.errorMsg = err?.error?.message || 'Could not save feedback. Please try again.';
      },
    });
  }

  /** Feedback is optional: close without saving; the share success popup still follows. */
  cancel(): void {
    if (this.saving) return;
    this.dialogRef.close(false);
  }
}
