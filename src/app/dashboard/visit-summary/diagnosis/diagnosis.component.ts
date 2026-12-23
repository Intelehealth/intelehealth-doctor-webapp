import { CommonModule } from '@angular/common';
import { Component, Input, OnInit, NO_ERRORS_SCHEMA, ViewChild, OnDestroy, AfterViewInit, Output, EventEmitter, OnChanges, SimpleChanges } from '@angular/core';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators, FormControl } from '@angular/forms';
import { MatExpansionModule } from '@angular/material/expansion';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { NgSelectModule } from '@ng-select/ng-select';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, of, Subject } from 'rxjs';
import { AiddxLibraryModule, AiddxService, AiTxService, AillmddxComponent, AillmtxMedicationComponent, AillmtxAdviceComponent, AillmtxTestComponent, AillmtxFollowupComponent, AillmtxReferralComponent, ENVIRONMENT, CONFIG_SERVICE } from 'aiddx-library';
import { stripAiNotePrefix } from 'src/app/utils/voice-transcript';
import { isSakshamaStudyOn } from 'src/app/utils/sakshama-flags';
import { getCacheData, isFeaturePresent, getSourceEncounterUuids } from 'src/app/utils/utility-functions';
import { environment } from 'src/environments/environment';
import { AppConfigService } from 'src/app/services/app-config.service';
import { DiagnosticModel, DropdownItemModel, EncounterModel, ObsApiResponseModel, ObsModel, ReferralModel, TestModel } from 'src/app/model/model';
import { DiagnosisService } from 'src/app/services/diagnosis.service';
import { ToastrService } from 'ngx-toastr';
import { TranslateService } from '@ngx-translate/core';
import { debounceTime, distinctUntilChanged, map, tap } from 'rxjs/operators';
import { DataItemModel, MedicineModel } from 'src/app/model/model';
import instructionRemarks from 'src/app/core/data/instructionRemarks';
import durationUnitList from 'src/app/core/data/durationUnitList';
import { conceptIds, days, doctorDetails, facility, refer_prioritie } from 'src/config/constant';
import doses from '../../../core/data/dose';
import { VisitService } from 'src/app/services/visit.service';
import { EncounterService } from 'src/app/services/encounter.service';
import medicines from '../../../core/data/medicines';
import { NgbTypeaheadModule } from '@ng-bootstrap/ng-bootstrap';
import { TranslationService } from 'src/app/services/translation.service';
import * as moment from 'moment';
import { DateAdapter, MAT_DATE_FORMATS, NativeDateAdapter } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { formatDate } from '@angular/common';
import { VisitSummaryHelperService } from 'src/app/services/visit-summary-helper.service';
import { ReferralConsentComponent } from '../referral-consent/referral-consent.component';
import { InsightService } from 'src/app/services/insight.service';
import { insightEvents } from 'src/config/insight-events';
import { ReportAiIssueDialogData } from 'src/app/modal-components/report-ai-issue/report-ai-issue.component';
import { CoreService } from 'src/app/services/core/core.service';
import { AiIssueReportService, toMedicationPanelSuggestion } from 'src/app/services/ai-issue-report.service';

export const PICK_FORMATS = {
  parse: { dateInput: { month: 'short', year: 'numeric', day: 'numeric' } },
  display: {
    dateInput: 'input',
    monthYearLabel: { year: 'numeric', month: 'short' },
    dateA11yLabel: { year: 'numeric', month: 'long', day: 'numeric' },
    monthYearA11yLabel: { year: 'numeric', month: 'long' }
  }
};

class PickDateAdapter extends NativeDateAdapter {
  format(date: Date, displayFormat: Object): string {
    if (displayFormat === 'input') {
      return formatDate(date, 'dd MMMM yyyy', this.locale);
    } else {
      return date.toDateString();
    }
  }
}

@Component({
  selector: 'app-diagnosis',
  templateUrl: './diagnosis.component.html',
  styleUrls: ['./diagnosis.component.scss'],
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatExpansionModule,
    MatIconModule,
    MatButtonModule,
    MatTooltipModule,
    NgSelectModule,
    TranslateModule,
    AiddxLibraryModule,
    NgbTypeaheadModule,
    MatDatepickerModule,
    MatFormFieldModule,
    MatInputModule,
    ReferralConsentComponent
  ],
  providers: [
    AiddxService,
    AiTxService,
    { provide: ENVIRONMENT, useValue: environment },
    { provide: CONFIG_SERVICE, useExisting: AppConfigService },
    { provide: DateAdapter, useClass: PickDateAdapter },
    { provide: MAT_DATE_FORMATS, useValue: PICK_FORMATS }
  ],
  schemas: [NO_ERRORS_SCHEMA]
})
export class DiagnosisComponent implements OnInit, OnDestroy, OnChanges {
  readonly sakshamaDiagnosisOnly = isSakshamaStudyOn();
  @ViewChild(AillmddxComponent) aillmddxComponent: AillmddxComponent;
  @ViewChild(AillmtxMedicationComponent) aillmtxMedicationComponent: AillmtxMedicationComponent;
  @ViewChild(AillmtxAdviceComponent) aillmtxAdviceComponent: AillmtxAdviceComponent;
  @ViewChild(AillmtxTestComponent) aillmtxTestComponent: AillmtxTestComponent;
  @ViewChild(AillmtxReferralComponent) aillmtxReferralComponent: AillmtxReferralComponent;
  @ViewChild(AillmtxFollowupComponent) aillmtxFollowupComponent: AillmtxFollowupComponent;
  @Input() visit: any;
  @Input() patientInfo: any;
  @Input() patientHistoryData: any[] = [];
  @Output() diagnosisName: string;
  @Input() isMCCUser: boolean = false;
  @Input() isVisitNoteProvider: boolean = false;
  @Input() visitEnded: EncounterModel | string;
  @Input() visitCompleted: boolean = false;
  @Input() patientInteractionNotesForm: FormGroup;
  @Input() referralConsentForm: FormGroup;
  @Input() isNamcoDoctorLoggedIn: boolean = false;
  @Output() diagnosisSaved = new EventEmitter<any>();
  @Output() medicationSaved = new EventEmitter<any>();
  @Output() adviceSaved = new EventEmitter<any>();
  @Output() testSaved = new EventEmitter<any>();
  @Output() referralSaved = new EventEmitter<any>();
  @Output() followUpSaved = new EventEmitter<any>();
  @Output() furtherQuestionsReceived = new EventEmitter<string[]>();
  // @Output() diagnosisReceived = new EventEmitter<any>();

  diagnosisForm: FormGroup;
  diagnosisSecondaryForm: FormGroup;
  existingDiagnosis: any[] = [];
  existingMedication: any[] = [];
  existingAdvice: any[] = [];
  existingTest: any[] = [];
  existingReferral: any[] = [];
  existingFollowUp: any[] = [];
  addMoreDiagnosis: boolean = false;
  diagnosis$: Observable<any>;
  diagnosisValidated: boolean = false;
  private dSearchSubject = new Subject<string>();
  private diagnosisSubject = new Subject<any[]>();
  diagnosisCode: { value: string } = { value: '' };

  hasAILLMEnabled: boolean = false;
  isTurnServer: boolean = environment.isTurnServer;
  readonly OTHERS_SPECIALITY = 'Others';

  medicines: MedicineModel[] = [];
  advices: ObsModel[] = [];
  additionalInstructions: ObsModel;
  daysList: DataItemModel[] = days.daysList
  durationUnitList: DataItemModel[] = durationUnitList;
  drugNameList: DataItemModel[] = [];
  advicesList: string[] = [];
  testsList: string[] = [];
  tests: TestModel[] = [];
  referrals: ReferralModel[] = [];

  addMedicineForm: FormGroup;
  additionalInstructionForm: FormGroup;
  addAdviceForm: FormGroup;
  addTestForm: FormGroup;
  testForm: FormGroup;
  addReferralForm: FormGroup;
  followUpForm: FormGroup;
  followUpDatetime: string;

  addMoreMedicine = false;
  addMoreAdvice = false;
  addMoreTest = false;
  addMoreReferral = false;

  visitNotePresent: EncounterModel;
  referralSecondaryForm: FormGroup;

  refer_priorities: DataItemModel[] = refer_prioritie.refer_priorities;
  facilities: DataItemModel[] = facility.facilities
  referSpecializations: DropdownItemModel[] = [];
  diagnostics: DiagnosticModel[] = [];
  timeList: string[] = [];
  minDate = new Date();
  showAndHideUiElement: boolean = true;
  patientAllergies: string = '';
  patientCurrentMedications: string = '';
  allergyDataStatus: 'empty' | 'present' = 'empty';

  constructor(
    private fb: FormBuilder,
    public appConfigService: AppConfigService,
    private diagnosisService: DiagnosisService,
    private toastr: ToastrService,
    private translateService: TranslateService,
    private visitService: VisitService,
    private encounterService: EncounterService,
    private translationService: TranslationService,
    private visitSummaryService: VisitSummaryHelperService,
    private aiTxService: AiTxService,
    private insight: InsightService,
    private coreService: CoreService,
    private aiIssueReportService: AiIssueReportService
  ) {
    this.diagnosisForm = this.fb.group({
      diagnosisName: ['', Validators.required],
      diagnosisType: ['', Validators.required],
      diagnosisStatus: ['', Validators.required],
      diagnosisAiGenerated: ['']
    });

    this.addMedicineForm = new FormGroup({
      drug: new FormControl(null, [Validators.required]),
      dose: new FormControl(null, [Validators.required]),
      frequency: new FormControl(null),
      durationNo: new FormControl(null, [Validators.required, Validators.pattern('^[0-9]*$')]),
      durationUnit: new FormControl(null, [Validators.required]),
      instructRemark: new FormControl('', [])
    });

    this.additionalInstructionForm = new FormGroup({
      uuid: new FormControl(null),
      value: new FormControl(null, [Validators.required])
    });

    this.addAdviceForm = new FormGroup({
      advice: new FormControl(null, [Validators.required])
    });

    this.addTestForm = new FormGroup({
      test: new FormControl(null, [Validators.required])
    });

    this.testForm = new FormGroup({
      uuid: new FormControl(null),
      test: new FormControl(null, [Validators.required])
    });

    this.addReferralForm = new FormGroup({
      facility: new FormControl(null, !this.isFeatureAvailable('referralFacility') ? [Validators.required] : []),
      speciality: new FormControl(null, [Validators.required]),
      priority_refer: new FormControl('Elective', !this.isFeatureAvailable('priorityOfReferral') ? [Validators.required] : []),
      reason: new FormControl(null)
    });

    // "Others" needs the doctor to type what specialty they mean, in Remarks.
    this.addReferralForm.get('speciality').valueChanges.subscribe((speciality) => {
      const reasonControl = this.addReferralForm.get('reason');
      if (speciality === this.OTHERS_SPECIALITY) {
        reasonControl.setValidators([Validators.required]);
      } else {
        reasonControl.clearValidators();
      }
      reasonControl.updateValueAndValidity();
    });

    this.followUpForm = new FormGroup({
      present: new FormControl(false, [Validators.required]),
      wantFollowUp: new FormControl('', [Validators.required]),
      followUpDate: new FormControl(null),
      followUpTime: new FormControl(null),
      followUpReason: new FormControl(null),
      uuid: new FormControl(null),
      followUpType: new FormControl(this.isTurnServer ? 'Telemedicine' : null)
    });


    this.diagnosis$ = this.diagnosisSubject.asObservable();
    this.referSpecializations = [
      ...(this.appConfigService?.dropdown_values?.['refer specialisation']?.filter((val) => val?.is_enabled) || []),
      ...(this.isTurnServer ? [{ id: -1, name: this.OTHERS_SPECIALITY, key: 'others', is_enabled: true }] : []),
    ];
    this.diagnostics = [...this.appConfigService.patient_diagnostics];
  }

  frequencyList = ["Once daily", "Twice daily", "Three times daily", "Four times daily", "Every 30 minutes", "Every hour", "Every four hours", "Every eight hours", "Twice daily before meals", "Twice daily after meals"];

  mainSearch = (text$: Observable<string>, list: string[]) =>
    text$.pipe(
      debounceTime(200),
      distinctUntilChanged(),
      map(term => term.length < 1 ? [] : list.filter(v => v.toLowerCase().indexOf(term.toLowerCase()) > -1).slice(0, 10))
    )

  search1 = (text$: Observable<string>) => this.mainSearch(text$, this.advicesList);
  search2 = (text$: Observable<string>) => this.mainSearch(text$, this.drugNameList.map((val) => val.name));
  search3 = (text$: Observable<string>) => this.mainSearch(text$, doses.map((val) => val.name));
  search4 = (text$: Observable<string>) => this.mainSearch(text$, this.daysList.map((val) => val.name));
  search5 = (text$: Observable<string>) => this.mainSearch(text$, this.durationUnitList.map((val) => val.name));
  search6 = (text$: Observable<string>) => this.mainSearch(text$, instructionRemarks.map((val) => val.name));
  search7 = (text$: Observable<string>) => this.mainSearch(text$, this.testsList);

  ngAfterViewInit(): void {
    this.formControlValueChanges();
    if (this.hasAILLMEnabled && this.aillmddxComponent) {
      this.aillmddxComponent.furtherQuestionsListReceived.subscribe((questions: string[]) => {
        if (questions && questions.length) {
          this.furtherQuestionsReceived.emit(questions);
        }
      });

      // this.aillmddxComponent.diagnosisReceived.subscribe((diagnosisData:any) => {
      //   if (diagnosisData && diagnosisData.length) {
      //     this.diagnosisReceived.emit(diagnosisData);
      //   }
      // });
    }
  }

  ngOnInit() {
    this.dSearchSubject.subscribe(val => {
      this.searchDiagnosis(val);
    });
    this.checkIfDiagnosisPresent();
    this.checkIfNotePresent();
    this.checkIfMedicationPresent();
    this.getAdvicesList();
    this.checkIfAdvicePresent();
    this.getTestsList();
    this.checkIfTestPresent();
    this.checkIfReferralPresent();
    this.checkIfFollowUpPresent();
    medicines.forEach(med => {
      this.drugNameList.push({ 'id': med.id, 'name': this.translateService.instant(med.name) });
    });

    // Initialize visit note encounter
    this.visitService.fetchVisitDetails(this.visit.uuid).subscribe((visit: any) => {
      if (visit && visit.encounters) {
        this.visitNotePresent = visit.encounters.find(({ display = '' }) => display.includes('Visit Note'));
      }
    });
    this.showAndHideUiElements();
    this.extractAllergyAndMedicationData();
  }

  ngOnChanges(changes: SimpleChanges): void {
    // When patientHistoryData input changes, re-extract allergy and medication data
    if (changes['patientHistoryData'] && changes['patientHistoryData'].currentValue) {
      this.extractAllergyAndMedicationData();
    }
  }

  ngOnDestroy() {
    // Clear the cache when component is destroyed
    this.aiTxService.clearCache();
  }

  private getPatientOpenMrsId(): string {
    const identifiers = this.patientInfo?.identifiers || [];
    const idf = identifiers.find((i: any) => i.identifierType?.display === 'OpenMRS ID');
    return idf?.identifier || '';
  }

  openMedicationPanelReport(): void {
    this.openReportIssue('ttx_medication', toMedicationPanelSuggestion((this.aillmtxMedicationComponent as any)?.medicationList, this.visit?.uuid));
  }

  openReportIssue(aiSurface: ReportAiIssueDialogData['aiSurface'], item?: any): void {
    const doctor = getCacheData(true, doctorDetails.PROVIDER);
    this.coreService.openReportAiIssueModal({
      visitUuid: this.visit?.uuid,
      doctorUuid: doctor?.uuid,
      patientUuid: this.visit?.patient?.uuid,
      aiSurface,
      suggestionRef: item?.diagnosis || item?.name,
      rawSuggestion: item,
      doctorName: getCacheData(true, doctorDetails.USER)?.person?.display,
      patientOpenMrsId: this.getPatientOpenMrsId(),
    }).subscribe();
  }

  onMedicationSuggestionReport(payload: any): void {
    const doctor = getCacheData(true, doctorDetails.PROVIDER);
    this.aiIssueReportService.create({
      visit_uuid: this.visit?.uuid,
      doctor_uuid: doctor?.uuid,
      patient_uuid: this.visit?.patient?.uuid,
      ai_surface: 'ttx_medication',
      reason: payload?.reason,
      details: payload?.details,
      suggestion_ref: payload?.suggestion_ref,
      raw_suggestion: payload?.raw_suggestion,
      doctor_name: getCacheData(true, doctorDetails.USER)?.person?.display,
      patient_openmrs_id: this.getPatientOpenMrsId(),
    }).subscribe({
      next: () => this.coreService.showToast('success', 'We recorded this report and will review it asap!', 'Reported', 'reportAiIssueSuccessToast'),
      error: () => this.coreService.showToast('error', 'Could not submit the report. Please try again.', 'Error', 'reportAiIssueErrorToast'),
    });
  }

  /**
   * Extract allergy and drug history data from patient history
   */
  extractAllergyAndMedicationData(): void {
    this.patientAllergies = '';
    this.patientCurrentMedications = '';

    if (!this.patientHistoryData?.length) return;

    this.patientHistoryData.forEach((historySection: any) => {
      historySection.data?.forEach((item: any) => {
        const key = (item.key || '').toLowerCase();
        if (key === 'allergies') this.patientAllergies = item.value || '';
        if (key === 'drug history') this.patientCurrentMedications = item.value || '';
      });
    });
  }

  /**
  * Subscribe to the form control value changes observables
  * @return {void}
  */
  formControlValueChanges(): void {
    this.followUpForm.get('wantFollowUp').valueChanges.subscribe((val: string) => {
      if (val === 'Yes' || val === 'Да') {
        this.followUpForm.get('followUpDate').setValidators(Validators.required);
        this.followUpForm.get('followUpDate').updateValueAndValidity();
        if (this.isFeatureAvailable('followUpTime') && !this.showAndHideUiElement) {
          this.followUpForm.get('followUpTime').setValidators(Validators.required);
          this.followUpForm.get('followUpTime').updateValueAndValidity();
        }
      } else {
        this.followUpForm.get('followUpDate').clearValidators();
        this.followUpForm.get('followUpDate').updateValueAndValidity();
        if (this.isFeatureAvailable('followUpTime') && !this.showAndHideUiElement) {
          this.followUpForm.get('followUpTime').clearValidators();
          this.followUpForm.get('followUpTime').updateValueAndValidity();
        }
      }
    });
    this.followUpForm.get('followUpDate').valueChanges.subscribe((val: string) => {
      if (val) {
        this.timeList = this.visitSummaryService.getHours(false, val);
      } else {
        this.timeList = [];
      }
    });
  }
  
  get selectedDiagnoses(): string[] {
    return this.aillmddxComponent?.selectedDiagnosis || [];
  }

  /*
   * Gated on diagnoses actually added to the visit, not Ayu checkbox ticks.
   */
  get isTreatmentDisabled(): boolean {
    return this.isTreatmentLoading || this.existingDiagnosis.length === 0;
  }

  get selectedMedication(): any[] {
    return this.aillmtxMedicationComponent?.selectedMedicine || [];
  }

  get selectedAdvices(): string[] {
    return this.aillmtxAdviceComponent?.selectedAdvice || [];
  }

  get selectedTests(): string[] {
    return this.aillmtxTestComponent?.selectedTest || [];
  }

  get selectedReferrals(): string[] {
    return this.aillmtxReferralComponent?.selectedReferral || [];
  }

  get selectedFollowups(): any[] {
    return this.aillmtxFollowupComponent?.selectedFollowUp || [];
  }

  /**
   * True once this patient has a confirmed NAMCO referral (Referral Consent decision = NAMCO
   * with consent = Yes, plus a matching NAMCO Hospital entry in the Referral section) — mirrors
   * visit-summary.component.ts's getConfirmedNamcoReferral(). Follow-up doesn't apply once the
   * *referring GP* has handed the patient off to a specialist for this visit — but the NAMCO
   * doctor who actually receives the referral still needs to be able to set their own
   * follow-up, so this never blocks their own view of the visit.
   */
  get isNamcoReferralConfirmed(): boolean {
    if (!this.appConfigService?.namco_referral_section || !this.referralConsentForm || this.isNamcoDoctorLoggedIn) {
      return false;
    }
    const isNamcoConsented = this.referralConsentForm.value.decision === 'NAMCO' && this.referralConsentForm.value.consent === 'Yes';
    if (!isNamcoConsented) {
      return false;
    }
    return this.hasNamcoReferralAdded;
  }

  /**
  * Whether the given speciality name is a NAMCO doctor/specialization.
  * @param {string} speciality - Speciality name
  * @returns {boolean}
  */
  isNamcoSpeciality(speciality: string | undefined): boolean {
    return (speciality || '').trim().toLowerCase().startsWith('namco');
  }

  /**
  * Whether a referral with the given speciality/facility targets NAMCO — i.e. would become
  * "the" NAMCO referral for this visit.
  * @param {string} speciality - Referral speciality
  * @param {string} facility - Referral facility
  * @returns {boolean}
  */
  isNamcoReferralTarget(speciality: string | undefined, facility: string | undefined): boolean {
    return this.isNamcoSpeciality(speciality) && (facility || '').trim().toLowerCase() === 'namco hospital';
  }

  /**
  * True once a NAMCO referral has already been added to this visit's Referral section — used
  * to cap NAMCO referrals at one per visit without affecting other specialists/facilities.
  * @returns {boolean}
  */
  get hasNamcoReferralAdded(): boolean {
    return this.referrals.some((r: ReferralModel) => this.isNamcoReferralTarget(r.speciality, r.facility));
  }

  /**
   * True when the patient has declined consent for the NAMCO referral (Referral Consent
   * decision = NAMCO, consent = No) — blocks selecting/saving a NAMCO referral for this visit.
   */
  get isNamcoConsentDeclined(): boolean {
    if (!this.appConfigService?.namco_referral_section || !this.referralConsentForm) {
      return false;
    }
    return this.referralConsentForm.value.decision === 'NAMCO' && this.referralConsentForm.value.consent === 'No';
  }

  /**
  * "Referral to" options, filtered by the Referral Consent decision and the picked Referral
  * facility: NAMCO consent or a NAMCO Hospital facility shows only NAMCO doctors, PHC consent
  * excludes NAMCO doctors, anything else (or the feature being off) is unfiltered.
  * @returns {DropdownItemModel[]}
  */
  get filteredReferSpecializations(): DropdownItemModel[] {
    if (!this.appConfigService?.namco_referral_section) {
      return this.referSpecializations;
    }
    const decision = this.referralConsentForm?.value?.decision;
    const isNamcoFacility = (this.addReferralForm?.value?.facility || '').trim().toLowerCase() === 'namco hospital';
    if (decision === 'NAMCO' || isNamcoFacility) {
      return (this.referSpecializations || []).filter((s) => this.isNamcoSpeciality(s.name));
    }
    if (decision === 'PHC') {
      return (this.referSpecializations || []).filter((s) => !this.isNamcoSpeciality(s.name));
    }
    return this.referSpecializations;
  }

  /**
  * "Referral facility" options, filtered by the Referral Consent decision: PHC excludes
  * NAMCO Hospital, anything else (or the feature being off) is unfiltered.
  * @returns {DataItemModel[]}
  */
  get filteredFacilities(): DataItemModel[] {
    if (!this.appConfigService?.namco_referral_section) {
      return this.facilities;
    }
    const decision = this.referralConsentForm?.value?.decision;
    if (decision === 'NAMCO') {
      return (this.facilities || []).filter((f) => (f.name || '').trim().toLowerCase() === 'namco hospital');
    }
    if (decision === 'PHC') {
      return (this.facilities || []).filter((f) => (f.name || '').trim().toLowerCase() !== 'namco hospital');
    }
    return this.facilities;
  }

  checkIfDiagnosisPresent(): void {
    this.existingDiagnosis = [];
    const sourceEncounterUuids = getSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptDiagnosis).subscribe((response: any) => {
      response.results.forEach((obs: any) => {
        if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
          if (obs.value.includes("}") && this.appConfigService.patient_visit_summary?.dp_dignosis_secondary) {
            this.diagnosisSecondaryForm.patchValue(this.obsParse(obs.value, obs.uuid));
          } else {
            if (obs.value.includes("}")) {
              let obsData: any = this.obsParse(obs.value, obs.uuid);
              this.existingDiagnosis.push({
                diagnosisName: obsData.diagnosis,
                diagnosisStatus: obsData.type,
                uuid: obsData.uuid,
              });
            } else {
              if (this.appConfigService.patient_visit_summary?.dp_dignosis_secondary) {
                this.diagnosisService.deleteObs(obs.uuid).subscribe();
              } else {
                let obsValues = obs.value.split(':');
                if (obs.value.includes("::")) {
                  obsValues = obs.value.split("::").pop()?.split(":");
                }
                const obsValuesOne = obsValues[1]?.split('&');
                this.existingDiagnosis.push({
                  diagnosisName: obsValues[0]?.trim(),
                  diagnosisType: obsValuesOne[0]?.trim(),
                  diagnosisStatus: obsValuesOne[1]?.trim(),
                  uuid: obs.uuid,
                });
              }
            }
          }
        }
      });

      // When prescription is shared, trigger ttxfinal for medication
      if (this.visitCompleted && this.existingDiagnosis.length > 0) {
        this.diagnosisName = this.existingDiagnosis[0].diagnosisName;
        this.aiTxService.clearCache();
        this.aillmtxMedicationComponent?.getAIMedicalWithRetry(this.diagnosisName);
      }
    });
  }

  onKeyUp(event: { term: string }): void {
    this.diagnosisForm.controls.diagnosisName.reset();
    this.diagnosisValidated = false;
    this.dSearchSubject.next(event.term);
  }

  // Lets the doctor add a diagnosis typed in free text.
  addDiagnosisTag = (term: string): { name: string } => ({ name: term.trim() });

  searchDiagnosis(val: string): void {
    if (val && val.length >= 3) {
      this.diagnosisService.getSnomedCTDiagnosisList(val).subscribe({
        next: (response) => {
          if (response.data && response.data.length) {
            const data = [];
            response.data.forEach((element: { concept_name: any, snomedCTCode: any }) => {
              if (element) {
                data.push({ name: element?.concept_name, snomedCTCode: element?.snomedCTCode });
              }
            });
            this.diagnosisSubject.next(data);
          } else {
            if (this.appConfigService?.patient_visit_summary?.diagnosis_snomedct) {
              this.diagnosisService.getSnomedDiagnosisList(val).subscribe({
                next: (res) => {
                  if (res && res.result) {
                    const data = res?.result.map((element: { term: string, conceptId: string }) => ({ name: element.term, conceptId: element?.conceptId }));
                    this.diagnosisSubject.next(data);
                  } else {
                    this.diagnosisSubject.next([]);
                  }
                },
                error: () => {
                  this.diagnosisSubject.next([]);
                }
              });
            } else {
              this.diagnosisSubject.next([]);
            }
          }
        },
        error: () => {
          this.diagnosisSubject.next([]);
        }
      });
    }
  }

  onDiagnosisChange(event: any): void {
    this.diagnosisValidated = true;
    if (this.appConfigService?.patient_visit_summary?.diagnosis_snomedct) {
      if (event?.conceptId) {
        this.diagnosisForm.addControl('diagnosisCode', new FormControl(null));
        this.diagnosisForm.addControl('isSnomed', new FormControl(null));
        this.diagnosisForm.patchValue({ diagnosisCode: event.conceptId });
        this.diagnosisForm.patchValue({ isSnomed: true });
      }
      else if (event?.snomedId) {
        this.diagnosisForm.addControl('diagnosisCode', new FormControl(null));
        this.diagnosisForm.patchValue({ diagnosisCode: event.snomedId?.display.split(': ')[1] });
      }
      else if (event.snomedCTCode) {
        this.diagnosisForm.addControl('diagnosisCode', new FormControl(null));
        this.diagnosisForm.patchValue({ diagnosisCode: event.snomedCTCode });
      }
    }
    if (this.selectedDiagnoses.length > 0) {
      this.onAIDiagnosisSelected();
    }
  }

  removeDiagnosis(diagnosis: string): void {
    this.onAIDiagnosisChange(diagnosis);
  }

  toggleDiagnosis(): void {
    this.addMoreDiagnosis = !this.addMoreDiagnosis;
    this.diagnosisForm.reset();
    this.selectedDiagnoses.splice(0, this.selectedDiagnoses.length);
  }

  saveDiagnosis(): void {
    if (this.selectedDiagnoses.length > 0) {
      this.diagnosisName = this.diagnosisForm.value.diagnosisName?.replace(/:/g, ' ');
      
      // Clear the cache before making new treatment calls
      this.aiTxService.clearCache();

      this.diagnosisSubject.next(this.selectedDiagnoses);
      const { diagnosisAiGenerated, ...restForm } = this.diagnosisForm.value;

      // For AI-generated diagnoses, extract rationale and likelihood from AI diagnosis list
      let rationale: string[] = [];
      let from: string | undefined = undefined;
      let likelihood: string | undefined = undefined;
      let rank: any = undefined;

      if (diagnosisAiGenerated && this.aillmddxComponent?.diagnosisList) {
        const aiDiagnosis = this.aillmddxComponent.diagnosisList.find(
          (d: any) => d.diagnosis?.toLowerCase() === this.diagnosisName?.toLowerCase()
        );

        // Extract rank from AI diagnosis (based on order in list)
        if (aiDiagnosis) {
          const diagIndex = this.aillmddxComponent.diagnosisList.indexOf(aiDiagnosis);
          rank = diagIndex >= 0 ? (diagIndex + 1) : undefined;
        }

        // Extract likelihood
        if (aiDiagnosis?.likelihood) {
          likelihood = aiDiagnosis.likelihood;
        }

        if (aiDiagnosis?.rationale) {
          if (Array.isArray(aiDiagnosis.rationale) && typeof aiDiagnosis.rationale[0] === 'string') {
            rationale = aiDiagnosis.rationale.filter((val: string) => val && val.trim() !== '');
          } else {
            rationale = aiDiagnosis.rationale
              .map((obj: any) => Object.values(obj).pop())
              .filter((val: any) => val && val !== '.' && val.trim() !== '');
          }
        }
        from = 'AI generated';
      }

      const newDiagnosis = {
          ...restForm,
          diagnosisName: this.diagnosisName,
          ...(diagnosisAiGenerated ? { diagnosisAiGenerated: diagnosisAiGenerated } : {}),
          ...(rationale.length > 0 ? { rationale: rationale } : {}),
          ...(from ? { from: from } : {}),
          ...(likelihood ? { likelihood: likelihood } : {}),
          ...(rank !== undefined ? { rank: rank } : {}),
      };

      this.existingDiagnosis.push(newDiagnosis);
      this.removeDiagnosis(this.diagnosisName);
      this.diagnosisForm.patchValue({ diagnosisName: this.selectedDiagnoses?.[0] || null });
      this.diagnosisForm.controls.diagnosisType.reset();
      this.diagnosisForm.controls.diagnosisStatus.reset();
      this.diagnosisSaved.emit(this.existingDiagnosis);
    }

    if (this.diagnosisForm.invalid || !this.isVisitNoteProvider || !this.diagnosisValidated) {
      return;
    }

    if (this.existingDiagnosis.find(o => o.diagnosisName.toLocaleLowerCase() === this.diagnosisForm.value.diagnosisName.toLocaleLowerCase())) {
      this.toastr.warning(this.translateService.instant('Diagnosis Already Exist'), this.translateService.instant('Duplicate Diagnosis'));
      return;
    }

    this.diagnosisName = this.diagnosisForm.value.diagnosisName?.replace(/:/g, ' ');
    
    // Clear the cache before making new treatment calls
    this.aiTxService.clearCache();

    const { diagnosisAiGenerated: _ignore, ...rest } = this.diagnosisForm.value;
    this.existingDiagnosis.push({ ...rest, diagnosisName: this.diagnosisName });
    this.diagnosisForm.reset();
    this.diagnosisSaved.emit(this.existingDiagnosis);
  }

  private getAiDiagnosisMeta(diagnosisName: string): any {
    const list = this.aillmddxComponent?.diagnosisList;
    const aiDiagnosis = list?.find(
      (d: any) => d.diagnosis?.toLowerCase() === diagnosisName?.toLowerCase()
    );
    if (!aiDiagnosis) return {};

    let rationale: string[] = [];
    if (aiDiagnosis?.rationale) {
      if (Array.isArray(aiDiagnosis.rationale) && typeof aiDiagnosis.rationale[0] === 'string') {
        rationale = aiDiagnosis.rationale.filter((val: string) => val && val.trim() !== '');
      } else {
        rationale = aiDiagnosis.rationale
          .map((obj: any) => Object.values(obj).pop())
          .filter((val: any) => val && val !== '.' && val.trim() !== '');
      }
    }

    const diagIndex = list.indexOf(aiDiagnosis);
    return {
      from: 'AI generated',
      ...(aiDiagnosis?.likelihood ? { likelihood: aiDiagnosis.likelihood } : {}),
      ...(diagIndex >= 0 ? { rank: diagIndex + 1 } : {}),
      ...(rationale.length > 0 ? { rationale } : {}),
    };
  }

  get isTreatmentLoading(): boolean {
    return !!(
      this.aillmtxMedicationComponent?.isLoading ||
      this.aillmtxAdviceComponent?.isLoading ||
      this.aillmtxTestComponent?.isLoading ||
      this.aillmtxReferralComponent?.isLoading ||
      this.aillmtxFollowupComponent?.isLoading
    );
  }

  confirmAndSuggestTreatment(): void {
    if (this.isTreatmentLoading) return;

    (this.selectedDiagnoses || []).forEach((name: string) => {
      const exists = this.existingDiagnosis.some(
        (d) => d.diagnosisName?.toLowerCase() === name?.toLowerCase()
      );
      if (!exists) {
        this.existingDiagnosis.push({
          diagnosisName: name,
          diagnosisType: 'Primary',
          diagnosisStatus: 'Provisional',
          ...this.getAiDiagnosisMeta(name),
        });
      }
    });

    if (!this.existingDiagnosis.length) return;

    this.diagnosisSaved.emit(this.existingDiagnosis);
    this.aiTxService.clearCache();
    this.getTTxWithRetry();
  }

  getTTxWithRetry(): void {
    const multiDDx = this.existingDiagnosis.map(d => d.diagnosisName).join(', ');

    this.aillmtxMedicationComponent?.getAIMedicalWithRetry(multiDDx);
    this.aillmtxAdviceComponent?.getAIAdviceWithRetry(multiDDx);
    this.aillmtxTestComponent?.getAITestWithRetry(multiDDx);
    this.aillmtxReferralComponent?.getAIReferralWithRetry(multiDDx);
    this.aillmtxFollowupComponent?.getAIFollowUpWithRetry(multiDDx);
  }

  deleteDiagnosis(index: number, uuid: string): void {
    if (uuid) {
      this.diagnosisService.deleteObs(uuid).subscribe(() => {
        this.existingDiagnosis.splice(index, 1);
        this.diagnosisSaved.emit(this.existingDiagnosis);
      });
    } else {
      this.existingDiagnosis.splice(index, 1);
    }
  }

  autoGrowTextZone(event: any) {
    const element = event.target;
    element.style.height = "5px";
    element.style.height = (element.scrollHeight) + "px";
  }

  isFeatureAvailable(featureName: string, notInclude = false): boolean {
    if ((featureName === 'followUpType' || featureName === 'followUpTime') && !this.showAndHideUiElement) return !notInclude;
    return isFeaturePresent(featureName, notInclude);
  }

  private obsParse(value: string, uuid: string): any {
    try {
      const parsedValue = JSON.parse(value);
      return {
        diagnosis: parsedValue.diagnosis,
        type: parsedValue.type,
        uuid: uuid
      };
    } catch (e) {
      return {
        diagnosis: '',
        type: '',
        uuid: uuid
      };
    }
  }

  onRationaleOpened(payload?: any): void {
    this.insight.record({
      event_name: insightEvents.DDX_RATIONALE_OPENED,
      entity_type: 'visit',
      entity_id: this.visit?.uuid,
      properties: {
        diagnosis_count: payload?.diagnosis_count,
        doctor_name: getCacheData(true, doctorDetails.USER)?.person?.display
      }
    });
  }

  onAIDiagnosisSelected(): void {
    if (this.aillmddxComponent && this.aillmddxComponent.selectedDiagnosis) {
      // Clear existing selections
      this.selectedDiagnoses.length = 0;

      // Add selected diagnoses
      this.aillmddxComponent.selectedDiagnosis.forEach(diagnosis => {
        if (!this.isDiagnosisExists(diagnosis)) {
          this.selectedDiagnoses.push(diagnosis);
        }
      });

      // Update the form with the first diagnosis as the primary
      if (this.selectedDiagnoses.length > 0) {
        this.diagnosisForm.patchValue({
          diagnosisName: this.selectedDiagnoses[0],
          diagnosisAiGenerated: 'AI generated'
        });
      }

      // Emit further questions if available
      const furtherQuestions = this.aillmddxComponent.furtherQuestionsList || [];
      this.furtherQuestionsReceived.emit(furtherQuestions);
    }
  }

  removeMedicine(medicine: any): void {
    if (this.aillmtxMedicationComponent) {
      this.aillmtxMedicationComponent.onAIMedicineChange(medicine);
      if (this.selectedMedication.length === 0) {
        this.addMedicineForm.reset();
      } else {
        const nextMedicine = this.selectedMedication[0];
        if (nextMedicine) {
          this.addMedicineForm.patchValue({
            drug: nextMedicine.name,
            dose: nextMedicine.dosage,
            frequency: nextMedicine.frequency,
            durationNo: nextMedicine.duration,
            durationUnit: nextMedicine.duration_unit,
            instructRemark: nextMedicine.instructions
          });
        }
      }
    }
  }

  onAIMedicineSelected(): void {
    if (this.selectedMedication.length > 0) {
      const selectedMedicine = this.selectedMedication[0];
      this.addMedicineForm.patchValue({
        drug: selectedMedicine.name,
        dose: selectedMedicine.dosage,
        frequency: selectedMedicine.frequency,
        durationNo: selectedMedicine.duration,
        durationUnit: selectedMedicine.duration_unit,
        instructRemark: selectedMedicine.instructions
      });
    } else {
      this.addMedicineForm.reset();
    }
  }

  get aiNotes(): string {
    return stripAiNotePrefix(this.patientInteractionNotesForm?.value?.value);
  }

  saveDDxNotes(): void {
    this.aillmddxComponent.getAIDiagnosis(this.aiNotes);
  }

  /**
   * Get notes for the visit
   * @returns {void}
   */
  checkIfNotePresent(): void {
    const sourceEncounterUuids = getSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptNote)
      .subscribe({
        next: (response: ObsApiResponseModel) => {
          response.results.forEach((obs: ObsModel) => {
            if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
              this.patientInteractionNotesForm.patchValue({ uuid: obs.uuid, value: obs.value });
            }
          });
          this.aillmddxComponent.getAIDiagnosisWithRetry(this.aiNotes);
        },
        error: () => {
          this.aillmddxComponent.getAIDiagnosisWithRetry(this.aiNotes);
        }
      });
  }

  onKeyPress(event: KeyboardEvent): boolean {
    const charCode = event.which ? event.which : event.keyCode;
    // Allow only numbers (0-9), backspace (8), and delete (46)
    if (charCode > 31 && (charCode < 48 || charCode > 57) && charCode !== 8 && charCode !== 46) {
      event.preventDefault();
      return false;
    }
    return true;
  }

  toggleMedicine(): void {
    this.addMoreMedicine = !this.addMoreMedicine;
    this.additionalInstructionForm.reset();
    this.addMedicineForm.reset();
  }

  addMedicine(): void {
    if (this.selectedMedication.length > 0) {
      const medicine = this.selectedMedication[0];

      const formattedMedicine: any = {
        drug: this.addMedicineForm.value.drug,
        dose: this.addMedicineForm.value.dose,
        frequency: this.addMedicineForm.value.frequency,
        durationNo: this.addMedicineForm.value.durationNo,
        durationUnit: this.addMedicineForm.value.durationUnit,
        instructRemark: this.addMedicineForm.value.instructRemark || '',
        uuid: medicine.uuid,
        aiGenerated: true,
        // Store ORIGINAL AI values for modification detection
        originalAiData: {
          dose: medicine.dosage || medicine.dose,
          durationNo: medicine.duration || medicine.durationNo,
          durationUnit: medicine.duration_unit || medicine.durationUnit,
          instructRemark: medicine.instructions || medicine.instructRemark || '',
          frequency: medicine.frequency
        }
      };

      // Extract rationale and likelihood from AI medication component list
      if (this.aillmtxMedicationComponent) {
        const medicationList = (this.aillmtxMedicationComponent as any).medicationList ||
                               (this.aillmtxMedicationComponent as any).medicineList ||
                               (this.aillmtxMedicationComponent as any).medications;

        if (medicationList && medicationList.length > 0) {
          const drugName = formattedMedicine.drug?.toLowerCase().trim();
          const aiMedication = medicationList.find((m: any) =>
            m.name?.toLowerCase().trim() === drugName ||
            m.drug?.toLowerCase().trim() === drugName ||
            m.medication?.toLowerCase().trim() === drugName
          );

          if (aiMedication) {
            // Extract rank from AI medication (based on order in list)
            const medIndex = medicationList.indexOf(aiMedication);
            formattedMedicine.rank = medIndex >= 0 ? (medIndex + 1) : 'NA';
            if (aiMedication.rationale) {
              if (Array.isArray(aiMedication.rationale)) {
                const isStringArray = typeof aiMedication.rationale[0] === 'string';
                formattedMedicine.rationale = isStringArray
                  ? aiMedication.rationale.filter((r: string) => r?.trim())
                  : aiMedication.rationale.map((obj: any) => Object.values(obj).pop()).filter((val: any) => val?.trim() && val !== '.');
              } else if (typeof aiMedication.rationale === 'string') {
                formattedMedicine.rationale = [aiMedication.rationale];
              }
            }
            if (aiMedication.likelihood) {
              formattedMedicine.likelihood = aiMedication.likelihood;
            }
          }
        }
      }

      // Fallback: try to extract from medicine object directly
      if (!formattedMedicine.rationale && medicine.rationale && medicine.rationale.length > 0) {
        formattedMedicine.rationale = medicine.rationale.filter((r: string) => r?.trim());
      }
      if (!formattedMedicine.likelihood && medicine.likelihood) {
        formattedMedicine.likelihood = medicine.likelihood;
      }

      // Check for duplicates
      if (!this.medicines.find(m => m.drug.toLowerCase() === formattedMedicine.drug.toLowerCase())) {
        // Warn if similar base drug name exists (same drug, different strength/formulation)
        const similarDrug = this.findSimilarBaseDrug(formattedMedicine.drug);
        if (similarDrug) {
          const baseName = this.extractBaseDrugName(formattedMedicine.drug);
          this.toastr.warning(
            this.translateService.instant(`Please review the medications selected, "${baseName}" appears twice in the prescription and may cause confusion to the patient. Please proceed with caution.`),
            this.translateService.instant('Duplicate Drug Warning')
          );
        }
        this.medicines.push(formattedMedicine);

        if (this.aillmtxMedicationComponent) {
          this.aillmtxMedicationComponent.existingMedication = [...this.medicines];
        }

        this.removeMedicine(medicine);
        this.medicationSaved.emit(this.medicines);

        if (this.selectedMedication.length > 0) {
          const nextMedicine = this.selectedMedication[0];
          if (nextMedicine) {
            this.addMedicineForm.patchValue({
              drug: nextMedicine.name,
              dose: nextMedicine.dosage,
              frequency: nextMedicine.frequency,
              durationNo: nextMedicine.duration,
              durationUnit: nextMedicine.duration_unit,
              instructRemark: nextMedicine.instructions
            });

            Object.keys(this.addMedicineForm.controls).forEach(key => {
              const control = this.addMedicineForm.get(key);
              control?.updateValueAndValidity();
            });
          }
        } else {
          this.addMedicineForm.reset();
        }
      } else {
        this.toastr.warning(this.translateService.instant('Medicine already added, please add another drug.'), this.translateService.instant('Already Added'));
      }
      return;
    }

    // Add manually entered medicine
    if (this.addMedicineForm.invalid || !this.isVisitNoteProvider) {
      return;
    }

    if (this.medicines.find(m => m.drug.toLowerCase() === this.addMedicineForm.value.drug.toLowerCase())) {
      this.toastr.warning(this.translateService.instant('Medicine already added, please add another drug.'), this.translateService.instant('Already Added'));
      return;
    }

    // Check for similar base drug name (same drug, different strength/formulation)
    const similarDrug = this.findSimilarBaseDrug(this.addMedicineForm.value.drug);
    if (similarDrug) {
      const baseName = this.extractBaseDrugName(this.addMedicineForm.value.drug);
      this.toastr.warning(
        this.translateService.instant(`Please review the medications selected, "${baseName}" appears twice in the prescription and may cause confusion to the patient. Please proceed with caution.`),
        this.translateService.instant('Duplicate Drug Warning')
      );
    }

    // Ensure instructRemark is never null
    const medicineData = { ...this.addMedicineForm.value };
    if (!medicineData.instructRemark) {
      medicineData.instructRemark = '';
    }

    this.medicines.push(medicineData);
    // this.medicines.push({ ...this.addMedicineForm.value });
    this.addMedicineForm.reset();
    this.medicationSaved.emit(this.medicines);
  }

  extractBaseDrugName(drugName: string): string {
    if (!drugName) return '';
    const base = drugName.replace(/\s*\d.*$/, '').trim();
    return (base || drugName.split(' ')[0]).toLowerCase();
  }

  findSimilarBaseDrug(drugName: string): string | null {
    const baseName = this.extractBaseDrugName(drugName);
    if (!baseName) return null;
    const match = this.medicines.find(m => m.drug && this.extractBaseDrugName(m.drug) === baseName);
    return match ? match.drug : null;
  }

  checkIfMedicationPresent(): void {
    this.medicines = [];
    const sourceEncounterUuids = getSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptMed).subscribe((response: ObsApiResponseModel) => {
      response.results.forEach((obs: ObsModel) => {
        if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
          if (obs.value.includes(':') && !this.appConfigService?.patient_visit_summary?.dp_medication_secondary) {
            this.medicines.push(this.visitService.formatMedicineDisplay(obs.value, obs.uuid));
            if (this.aillmtxMedicationComponent) {
              this.aillmtxMedicationComponent.existingMedication = [...this.medicines];
            }
          } else {
            this.additionalInstructionForm.patchValue({ uuid: obs.uuid, value: obs.value }, { emitEvent: false });
          }
        }
      });
    });
  }

  saveAdditionalInstruction(): Observable<any> {
    if (this.additionalInstructionForm.value.uuid) {
      if (this.additionalInstructionForm.valid)
        return this.encounterService.updateObs(this.additionalInstructionForm.value.uuid, {
          value: this.additionalInstructionForm.value.value
        })
      else
        return this.diagnosisService.deleteObs(this.additionalInstructionForm.value.uuid).pipe(tap((response: ObsModel) => this.additionalInstructionForm.patchValue({ uuid: null })))
    } else if (this.additionalInstructionForm.valid) {
      return this.encounterService.postObs({
        concept: conceptIds.conceptMed,
        person: this.visit.patient.uuid,
        obsDatetime: new Date(),
        value: this.additionalInstructionForm.value.value,
        encounter: this.visitNotePresent.uuid
      }).pipe(tap((response: ObsModel) => this.additionalInstructionForm.patchValue({ uuid: response.uuid })));
    } else {
      return of(false);
    }
  }

  /**
  * Delete medicine for a given index and uuid
  * @param {number} index - Index
  * @param {string} uuid - Medicine obs uuid
  * @returns {void}
  */
  deleteMedicine(index: number, uuid: string): void {
    this.diagnosisService.deleteObs(uuid).subscribe(() => {
      this.medicines.splice(index, 1);
      if (this.aillmtxMedicationComponent) {
        this.aillmtxMedicationComponent.existingMedication = [...this.medicines];
      }
      this.medicationSaved.emit(this.medicines);
    });
  }

  /**
  * Get advices list
  * @returns {void}
  */
  getAdvicesList(): void {
    const adviceUuid = '0308000d-77a2-46e0-a6fa-a8c1dcbc3141';
    this.diagnosisService.concept(adviceUuid).subscribe(res => {
      const result = res.answers;
      result.forEach((ans: { display: string; }) => {
        this.advicesList.push(ans.display);
      });
    });
  }

  toggleAdvice(): void {
    this.addMoreAdvice = !this.addMoreAdvice;
    this.addAdviceForm.reset();
  }

  /**
  * Get advices for the visit
  * @returns {void}
  */
  checkIfAdvicePresent(): void {
    this.advices = [];
    const sourceEncounterUuids = getSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptAdvice)
      .subscribe((response: ObsApiResponseModel) => {
        response.results.forEach((obs: ObsModel) => {
          if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
            if (!obs.value.includes('</a>')) {
              this.advices.push(obs);
              if (this.aillmtxAdviceComponent) {
                this.aillmtxAdviceComponent.existingAdvice = [...this.advices];
              }
            }
          }
        });
      });
  }

  /**
  * Save advice
  * @returns {void}
  */
  addAdvice(): void {
    if (this.selectedAdvices.length > 0) {
      const advice = this.selectedAdvices[0];
      if (!this.advices.find((o: ObsModel) => o.value === advice)) {
        this.advices.push({ value: advice });
        if (this.aillmtxAdviceComponent) {
          this.aillmtxAdviceComponent.existingAdvice = [...this.advices];
        }
        this.removeAdvice(advice);
        this.adviceSaved.emit(this.advices);
      } else {
        this.toastr.warning(this.translateService.instant('Advice already added, please add another advice.'), this.translateService.instant('Already Added'));
      }
      return;
    }

    if (this.addAdviceForm.invalid) {
      return;
    }
    if (this.advices.find((o: ObsModel) => o.value === this.addAdviceForm.value.advice)) {
      this.toastr.warning(this.translateService.instant('Advice already added, please add another advice.'), this.translateService.instant('Already Added'));
      return;
    }
    this.advices.push({ value: this.addAdviceForm.value.advice });
    this.addAdviceForm.reset();
    this.adviceSaved.emit(this.advices);
  }

  /**
  * Delete advice for a given index and uuid
  * @param {number} index - Index
  * @param {string} uuid - Advice obs uuid
  * @returns {void}
  */
  deleteAdvice(index: number, uuid: string): void {
    this.diagnosisService.deleteObs(uuid).subscribe(() => {
      this.advices.splice(index, 1);
      if (this.aillmtxAdviceComponent) {
        this.aillmtxAdviceComponent.existingAdvice = [...this.advices];
      }
      this.adviceSaved.emit(this.advices);
    });
  }

  onAIAdviceSelected(): void {
    if (this.selectedAdvices.length > 0) {
      const selectedAdvice = this.selectedAdvices[0];
      this.addAdviceForm.patchValue({ advice: selectedAdvice });
    } else {
      this.addAdviceForm.reset();
    }
  }

  removeAdvice(advice: string): void {
    if (this.aillmtxAdviceComponent) {
      this.aillmtxAdviceComponent.onAIAdviceChange(advice);
      if (this.selectedAdvices.length === 0) {
        this.addAdviceForm.reset();
      } else {
        const nextAdvice = this.selectedAdvices[0];
        if (nextAdvice) {
          this.addAdviceForm.patchValue({ advice: nextAdvice });
        }
      }
    }
  }

  /**
  * Get tests list
  * @returns {void}
  */
  getTestsList(): void {
    this.diagnosisService.concept(conceptIds.conceptInvestigationsTest).subscribe(res => {
      const result = res.answers;
      result.forEach((ans: { display: string; }) => {
        this.testsList.push(this.translationService.getDropdownTranslation('tests', ans.display));
      });
    });
  }

  /**
  * Toggle test add form, show/hide add more test button
  * @returns {void}
  */
  toggleTest() {
    this.addMoreTest = !this.addMoreTest;
    this.addTestForm.reset();
  }

  /**
  * Get tests for the visit
  * @returns {void}
  */
  checkIfTestPresent(): void {
    this.tests = [];
    const sourceEncounterUuids = getSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptTest)
      .subscribe((response: ObsApiResponseModel) => {
        response.results.forEach((obs: ObsModel) => {
          if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
            if(this.appConfigService.patient_visit_summary.dp_investigations_secondary) {
              this.testForm.patchValue({uuid:obs.uuid, test:obs.value})
            } else {
              this.tests.push(obs);
              if (this.aillmtxTestComponent) {
                this.aillmtxTestComponent.existingTest = [...this.tests];
              }
            }
          }
        });
      });
  }

  /**
  * Add test
  * @returns {void}
  */
  addTest(): void {
    if (this.selectedTests.length > 0) {
      const test = this.selectedTests[0];
      if (!this.tests.find((o: TestModel) => o.value === test)) {
        const newTest: TestModel = { value: test, uuid: null };
        this.tests.push(newTest);
        if (this.aillmtxTestComponent) {
          this.aillmtxTestComponent.existingTest = [...this.tests];
        }
        this.removeTest(test);
        this.testSaved.emit(this.tests);
      } else {
        this.toastr.warning(this.translateService.instant('Test already added, please add another test.'), this.translateService.instant('Already Added'));
      }
      return;
    }
    if (this.addTestForm.invalid) {
      return;
    }
    const testValue = this.addTestForm.value.test;
    if (this.tests.find((o: TestModel) => o.value === testValue)) {
      this.toastr.warning(this.translateService.instant('Test already added, please add another test.'), this.translateService.instant('Already Added'));
      return;
    }
    const newTest: TestModel = { value: testValue, uuid: null };
    this.tests.push(newTest);
    this.addTestForm.reset();
    this.testSaved.emit(this.tests);
  }

  /**
  * Delete test for a given index and uuid
  * @param {number} index - Index
  * @param {string} uuid - Test obs uuid
  * @returns {void}
  */
  deleteTest(index: number, uuid: string): void {
    this.diagnosisService.deleteObs(uuid).subscribe(() => {
      this.tests.splice(index, 1);
      if (this.aillmtxTestComponent) {
        this.aillmtxTestComponent.existingTest = [...this.tests];
      }
      this.testSaved.emit(this.tests);
    });
  }

  onAITestSelected(): void {
    if (this.selectedTests.length > 0) {
      const selectedTest = this.selectedTests[0];
      this.addTestForm.patchValue({ test: selectedTest });
    } else {
      this.addTestForm.reset();
    }
  }

  removeTest(test: string): void {
    if (this.aillmtxTestComponent) {
      this.aillmtxTestComponent.onAITestChange(test);
      if (this.selectedTests.length === 0) {
        this.addTestForm.reset();
      } else {
        const nextTest = this.selectedTests[0];
        if (nextTest) {
          this.addTestForm.patchValue({ test: nextTest });
        }
      }
    }
  }

  /**
  * Toggle referral add form, show/hide add more referral button
  * @returns {void}
  */
  toggleReferral(): void {
    this.addMoreReferral = !this.addMoreReferral;
    this.addReferralForm.reset();
  }

  /**
  * Get referrals for the visit
  * @returns {void}
  */
  checkIfReferralPresent(): void {
    this.referrals = [];
    const sourceEncounterUuids = getSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptReferral)
      .subscribe((response: ObsApiResponseModel) => {
        response.results.forEach((obs: ObsModel) => {
          const obs_values = obs.value.split(':');
          if (sourceEncounterUuids.includes(obs.encounter?.uuid) && obs_values.length > 1 && !this.appConfigService?.patient_visit_summary?.dp_referral_secondary) {
            this.referrals.push({ uuid: obs.uuid, speciality: obs_values[0].trim(), facility: obs_values[1].trim(), priority: obs_values[2].trim(), reason: obs_values[3].trim() ? obs_values[3].trim() : '-' });
            if (this.aillmtxReferralComponent) {
              this.aillmtxReferralComponent.existingReferral = [...this.referrals];
            }
          } else if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
            this.referralSecondaryForm.patchValue({ uuid: obs.uuid, ref: obs.value })
          }
        });
      });
  }

  /**
  * Save referral
  * @returns {void}
  */
  addReferral(): void {
    const candidate = this.selectedReferrals.length > 0
      ? { speciality: (this.selectedReferrals[0] as any).referral_to, facility: (this.selectedReferrals[0] as any).referral_facility }
      : { speciality: this.addReferralForm.value.speciality, facility: this.addReferralForm.value.facility };
    const isNamcoReferral = this.appConfigService?.namco_referral_section && this.isNamcoReferralTarget(candidate.speciality, candidate.facility);
    if (isNamcoReferral) {
      // The patient declined consent for the NAMCO referral.
      if (this.isNamcoConsentDeclined) {
        this.toastr.warning(this.translateService.instant("This visit will not be referred to a NAMCO doctor because 'Refer to NAMCO' is set to 'No'."), this.translateService.instant('Referral Not Allowed'));
        return;
      }
      // A NAMCO referral only fills once per visit.
      if (this.hasNamcoReferralAdded) {
        this.toastr.warning(this.translateService.instant('A NAMCO referral has already been added for this visit.'), this.translateService.instant('Referral Already Added'));
        return;
      }
    }

    if (this.selectedReferrals.length > 0) {
      const selectedReferral = this.selectedReferrals[0] as any;
      const refer_reason = selectedReferral.remark ? selectedReferral.remark : '';
      const formattedReferral = { 
        speciality: selectedReferral.referral_to, 
        facility: selectedReferral.referral_facility, 
        priority: 'Elective', 
        reason: refer_reason
      };

      if(!this.referrals.find((o: ReferralModel) => o.speciality === formattedReferral.speciality)) {
        this.referrals.push(formattedReferral);
        if (this.aillmtxReferralComponent) {
          this.aillmtxReferralComponent.existingReferral = [...this.referrals];
        }
        this.addReferralForm.controls.priority_refer.setValue('Elective');
        this.removeReferral(selectedReferral);
        this.referralSaved.emit(this.referrals);
        if (isNamcoReferral) { this.removeFollowUpForNamcoReferral(); }
      } else {
        this.toastr.warning(this.translateService.instant('Referral already added, please add another referral.'), this.translateService.instant('Already Added'));
      }
      return;
    }

    if (this.addReferralForm.invalid || !this.isVisitNoteProvider) {
      return;
    }

    if (this.referrals.find((o: ReferralModel) => o.speciality === this.addReferralForm.value.speciality)) {
      this.toastr.warning(this.translateService.instant('Referral already added, please add another referral.'), this.translateService.instant('Already Added'));
      return;
    }

    const refer_reason = this.addReferralForm.value.reason ? this.addReferralForm.value.reason : '';
    this.referrals.push({ 
      speciality: this.addReferralForm.value.speciality, 
      facility: this.addReferralForm.value.facility, 
      priority: this.addReferralForm.value.priority_refer, 
      reason: refer_reason 
    });
    this.addReferralForm.reset();
    this.addReferralForm.controls.priority_refer.setValue('Elective');
    this.referralSaved.emit(this.referrals);
    if (isNamcoReferral) { this.removeFollowUpForNamcoReferral(); }
  }

  /**
  * A NAMCO referral was added: follow-up doesn't apply to it, so remove a "Yes" follow-up and say why.
  * @returns {void}
  */
  removeFollowUpForNamcoReferral(): void {
    const want = this.followUpForm.value.wantFollowUp;
    if (want !== 'Yes' && want !== 'Да') { return; }
    if (this.followUpForm.value.uuid) {
      this.deleteFollowUp();
    } else {
      this.followUpForm.patchValue({ wantFollowUp: '', followUpDate: null, followUpTime: null, followUpReason: null, followUpType: this.isTurnServer ? 'Telemedicine' : null });
    }
    this.toastr.warning(this.translateService.instant('Follow-up is not applicable for a Namco referral, so it has been removed.'), this.translateService.instant('Follow-up Removed'));
  }

  /**
  * Delete referral for a given index and uuid
  * @param {number} index - Index
  * @param {string} uuid - Referral obs uuid
  * @returns {void}
  */
  deleteReferral(index: number, uuid: string): void {
    this.diagnosisService.deleteObs(uuid).subscribe(() => {
      this.referrals.splice(index, 1);
      if (this.aillmtxReferralComponent) {
        this.aillmtxReferralComponent.existingReferral = [...this.referrals];
      }
      this.referralSaved.emit(this.referrals);
    });
  }

  onAIReferralSelected(): void {
    if (this.selectedReferrals.length > 0) {
      const selectedReferral = this.selectedReferrals[0] as any;
      this.addReferralForm.patchValue({
        speciality: selectedReferral.referral_to,
        facility: selectedReferral.referral_facility,
        priority_refer: selectedReferral.priority || 'Elective',
        reason: selectedReferral.remark
      });
    } else {
      this.addReferralForm.reset();
      this.addReferralForm.controls.priority_refer.setValue('Elective');
    }
  }

  removeReferral(referral: any): void {
    if (this.aillmtxReferralComponent) {
      this.aillmtxReferralComponent.onAIReferralChange(referral);
      if (this.selectedReferrals.length === 0) {
        this.addReferralForm.reset();
        this.addReferralForm.controls.priority_refer.setValue('Elective');
      }
    }
  }

  /**
  * Get followup for the visit
  * @returns {void}
  */
  checkIfFollowUpPresent(): void {
    const sourceEncounterUuids = getSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptFollow).subscribe((response: ObsApiResponseModel) => {
      response.results.forEach((obs: ObsModel) => {
        if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
          let followUpDate: string, followUpTime: any, followUpReason: any, wantFollowUp: string = 'No', followUpType: any;
          if (obs.value.includes('Time:') || obs.value.includes('Remark:')) {
            const result = obs.value.split(',').filter(Boolean);
            const remark = result.find((v: string) => v.includes('Remark:'))?.split('Remark:')?.[1]?.trim();
            followUpDate = moment(result[0]).format('YYYY-MM-DD');
            followUpReason = remark ? remark : null;
            wantFollowUp = 'Yes';

            // Only try to get Time if the feature is enabled
            if (this.isFeatureAvailable('followUpTime')) {
              const time = result.find((v: string) => v.includes('Time:'))?.split('Time:')?.[1]?.trim();
              followUpTime = time ? time : null;
            }
          }
          // Only try to get Type if the feature is enabled and a follow-up was actually requested
          if (this.isFeatureAvailable('followUpType') && wantFollowUp === 'Yes') {
            const type = obs.value.includes('Type:') ? obs.value.split('Type:')?.[1]?.trim() : null;
            followUpType = type && type !== 'null' ? type : (this.isTurnServer ? 'Telemedicine' : null);
          }
          this.followUpDatetime = obs.value;
          this.followUpForm.patchValue({
            present: true,
            wantFollowUp,
            followUpDate,
            followUpTime: this.isFeatureAvailable('followUpTime') ? followUpTime : null,
            followUpReason,
            uuid: obs.uuid,
            followUpType: this.isFeatureAvailable('followUpType') ? followUpType : null
          });
        }
      });
    });
  }

  /**
  * Save followup
  * @returns {Observable<any>}
  */
  saveFollowUp(): Observable<any> {
    if (this.followUpForm.value.wantFollowUp === 'Yes') {
      const value = `${moment(this.followUpForm.value.followUpDate).format('YYYY-MM-DD')}${this.isFeatureAvailable('followUpTime') ? ',Time:' + (this.followUpForm.value.followUpTime) : ''},Remark:${this.followUpForm.value.followUpReason}${this.isFeatureAvailable('followUpType') ? ',Type:' + (this.followUpForm.value.followUpType) : ''}`;
      
      if (this.followUpForm.value.uuid) {
        return this.encounterService.updateObs(this.followUpForm.value.uuid, { value });
      } else {
        if (this.aillmtxFollowupComponent) {
          this.aillmtxFollowupComponent.existingFollowUp.push({
            present: true,
            wantFollowUp: 'Yes',
            followUpDate : this.followUpForm.value.followUpDate,
            followUpTime : this.isFeatureAvailable('followUpTime') ? this.followUpForm.value.followUpTime : null,
            followUpReason : this.followUpForm.value.followUpReason,
            followUpType : this.isFeatureAvailable('followUpType') ? this.followUpForm.value.followUpType : null
          });
        }
        this.encounterService.postObs({
          concept: conceptIds.conceptFollow,
          person: this.visit.patient.uuid,
          obsDatetime: new Date(),
          value: value,
          encounter: this.visitNotePresent.uuid
        }).subscribe ( (res) => {
            this.followUpForm.patchValue({
            present: true,
            wantFollowUp: 'Yes',
            followUpDate : this.followUpForm.value.followUpDate,
            followUpTime : this.isFeatureAvailable('followUpTime') ? this.followUpForm.value.followUpTime : null,
            followUpReason : this.followUpForm.value.followUpReason,
            uuid: res.uuid,
            followUpType : this.isFeatureAvailable('followUpType') ? this.followUpForm.value.followUpType : null
          });
        });
        this.followUpSaved.emit(this.followUpForm.value);
      }
    } else {
      const noFollowUpValue = this.followUpForm.value.wantFollowUp;
      this.encounterService.postObs({
        concept: conceptIds.conceptFollow,
        person: this.visit.patient.uuid,
        obsDatetime: new Date(),
        value: noFollowUpValue,
        encounter: this.visitNotePresent.uuid
      }).subscribe ( (res) => {
          this.followUpForm.patchValue({
            present: true,
            wantFollowUp: 'No',
            followUpDate : null,
            followUpTime : this.isFeatureAvailable('followUpTime') ? this.followUpForm.value.followUpTime : null,
            followUpReason :null,
            uuid: res.uuid,
            followUpType : null
          });
          if (this.aillmtxFollowupComponent) {
            this.aillmtxFollowupComponent.existingFollowUp.push({
              present: true,
              wantFollowUp: 'No',
              followUpDate : null,
              followUpTime : this.isFeatureAvailable('followUpTime') ? this.followUpForm.value.followUpTime : null,
              followUpReason : null,
              followUpType : null
            });
          }
      });
      this.followUpSaved.emit(this.followUpForm.value);
    }
  }

  /**
  * Delete followup
  * @returns {void}
  */
  deleteFollowUp(): void {
    this.diagnosisService.deleteObs(this.followUpForm.value.uuid).subscribe(() => {
      const followUp = { present: false, uuid: null, wantFollowUp: '', followUpDate: null, followUpTime: null, followUpReason: null, followUpType: this.isTurnServer ? 'Telemedicine' : null }
      this.followUpForm.patchValue(followUp);
      this.followUpDatetime = null;
      if (this.aillmtxFollowupComponent) {
        this.aillmtxFollowupComponent.existingFollowUp = [];
        this.aillmtxFollowupComponent.selectedFollowUp = [];
      }
      this.followUpSaved.emit(followUp);
    });
  }

  onAIFollowUpSelected(): void {
    if(this.aillmtxFollowupComponent.existingFollowUp.length === 0){
      this.setSelectedFollowUp();
    } else {
      this.diagnosisService.deleteObs(this.aillmtxFollowupComponent.existingFollowUp[0]?.uuid).subscribe(() => {
      this.aillmtxFollowupComponent.existingFollowUp = [];
      this.followUpForm.reset();
      this.setSelectedFollowUp();
      });
    }
  }

  setSelectedFollowUp() {
      const selectedFollowUp = this.selectedFollowups[0];
      if (this.selectedFollowups.length > 0 && selectedFollowUp.follow_up_duration && selectedFollowUp.reason_for_follow_up) {
        const daysToAdd = this.convertDurationToDays(selectedFollowUp.follow_up_duration);
        if (selectedFollowUp.follow_up_required) {
          this.followUpForm.patchValue({
            present: false,
            wantFollowUp: 'Yes',
            followUpDate: moment().add(daysToAdd, 'days').toDate(),
            followUpTime: '10:00 AM',
            followUpReason: selectedFollowUp.reason_for_follow_up,
            followUpType: null
          });
        }
      }else {
        this.followUpForm.reset();
      }
    }
  
  convertDurationToDays(durationString) {
    // Match number and unit (week/day/month) from the input string
    const durationMatch = durationString.match(/(\d+)\s*(week|day|month)/i);
    let days = 7;

    if (durationMatch) {
      const number = parseInt(durationMatch[1]);
      const unit = durationMatch[2].toLowerCase();

      switch (unit) {
        case 'week':
          days = number * 7;
          break;
        case 'month':
          days = number * 30;
          break;
        case 'day':
          days = number;
          break;
      }
    }
    return days;
  }

  removeFollowUp(follow: string): void {
    if (this.aillmtxFollowupComponent) {
      this.aillmtxFollowupComponent.onAIFollowUpChange(follow);
      if (this.selectedFollowups.length === 0) {
        this.followUpForm.reset();
        Object.keys(this.followUpForm.controls).forEach(key => {
          const control = this.followUpForm.get(key);
          control?.clearValidators();
          control?.updateValueAndValidity();
        });
      }
    }
  }

  isDiagnosisExists(diagnosis: string): boolean {
    return this.existingDiagnosis.some(d => 
      d.diagnosisName.trim().toLowerCase() === diagnosis.trim().toLowerCase()
    );
  }

  isDiagnosisSelected(diagnosis: string): boolean {
    return this.selectedDiagnoses.includes(diagnosis) || 
           this.existingDiagnosis.some(d => 
             d?.diagnosisName.trim().toLowerCase() === diagnosis.trim().toLowerCase()
           );
  }

  onAIDiagnosisChange(diagnosis: string): void {
    if (!diagnosis) {
      this.aillmddxComponent?.selectedDiagnosis?.length && (this.aillmddxComponent.selectedDiagnosis.length = 0);
    } else {
      const normDiagnosis = diagnosis.trim().toLowerCase();
      const index = this.selectedDiagnoses.findIndex(
        d => d.trim().toLowerCase() === normDiagnosis
      );

      index > -1
        ? this.selectedDiagnoses.splice(index, 1)
        : this.selectedDiagnoses.push(diagnosis);
    }

    if (this.selectedDiagnoses.length > 0) {
      this.diagnosisForm.patchValue({
        diagnosisName: this.selectedDiagnoses[0],
        diagnosisAiGenerated: 'AI generated'
      });
    } else {
      this.diagnosisForm.reset();
      ['diagnosisCode', 'isSnomed'].forEach(control => {
        if (this.diagnosisForm.contains(control)) {
          this.diagnosisForm.removeControl(control);
        }
      });
    }

    if (this.aillmddxComponent) {
      this.aillmddxComponent.selectedDiagnosis = [...this.selectedDiagnoses];
    }
  }

  /**
  * Check if login profile then show/hide features accondingly
  * @returns {boolean}
  */
  showAndHideUiElements(): boolean {
    const doctorName = getCacheData(true, doctorDetails.USER)?.person?.display;
    return this.showAndHideUiElement = !doctorName || !doctorName.includes('Namco');
  }
}

