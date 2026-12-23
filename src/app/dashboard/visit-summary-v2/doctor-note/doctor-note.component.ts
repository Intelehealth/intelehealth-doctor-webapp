import { Component, Input, OnChanges, OnInit, SimpleChanges, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { Subject, Subscription, forkJoin, of } from 'rxjs';
import { debounceTime, distinctUntilChanged, filter, finalize, map, switchMap, tap } from 'rxjs/operators';
import { doctorDetails, visitTypes } from 'src/config/constant';
import { isNcdEligible } from '../../ncd-screening/ncd-screening.model';
import { AbdmService } from 'src/app/abdm/abdm.service';
import { AbdmDoctorDocumentsComponent } from 'src/app/abdm/doctor-documents/doctor-documents.component';
import { AbdmCareContextData } from 'src/app/abdm/abdm.models';
import { environment } from 'src/environments/environment';
import { stripAiNotePrefix } from 'src/app/utils/voice-transcript';
import { getCacheData, isFeaturePresent, isNamcoDoctor } from 'src/app/utils/utility-functions';
import { FOLLOW_UP_TYPE_TELEMEDICINE, FOLLOW_UP_TYPES } from '../specialist-doctor-note/specialist-doctor-note.constants';
import { PatientModel, VisitModel } from 'src/app/model/model';
import { CoreService } from 'src/app/services/core/core.service';
import { QueueService } from 'src/app/services/queue.service';
import { AppConfigService } from 'src/app/services/app-config.service';
import { ReportAiIssueDialogData } from 'src/app/modal-components/report-ai-issue/report-ai-issue.component';
import { toMedicationPanelSuggestion } from 'src/app/services/ai-issue-report.service';
import {
  DiagnosisOption, DraftAdvice, DraftDiagnosis, DraftInstruction, DraftMedication, DraftReferral,
  DraftTest, DraftTextItem, VisitSummaryV2Service
} from '../visit-summary-v2.service';
import {
  AdviceBundle, AiDiagnosisGroup, AiDiagnosisState, AiDiagnosisSuggestion, AiFollowUp, AiMedicationState, AiMedicationSuggestion,
  AyuSuggestedQuestion, SelectedDiagnosis, SelectedMedicine
} from '../visit-summary-v2.models';
import {
  ADVICE_BUNDLES, CONTEXT_CHIPS, DAY_OPTIONS,
  DEFAULT_DIAGNOSIS_CODE, DEFAULT_DIAGNOSIS_STATUS, DEFAULT_DIAGNOSIS_TYPE, DEFAULT_MEDICINE_DURATION_UNIT,
  DIAGNOSIS_SEARCH_DEBOUNCE_MS, DIAGNOSIS_SEARCH_MIN_LENGTH, DIAGNOSIS_STATUSES, DIAGNOSIS_TYPES,
  DOSE_OPTIONS, DRUG_OPTIONS, DURATION_UNIT_OPTIONS, FACILITY_OPTIONS, FREQUENCY_OPTIONS,
  INSTRUCTION_OPTIONS, MEDICINE_SEARCH_MAX_RESULTS, MEDICINE_SEARCH_MIN_LENGTH,
  ADVICE_SEARCH_MAX_RESULTS, ADVICE_SEARCH_MIN_LENGTH, DEFAULT_REFERRAL_PRIORITY, REFERRAL_PRIORITIES,
  TIMING_OPTIONS
} from './doctor-note.constants';
import { NamcoReferralOutComponent } from '../namco-referral-out/namco-referral-out.component';
import { REFERRAL_CONSENT_YES, REFERRAL_DECISION_NAMCO } from '../namco-referral-out/namco-referral-out.constants';
import { MobilabService } from 'src/app/services/mobilab.service';
import { TurnLayout } from '../turn-layout';

type HistoryNoteKind = 'family' | 'pastMedical';

import { followUpDateToString } from '../follow-up-date';

@Component({
  selector: 'app-doctor-note',
  templateUrl: './doctor-note.component.html',
  styleUrls: ['./doctor-note.component.scss']
})
export class DoctorNoteComponent implements OnChanges, OnInit {
  @Input() patientUuid!: string;
  @Input() visitUuid!: string;
  @Input() visitNoteUuid!: string;
  @Input() patientPhoneNo = '';
  @Input() visit!: VisitModel;
  @Input() patientInfo!: PatientModel;
  @Input() visitCompleted = false;
  /** Visit ended (stopDatetime set): on Turn it is auto-ended once the prescription is shared. */
  @Input() visitEnded = false;
  @Input() visitReferred = false;

  /** Kaleyra call to the visit's health worker — hidden for MCC users, as in the old Visit Summary. */
  hwPhoneNo = '';
  readonly isMCCUser = this.v2Service.isMCCUser();
  /** "Connect with patient" (call / WhatsApp the patient) isn't used in the NAS project. */
  readonly connectWithPatientEnabled = environment.brandName !== 'NAS';
  /** Turn Server on: sections, titles and options as in the old Visit Summary. */
  readonly layout = new TurnLayout(this.appConfigService);

  /** Saved follow-up table: Type column when it can be picked, and always on Turn (AP2.0 sheet 21.2: Telemedicine). */
  get showFollowUpTypeColumn(): boolean {
    return this.followUpTypeEnabled || this.layout.enabled;
  }

  readonly contextChips = CONTEXT_CHIPS;
  readonly diagnosisTypes = DIAGNOSIS_TYPES;
  readonly diagnosisStatuses = DIAGNOSIS_STATUSES;
  readonly drugOptions = DRUG_OPTIONS;
  readonly doseOptions = DOSE_OPTIONS;
  readonly durationUnitOptions = DURATION_UNIT_OPTIONS;
  readonly instructionOptions = INSTRUCTION_OPTIONS;
  readonly frequencyOptions = FREQUENCY_OPTIONS;
  readonly timingOptions = TIMING_OPTIONS;
  readonly dayOptions = DAY_OPTIONS;
  readonly adviceBundles = ADVICE_BUNDLES;
  readonly facilityOptions = FACILITY_OPTIONS;
  readonly referralPriorities = REFERRAL_PRIORITIES;
  /** The View Prescription button is shown only on NAS. */
  readonly isNasBrand = environment.brandName === 'NAS';

  spokenToPatient: boolean | null = null;
  patientInteractionUuid = '';
  prescriptionShared: boolean = false;
  savingPatientInteraction = false;
  savedSpokenToPatient: boolean | null = null;
  ayuQuestionsExpanded = false;
  ayuSuggestedQuestions: AyuSuggestedQuestion[] = [];
  ayuRefineText = '';
  private ayuNoteUuid = '';
  private ayuNoteValue = '';
  private ayuLoaded = false;
  private draftLoaded = false;

  hasEnoughInfo = true;

  aiDiagnosisState: AiDiagnosisState = 'loading';
  aiSummaryExpanded = false;
  whySuggestion: AiDiagnosisSuggestion | null = null;
  selectedDiagnoses: SelectedDiagnosis[] = [];

  aiClinicalSummary = '';
  aiResponseReceived = false;
  aiSuggestions: AiDiagnosisSuggestion[] = [];
  aiDiagnosisGroups: AiDiagnosisGroup[] = [];
  showAllDxGroups = false;
  openToSeparate = new Set<string>();
  /** Raw AI diagnoses / medications (AI rank order) — sent with the doctor's choices to /ddx/manual and /ttx/manual. */
  private aiDiagnosisRaw: any[] = [];
  private aiMedicationRaw: any[] = [];
  /** Visit the AI diagnosis was already requested for, so a refreshed visit object doesn't request it again. */
  private aiDiagnosisVisitUuid = '';
  private aiDiagnosisSub?: Subscription;
  private aiTreatmentSub?: Subscription;

  diagnosisSearchTerm = '';
  diagnosisSearching = false;
  diagnosisResults: DiagnosisOption[] = [];
  private diagnosisSearch$ = new Subject<string>();
  addedDiagnoses: DraftDiagnosis[] = [];

  newNoteText = '';
  outcomeNotes: DraftTextItem[] = [];

  /** Shown when enabled in Patient Visit Summary config, as in the old Visit Summary. */
  familyHistoryNotesEnabled = false;
  pastMedicalHistoryNotesEnabled = false;
  historyNotes: Record<HistoryNoteKind, DraftTextItem[]> = { family: [], pastMedical: [] };
  newHistoryNoteText: Record<HistoryNoteKind, string> = { family: '', pastMedical: '' };

  aiMedicationState: AiMedicationState = 'ready';
  whyMedication: AiMedicationSuggestion | null = null;
  medicineSearchTerm = '';
  medicineResults: string[] = [];
  selectedMedicines: SelectedMedicine[] = [];

  aiMedicationSuggestions: AiMedicationSuggestion[] = [];
  aiAdvices: string[] = [];
  aiTests: string[] = [];
  aiReferrals: { speciality: string; facility: string; priority: string; reason: string }[] = [];
  aiFollowUps: AiFollowUp[] = [];

  addedMedicines: DraftMedication[] = [];
  medInstructionText = '';
  savingMedInstruction = false;
  medInstructions: DraftInstruction[] = [];

  adviceSearchTerm = '';
  adviceResults: string[] = [];
  adviceOptions: string[] = [];
  advices: DraftAdvice[] = [];
  selectedAdvices: string[] = [];
  openBundle: AdviceBundle | null = null;

  testOptions: string[] = [];
  testSearchTerm = '';
  testResults: string[] = [];
  selectedTests: string[] = [];
  tests: DraftTest[] = [];

  referralSpecialityOptions: string[] = [];
  newReferral: { speciality: string | null; facility: string | null; priority: string | null; reason: string } =
    { speciality: null, facility: null, priority: DEFAULT_REFERRAL_PRIORITY, reason: '' };
  referrals: DraftReferral[] = [];
  /** Same rule as the old Visit Summary: listed in FEATURES_LIST (env) = hidden. */
  /** Turn only: hidden when listed in FEATURES_LIST (as the old page). Other servers: always shown. */
  get referralFacilityEnabled(): boolean { return !this.layout.enabled || isFeaturePresent('referralFacility', true); }
  get referralPriorityEnabled(): boolean { return !this.layout.enabled || isFeaturePresent('priorityOfReferral', true); }

  /** Referring (non-NAMCO) doctor with the NAMCO referral flow on — Referral section is app-namco-referral-out. */
  namcoReferralEnabled = false;
  /** Mobilab on: the Test section (testing facility + Mobilab tests) replaces Investigations. */
  mobilabEnabled = false;
  private isReferringToNamco = false;
  @ViewChild(NamcoReferralOutComponent) private namcoReferral?: NamcoReferralOutComponent;
  @ViewChild(AbdmDoctorDocumentsComponent) private doctorDocuments?: AbdmDoctorDocumentsComponent;

  wantFollowUp: boolean | null = null;
  /** On a turn server the Type isn't asked and is always Telemedicine, as in the old Visit Summary. */
  private readonly defaultFollowUpType: string | null = environment.isTurnServer ? FOLLOW_UP_TYPE_TELEMEDICINE : null;
  followUpType: string | null = this.defaultFollowUpType;
  readonly followUpTypes = FOLLOW_UP_TYPES;
  /**
  * Follow-up Type (In person / Telemedicine) — same rule as the old Visit Summary for a normal doctor:
  * only with the "followUpType" feature on and not on a turn server. Drives both the selector and the
  * Type column, so the column is shown only when there is a Type to pick.
  */
  readonly followUpTypeEnabled = isFeaturePresent('followUpType') && !environment.isTurnServer;
  followUpDate = '';
  followUpTime: string | null = null;
  followUpReason = '';
  followUpUuid = '';
  savedFollowUpYes = false;
  followUpTimeSlots: string[] = [];
  readonly quickFollowUpDays = [3, 7, 10, 30];
  minFollowUpDate = followUpDateToString(new Date());

  private provider = getCacheData(true, doctorDetails.PROVIDER);

  constructor(
    private v2Service: VisitSummaryV2Service,
    private coreService: CoreService,
    private router: Router,
    private queueService: QueueService,
    private appConfigService: AppConfigService,
    private abdmService: AbdmService,
    private mobilabService: MobilabService
  ) {}

  /** HI types picked in the ABDM popup for the current share; sent when the visit is completed. */
  private abdmHiTypes: string[] = [];

  private isAiSectionOn(key: string): boolean {
    return this.appConfigService?.ai_llm?.[key] === true;
  }

  get showAiAdvice(): boolean {
    return this.isAiSectionOn('ai_ttx_advice');
  }

  get showAiTests(): boolean {
    return this.isAiSectionOn('ai_ttx_investigation');
  }

  get showAiReferral(): boolean {
    return this.isAiSectionOn('ai_ttx_referral');
  }

  get showAiFollowUp(): boolean {
    return this.isAiSectionOn('ai_ttx_followup');
  }

  private getPatientOpenMrsId(): string {
    const identifiers = (this.patientInfo as any)?.identifiers || [];
    const idf = identifiers.find((i: any) => i.identifierType?.display === 'OpenMRS ID');
    return idf?.identifier || '';
  }

  openMedicationPanelReport(): void {
    this.openReportIssue('ttx_medication', toMedicationPanelSuggestion(this.aiMedicationRaw, this.visitUuid || this.visit?.uuid));
  }

  openReportIssue(aiSurface: ReportAiIssueDialogData['aiSurface'], item?: any): void {
    const doctor = getCacheData(true, doctorDetails.PROVIDER);
    this.coreService.openReportAiIssueModal({
      visitUuid: this.visitUuid || this.visit?.uuid,
      doctorUuid: doctor?.uuid,
      patientUuid: this.patientUuid || this.visit?.patient?.uuid,
      aiSurface,
      suggestionRef: Array.isArray(item) ? undefined : item?.diagnosis || item?.name || item?.speciality || item?.duration || item?.reason || (typeof item === 'string' ? item : undefined),
      rawSuggestion: item,
      doctorName: getCacheData(true, doctorDetails.USER)?.person?.display,
      patientOpenMrsId: this.getPatientOpenMrsId(),
    }).subscribe();
  }

  /** Collapsed state per section, keyed like the sidebar ids without the "dn-" prefix. */
  collapsed: Record<string, boolean> = {};

  toggleSection(key: string): void {
    this.collapsed[key] = !this.collapsed[key];
  }

  /** Open a section (e.g. when it's picked from the sidebar). */
  expandSection(key: string): void {
    this.collapsed[key] = false;
    // With NAMCO referral on, the Referral section is the NAMCO Referral-Out card instead.
    if (key === 'referral') { this.namcoReferral?.expand(); }
    if (key === 'doctor-documents' && this.doctorDocuments) { this.doctorDocuments.collapsed = false; }
  }

  get whatsAppLink(): string | null {
    return this.v2Service.whatsAppLink(this.patientPhoneNo);
  }

  startKaleyraCall(): void {
    this.v2Service.startKaleyraCall(this.visit, this.hwPhoneNo);
  }

  answerAyuQuestion(q: AyuSuggestedQuestion, answer: string): void {
    q.answer = answer;
    q.editing = false;
  }

  editAyuQuestion(q: AyuSuggestedQuestion): void {
    q.editing = true;
  }

  saveAyuQuestions(): void {
    this.ayuSuggestedQuestions.forEach(q => { q.editing = false; });
    const notes = this.buildAyuNotes();
    if (!notes || !this.canWrite()) { return; }
    this.v2Service.saveInteractionNote(this.patientUuid, this.visitNoteUuid, notes, this.ayuNoteUuid).subscribe(res => {
      this.ayuNoteUuid = res?.uuid || this.ayuNoteUuid;
      this.ayuNoteValue = notes;
      this.loadAiDiagnosis(this.buildDdxNotes(), true);
    });
  }

  buildDdxNotes(): string {
    return [this.ayuNoteValue, ...this.outcomeNotes.map(n => stripAiNotePrefix(n?.value))]
      .map(v => String(v || '').trim())
      .filter(Boolean)
      .join('\n');
  }

  private rerunDdxForNotes(force = false): void {
    if (this.visitCompleted || !this.canWrite()) { return; }
    this.loadAiDiagnosis(this.buildDdxNotes(), true, force);
  }

  private maybeLoadInitialDdx(): void {
    if (!this.draftLoaded || !this.ayuLoaded) { return; }
    this.loadAiDiagnosis(this.buildDdxNotes());
  }

  private buildAyuNotes(): string {
    const answered = this.ayuSuggestedQuestions
      .filter(q => !!q.answer)
      .map(q => `${q.question} ${q.answer}`);
    return [...answered, this.ayuRefineText].filter(Boolean).join('\n');
  }

  savePatientInteraction(): void {
    if (!this.visitUuid || this.savingPatientInteraction || this.spokenToPatient === null) { return; }
    this.savingPatientInteraction = true;
    this.v2Service.savePatientInteraction(
      this.visitUuid, this.spokenToPatient ? 'Yes' : 'No', this.patientInteractionUuid
    ).subscribe({
      next: (res: any) => {
        this.patientInteractionUuid = res?.uuid || this.patientInteractionUuid;
        this.savedSpokenToPatient = this.spokenToPatient;
        this.savingPatientInteraction = false;
        this.coreService.showToast('success', 'Patient interaction saved', 'Saved', 'success-patient-interaction-toast');
      },
      error: () => {
        this.savingPatientInteraction = false;
        this.coreService.showToast('error', 'Could not save patient interaction', 'Error', 'error-patient-interaction-toast');
      }
    });
  }

  private loadPatientInteraction(): void {
    const attr = this.v2Service.getPatientInteraction(this.visit);
    this.patientInteractionUuid = attr.uuid;
    if (attr.value) {
      this.spokenToPatient = attr.value.toLowerCase() === 'yes';
      this.savedSpokenToPatient = this.spokenToPatient;
    }
  }

  private loadInteractionNote(): void {
    this.aiDiagnosisState = 'loading';
    this.ayuLoaded = false;
    this.v2Service.loadInteractionNote(this.patientUuid, this.visitUuid).subscribe({
      next: note => {
        this.ayuNoteUuid = note.uuid;
        this.ayuNoteValue = note.value;
        this.ayuLoaded = true;
        this.maybeLoadInitialDdx();
      },
      error: () => {
        this.ayuLoaded = true;
        this.maybeLoadInitialDdx();
      }
    });
  }

  ngOnInit(): void {
    this.diagnosisSearch$.pipe(
      debounceTime(DIAGNOSIS_SEARCH_DEBOUNCE_MS),
      distinctUntilChanged(),
      switchMap(term => term && term.length >= DIAGNOSIS_SEARCH_MIN_LENGTH ? this.v2Service.searchDiagnosis(term) : of([]))
    ).subscribe(results => {
      this.diagnosisResults = results;
      this.diagnosisSearching = false;
    });

    this.v2Service.getAdvicesList().subscribe(list => { this.adviceOptions = list; });
    this.v2Service.getTestsList().subscribe(list => { this.testOptions = list; });
    this.referralSpecialityOptions = this.v2Service.getReferralSpecialities();
    this.followUpTimeSlots = this.v2Service.getFollowUpTimeSlots();
    // The Referral Consent step only applies to the referring (non-NAMCO) doctor.
    this.namcoReferralEnabled = !!this.appConfigService?.namco_referral_section && !isNamcoDoctor(this.provider);
    this.updateMobilabEnabled();
    this.familyHistoryNotesEnabled = !!this.appConfigService?.patient_visit_summary?.family_history_notes;
    this.pastMedicalHistoryNotesEnabled = !!this.appConfigService?.patient_visit_summary?.past_medical_history_notes;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['visitCompleted'] && this.visitCompleted) {
      this.prescriptionShared = true;
    }
    if ((changes['visitUuid'] || changes['patientUuid'] || changes['visitNoteUuid']) && this.patientUuid && this.visitUuid) {
      this.loadDraft();
    }
    if (changes['visit'] && this.visit) {
      this.loadPatientInteraction();
      this.hwPhoneNo = this.v2Service.getHwPhoneNo(this.visit);
      this.updateMobilabEnabled();
    }
    // Once per visit: starting the visit note reloads the visit, which must not request the AI diagnosis twice.
    if ((changes['visit'] || changes['patientInfo']) && this.visit && this.patientInfo
      && this.aiDiagnosisVisitUuid !== this.visit.uuid) {
      this.aiDiagnosisVisitUuid = this.visit.uuid;
      this.loadInteractionNote();
    }
  }

  /** Mobilab Test section instead of Investigations: Mobilab is on and the patient is NCD eligible (Diabetes / Hypertension). */
  private updateMobilabEnabled(): void {
    this.mobilabEnabled = !!this.appConfigService?.mobilab_section && isNcdEligible((this.visit?.encounters || []) as any);
  }

  private loadDraft(): void {
    this.draftLoaded = false;
    this.v2Service.loadDraftNote(this.patientUuid, this.visitUuid, [this.visitNoteUuid].filter(Boolean)).subscribe({ next: draft => {
      this.addedDiagnoses = draft.diagnoses;
      this.addedMedicines = draft.medications;
      this.advices = draft.advices;
      this.tests = draft.tests;
      this.referrals = draft.referrals;
      this.outcomeNotes = draft.notes;
      this.historyNotes = { family: draft.familyHistoryNotes, pastMedical: draft.pastMedicalHistoryNotes };
      this.medInstructions = draft.additionalInstruction ? [draft.additionalInstruction] : [];
      if (draft.followUp) {
        this.wantFollowUp = draft.followUp.wantFollowUp;
        this.followUpDate = draft.followUp.date;
        this.followUpTime = draft.followUp.time || null;
        this.followUpReason = draft.followUp.reason;
        this.followUpType = draft.followUp.type || null;
        this.followUpUuid = draft.followUp.uuid;
        this.savedFollowUpYes = draft.followUp.wantFollowUp;
        this.followUpTimeSlots = this.v2Service.getFollowUpTimeSlots(this.followUpDate);
      }
      if (this.addedDiagnoses.length && !(this.visitCompleted && this.addedMedicines.length)) {
        this.loadAiTreatment();
      }
      this.draftLoaded = true;
      this.removeBlockedFollowUp(false);
      this.maybeLoadInitialDdx();
    }, error: () => {
      this.draftLoaded = true;
      this.maybeLoadInitialDdx();
    } });
  }

  private canWrite(): boolean {
    return !!(this.patientUuid && this.visitNoteUuid);
  }

  onDiagnosisSearch(term: string): void {
    this.diagnosisSearchTerm = term;
    if (!term || term.length < DIAGNOSIS_SEARCH_MIN_LENGTH) {
      this.diagnosisResults = [];
      this.diagnosisSearching = false;
    } else {
      this.diagnosisSearching = true;
    }
    this.diagnosisSearch$.next(term);
  }

  clearDiagnosisSearch(): void {
    this.onDiagnosisSearch('');
  }

  confidenceLabel(suggestion: { confidence: number | null }): string {
    return suggestion.confidence === null ? '' : `${suggestion.confidence}%`;
  }

  isDiagnosisSelected(name: string): boolean {
    return this.isDiagnosisPending(name) || this.isDiagnosisAdded(name);
  }

  private isDiagnosisPending(name: string): boolean {
    return this.selectedDiagnoses.some(d => d.name.toLowerCase() === name.toLowerCase());
  }

  private isDiagnosisAdded(name: string): boolean {
    return this.addedDiagnoses.some(d => d.name.toLowerCase() === name.toLowerCase());
  }

  toggleAiSuggestion(suggestion: AiDiagnosisSuggestion): void {
    this.toggleSelectedDiagnosis(suggestion.name, 'ai');
  }

  toggleSearchResult(option: DiagnosisOption): void {
    this.toggleSelectedDiagnosis(option.name, 'manual', option.code || DEFAULT_DIAGNOSIS_CODE);
  }

  private toggleSelectedDiagnosis(name: string, source: 'ai' | 'manual', code = DEFAULT_DIAGNOSIS_CODE): void {
    if (this.isDiagnosisAdded(name)) {
      this.coreService.showToast('warning', 'Diagnosis already added, please add another diagnosis.', 'Already Added', 'warning-diagnosis-toast');
      return;
    }
    const index = this.selectedDiagnoses.findIndex(d => d.name.toLowerCase() === name.toLowerCase());
    if (index > -1) {
      this.selectedDiagnoses.splice(index, 1);
      return;
    }
    this.selectedDiagnoses.push({ name, code, source, type: DEFAULT_DIAGNOSIS_TYPE, status: DEFAULT_DIAGNOSIS_STATUS });
  }

  get visibleDxGroups(): AiDiagnosisGroup[] {
    return this.showAllDxGroups ? this.aiDiagnosisGroups : this.aiDiagnosisGroups.slice(0, 3);
  }

  toggleToSeparate(family: string): void {
    if (this.openToSeparate.has(family)) { this.openToSeparate.delete(family); } else { this.openToSeparate.add(family); }
  }

  private resetDxGroupView(): void {
    this.showAllDxGroups = false;
    this.openToSeparate.clear();
  }

  toSeparateLabel(item: { ask: string }): string {
    return item.ask.toLowerCase().startsWith('absent:') ? `Ask if ${item.ask.slice(7).trim()} is absent` : `Ask about ${item.ask}`;
  }

  toggleWhy(suggestion: AiDiagnosisSuggestion, event: Event): void {
    event.stopPropagation();
    this.whySuggestion = this.whySuggestion === suggestion ? null : suggestion;
  }

  removeSelectedDiagnosis(index: number): void {
    this.selectedDiagnoses.splice(index, 1);
  }

  submitSelectedDiagnoses(): void {
    if (!this.canWrite() || !this.selectedDiagnoses.length) { return; }
    const saves = [...this.selectedDiagnoses].map(dx => {
      const payload = { name: dx.name, type: dx.type, status: dx.status, code: dx.code || DEFAULT_DIAGNOSIS_CODE };
      return this.v2Service.saveDiagnosis(this.patientUuid, this.visitNoteUuid, payload).pipe(tap(res => {
        this.addedDiagnoses.push({ ...payload, uuid: res?.uuid || '' });
        const index = this.selectedDiagnoses.findIndex(d => d.name === dx.name);
        if (index > -1) { this.selectedDiagnoses.splice(index, 1); }
      }));
    });
    // Once saved: send all the visit's diagnoses + the AI list to /ddx/manual (as the old Visit Summary
    // does when new diagnoses are saved), then refresh the AI medication for the new diagnoses.
    forkJoin(saves).subscribe(() => {
      this.sendManualDiagnoses();
      this.loadAiTreatment();
    });
  }

  private sendManualDiagnoses(): void {
    // Not sent when diagnoses are captured as secondary-level free text (old dp_diagnosis_secondary).
    if (isFeaturePresent('dp_diagnosis_secondary')) { return; }
    this.v2Service.sendManualDiagnoses(this.visitUuid, this.addedDiagnoses, this.aiDiagnosisRaw).subscribe();
  }

  private loadAiTreatment(): void {
    const diagnosis = this.addedDiagnoses.map(d => d.name).join(', ');
    if (!diagnosis || !this.visit || !this.patientInfo) { return; }
    this.aiMedicationState = 'loading';
    this.aiTreatmentSub?.unsubscribe();
    this.aiTreatmentSub = this.v2Service.loadAiTreatment(this.patientInfo, this.visit, diagnosis, this.visitCompleted).subscribe({
      next: result => {
        this.aiMedicationSuggestions = result.medicines;
        this.aiMedicationRaw = result.rawMedicines || [];
        this.aiAdvices = result.advices;
        this.aiTests = result.tests;
        this.aiReferrals = result.referrals;
        this.aiFollowUps = result.followUps;
        this.aiMedicationState = 'ready';
      },
      error: () => {
        this.aiMedicationState = 'error';
      }
    });
  }

  addDiagnosisManually(): void {
    this.aiDiagnosisState = 'ready';
    this.aiSuggestions = [];
    this.aiDiagnosisGroups = [];
    this.resetDxGroupView();
    this.aiClinicalSummary = '';
    this.aiResponseReceived = false;
  }

  retryAiDiagnosis(): void {
    this.loadAiDiagnosis(this.buildDdxNotes(), true);
  }

  private loadAiDiagnosis(notes = '', recompute = false, force = false): void {
    if (!this.visit || !this.patientInfo) { return; }
    this.aiDiagnosisState = 'loading';
    this.aiResponseReceived = false;
    this.aiDiagnosisSub?.unsubscribe();
    this.aiDiagnosisSub = this.v2Service.loadAiDiagnosis(this.patientInfo, this.visit, notes, this.visitCompleted, recompute, force).subscribe({
      next: result => {
        this.aiResponseReceived = true;
        this.aiClinicalSummary = result.summary;
        this.aiSuggestions = result.suggestions;
        this.aiDiagnosisGroups = this.isAiSectionOn('ai_ddx_grouped') ? (result.groups || []) : [];
        this.resetDxGroupView();
        this.aiDiagnosisRaw = result.raw || [];
        this.ayuSuggestedQuestions = result.questions;
        this.aiDiagnosisState = 'ready';
      },
      error: () => {
        this.aiDiagnosisState = 'error';
      }
    });
  }

  editDiagnosis(index: number): void {
    const dx = this.addedDiagnoses[index];
    if (!dx || this.isDiagnosisPending(dx.name)) { return; }
    const pullIntoEditor = () => {
      this.addedDiagnoses.splice(index, 1);
      this.selectedDiagnoses.push({
        name: dx.name,
        code: dx.code || DEFAULT_DIAGNOSIS_CODE,
        source: 'manual',
        type: dx.type,
        status: dx.status
      });
    };
    if (dx.uuid) {
      this.v2Service.deleteObs(dx.uuid).subscribe(() => {
        pullIntoEditor();
        this.removeManualDiagnoses([dx.name]);
      });
      return;
    }
    pullIntoEditor();
  }

  deleteDiagnosis(index: number, uuid?: string): void {
    const name = this.addedDiagnoses[index]?.name;
    this.v2Service.removeDraftItem(this.addedDiagnoses, index, uuid, () => {
      if (uuid) { this.removeManualDiagnoses([name]); }
    });
  }

  private removeManualDiagnoses(names: string[]): void {
    if (isFeaturePresent('dp_diagnosis_secondary')) { return; }
    this.v2Service.removeManualDiagnoses(this.visitUuid, names).subscribe();
  }

  get medicationPanelState(): AiMedicationState {
    const hasDiagnosis = this.selectedDiagnoses.length > 0 || this.addedDiagnoses.length > 0;
    return !hasDiagnosis && this.aiMedicationState === 'ready' ? 'no-diagnosis' : this.aiMedicationState;
  }

  get canSubmitMedicines(): boolean {
    return this.selectedMedicines.length > 0 &&
      this.selectedMedicines.every(m => !!m.timing && !!m.strength && !!m.days);
  }

  isMedicineSelected(name: string): boolean {
    return this.isMedicinePending(name) || this.isMedicineAdded(name);
  }

  private isMedicinePending(name: string): boolean {
    return this.selectedMedicines.some(m => m.drug.toLowerCase() === name.toLowerCase());
  }

  private isMedicineAdded(name: string): boolean {
    return this.addedMedicines.some(m => m.drug.toLowerCase() === name.toLowerCase());
  }

  toggleAiMedication(suggestion: AiMedicationSuggestion): void {
    this.toggleSelectedMedicine(suggestion.name, 'ai', suggestion);
  }

  onMedicineSearch(term: string): void {
    this.medicineSearchTerm = term;
    const query = (term || '').trim().toLowerCase();
    // Turn Server on (admin config): search from 1 letter, as the old page. Otherwise unchanged (2).
    if (query.length < this.v2Service.searchMinLength(MEDICINE_SEARCH_MIN_LENGTH)) {
      this.medicineResults = [];
      return;
    }
    const starts = this.drugOptions.filter(d => d.toLowerCase().startsWith(query));
    const contains = this.drugOptions.filter(d => !d.toLowerCase().startsWith(query) && d.toLowerCase().includes(query));
    this.medicineResults = [...starts, ...contains].slice(0, MEDICINE_SEARCH_MAX_RESULTS);
    if (!this.medicineResults.some(d => d.toLowerCase() === query)) {
      this.medicineResults.push(term.trim());
    }
  }

  clearMedicineSearch(): void {
    this.onMedicineSearch('');
  }

  toggleMedicineResult(name: string): void {
    this.toggleSelectedMedicine(name, 'manual');
  }

  private toggleSelectedMedicine(drug: string, source: 'ai' | 'manual', suggestion?: AiMedicationSuggestion): void {
    if (this.isMedicineAdded(drug)) {
      this.coreService.showToast('warning', 'Medicine already added, please add another medicine.', 'Already Added', 'warning-medicine-toast');
      return;
    }
    const index = this.selectedMedicines.findIndex(m => m.drug.toLowerCase() === drug.toLowerCase());
    if (index > -1) {
      this.selectedMedicines.splice(index, 1);
      return;
    }
    this.selectedMedicines.push({
      drug,
      source,
      timing: suggestion?.timing || '',
      strength: suggestion?.strength || '',
      days: suggestion?.days || '',
      durationUnit: suggestion?.durationUnit || DEFAULT_MEDICINE_DURATION_UNIT,
      remarks: suggestion?.remarks || null,
      editing: !suggestion?.timing || !suggestion?.strength || !suggestion?.days
    });
  }

  toggleMedicationWhy(suggestion: AiMedicationSuggestion, event: Event): void {
    event.stopPropagation();
    this.whyMedication = this.whyMedication === suggestion ? null : suggestion;
  }


  cancelMedicineEdit(index: number): void {
    const m = this.selectedMedicines[index];
    if (!m) { return; }
    if (m.uuid) {
      this.restoreEditedMedicine(index);
      return;
    }
    if (!m.timing && !m.strength && !m.days && !m.remarks) {
      this.selectedMedicines.splice(index, 1);
      return;
    }
    m.editing = false;
  }

  removeSelectedMedicine(index: number): void {
    if (this.selectedMedicines[index]?.uuid) {
      this.restoreEditedMedicine(index);
      return;
    }
    this.selectedMedicines.splice(index, 1);
  }

  submitSelectedMedicines(): void {
    if (!this.canWrite() || !this.canSubmitMedicines) { return; }
    const batch = [...this.selectedMedicines];
    const hasNew = batch.some(m => !m.uuid);
    const saves = batch.map(m => {
      const med = {
        drug: m.drug,
        dose: m.strength,
        frequency: m.timing,
        durationNo: m.days,
        durationUnit: m.durationUnit || DEFAULT_MEDICINE_DURATION_UNIT,
        instructRemark: m.remarks || ''
      };
      return this.v2Service.saveMedication(this.patientUuid, this.visitNoteUuid, med, m.uuid || undefined).pipe(tap(res => {
        const saved = { ...med, uuid: res?.uuid || m.uuid || '' };
        if (m.uuid) {
          this.addedMedicines.splice(Math.min(m.addedIndex ?? this.addedMedicines.length, this.addedMedicines.length), 0, saved);
        } else {
          this.addedMedicines.push(saved);
        }
        const index = this.selectedMedicines.indexOf(m);
        if (index > -1) { this.selectedMedicines.splice(index, 1); }
      }));
    });
    // Once saved: when new medications were added, send all the visit's medications + the AI list to
    // /ttx/manual (as the old Visit Summary does); editing an existing one doesn't send.
    forkJoin(saves).subscribe(() => {
      if (hasNew) {
        this.v2Service.sendManualTreatment(this.visitUuid, this.addedMedicines, this.aiMedicationRaw).subscribe();
      }
    });
  }

  addMedicationManually(): void {
    this.aiMedicationState = 'ready';
    this.aiMedicationSuggestions = [];
  }

  retryAiMedication(): void {
    this.loadAiTreatment();
  }

  editMedicine(index: number): void {
    const m = this.addedMedicines[index];
    if (!m || this.selectedMedicines.some(s => s.uuid && s.uuid === m.uuid)) { return; }
    this.addedMedicines.splice(index, 1);
    // The card edits only the no. of days, so a saved '2 Weeks' opens as 14 days.
    const duration = this.v2Service.toDurationInDays(m.durationNo, m.durationUnit);
    this.selectedMedicines.push({
      drug: m.drug,
      source: 'manual',
      timing: m.frequency || '',
      strength: m.dose || '',
      days: duration.durationNo,
      durationUnit: duration.durationUnit || DEFAULT_MEDICINE_DURATION_UNIT,
      remarks: m.instructRemark || null,
      editing: true,
      uuid: m.uuid,
      addedIndex: index
    });
  }

  private restoreEditedMedicine(index: number): void {
    const m = this.selectedMedicines[index];
    if (!m?.uuid) { return; }
    this.selectedMedicines.splice(index, 1);
    const original = {
      drug: m.drug, dose: m.strength, frequency: m.timing, durationNo: m.days,
      durationUnit: m.durationUnit || '', instructRemark: m.remarks || '', uuid: m.uuid
    };
    this.addedMedicines.splice(Math.min(m.addedIndex ?? this.addedMedicines.length, this.addedMedicines.length), 0, original);
  }

  deleteMedicine(index: number, uuid?: string): void {
    this.v2Service.removeDraftItem(this.addedMedicines, index, uuid);
  }

  toggleBundle(bundle: AdviceBundle): void {
    this.openBundle = this.openBundle === bundle ? null : bundle;
  }

  isAdviceSelected(value: string): boolean {
    return this.selectedAdvices.includes(value) || this.advices.some(a => a.value === value);
  }

  toggleAdvice(value: string): void {
    if (this.advices.some(a => a.value === value)) {
      this.coreService.showToast('warning', 'Advice already added, please add another advice.', 'Already Added', 'warning-advice-toast');
      return;
    }
    const index = this.selectedAdvices.indexOf(value);
    if (index > -1) {
      this.selectedAdvices.splice(index, 1);
    } else {
      this.selectedAdvices.push(value);
    }
  }

  onAdviceSearch(term: string): void {
    this.adviceSearchTerm = term;
    const query = (term || '').trim().toLowerCase();
    if (query.length < this.v2Service.searchMinLength(ADVICE_SEARCH_MIN_LENGTH)) {
      this.adviceResults = [];
      return;
    }
    const starts = this.adviceOptions.filter(a => a.toLowerCase().startsWith(query));
    const contains = this.adviceOptions.filter(a => !a.toLowerCase().startsWith(query) && a.toLowerCase().includes(query));
    this.adviceResults = [...starts, ...contains].slice(0, ADVICE_SEARCH_MAX_RESULTS);
    if (!this.adviceResults.some(a => a.toLowerCase() === query)) {
      this.adviceResults.push(term.trim());
    }
  }

  clearAdviceSearch(): void {
    this.onAdviceSearch('');
  }

  removeSelectedAdvice(index: number): void {
    this.selectedAdvices.splice(index, 1);
  }

  addAdvice(): void {
    if (!this.selectedAdvices.length || !this.canWrite()) { return; }
    [...this.selectedAdvices].forEach(value => {
      this.v2Service.saveAdvice(this.patientUuid, this.visitNoteUuid, value).subscribe(res => {
        this.advices.push({ value, uuid: res?.uuid || '' });
        const index = this.selectedAdvices.indexOf(value);
        if (index > -1) { this.selectedAdvices.splice(index, 1); }
      });
    });
  }

  deleteAdvice(index: number, uuid?: string): void {
    this.v2Service.removeDraftItem(this.advices, index, uuid);
  }

  cancelAdvice(): void {
    this.clearAdviceSearch();
    this.selectedAdvices = [];
    this.openBundle = null;
  }

  isTestAdded(value: string): boolean {
    return this.tests.some(t => t.value.trim().toLowerCase() === value.trim().toLowerCase());
  }

  isTestSelected(value: string): boolean {
    return this.selectedTests.some(t => t.toLowerCase() === value.toLowerCase()) || this.isTestAdded(value);
  }

  toggleTest(value: string): void {
    if (this.isTestAdded(value)) {
      this.coreService.showToast('warning', 'Test already added, please add another test.', 'Already Added', 'warning-test-toast');
      return;
    }
    const index = this.selectedTests.findIndex(t => t.toLowerCase() === value.toLowerCase());
    if (index > -1) {
      this.selectedTests.splice(index, 1);
    } else {
      this.selectedTests.push(value);
    }
  }

  onTestSearch(term: string): void {
    this.testSearchTerm = term;
    this.testResults = this.v2Service.searchOptions(this.testOptions, term);
  }

  clearTestSearch(): void {
    this.onTestSearch('');
  }

  removeSelectedTest(index: number): void {
    this.selectedTests.splice(index, 1);
  }

  namcoDecision: string | null = null;
  namcoConsent: string | null = null;

  get isFollowUpBlocked(): boolean {
    return this.namcoReferralEnabled && this.namcoDecision === REFERRAL_DECISION_NAMCO && this.namcoConsent === REFERRAL_CONSENT_YES;
  }

  onNamcoDecisionChange(state: { decision: string | null; consent: string | null }): void {
    this.namcoDecision = typeof state?.decision === 'string' ? state.decision : null;
    this.namcoConsent = typeof state?.consent === 'string' ? state.consent : null;
    this.removeBlockedFollowUp(true);
  }

  private removeBlockedFollowUp(notify: boolean): void {
    if (!this.isFollowUpBlocked || !this.draftLoaded || this.prescriptionShared || !this.canWrite()) { return; }
    if (this.followUpUuid && this.savedFollowUpYes) {
      const uuid = this.followUpUuid;
      this.v2Service.deleteObs(uuid).subscribe({
        next: () => {
          if (this.followUpUuid === uuid) { this.clearFollowUp(); }
          if (notify) { this.showFollowUpRemovedToast(); }
        },
        error: () => console.warn('Blocked follow-up could not be deleted', { visitUuid: this.visitUuid })
      });
    } else if (!this.followUpUuid && this.wantFollowUp) {
      this.clearFollowUp();
    }
  }

  private showFollowUpRemovedToast(): void {
    this.coreService.showToast('warning', 'Follow-up is not applicable for a Namco referral, so it has been removed.', 'Follow-up Removed', 'warning-follow-up-removed-toast');
  }

  applyAiReferral(referral: { speciality: string; facility: string; priority: string; reason: string }): void {
    this.newReferral = {
      speciality: referral.speciality || null,
      facility: referral.facility || null,
      priority: this.newReferral.priority,
      reason: referral.reason || ''
    };
  }

  isAiFollowUpAdded(followUp: AiFollowUp): boolean {
    if (!followUp || !this.followUpUuid || !this.savedFollowUpYes) { return false; }
    const reason = typeof followUp.reason === 'string' ? followUp.reason.trim().toLowerCase() : '';
    const saved = typeof this.followUpReason === 'string' ? this.followUpReason.trim().toLowerCase() : '';
    return !!reason && reason === saved;
  }

  toggleAiFollowUp(followUp: AiFollowUp): void {
    if (this.isAiFollowUpAdded(followUp)) {
      if (this.isFollowUpBlocked || this.prescriptionShared || !this.canWrite()) { return; }
      this.deleteFollowUp();
      return;
    }
    this.applyAiFollowUp(followUp);
  }

  applyAiFollowUp(followUp: AiFollowUp): void {
    if (!followUp || this.isFollowUpBlocked || this.prescriptionShared || !this.canWrite()) { return; }
    if (this.followUpUuid && this.savedFollowUpYes) {
      this.coreService.showToast('warning', 'Remove the saved follow-up to use this suggestion.', 'Follow-up Saved', 'warning-ai-follow-up-saved-toast');
      return;
    }
    if (this.followUpUuid) {
      const uuid = this.followUpUuid;
      this.v2Service.deleteObs(uuid).subscribe({
        next: () => {
          if (this.followUpUuid !== uuid) { return; }
          this.clearFollowUp();
          this.prefillFollowUp(followUp);
        },
        error: () => console.warn('Saved no-follow-up could not be deleted', { visitUuid: this.visitUuid })
      });
      return;
    }
    this.prefillFollowUp(followUp);
  }

  private prefillFollowUp(followUp: AiFollowUp): void {
    this.wantFollowUp = true;
    const reason = typeof followUp.reason === 'string' ? followUp.reason.trim() : '';
    if (reason) { this.followUpReason = reason; }
    const days = this.parseFollowUpDays(followUp);
    if (days === null || this.followUpDate) { return; }
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() + days);
    const value = followUpDateToString(date);
    if (value < this.minFollowUpDate) { return; }
    this.followUpDate = value;
    this.onFollowUpDateChange();
  }

  private parseFollowUpDays(followUp: AiFollowUp): number | null {
    const match = typeof followUp.duration === 'string' ? followUp.duration.match(/(\d+)\s*(day|week|month)s?/i) : null;
    if (!match) { return null; }
    const unit = match[2].toLowerCase();
    const days = Number(match[1]) * (unit === 'week' ? 7 : unit === 'month' ? 30 : 1);
    return Number.isFinite(days) ? days : null;
  }

  /** Save every selected test (like "Add Advice"). */
  addTest(): void {
    if (!this.selectedTests.length || !this.canWrite()) { return; }
    [...this.selectedTests].forEach(value => {
      this.v2Service.saveTest(this.patientUuid, this.visitNoteUuid, value).subscribe(res => {
        this.tests.push({ value, uuid: res?.uuid || '' });
        const index = this.selectedTests.indexOf(value);
        if (index > -1) { this.selectedTests.splice(index, 1); }
      });
    });
    this.clearTestSearch();
  }

  deleteTest(index: number, uuid?: string): void {
    this.v2Service.removeDraftItem(this.tests, index, uuid);
  }

  cancelTest(): void {
    this.clearTestSearch();
    this.selectedTests = [];
  }

  addReferral(): void {
    if (!this.newReferral.speciality || !this.canWrite()) { return; }
    if (this.referrals.find(r => r.speciality === this.newReferral.speciality)) {
      this.coreService.showToast('warning', 'Referral already added, please add another referral.', 'Already Added', 'warning-referral-toast');
      return;
    }
    const ref = {
      speciality: this.newReferral.speciality || '',
      facility: this.newReferral.facility || '',
      priority: this.newReferral.priority || '',
      reason: this.newReferral.reason || ''
    };
    this.v2Service.saveReferral(this.patientUuid, this.visitNoteUuid, ref).subscribe(res => {
      this.referrals.push({ ...ref, uuid: res?.uuid || '' });
      this.cancelReferral();
    });
  }

  deleteReferral(index: number, uuid?: string): void {
    this.v2Service.removeDraftItem(this.referrals, index, uuid);
  }

  cancelReferral(): void {
    this.newReferral = { speciality: null, facility: null, priority: DEFAULT_REFERRAL_PRIORITY, reason: '' };
  }

  addNote(): void {
    if (!this.newNoteText || !this.canWrite()) { return; }
    const value = this.newNoteText;
    this.v2Service.saveNote(this.patientUuid, this.visitNoteUuid, value).subscribe(res => {
      this.outcomeNotes.push({ value, uuid: res?.uuid || '' });
      this.newNoteText = '';
      this.rerunDdxForNotes();
    });
  }

  deleteNote(index: number, uuid?: string): void {
    this.v2Service.removeDraftItem(this.outcomeNotes, index, uuid, () => this.rerunDdxForNotes(true));
  }

  cancelNote(): void {
    this.newNoteText = '';
  }

  addHistoryNote(kind: HistoryNoteKind): void {
    const value = this.newHistoryNoteText[kind];
    if (!value?.trim() || !this.canWrite()) { return; }
    const save$ = kind === 'family'
      ? this.v2Service.saveFamilyHistoryNote(this.patientUuid, this.visitNoteUuid, value)
      : this.v2Service.savePastMedicalHistoryNote(this.patientUuid, this.visitNoteUuid, value);
    save$.subscribe(res => {
      this.historyNotes[kind].push({ value, uuid: res?.uuid || '' });
      this.newHistoryNoteText[kind] = '';
    });
  }

  deleteHistoryNote(kind: HistoryNoteKind, index: number, uuid?: string): void {
    this.v2Service.removeDraftItem(this.historyNotes[kind], index, uuid);
  }

  cancelHistoryNote(kind: HistoryNoteKind): void {
    this.newHistoryNoteText[kind] = '';
  }

  addMedInstruction(): void {
    if (!this.medInstructionText?.trim() || !this.canWrite() || this.savingMedInstruction) { return; }
    const value = this.medInstructionText;
    this.savingMedInstruction = true;
    this.v2Service.saveAdditionalInstruction(this.patientUuid, this.visitNoteUuid, value, this.medInstructions[0] || null)
      .pipe(finalize(() => { this.savingMedInstruction = false; }))
      .subscribe(saved => {
        this.medInstructions = [saved];
        this.medInstructionText = '';
      });
  }

  deleteMedInstruction(index: number, uuid?: string): void {
    this.v2Service.removeDraftItem(this.medInstructions, index, uuid);
  }

  cancelMedInstruction(): void {
    this.medInstructionText = '';
  }

  saveFollowUp(): void {
    if (!this.canWrite()) { return; }
    if (this.wantFollowUp === null) { return; }
    if (!this.wantFollowUp) {
      // Saved "No" shows in the follow-up table with "-" for type/date/time/reason, as in the old UI.
      this.followUpType = this.defaultFollowUpType;
      this.followUpDate = '';
      this.followUpTime = null;
      this.followUpReason = '';
      this.v2Service.saveNoFollowUp(this.patientUuid, this.visitNoteUuid, this.followUpUuid || undefined)
        .subscribe(res => {
          this.followUpUuid = res?.uuid || this.followUpUuid;
          this.savedFollowUpYes = false;
        });
      return;
    }
    if (!this.followUpDate) { return; }
    const fu = {
      date: this.followUpDate,
      time: this.followUpTime || '',
      reason: this.followUpReason || '',
      type: this.followUpType || ''
    };
    this.v2Service.saveFollowUp(this.patientUuid, this.visitNoteUuid, fu, this.followUpUuid || undefined)
      .subscribe(res => {
        this.followUpUuid = res?.uuid || this.followUpUuid;
        this.savedFollowUpYes = true;
      });
  }

  applyQuickFollowUp(days: number): void {
    const date = new Date();
    date.setDate(date.getDate() + days);
    this.followUpDate = date.toISOString().slice(0, 10);
    this.onFollowUpDateChange();
  }

  isQuickFollowUpActive(days: number): boolean {
    if (!this.followUpDate) { return false; }
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date.toISOString().slice(0, 10) === this.followUpDate;
  }

  onFollowUpDateChange(): void {
    this.followUpTimeSlots = this.v2Service.getFollowUpTimeSlots(this.followUpDate);
    if (this.followUpTime && !this.followUpTimeSlots.includes(this.followUpTime)) {
      this.followUpTime = null;
    }
  }

  deleteFollowUp(): void {
    if (!this.followUpUuid) { return; }
    this.v2Service.deleteObs(this.followUpUuid).subscribe(() => this.clearFollowUp());
  }

  private clearFollowUp(): void {
    this.followUpUuid = '';
    this.savedFollowUpYes = false;
    this.wantFollowUp = null;
    this.followUpType = this.defaultFollowUpType;
    this.followUpDate = '';
    this.followUpTime = null;
    this.followUpReason = '';
  }

  /** A Namco referral was saved: follow-up doesn't apply, so remove one already chosen and say why. */
  onNamcoSelected(): void {
    if (!this.wantFollowUp) { return; }
    if (this.followUpUuid) { this.deleteFollowUp(); } else { this.clearFollowUp(); }
    this.coreService.showToast('warning', 'Follow-up is not applicable for a Namco referral, so it has been removed.', 'Follow-up Removed', 'warning-follow-up-removed-toast');
  }

  /** Opens the shared prescription (same view as V1's "View Prescription"). */
  viewPrescription(): void {
    this.coreService.openVisitPrescriptionModal({ uuid: this.visitUuid });
  }

  sharePrescription(): void {
    if (!this.canWrite()) { return; }
    if (!this.addedDiagnoses.length) {
      this.coreService.showToast('warning', 'Diagnosis not added', 'Diagnosis Required', 'warning-diagnosis-required-toast');
      return;
    }
    if (this.namcoReferral && !this.namcoReferral.validateForShare()) { return; }
    const namcoReferral = this.namcoReferral?.confirmedNamcoReferral || null;
    // Mobilab tests not booked yet: shown in the Share dialog, booked on its Confirm (one Confirm, like the NAMCO referral)
    const mobilabBooking = this.mobilabEnabled ? this.mobilabService.pendingBooking(this.tests) : null;
    // ABDM: popup opens only if ABDM M2 is on (abha_section + abdmM2 feature) and the patient has ABHA number + ABHA address;
    // otherwise (or on visit already completed / NAMCO referral) it emits [] and share continues.
    this.abdmService.resolveAbhaDetails(this.patientInfo, this.visit?.attributes);
    this.abdmHiTypes = [];
    this.abdmService.selectHiTypes(this.getAbdmCareContextData(), !!this.visitCompleted || !!namcoReferral).pipe(
      filter((hiTypes) => hiTypes !== null), // doctor closed the ABDM popup -> abort share
      tap((hiTypes) => this.abdmHiTypes = hiTypes),
      switchMap(() => this.coreService.openSharePrescriptionConfirmModal({ namcoReferral, mobilabBooking })),
      switchMap((confirmed: boolean) => confirmed && mobilabBooking
        ? this.mobilabService.book(this.visit, this.tests).pipe(
          tap(tests => this.tests = tests), // booked tests are now marked (and may have new obs uuids)
          map(() => true))
        : of(confirmed))
    ).subscribe((confirmed: boolean) => {
      if (!confirmed) { return; }
      if (namcoReferral) {
        this.referToNamco(namcoReferral);
      } else {
        this.completeVisitAndShare();
      }
    });
  }

  /**
  * Route the visit to the NAMCO specialist (Referral encounter + Routing Specialization)
  * instead of completing it.
  */
  private referToNamco(namcoReferral: DraftReferral): void {
    if (this.isReferringToNamco) { return; }
    this.isReferringToNamco = true;
    this.v2Service.createNamcoReferralEncounter(this.visit, this.provider?.uuid, namcoReferral.speciality)
      .pipe(finalize(() => { this.isReferringToNamco = false; }))
      .subscribe({
        next: (referralEncounter) => {
          if (!referralEncounter) { this.completeVisitAndShare(); return; }
          this.visitReferred = true;
          this.prescriptionShared = true;
          this.coreService.openSharePrescriptionSuccessModal({ isReferral: true }).subscribe((result: string | boolean) => {
            if (result === 'view') {
              this.coreService.openVisitPrescriptionModal({ uuid: this.visitUuid });
            } else if (result === 'dashboard') {
              this.router.navigate(['/dashboard']);
            }
          });
        },
        error: () => {
          this.coreService.openSharePrescriptionErrorModal({
            msg: 'Unable to send the referral due to poor network connection. Please try again or come back later',
            confirmBtnText: 'Try again'
          }).subscribe((retry: boolean) => {
            if (retry) { this.referToNamco(namcoReferral); }
          });
        }
      });
  }

  private completeVisitAndShare(): void {
    // Turn, Update Prescription (same as the old visit summary): send the prescription to the
    // patient on WhatsApp again, without a new visit-complete encounter.
    if (this.layout.enabled && this.visitCompleted) {
      this.v2Service.notifyTurnAndEndVisit(this.visitUuid, true, () => this.visitEnded = true);
      this.openShareSuccessModal();
      return;
    }
    this.v2Service.completeVisit(this.visitUuid, this.patientUuid, this.provider).subscribe({
      next: (res) => {
        if (!res) { this.showSharePrescriptionError(); return; }
        this.prescriptionShared = true;
        this.visitCompleted = true;
        this.queueService.markPrescriptionShared(this.visitUuid).subscribe();
        // Turn: notify the patient on WhatsApp, then end the visit once Turn has answered.
        this.v2Service.notifyTurnAndEndVisit(this.visitUuid, false, () => this.visitEnded = true);
        // ABDM: link this visit's care context with the selected HI types
        this.abdmService.linkVisitToABDM({ visit: this.visit, patient: this.patientInfo, encounterUuid: res.uuid, hiTypes: this.abdmHiTypes });
        // Turn: doctor intake feedback first (skipped elsewhere), then the success modal.
        this.coreService.openDoctorIntakeFeedbackModal({
          visitUuid: this.visitUuid,
          patientUuid: this.patientUuid,
          doctorUuid: this.provider?.uuid,
        }).subscribe(() => this.openShareSuccessModal());
      },
      error: () => this.showSharePrescriptionError()
    });
  }

  private openShareSuccessModal(): void {
    this.coreService.openSharePrescriptionSuccessModal().subscribe((result: string | boolean) => {
      if (result === 'view') {
        this.coreService.openVisitPrescriptionModal({ uuid: this.visitUuid });
      } else if (result === 'dashboard') {
        this.router.navigate(['/dashboard']);
      }
    });
  }

  /**
   * ABDM: visit data previewed in the HI-type selection popup
   * @returns {AbdmCareContextData}
   */
  private getAbdmCareContextData(): AbdmCareContextData {
    return {
      visit: this.visit,
      patient: this.patientInfo,
      provider: this.provider,
      vitals: (this.visit?.encounters as any[])?.find((e) => e?.encounterType?.display === visitTypes.VITALS)?.obs ?? [],
      diagnosis: this.addedDiagnoses.map((d) => ({ diagnosisName: d.name, diagnosisType: d.type, diagnosisStatus: d.status })),
      medicines: this.addedMedicines,
      tests: this.tests,
      advices: this.advices,
      followUp: {
        wantFollowUp: this.wantFollowUp === null ? null : (this.wantFollowUp ? 'Yes' : 'No'),
        followUpDate: this.followUpDate,
        followUpTime: this.followUpTime,
        followUpReason: this.followUpReason
      }
    };
  }

  private showSharePrescriptionError(): void {
    this.coreService.openSharePrescriptionErrorModal({
      msg: 'Unable to send prescription due to poor network connection. Please try again or come back later',
      confirmBtnText: 'Try again'
    }).subscribe((retry: boolean) => {
      if (retry) { this.completeVisitAndShare(); }
    });
  }

  private removeItem(list: { uuid?: string }[], index: number, uuid?: string): void {
    if (uuid) {
      this.v2Service.deleteObs(uuid).subscribe(() => list.splice(index, 1));
    } else {
      list.splice(index, 1);
    }
  }
}
