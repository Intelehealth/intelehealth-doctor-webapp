export interface SectionNavItem {
  key: string;
  label: string;
  icon: string;
}

export interface NavGroup {
  label: string;
  items: SectionNavItem[];
}

export interface DetailRow {
  label: string;
  value: string;
  highlight?: boolean;
  success?: boolean;
}

export interface ComplaintDetail {
  title: string;
  rows: DetailRow[];
}

export interface SymptomGroup {
  label: string;
  text: string;
}

export interface VitalCell {
  label: string;
  value: string;
  bold?: boolean;
  highlight?: boolean;
}

export interface DocItem {
  type: 'image' | 'pdf';
  name?: string;
  src?: string;
  /** Image obs comment, shown in the image preview. */
  comment?: string;
}

/** An image obs: its link and comment (shown in the image preview). */
export interface ImageItem {
  src: string;
  comment?: string;
}

export interface PrescriptionData {
  doctor: { name: string; qualifications: string; speciality: string };
  diagnosis: { name: string; type: string; status: string }[];
  notes: string[];
  meds: { drug: string; dose: string; durationNo: string; durationUnit: string; instructRemark: string; frequency: string }[];
  instructions: string[];
  advice: string[];
  tests: string[];
  referral: { to: string; facility: string; priority: string; reason: string };
  followUp: { suggested: string; date: string; time: string; reason: string };
  docs: { name: string }[];
}

export interface PastVisit {
  key: string;
  title: string;
  med: string;
  by: string;
  referred: boolean;
  diagnosis: string;
  consultation: DetailRow[];
  chiefComplaints: string[];
  prescription: PrescriptionData;
  complaintDetails: ComplaintDetail[];
  associatedSymptoms: SymptomGroup[];
  patientHistory: DetailRow[];
  familyHistory: DetailRow[];
  vitals: VitalCell[];
  /** NCD: BP Reading 1..3 + Final Reading (empty when NCD is off). */
  bpReadings: VitalCell[];
  diagnostics: VitalCell[];
  generalExams: DetailRow[];
  abdomenFindings: string[];
  eyeImages: ImageItem[];
  documents: DocItem[];
}

export interface TimelineGroup {
  date: string;
  current?: boolean;
  visits: PastVisit[];
}

export interface AllergyItem {
  name: string;
  severe: boolean;
}

export interface PatientContact {
  no: string;
  type: 'whatsapp' | 'call';
}

export interface Patient {
  name: string;
  gender: string;
  tag: string;
  openMrsId: string;
  avatar: string;
  age: string;
  weight: string;
  allergies: string[];
  extraAllergiesCount: number;
  abhaNumber: string;
  abhaAddress: string;
  pregnancy: string;
  contactNo: string;
  occupation: string;
  dateOfBirth: string;
  allAllergies: AllergyItem[];
  contacts: PatientContact[];
  address: DetailRow[];
  other: DetailRow[];
}

export type AiDiagnosisState = 'loading' | 'error' | 'ready';

export type AiMedicationState = 'loading' | 'error' | 'no-diagnosis' | 'ready';

export type SuggestionLikelihood = 'High' | 'Moderate' | 'Less';

export type SuggestionSource = 'ai' | 'manual';

export interface AiDiagnosisSuggestion {
  name: string;
  likelihood: SuggestionLikelihood;
  confidence: number | null;
  reasons: string[];
}

export interface AiMedicationSuggestion {
  name: string;
  label: string;
  likelihood: SuggestionLikelihood;
  confidence: number | null;
  reasons: string[];
  timing?: string;
  strength?: string;
  days?: string;
  durationUnit?: string;
  remarks?: string;
}

export interface AiFollowUp {
  required: boolean;
  duration: string;
  reason: string;
}

export interface AiTreatmentResult {
  medicines: AiMedicationSuggestion[];
  /** Raw AI medications, in AI rank order — sent to /ttx/manual like the old Visit Summary. */
  rawMedicines: any[];
  advices: string[];
  tests: string[];
  referrals: { speciality: string; facility: string; priority: string; reason: string }[];
  followUps: AiFollowUp[];
}

export interface SelectedDiagnosis {
  name: string;
  code: string;
  source: SuggestionSource;
  type: string;
  status: string;
}

export interface SelectedMedicine {
  drug: string;
  source: SuggestionSource;
  timing: string;
  strength: string;
  days: string;
  durationUnit?: string;
  remarks: string | null;
  editing?: boolean;
  uuid?: string;
  addedIndex?: number;
}

export interface AyuSuggestedQuestion {
  category: string;
  question: string;
  hint?: string;
  answer: string;
  editing?: boolean;
}

export interface AdviceBundle {
  name: string;
  items: string[];
}

export interface AiDiagnosisToSeparate {
  ask: string;
  favours: string;
  rate: string;
}

export interface AiDiagnosisGroupMember {
  suggestion: AiDiagnosisSuggestion;
  inFamilyPercent: number | null;
  whyAboveNext: string;
}

export interface AiDiagnosisGroup {
  family: string;
  familyPercent: number;
  lessLikely: boolean;
  whyFamily: string[];
  toSeparate: AiDiagnosisToSeparate[];
  members: AiDiagnosisGroupMember[];
}

export interface AiDiagnosisResult {
  summary: string;
  suggestions: AiDiagnosisSuggestion[];
  groups: AiDiagnosisGroup[];
  /** Raw AI diagnoses, in AI rank order — sent to /ddx/manual like the old Visit Summary. */
  raw: any[];
  questions: AyuSuggestedQuestion[];
}

export interface KaleyraCallContext {
  visitUuid: string;
  patientUuid: string;
  doctorUuid: string;
  chwUuid: string;
}
