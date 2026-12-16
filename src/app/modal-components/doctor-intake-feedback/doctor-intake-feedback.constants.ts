/**
 * Turn: doctor intake-satisfaction feedback questions. Option codes must match the backend's
 * portal/services/doctor-feedback.service.js (OPTIONS).
 */

export type FeedbackQuestionKey =
  | 'intake_completeness'
  | 'ai_recommendation'
  | 'time_effort'
  | 'overall_satisfaction';

export interface FeedbackOption {
  code: string;
  label: string;
}

export interface FeedbackQuestion {
  key: FeedbackQuestionKey;
  label: string;
  mandatory: boolean;
  /** Sent as a number (the 1-5 rating) instead of an option code */
  numeric?: boolean;
  options: FeedbackOption[];
}

/** Option code that needs a free-text answer, sent as `<key>_other` */
export const OTHER_OPTION = 'other';
/** Max length of an "Other" answer (the backend keeps the same limit) */
export const OTHER_TEXT_MAX_LENGTH = 1000;

const otherOption: FeedbackOption = { code: OTHER_OPTION, label: 'Other (please specify)' };

export const DOCTOR_INTAKE_FEEDBACK_QUESTIONS: FeedbackQuestion[] = [
  {
    key: 'intake_completeness',
    label: 'How would you describe the completeness of the information provided before the consultation?',
    mandatory: true,
    options: [
      { code: 'all_available', label: 'All essential information required for the consultation was available.' },
      { code: 'most_available', label: 'Most relevant information was available, with a few details missing' },
      { code: 'inaccurate_patient_input', label: 'Information was inaccurate because the patient had entered incorrect or incomplete information.' },
      { code: 'unclear_insufficient', label: "The information provided was unclear or insufficient to understand the patient's concern" },
      otherOption,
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
      otherOption,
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
      otherOption,
    ],
  },
  {
    key: 'overall_satisfaction',
    label: 'Overall, how satisfied are you with the information and support provided by Ayu for conducting the consultation?',
    mandatory: true,
    numeric: true,
    options: [
      { code: '1', label: 'Very satisfied' },
      { code: '2', label: 'Satisfied' },
      { code: '3', label: 'Neither satisfied nor dissatisfied' },
      { code: '4', label: 'Dissatisfied' },
      { code: '5', label: 'Very dissatisfied' },
    ],
  },
];
