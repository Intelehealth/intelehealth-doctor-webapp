import { MobilabService } from 'src/app/services/mobilab.service';
import { Component, OnDestroy, OnInit, ViewChild, AfterViewInit, ElementRef, ViewContainerRef, SimpleChanges } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { PageTitleService } from 'src/app/core/page-title/page-title.service';
import { VisitService } from 'src/app/services/visit.service';
import { ProviderService } from 'src/app/services/provider.service';
import { InsightService } from 'src/app/services/insight.service';
import { insightEvents } from 'src/config/insight-events';
import { environment } from 'src/environments/environment';
import * as moment from 'moment';
import { AppointmentService } from 'src/app/services/appointment.service';
import { DiagnosisService } from 'src/app/services/diagnosis.service';
import { AbstractControl, FormControl, FormGroup, FormsModule, Validators } from '@angular/forms';
import { ToastrService } from 'ngx-toastr';
import { CoreService } from 'src/app/services/core/core.service';
import { ReportAiIssueDialogData } from 'src/app/modal-components/report-ai-issue/report-ai-issue.component';
import { OverrideReasonItem } from 'src/app/modal-components/ddx-ttx-override-reason/ddx-ttx-override-reason.component';
import { EncounterService } from 'src/app/services/encounter.service';
import { MindmapService } from 'src/app/services/mindmap.service';
import { WebrtcService } from 'src/app/services/webrtc.service';
import { MatAccordion } from '@angular/material/expansion';
import medicines from '../../core/data/medicines';
import doses from '../../core/data/dose';
import { BehaviorSubject, forkJoin, interval, Observable, of, Subject, Subscription } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, filter, finalize, map, switchMap, tap } from 'rxjs/operators';
import { MatTableDataSource } from '@angular/material/table';
import { DateAdapter, MAT_DATE_FORMATS, NativeDateAdapter } from '@angular/material/core';
import { formatDate } from '@angular/common';
import { LinkService } from 'src/app/services/link.service';
import { MatDialogRef } from '@angular/material/dialog';
import { ChatBoxComponent } from 'src/app/modal-components/chat-box/chat-box.component';
import { VideoCallComponent } from 'src/app/modal-components/video-call/video-call.component';
import { TranslateService } from '@ngx-translate/core';
import { TranslationService } from 'src/app/services/translation.service';
import { isSakshamaStudyOn } from 'src/app/utils/sakshama-flags';
import { calculateBMI, convertCelsiusToFahrenheit, deleteCacheData, getCacheData, getAge, getFieldValueByLanguage, setCacheData, isFeaturePresent, getCallDuration, autoGrowTextZone, autoGrowAllTextAreaZone, obsStringify, obsParse, isNamcoDoctor, getSourceEncounterUuids, checkIfDateOldThanOneDay as getAppointmentCountdown, getPatientDisplayId, PatientDisplayId } from 'src/app/utils/utility-functions';
import { doctorDetails, languages, visitTypes, facility, refer_specialization, refer_prioritie, strength, days, timing, PICK_FORMATS, conceptIds, visitAttributeTypes } from 'src/config/constant';
import { VisitSummaryHelperService } from 'src/app/services/visit-summary-helper.service';
import { ApiResponseModel, DataItemModel, DiagnosisModel, DiagnosticModel, DocImagesModel, EncounterModel, EncounterProviderModel, MedicineModel, ObsApiResponseModel, ObsModel, PatientHistoryModel, PatientIdentifierModel, PatientModel, PatientVisitSection, PatientVisitSummaryConfigModel, PersonAttributeModel, ProviderAttributeModel, ProviderModel, RecentVisitsApiResponseModel, ReferralModel, SpecializationModel, TestModel, VisitAttributeModel, VisitModel, VitalModel, DiagnosticUnit, DiagnosticName, DropdownItemModel, StandardMedicineModel } from 'src/app/model/model';
import { AppConfigService } from 'src/app/services/app-config.service';
import { checkIsEnabled, VISIT_SECTIONS } from 'src/app/utils/visit-sections';
import { isNcdEligible, NcdScreening, parseNcdScreening } from '../ncd-screening/ncd-screening.model';
import { NgSelectComponent } from '@ng-select/ng-select';
import { NgxRolesService } from 'ngx-permissions';
// import diagnostics from '../../core/data/diagnostics';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { FollowUpInstructionComponent } from './follow-up-instruction/follow-up-instruction.component';
import { NotesComponent } from './notes/notes.component';
import durationUnitList from 'src/app/core/data/durationUnitList';
import instructionRemarks from 'src/app/core/data/instructionRemarks';
import { keepOnlyPairedEvents } from 'src/app/utils/paired-events';
import { AnalyticsService } from 'src/app/services/analytics.service';
import { QueueGateResult, QueueService } from 'src/app/services/queue.service';
import { AbdmService } from 'src/app/abdm/abdm.service';
import { AbdmCareContextData } from 'src/app/abdm/abdm.models';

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
  selector: 'app-visit-summary',
  templateUrl: './visit-summary.component.html',
  styleUrls: ['./visit-summary.component.scss'],
  providers: [
    { provide: DateAdapter, useClass: PickDateAdapter },
    { provide: MAT_DATE_FORMATS, useValue: PICK_FORMATS }
  ]
})
export class VisitSummaryComponent implements OnInit, OnDestroy, AfterViewInit {
  readonly sakshamaDiagnosisOnly = isSakshamaStudyOn();
  readonly prescriptionImageUploadEnabled = isSakshamaStudyOn();
  @ViewChild('visitNoteDiv') visitNoteDiv: ElementRef;
  visit: VisitModel;
  patient: PatientModel;
  baseURL: string = environment.baseURL;
  visitAppointment: string;
  visitStatus: string;
  providerName: string;
  hwPhoneNo: string;
  clinicName: string;
  vitalObs: ObsModel[] = [];
  ncdScreening: NcdScreening | null = null;
  /** Mobilab Test section instead of Investigations: Mobilab is on and the patient is NCD eligible (Diabetes / Hypertension). */
  mobilabTestEnabled = false;
  bpReadings: { label: string; value: string }[] = [];
  cheifComplaints: string[] = [];
  checkUpReasonData: PatientHistoryModel[] = [];
  physicalExaminationData: PatientHistoryModel[] = [];
  patientHistoryData: PatientHistoryModel[] = [];

  additionalDocs: DocImagesModel[] = [];
  eyeImages: DocImagesModel[] = [];
  medicines: MedicineModel[] = [];
  standardMedicines: StandardMedicineModel[] = [];
  existingDiagnosis: DiagnosisModel[] = [];
  advices: ObsModel[] = [];
  additionalInstructions: ObsModel;
  // Track which items have been sent to manual APIs to prevent duplicates
  private sentDiagnosisNames: Set<string> = new Set();
  private sentMedicationNames: Set<string> = new Set();
  tests: TestModel[] = [];
  referrals: ReferralModel[] = [];
  pastVisits: VisitModel[] = [];
  minDate = new Date();
  selectedTabIndex = 0;
  facilities: DataItemModel[] = facility.facilities
  specializations: SpecializationModel[] = [];
  referSpecializations: DropdownItemModel[] = [];
  readonly OTHERS_SPECIALITY = 'Others';
  refer_priorities: DataItemModel[] = refer_prioritie.refer_priorities;
  strengthList: DataItemModel[] = strength.strengthList
  daysList: DataItemModel[] = days.daysList
  timingList: DataItemModel[] = timing.timingList
  durationUnitList: DataItemModel[] = durationUnitList;
  instructionRemarks:DataItemModel[] =[]; 
  timeList: string[] = [];
  drugNameList: DataItemModel[] = [];
  advicesList: string[] = [];
  testsList: string[] = [];

  visitEnded: EncounterModel | string;
  visitCompleted: EncounterModel | boolean;
  hasReferral: EncounterModel | boolean;
  // Guards createReferralEncounterForNamco() against creating a duplicate Referral encounter
  // if it gets invoked again (e.g. a double click on Share Prescription) before the first call
  // has finished.
  isCreatingNamcoReferralEncounter = false;
  visitNotePresent: EncounterModel;
  isCreatingVisitNote = false;
  isVisitNoteProvider = false;
  isNamcoDoctorLoggedIn = false;
  visitNoteDoctorName = '';
  patientDisplayId: PatientDisplayId;
  // Show or hide the "OpenMRS ID" / "TMH Case Number" label next to the patient ID in the header. The ID itself is always shown.
  showOpenMrsIdLabel = false;
  showTmhCaseNumberLabel = false;

  get showVisitInProgressBanner(): boolean {
    return this.visitSummaryService.isVisitInProgressWithAnotherDoctor({
      visitNoteExists: !!this.visitNotePresent,
      visitFinished: !!this.visitCompleted || !!this.visitEnded,
      isVisitNoteProvider: this.isVisitNoteProvider,
      isMCCUser: this.isMCCUser,
      doctorName: this.visitNoteDoctorName
    });
  }
  referSpecialityForm: FormGroup;
  provider: ProviderModel;
  showAll = true;
  @ViewChild(MatAccordion) accordion: MatAccordion;

  addMoreMedicine = false;
  addMoreAdvice = false;
  addMoreTest = false;
  addMoreReferral = false;
  addMoreDiagnosis = false;

  hwInteractionUuid: String;
  patientInteractionUuid: String;
  referralConsentForm: FormGroup;
  patientCallStatusForm: FormGroup;
  diagnosisForm: FormGroup;
  addMedicineForm: FormGroup;
  addStandardMedicineForm: FormGroup;
  additionalInstructionForm: FormGroup;
  addAdviceForm: FormGroup;
  addTestForm: FormGroup;
  testForm: FormGroup;
  addReferralForm: FormGroup;
  followUpForm: FormGroup;
  followUpDatetime: string;

  displayedColumns: string[] = ['action', 'created_on', 'consulted_by', 'cheif_complaint', 'summary', 'prescription', 'prescription_sent'];
  dataSource = new MatTableDataSource<any>();

  diagnosisSubject: BehaviorSubject<any>;
  diagnosis$: Observable<any>;
  private dSearchSubject: Subject<string> = new Subject();
  diagnosisValidated: boolean = false;

  dialogRef1: MatDialogRef<ChatBoxComponent>;
  dialogRef2: MatDialogRef<VideoCallComponent>;
  currentComplaint: string;

  additionalNotes = '';
  isCalling: boolean = false;
  autoCallStarted: boolean = false;

  openChatFlag: boolean = false;


  patientRegFields: string[] = [];
  vitals: VitalModel[] = [];
  diagnostics: DiagnosticModel[] = [];
  digitalStethoscope: DiagnosticModel[] = [];
  patientVisitSummary: PatientVisitSummaryConfigModel;
  pvsConfigs: PatientVisitSection[] = [];
  pvsConstant = VISIT_SECTIONS;

  hasChatEnabled: boolean = false;
  hasVideoEnabled: boolean = false;
  hasAudioEnabled: boolean = false;
  hasWebRTCEnabled: boolean = false;
  hasVitalsEnabled: boolean = false;
  hasPatientAddressEnabled: boolean = false;
  hasPatientOtherEnabled: boolean = false;
  hasAILLMEnabled: boolean = false;

  collapsed: boolean = false;
  isMCCUser: boolean = false;
  isTurnServer: boolean = environment.isTurnServer;
  magicLinkUrl: string = null;
  generatingMagicLink: boolean = false;
  brandName = environment.brandName === 'KCDO';
  diagnosticList;
  sanitizedValue: SafeHtml;
  changedFields: any;
  editFormValues: boolean = false;
  public changesMade: boolean = false;
  public isCallInProgress: boolean = false;
  callTimerInterval: Subscription;
  callDuration: number = 0;
  arrCallDurations: any[] = [];
  callDurationTimeStamp: number;
  callDurationsUuid: string;
  selectedDiagnoses: string[] = [];

  updatedObsData: any;
  referralSecondaryForm: FormGroup;
  diagnosisSecondaryForm: FormGroup;
  discussionSummaryForm: FormGroup;
  @ViewChild(FollowUpInstructionComponent) followUpInstructionComponentRef: FollowUpInstructionComponent;
  @ViewChild('familyHistoryNote') familyHistoryNoteRef: NotesComponent;
  @ViewChild('pastMedicalHistoryNote') pastMedicalHistoryNoteRef: NotesComponent;
  @ViewChild('notes') notesRef: NotesComponent;
  genderData: any = { "M": "Male", "F": "Female", "O": "Other" }
  patientInteractionCommentForm: FormGroup
  patientInteractionNotesForm: FormGroup
  @ViewChild('lazyDDxContainer', { read: ViewContainerRef, static: false }) lazyLoadDDxContainer!: ViewContainerRef;
  ddxCompRef: any;
  furtherQuestionsList: string[] = [];
  showAndHideUiElement: boolean = true;
  hasFollowUp:boolean=false;
  async lazyLoadDDx() {
    setTimeout(async () => {
      if (!this.lazyLoadDDxContainer) {
        return;
      }
      this.lazyLoadDDxContainer.clear();
      const { DiagnosisComponent } = await import(/* webpackChunkName: "diagnosis-aillm-ddx" */'./diagnosis/diagnosis.component');
      this.ddxCompRef = this.lazyLoadDDxContainer.createComponent(DiagnosisComponent);
      if (this.ddxCompRef) {
        this.ddxCompRef.instance.visit = this.visit;
        this.ddxCompRef.instance.patientInfo = this.patient;
        this.ddxCompRef.instance.patientHistoryData = this.patientHistoryData;
        this.ddxCompRef.instance.isMCCUser = this.isMCCUser;
        this.ddxCompRef.instance.isVisitNoteProvider = this.isVisitNoteProvider;
        this.ddxCompRef.instance.visitEnded = this.visitEnded;
        this.ddxCompRef.instance.visitCompleted = this.visitCompleted;
        this.ddxCompRef.instance.patientInteractionNotesForm = this.patientInteractionNotesForm;
        this.ddxCompRef.instance.hasAILLMEnabled = this.hasAILLMEnabled;
        this.ddxCompRef.instance.referralConsentForm = this.referralConsentForm;
        this.ddxCompRef.instance.isNamcoDoctorLoggedIn = this.isNamcoDoctorLoggedIn;

        // this.ddxCompRef.instance.diagnosisReceived.subscribe((digData:any)=>{
        //   if(this.visitNotePresent && !this.visitEnded && this.isVisitNoteProvider && !this.visitCompleted){
        //     this.SaveAIDiagosisHistory(this.visit,digData);
        //   }
        // })

        // Subscribe to diagnosis saved event
        this.ddxCompRef.instance.diagnosisSaved.subscribe((diagnoses: any[]) => {
          const lastDiagnosis = diagnoses[diagnoses.length - 1];
          if(!lastDiagnosis?.diagnosisCode) {
          let diagnosisName = lastDiagnosis?.diagnosisName;
          if (diagnosisName?.includes('/')) {
            const parts = diagnosisName.split('/');
            diagnosisName = parts[0]; // Take the first part as name
            }
            this.diagnosisService.getAISnomedDiagnosisList(diagnosisName).subscribe({
                next: (res) => {
                  if (res && res.result?.conceptId) {
                   diagnoses[diagnoses.length-1].diagnosisCode = res.result.conceptId;
                  }
                }
              });
            }
          this.existingDiagnosis = [...diagnoses];
          this.changesMade = true;
          if (this.updatedObsData) {
            this.updatedObsData.diagnosis = diagnoses;
            // Check if any diagnosis is AI-generated
            const hasAiGeneratedDiagnosis = diagnoses.some(diagnosis => diagnosis.diagnosisAiGenerated);
            if (hasAiGeneratedDiagnosis) {
              this.checkChanges(this.updatedObsData);
            }
          }
        });

        // Subscribe to further questions event
        this.ddxCompRef.instance.furtherQuestionsReceived.subscribe((questions: string[]) => {
          if (questions && questions.length) {
            this.furtherQuestionsList = [...questions];
          }
        });

        // Subscribe to medication saved event
        this.ddxCompRef.instance.medicationSaved.subscribe((medicines: any[]) => {
          // Merge new medications with existing ones, preserving UUIDs and saving flags
          this.standardMedicines = medicines.map(med => {
            const existing = this.standardMedicines.find(m => m.drug === med.drug);
            // If exists, keep the existing one (preserves UUID and saving flag)
            if (existing) {
              return existing;
            }
            // New medication - add with AI tracking data if applicable
            if (med.aiGenerated === true) {
              return {
                ...med,
                modified: false,
                rationale: med.rationale || [],
                likelihood: med.likelihood,
                originalAiData: med.originalAiData || {
                  dose: med.dose,
                  durationNo: med.durationNo,
                  durationUnit: med.durationUnit,
                  instructRemark: med.instructRemark,
                  frequency: med.frequency
                }
              };
            } else {
              return { ...med };
            }
          });
          this.changesMade = true;
          if (this.updatedObsData) {
            this.updatedObsData.addStandardMedicine = this.standardMedicines;
          }
        });
        // Subscribe to advice saved event
        this.ddxCompRef.instance.adviceSaved.subscribe((advices: any[]) => {
          this.advices = [...advices];
          this.changesMade = true;
          if (this.updatedObsData) {
            this.updatedObsData.addAdvice = advices;
          }
        });
        // Subscribe to test saved event
        this.ddxCompRef.instance.testSaved.subscribe((tests: any[]) => {
          this.tests = [...tests];
          this.changesMade = true;
          if (this.updatedObsData) {
            this.updatedObsData.addTests = tests;
          }
        });
        // Subscribe to referral saved event
        this.ddxCompRef.instance.referralSaved.subscribe((referrals: any[]) => {
          this.referrals = [...referrals];
          this.changesMade = true;
          if (this.updatedObsData) {
            this.updatedObsData.addReferral = referrals;
          }
        });
        // Subscribe to follow-up saved event
        this.ddxCompRef.instance.followUpSaved.subscribe((followUp: any) => {
          if (this.followUpForm) {
            this.followUpForm.patchValue(followUp);
          }
          this.changesMade = true;
          if (this.updatedObsData) {
            this.updatedObsData.followUp = followUp;
          }
        });
        // Subscribe to additional instruction saved event
        this.ddxCompRef.instance.additionalInstructionForm?.valueChanges.subscribe(() => {
          this.changesMade = true;
          if (this.updatedObsData) {
            this.updatedObsData.additionalInstruction = this.ddxCompRef.instance.additionalInstructionForm.value.value;
          }
        });
      }
    }, 1000);
  }
  isWhatsappCallWarningShown = false;
  consultationStartTime: Date; // Track consultation start time
  startingVisitNote = false; // Queue check / claim / encounter creation in flight

  reasons = {
    'Completed': [
      { name: 'Call closed. No further action from TMH team' },
      { name: 'To Repeat after Radiology/Pathology review (chargeable)' },
      { name: 'To Send Protocol Letter (chargeable)' }
    ],
    'Reschedule/Repeat Internally': [
      { name: 'Could not connect or Poor Network' },
      { name: 'Other discipline doctor could not be available' },
      { name: 'Patient to share Reports/ Scan Images/Video of Investigations' },
      { name: 'Repeat call with another DMG/Discipline (Non Chargeable)' },
      { name: 'Incomplete Visits' },
      { name: 'No Prescription' }
    ],
    'Close Call without Completion': [
      { name: 'Could not connect for attempts on 2 or more different days' },
      { name: 'Patient Not willing' },
      { name: 'Not found suitable for Tele-consult' },
      { name: 'Patient already visited the hospital' }
    ]
  };

  @ViewChild('reasonSelect', { static: false }) reasonSelectComponent: NgSelectComponent;
  reasonsList: { name: string }[] = [];

  frequencyList = ["Once daily", "Twice daily", "Three times daily", "Four times daily", "Every 30 minutes", "Every hour", "Every four hours", "Every eight hours", "Twice daily before meals", "Twice daily after meals"];

  mainSearch = (text$: Observable<string>, list: string[]) =>
    text$.pipe(
      debounceTime(200),
      distinctUntilChanged(),
      map(term => term.length < 1 ? [] : list.filter(v => v.toLowerCase().indexOf(term.toLowerCase()) > -1).slice(0, 10))
    )

  searchInstructionRemark = (text$: Observable<string>) => {
    return text$.pipe(
      debounceTime(200),
      distinctUntilChanged(),
      switchMap(term =>
        term.length < 2 ? of([]) : this.getOptions(term)
      )
    );
  } 

  search = (text$: Observable<string>) => this.mainSearch(text$, this.advicesList);
  search2 = (text$: Observable<string>) => this.mainSearch(text$, this.testsList);
  search3 = (text$: Observable<string>) => this.mainSearch(text$, this.drugNameList.map((val) => val.name));
  search4 = (text$: Observable<string>) => this.mainSearch(text$, this.strengthList.map((val) => val.name));
  search5 = (text$: Observable<string>) => this.mainSearch(text$, this.daysList.map((val) => val.name));
  search6 = (text$: Observable<string>) => this.mainSearch(text$, this.timingList.map((val) => val.name));
  search7 = (text$: Observable<string>) => this.mainSearch(text$, doses.map((val) => val.name));
  search8 = (text$: Observable<string>) => this.mainSearch(text$, this.durationUnitList.map((val) => val.name));
  search9 = (text$: Observable<string>) => this.searchInstructionRemark(text$);

  // Add this property to the component class
  obsData = {
    notes: [],
    familyHistoryNote: [],
    pastMedicalHistoryNote: [], 
    followUp: false,
    followUpInstruction: false,  // Changed to boolean
    diagnosis: [],
    addMedicine: [],
    addStandardMedicine: [],
    additionalInstruction: null,
    addAdvice: [],
    addTests: [],
    test: null,
    addReferral: [],
    discussionSummary: null,
    patientCallStatus: null,
    diagnosisSecondary: null,
    referralSecondary: null,
    patientInteractionComment: null,
    hwInteraction: null,
    patientInteraction: null,
    referralConsent: null,
    medicine: []
  };

  private _hwInteraction: string;
  private _patientInteraction: string;

  get hwInteraction(): string {
    return this._hwInteraction;
  }

  set hwInteraction(value: string) {
    if (this._hwInteraction !== value) {
      this._hwInteraction = value;
      this.updatedObsData.hwInteraction = true;
      this.checkChanges(this.updatedObsData);
    }
  }

  get patientInteraction(): string {
    return this._patientInteraction;
  }

  set patientInteraction(value: string) {
    if (this._patientInteraction !== value) {
      this._patientInteraction = value;
      this.updatedObsData.patientInteraction = true;
      this.checkChanges(this.updatedObsData);
    }
  }

  eventLog: any[] = [];
  eventLogAttributeUuid: string;

  constructor(
    private pageTitleService: PageTitleService,
    private route: ActivatedRoute,
    private router: Router,
    private visitService: VisitService,
    private appointmentService: AppointmentService,
    private diagnosisService: DiagnosisService,
    private toastr: ToastrService,
    private coreService: CoreService,
    private encounterService: EncounterService,
    private linkSvc: LinkService,
    private translateService: TranslateService,
    private translationService: TranslationService,
    private visitSummaryService: VisitSummaryHelperService,
    private mindmapService: MindmapService,
    public appConfigService: AppConfigService,
    private rolesService: NgxRolesService,
    private sanitizer: DomSanitizer,
    private analytics: AnalyticsService,
    private webrtcSvc: WebrtcService,
    private providerService: ProviderService,
    private insight: InsightService,
    private queueService: QueueService,
    private abdmService: AbdmService,
    private mobilabService: MobilabService) {
    Object.keys(this.appConfigService.patient_registration).forEach(obj => {
      this.patientRegFields.push(...this.appConfigService.patient_registration[obj].filter((e: { is_enabled: any; }) => e.is_enabled).map((e: { name: any; }) => e.name));
    });

    this.vitals = [...this.appConfigService.patient_vitals];
    this.diagnostics = this.appConfigService.patient_diagnostics_section ? [...this.appConfigService.patient_diagnostics] : [];
    this.digitalStethoscope = this.appConfigService.digital_stethoscope_section ? [...this.appConfigService.digital_stethoscope] : [];
    this.specializations = [...this.appConfigService.specialization];
    this.referSpecializations = [
      ...(this.appConfigService?.dropdown_values?.['refer specialisation']?.filter((val) => val?.is_enabled) || []),
      ...(environment.isTurnServer ? [{ id: -1, name: this.OTHERS_SPECIALITY, key: 'others', is_enabled: true }] : []),
    ];
    this.patientVisitSummary = { ...this.appConfigService.patient_visit_summary };
    this.openChatFlag = this.router.getCurrentNavigation()?.extras?.state?.openChat;

    this.referSpecialityForm = new FormGroup({
      refer: new FormControl(false, [Validators.required]),
      specialization: new FormControl(null, [Validators.required])
    });

    this.patientCallStatusForm = new FormGroup({
      uuid: new FormControl(null),
      reason: new FormControl(null, []),
      callStatus: new FormControl(null, []),
    });

    this.diagnosisForm = new FormGroup({
      diagnosisName: new FormControl(null, Validators.required),
      diagnosisType: new FormControl(null, Validators.required),
      diagnosisStatus: new FormControl(null, Validators.required),
    });

    this.addMedicineForm = new FormGroup({
      drug: new FormControl(null, [Validators.required]),
      strength: new FormControl(null, [Validators.required]),
      days: new FormControl(null, [Validators.required]),
      timing: new FormControl(null, [Validators.required]),
      frequency: new FormControl(null),
      remark: new FormControl('', [])
    });

    this.addStandardMedicineForm = new FormGroup({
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
      followUpType: new FormControl(environment.isTurnServer ? 'Telemedicine' : null)
    });

    this.referralSecondaryForm = new FormGroup({
      uuid: new FormControl(null),
      ref: new FormControl(null, [Validators.required])
    })

    this.diagnosisSecondaryForm = new FormGroup({
      uuid: new FormControl(null),
      diagnosis: new FormControl(null, [Validators.required]),
      type: new FormControl(null),
      tnm: new FormControl(null),
      otherStaging: new FormControl(null)
    })

    this.discussionSummaryForm = new FormGroup({
      uuid: new FormControl(null),
      value: new FormControl(null, [Validators.required])
    })

    this.referralConsentForm = new FormGroup({
      uuid: new FormControl(null),
      decision: new FormControl(null, [Validators.required]),
      consent: new FormControl(null)
    })

    this.patientInteractionCommentForm = new FormGroup({
      uuid: new FormControl(null),
      value: new FormControl(null, [Validators.required])
    })

    this.patientInteractionNotesForm = new FormGroup({
      uuid: new FormControl(null),
      value: new FormControl(null)
    });

    this.diagnosisSubject = new BehaviorSubject<any[]>([]);
    this.diagnosis$ = this.diagnosisSubject.asObservable();

    this.hasWebRTCEnabled = this.appConfigService?.webrtc_section;
    this.hasChatEnabled = this.appConfigService?.webrtc?.chat;
    this.hasVideoEnabled = this.appConfigService?.webrtc?.video_call;
    this.hasAudioEnabled = this.appConfigService?.webrtc?.audio_call;
    this.hasVitalsEnabled = this.appConfigService?.patient_vitals_section;
    this.hasPatientAddressEnabled = this.appConfigService?.patient_reg_address;
    this.hasPatientOtherEnabled = this.appConfigService?.patient_reg_other;
    this.hasAILLMEnabled = this.appConfigService?.ai_llm_section;

    if(!this.appConfigService.patient_diagnostics_section) {
      this.appConfigService.patient_visit_sections = this.appConfigService.patient_visit_sections.filter((e: PatientVisitSection) => e.key !== 'diagnostics');
    }
    this.pvsConfigs = this.appConfigService.patient_visit_sections.filter(obj=>!["share_prescription","share_patient_visit_summary"].includes(obj.key));
    this.isMCCUser = !!this.rolesService.getRole('ORGANIZATIONAL:MCC');
  }

  ngAfterViewInit(): void {
    this.formControlValueChanges();
    setTimeout(()=>{
      if(this.visitNoteDiv) autoGrowAllTextAreaZone(this.visitNoteDiv.nativeElement.querySelectorAll('textarea'));
      this.trackFormChanges();
    },2000)
  }

  ngOnInit(): void {
    this.translateService.use(getCacheData(false, languages.SELECTED_LANGUAGE));
    this.pageTitleService.setTitle({ title: '', imgUrl: '' });
    const id = this.route.snapshot.paramMap.get('id');
    this.provider = getCacheData(true, doctorDetails.PROVIDER);
    this.isNamcoDoctorLoggedIn = isNamcoDoctor(this.provider);
    this.insight.record({ event_name: insightEvents.VISIT_SUMMARY_VIEWED, entity_type: 'visit', entity_id: id });
    medicines.forEach(med => {
      this.drugNameList.push({ 'id': med.id, 'name': this.translateService.instant(med.name) });
    });
    
    // Reset changed fields and disable save as draft on page refresh
    this.updatedObsData = {...this.obsData};
    this.changesMade = false;
    
    this.getVisit(id);
    this.getInstructionRemarks();
    this.formControlValueChanges();
    this.dSearchSubject.pipe(debounceTime(500), distinctUntilChanged()).subscribe(searchTextValue => {
      this.searchDiagnosis(searchTextValue);
    });
    this.showAndHideUiElements();
  }

  /**
   * Watch for changes in hwInteraction and patientInteraction
   */
  private watchInteractionChanges() {
    // Create getters/setters for hwInteraction
    let hwInteractionValue = this.hwInteraction;
    Object.defineProperty(this, 'hwInteraction', {
      get: function() { return hwInteractionValue; },
      set: function(value) {
        if (value !== hwInteractionValue) {
          this.updatedObsData.hwInteraction = true;
          this.checkChanges(this.updatedObsData);
        }
        hwInteractionValue = value;
      }
    });

    // Create getters/setters for patientInteraction  
    let patientInteractionValue = this.patientInteraction;
    Object.defineProperty(this, 'patientInteraction', {
      get: function() { return patientInteractionValue; },
      set: function(value) {
        if (value !== patientInteractionValue) {
          this.updatedObsData.patientInteraction = true;
          this.checkChanges(this.updatedObsData);
        }
        patientInteractionValue = value;
      }
    });
  }

  checkOpenChatBoxFlag() {
    if (this.openChatFlag && this.hasWebRTCEnabled && this.hasChatEnabled) {
      setTimeout(() => {
        this.startChat();
      }, 1000);
    }
  }

  /**
  * Subscribe to the form control value changes observables
  * @return {void}
  */
  formControlValueChanges(): void {
   
    this.referSpecialityForm.get('refer').valueChanges.subscribe((val: boolean) => {
      if (val) {
        this.referSpecialityForm.get(doctorDetails.SPECIALIZATION).setValue(null);
      }
    });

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

  /**
  * Get visit
  * @param {string} uuid - Visit uuid
  * @return {void}
  */
  getVisit(uuid: string): void {
    this.visitService.fetchVisitDetails(uuid).subscribe((visit: VisitModel) => {
      if (visit) {
        setTimeout(()=>{
          this.editFormValues = true;
        },2000)
        this.visit = visit;
        this.visit.demarcation = this.visitDemarcation;
        if (this.visit.demarcation === visitTypes.FOLLOW_UP) {
          this.hasAILLMEnabled = false;
        }
        if (this.visitSummaryService.checkIfEncounterExists(visit.encounters, visitTypes.FLAGGED)) {
          this.visit['visitUploadTime'] = this.visitSummaryService.checkIfEncounterExists(visit.encounters, visitTypes.FLAGGED) ? this.visitSummaryService.checkIfEncounterExists(visit.encounters, visitTypes.FLAGGED)['encounterDatetime'] : null;
        } else if (this.visitSummaryService.checkIfEncounterExists(visit.encounters, visitTypes.ADULTINITIAL) || this.visitSummaryService.checkIfEncounterExists(visit.encounters, visitTypes.VITALS)) {
          this.visit['visitUploadTime'] = this.visitSummaryService.checkIfEncounterExists(visit.encounters, visitTypes.FLAGGED) ? this.visitSummaryService.checkIfEncounterExists(visit.encounters, visitTypes.ADULTINITIAL)['encounterDatetime'] : null;
        }
        this.checkVisitStatus(visit.encounters);
        this.visitService.patientInfo(visit.patient.uuid).subscribe((patient: PatientModel) => {
          if (patient) {
            this.patient = patient;
            this.patientDisplayId = getPatientDisplayId(patient);
            // Debug: what patientInfo() actually returned for identifiers. If
            // typeDisplay is undefined here, the fetch representation didn't
            // expand identifiers (isTurnServer flag / build), so the header shows NA.
            this.clinicName = visit.location?.display || '';

            // ABDM: resolve abha number / abha address for this patient
            this.abdmService.resolveAbhaDetails(this.patient, visit.attributes);
            // check if visit note exists for this visit
            // this.visitNotePresent = this.visitSummaryService.checkIfEncounterExists(visit.encounters, visitTypes.VISIT_NOTE);

            // check if visit note exists for this visit — resolved separately per doctor type
            if (this.isNamcoDoctorLoggedIn) {
              this.visitNotePresent = this.getVisitNotePresentForNamcoDoctor(visit.encounters);
            } else {
              this.visitNotePresent = this.getVisitNotePresentForNormalDoctor(visit.encounters);
            }
            this.visitNoteDoctorName = this.visitSummaryService.getVisitNoteDoctorName(this.visitNotePresent);
            // check if visit complete exists for this visit
            this.visitCompleted = this.visitSummaryService.checkIfEncounterExists(visit.encounters, visitTypes.VISIT_COMPLETE);
            // check if this visit has been referred to a specialist
            this.hasReferral = this.visitSummaryService.checkIfEncounterExists(visit.encounters, visitTypes.REFERRAL);
            // check if Patient Exit Survey exists for this visit.
            // Turn: the exit survey holds the patient's WhatsApp feedback, saved as soon as it
            // arrives (before the doctor shares), so only stopDatetime means the visit ended.
            this.visitEnded = environment.isTurnServer
              ? visit.stopDatetime
              : this.visitSummaryService.checkIfEncounterExists(visit.encounters, visitTypes.PATIENT_EXIT_SURVEY) || visit.stopDatetime;
            this.getPastVisitHistory();
            this.maybeAutoStartCall();
            if (this.visitNotePresent) {
              // Set consultation start time from visit note encounter datetime if not already set
              if (!this.consultationStartTime && this.visitNotePresent.encounterDatetime) {
                this.consultationStartTime = new Date(this.visitNotePresent.encounterDatetime);
              }
              this.visitNotePresent.encounterProviders.forEach((p: EncounterProviderModel) => {
                if (p.provider.uuid === this.provider.uuid) {
                  this.isVisitNoteProvider = true;
                }
              });
              this.checkIfPatientInteractionPresent(visit.attributes);
              this.checkIfDiagnosisPresent();
              this.checkIfMedicationPresent();
              this.checkIfAdditionalInstructionPresent();
              this.getAdvicesList();
              this.checkIfAdvicePresent();
              this.getTestsList();
              this.checkIfTestPresent();
              this.checkIfReferralPresent();
              this.checkIfFollowUpPresent();
              if (this.appConfigService.namco_referral_section) {
                this.checkIfReferralConsentPresent();
              }
              this.checkIfPatientCallDurationPresent(visit.attributes)
              this.checkIfCallStatusPresent(visit.attributes)
              this.checkIfDiscussionSummaryPresent();

              if (isFeaturePresent('medicationFrequencyList')) this.getFrequencyList();
            }
            if (this.patientVisitSummary.notes_section) {
              this.getAdditionalNote(visit.attributes);
            }
            this.getAppointment(visit.uuid);
            this.getVisitProvider(visit.encounters);
            this.getVitalObs(visit.encounters);
            this.ncdScreening = this.appConfigService.ncd_section ? parseNcdScreening(visit.encounters) : null;
            this.mobilabTestEnabled = !!this.appConfigService?.mobilab_section && isNcdEligible(visit.encounters);
            this.bpReadings = this.getBpReadings();
            this.getCheckUpReason(visit.encounters);
            this.getPhysicalExamination(visit.encounters);
            this.getEyeImages(visit);
            this.getMedicalHistory(visit.encounters);
            if (this.patientVisitSummary.attachment_section) {
              this.getVisitAdditionalDocs(visit);
            }
            // Load event log from visit attributes
            const eventLogAttr = visit.attributes.find(attr => attr.attributeType.uuid === '98660a74-9f8b-41d5-b142-ed3f22684068');
            if (eventLogAttr) {
              this.eventLog = keepOnlyPairedEvents(JSON.parse(eventLogAttr.value || '[]'));
              this.eventLogAttributeUuid = eventLogAttr.uuid;
            }
            if (environment.brandName === 'KCDO' && this.visit && this.visit.uuid && !this.visitNotePresent) {
              this.logUserEvent('visit-summary open');
            }
          }
          this.checkOpenChatBoxFlag();
          if (this.hasAILLMEnabled) this.lazyLoadDDx();
        });
      }
    }, (error) => {
      this.router.navigate(['/dashboard']);
    });
  }

  /**
  * Get visit provider details
  * @param {EncounterModel[]} encounters - Array of visit encounters
  * @return {void}
  */
  getVisitProvider(encounters: EncounterModel[]): void {
    encounters.forEach((encounter: EncounterModel) => {
      if (encounter.display.match(visitTypes.ADULTINITIAL) !== null && encounter.encounterProviders?.length) {
        this.providerName = encounter.encounterProviders[0].provider?.person?.display || '';
        // store visit provider in local-Storage
        setCacheData(visitTypes.PATIENT_VISIT_PROVIDER, JSON.stringify(encounter.encounterProviders[0]));
        encounter.encounterProviders[0].provider?.attributes?.forEach(
          (attribute) => {
            if (attribute.display.match(doctorDetails.PHONE_NUMBER) != null && attribute.voided === false) {
              this.hwPhoneNo = attribute.value;
            }
          }
        );
      }
    });
  }

  /**
  * Get appointment for the given visit
  * @param {string} visitId - Visit uuid
  * @return {void}
  */
  getAppointment(visitId: string): void {
    this.appointmentService.getAppointment(visitId).subscribe((res: ApiResponseModel) => {
      if (res) {
        this.visitAppointment = res?.data?.slotJsDate;
      }
    });
  }

  /**
  * Get patient identifier for given identifier type
  * @param {string} identifierType - Identifier type
  * @return {void}
  */
  getPatientIdentifier(identifierType: string): string {
    let identifier: string = '';
    if (this.patient) {
      this.patient.identifiers.forEach((idf: PatientIdentifierModel) => {
        if (idf.identifierType?.display === identifierType) {
          identifier = idf.identifier;
        }
      });
    }
    return identifier;
  }

  /**
  * Get vital observations from the vital encounter
  * @param {EncounterModel[]} encounters - Array of encounters
  * @return {void}
  */
  /**
  * Whether a configured vital is listed: BP Systolic / Diastolic are left out while the NCD
  * Blood Pressure readings show them.
  */
  showVitalInList(v: { uuid: string }): boolean {
    return !(this.bpReadings.length && [conceptIds.conceptBpSystolic, conceptIds.conceptBpDiastolic].includes(v?.uuid));
  }

  /**
  * NCD: BP Reading 1..3 + Final Reading. The SBP/DBP obs on the Vitals encounter carry the reading
  * number in their comment ("1", "2", "3"); the highest number is the final reading.
  * Empty for a normal single-reading visit (no comment) or when the NCD feature is off.
  */
  getBpReadings(): { label: string; value: string }[] {
    if (!this.appConfigService.ncd_section) { return []; }
    const readings: { [n: number]: { sbp?: any; dbp?: any } } = {};
    this.vitalObs.forEach((o: ObsModel) => {
      const n = Number(o.comment);
      if (!n) { return; }
      if (o.concept?.uuid === conceptIds.conceptBpSystolic) { readings[n] = { ...readings[n], sbp: o.value }; }
      if (o.concept?.uuid === conceptIds.conceptBpDiastolic) { readings[n] = { ...readings[n], dbp: o.value }; }
    });
    const numbers = Object.keys(readings).map(Number);
    if (!numbers.length) { return []; }
    const bp = (n: number) => readings[n] ? `${readings[n].sbp ?? '-'}/${readings[n].dbp ?? '-'} mmHg` : 'Not taken';
    return [
      ...[1, 2, 3].map(n => ({ label: `BP Reading ${n}`, value: bp(n) })),
      { label: 'Final Reading', value: bp(Math.max(...numbers)) }
    ];
  }

  getVitalObs(encounters: EncounterModel[]): void {
    encounters.forEach((enc: EncounterModel) => {
      if (enc.encounterType.display === visitTypes.VITALS) {
        this.vitalObs = enc.obs;
      }
    });
  }

  /**
  * Get vital value for a given vital uuid
  * @param {string} uuid - Vital uuid
  * @param {string} key - Optional vital key (e.g., 'bmi', 'temp_f')
  * @return {any} - Obs value
  */
  getObsValue(uuid: string, key?: string): any {
    const v = this.vitalObs.find(e => e.concept.uuid === uuid);
    let value = v?.value ? (typeof v.value == 'object') ? v.value?.display : v.value : null;
    if (!value && key === 'bmi') {
      return calculateBMI(this.vitals, this.vitalObs);
    }
    // Convert temperature from Celsius to Fahrenheit if key contains 'temp'
    if (value && key && key.toLowerCase().includes('temp')) {
      const convertedValue = convertCelsiusToFahrenheit(parseFloat(value));
      return convertedValue !== null ? convertedValue : value;
    }
    return value
  }

  /**
  * Get chief complaints and patient visit reason/summary
  * @param {EncounterModel[]} encounters - Array of encounters
  * @return {void}
  */
  getCheckUpReason(encounters: EncounterModel[]): void {
    this.cheifComplaints = [];
    this.checkUpReasonData = [];
    encounters.forEach((enc: EncounterModel) => {
      if (enc.encounterType.display === visitTypes.ADULTINITIAL) {
        enc.obs.forEach((obs: ObsModel) => {
          if (obs.concept.display === visitTypes.CURRENT_COMPLAINT) {
            this.currentComplaint = obs.value;
            const currentComplaint = this.visitService.getData(obs)?.value.split('<b>');
            for (let i = 0; i < currentComplaint.length; i++) {
              if (currentComplaint[i] && currentComplaint[i].length > 1) {
                const obs1 = currentComplaint[i].split('<');
                if (!obs1[0].match(visitTypes.ASSOCIATED_SYMPTOMS)) {
                  this.cheifComplaints.push(obs1[0]);
                }
                const splitByBr = currentComplaint[i].split('<br/>');
                if (splitByBr[0].includes(visitTypes.ASSOCIATED_SYMPTOMS)) {
                  const obj1: PatientHistoryModel = {};
                  obj1.title = this.translateService.instant(visitTypes.ASSOCIATED_SYMPTOMS);
                  obj1.data = [];
                  for (let j = 1; j < splitByBr.length; j = j + 2) {
                    if (splitByBr[j].trim() && splitByBr[j].trim().length > 1) {
                      obj1.data.push({ key: splitByBr[j].replace('• ', '').replace(' -', ''), value: splitByBr[j + 1].trim() });
                    }
                  }
                  this.checkUpReasonData.push(obj1);
                } else {
                  const obj1: PatientHistoryModel = {};
                  obj1.title = splitByBr[0].replace('</b>:', '');
                  this.hasFollowUp = obj1.title && obj1.title.toLowerCase().includes('follow up');
                  obj1.data = [];
                  for (let k = 1; k < splitByBr.length; k++) {
                    if (splitByBr[k].trim() && splitByBr[k].trim().length > 1) {
                      const splitByDash = splitByBr[k].split('-');
                      const processedStrings = splitByDash.slice(1, splitByDash.length).join('-').split(".").map(itemList => {
                        let splitByHyphen = itemList.split(" - ");
                        let value = splitByHyphen.pop() || "";
                        // if(this.isValidUnitFormat(value)){
                        //   if (this.checkTestUnitValues(diagnostics?.testUnits, value, splitByHyphen)) {
                        //     value = `<span class="light-green">${value}</span>`;
                        //   } else {
                        //     value = `<span class="red-color">${value}</span>`;
                        //   }  
                        // } else {
                        //   if(this.checkTestNameValues(diagnostics?.testNames, value)) {
                        //     value = `<span class="light-green">${value}</span>`;
                        //   }
                        // }
                        splitByHyphen.push(value);
                        return splitByHyphen.join(" - ");
                      });
                      const resultString = processedStrings.join(". ").trim();
                      obj1.data.push({ key: splitByDash[0].replace('• ', ''), value: resultString });
                    }
                  }
                  this.checkUpReasonData.push(obj1);
                }
              }
            }
          }
        });
      }
    });
  }

  /**
  * Validates the format of a unit string.
  * @param {string} unit - The unit string.
  * @return {boolean} - True if valid, false otherwise.
  */
  isValidUnitFormat(unit: string): boolean {
    const unitRegex = /(?:^|\s)\d+(\.\d+)?\s*(g\/dL|%|million\/µL|mg\/dL|U\/L|seconds?|cells\/µL|\/µL|fL|pg\/cell|mL\/min\/1.73\s*m²|mEq\/L|ng\/mL)(?:\s|$)/i;
    return unitRegex.test(unit);
  }

  /**
  * Checks if the value and unit are valid for a diagnostic unit.
  * @param {DiagnosticUnit[]} diagnosticsUnit - List of diagnostic units.
  * @param {string} value - The value and unit to check.
  * @param {string[]} valueArray - Additional values (last item is the test name).
  * @return {boolean} - True if valid, false otherwise.
  */
  checkTestUnitValues(diagnosticsUnit: DiagnosticUnit[], value: string, valueArray: string[]): boolean {
    const popValue = valueArray.slice(-1)[0];
    let [unitCount, unitType] = value.split(" ");

    for (let unit = 0; unit < diagnosticsUnit.length; unit++) {
      if (diagnosticsUnit[unit]?.name?.toLowerCase() === popValue?.toLowerCase()) {
        if (value.includes(diagnosticsUnit[unit]?.unit?.toLowerCase()) && (diagnosticsUnit[unit]?.unit?.length === unitType?.length)) {
          if (Number(unitCount) >= diagnosticsUnit[unit].min && Number(unitCount) <= diagnosticsUnit[unit].max) {
            return true;
          } else {
            return false;
          }
        }
      }
    }
    return false;
  }

  /**
  * Checks if a test name exists in the list of diagnostic names.
  * @param {DiagnosticName[]} diagnosticsName - List of diagnostic names.
  * @param {string} value - The test name to check.
  * @return {boolean} - True if found, false otherwise.
  */
  checkTestNameValues(diagnosticsName: DiagnosticName[], value: string): boolean {
    for (let name = 0; name < diagnosticsName.length; name++) {
      if (diagnosticsName[name]?.testName?.toLowerCase() === value?.toLowerCase()) {
        return true;
      }
    }
    return false;
  }

  /**
  * Get physical examination details
  * @param {EncounterModel[]} encounters - Array of encounters
  * @return {void}
  */
  getPhysicalExamination(encounters: EncounterModel[]): void {
    this.physicalExaminationData = [];
    encounters.forEach((enc: EncounterModel) => {
      if (enc.encounterType.display === visitTypes.ADULTINITIAL) {
        enc.obs.forEach((obs: ObsModel) => {
          if (obs.concept.display === 'PHYSICAL EXAMINATION') {
            const physicalExam = this.visitService.getData(obs)?.value.replace(new RegExp('<br/>►', 'g'), '').split('<b>');
            for (let i = 0; i < physicalExam.length; i++) {
              if (physicalExam[i]) {
                const splitByBr = physicalExam[i].split('<br/>');
                if (splitByBr[0].includes('Abdomen')) {
                  const obj1: PatientHistoryModel = {};
                  obj1.title = splitByBr[0].replace('</b>', '').replace(':', '').trim();
                  obj1.data = [];
                  for (let k = 1; k < splitByBr.length; k++) {
                    if (splitByBr[k].trim()) {
                      obj1.data.push({ key: splitByBr[k].replace('• ', ''), value: null });
                    }
                  }
                  this.physicalExaminationData.push(obj1);
                } else {
                  const obj1: PatientHistoryModel = {};
                  obj1.title = splitByBr[0].replace('</b>', '').replace(':', '').trim();
                  obj1.data = [];
                  for (let k = 1; k < splitByBr.length; k++) {
                    if (splitByBr[k].trim()) {
                      const splitByDash = splitByBr[k].split('-');
                      obj1.data.push({ key: splitByDash[0].replace('• ', ''), value: splitByDash.slice(1, splitByDash.length).join('-') });
                    }
                  }
                  this.physicalExaminationData.push(obj1);
                }
              }
            }
          }
        });
      }
    });
  }

  /**
  * Get medical history details
  * @param {EncounterModel[]} encounters - Array of encounters
  * @return {void}
  */
  getMedicalHistory(encounters: EncounterModel[]): void {
    this.patientHistoryData = [];
    encounters.forEach((enc: EncounterModel) => {
      if (enc.encounterType.display === visitTypes.ADULTINITIAL) {
        enc.obs.forEach((obs: ObsModel) => {
          if (obs.concept.display === visitTypes.MEDICAL_HISTORY) {
            const medicalHistory = this.visitService.getData(obs)?.value.split('<br/>');
            const obj1: PatientHistoryModel = {};
            obj1.title = this.translateService.instant('Patient history');
            obj1.data = [];
            for (let i = 0; i < medicalHistory.length; i++) {
              if (medicalHistory[i]) {
                const splitByDash = medicalHistory[i].split('-');
                obj1.data.push({ key: splitByDash[0].replace('• ', '').trim(), value: splitByDash.slice(1, splitByDash.length).join('-').trim() });
              }
            }
            this.patientHistoryData.push(obj1);
          }
          if (obs.concept.display === visitTypes.FAMILY_HISTORY) {
            const familyHistory = this.visitService.getData(obs)?.value.split('<br/>');
            const obj1: PatientHistoryModel = {};
            obj1.title = this.translateService.instant('Family history');
            obj1.data = [];
            for (let i = 0; i < familyHistory.length; i++) {
              if (familyHistory[i]) {
                if (familyHistory[i].includes(':')) {
                  const splitByColon = familyHistory[i].split(':');
                  const splitByDot = splitByColon[1].trim().split("•");
                  splitByDot.forEach((element: string) => {
                    if (element.trim()) {
                      const splitByComma = element.split(',');
                      obj1.data.push({ key: splitByComma.shift().trim(), value: splitByComma.length ? splitByComma.toString().trim() : " " });
                    }
                  });
                } else {
                  obj1.data.push({ key: familyHistory[i].replace('•', '').trim(), value: null });
                }
              }
            }
            this.patientHistoryData.push(obj1);
          }
        });
      }
    });
  }

  /**
  * Get eye images
  * @param {VisitModel} visit - Visit
  * @return {void}
  */
  getEyeImages(visit: VisitModel): void {
    this.eyeImages = [];
    const adultInitialEncounter = this.visitSummaryService.checkIfEncounterExists(visit.encounters, visitTypes.ADULTINITIAL);
    const sourceEncounterUuids = [...getSourceEncounterUuids(visit), adultInitialEncounter?.uuid].filter(Boolean);
    this.diagnosisService.getObs(visit.patient.uuid, conceptIds.conceptPhysicalExamination).subscribe((response: ObsApiResponseModel) => {
      response.results.forEach((obs: ObsModel) => {
        if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
          const data = { src: `${this.baseURL}/obs/${obs.uuid}/value`, section: obs.comment, comment: obs.comment };
          this.eyeImages.push(data);
        }
      });
    });
  }

  /**
  * Open eye images preview modal
  * @param {number} index - Index
  * @param {string} section - Section title
  * @return {void}
  */
  previewEyeImages(index: number, section: string): void {
    this.coreService.openImagesPreviewModal({ startIndex: index, source: this.getImagesBySection(section) }).subscribe((res) => { });
  }

  /**
  * Get additional docs
  * @param {VisitModel} visit - Visit
  * @return {void}
  */
  getVisitAdditionalDocs(visit: VisitModel): void {
    this.additionalDocs = [];
    const adultInitialEncounter = this.visitSummaryService.checkIfEncounterExists(visit.encounters, visitTypes.ADULTINITIAL);
    const sourceEncounterUuids = [...getSourceEncounterUuids(visit), adultInitialEncounter?.uuid].filter(Boolean);
    this.diagnosisService.getObs(visit.patient.uuid, conceptIds.conceptAdditionlDocument).subscribe((response: ObsApiResponseModel) => {
      response.results.forEach((obs: ObsModel) => {
        if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
          const data = { src: `${this.baseURL}/obs/${obs.uuid}/value`, section: obs.comment, comment: obs.comment };
          this.additionalDocs.push(data);
        }
      });
    });
  }

  /**
  * Open doc images preview modal
  * @param {number} index - Index
  * @return {void}
  */
  previewDocImages(index: number): void {
    this.coreService.openImagesPreviewModal({ startIndex: index, source: this.additionalDocs }).subscribe((res) => { });
  }

  /**
  * Callback for tab changed event
  * @param {number} event - Array of encounters
  * @return {void}
  */
  onTabChange(event: number): void {
    this.selectedTabIndex = event;
  }

  /**
  * Get age of patient from birthdate
  * @param {string} birthdate - Birthdate
  * @return {string} - Age
  */
  getAge(birthdate: string, short = false): string {
    return getAge(birthdate, this.translateService, short);
  }

  /**
  * Get person attribute value for a given attribute type
  * @param {str'} attrType - Person attribute type
  * @return {any} - Value for a given attribute type
  */
  getPersonAttributeValue(attrType: string): any {
    let val = 'NA';
    if (this.patient) {
      this.patient.person.attributes.forEach((attr: PersonAttributeModel) => {
        if (attrType === attr.attributeType?.display) {
          val = attr.value;
        }
      });
    }
    return val;
  }

  /**
  * Get whatsapp link
  * @return {string} - Whatsapp link
  */
  getWhatsAppLink(): string {
    return this.visitService.getWhatsappLink(this.getPhoneNumber(), `Hello I'm calling for consultation`);
  }

  /**
  * Replcae the string charaters with *
  * @param {string} str - Original string
  * @return {string} - Modified string
  */
  replaceWithStar(str: string): string {
    const n = str.length;
    return str.replace(str.substring(0, n - 4), '*****');
  }

  /**
  * Check visit status
  * @param {EncounterModel[]} encounters - Array of encounters
  * @return {void}
  */
  checkVisitStatus(encounters: EncounterModel[]): void {
    // Turn: an exit survey is only the patient's feedback, not the visit ending.
    if (environment.isTurnServer ? !!this.visit?.stopDatetime : this.visitSummaryService.checkIfEncounterExists(encounters, visitTypes.PATIENT_EXIT_SURVEY)) {
      this.visitStatus = visitTypes.ENDED_VISIT;
    } else if (this.visitSummaryService.checkIfEncounterExists(encounters, visitTypes.VISIT_COMPLETE)) {
      this.visitStatus = visitTypes.COMPLETED_VISIT;
    } else if (this.visitSummaryService.checkIfEncounterExists(encounters, visitTypes.VISIT_NOTE)) {
      this.visitStatus = visitTypes.IN_PROGRESS_VISIT;
    } else if (this.visitSummaryService.checkIfEncounterExists(encounters, visitTypes.FLAGGED)) {
      this.visit['uploadTime'] = this.visitSummaryService.checkIfEncounterExists(encounters, visitTypes.FLAGGED) ? this.visitSummaryService.checkIfEncounterExists(encounters, visitTypes.FLAGGED)['encounterDatetime'] : null;
      this.visitStatus = visitTypes.PRIORITY_VISIT;
    } else if (this.visitSummaryService.checkIfEncounterExists(encounters, visitTypes.ADULTINITIAL) || this.visitSummaryService.checkIfEncounterExists(encounters, visitTypes.VITALS)) {
      this.visit['uploadTime'] = this.visitSummaryService.checkIfEncounterExists(encounters, visitTypes.ADULTINITIAL) ? this.visitSummaryService.checkIfEncounterExists(encounters, visitTypes.ADULTINITIAL)['encounterDatetime'] : null;
      this.visitStatus = visitTypes.AWAITING_VISIT;
    }
  }

  /**
  * Refer to specialist
  * @return {void}
  */
  referSpecialist(): void {
    if (this.referSpecialityForm.invalid) {
      this.coreService.showToast("warning", 'Please select specialization', 'Invalid!', 'warning-select-specialization-toast');
      return;
    }
    if (this.visitNotePresent) {
     this.coreService.showToast("warning", 'Can\'t refer, visit note already exists for this visit!', 'Can\'t refer', 'warning-visit-note-exists-toast');
      return;
    }
    this.coreService.openConfirmationDialog({ confirmationMsg: 'Are you sure to re-assign this visit to another doctor?', cancelBtnText: 'Cancel', confirmBtnText: 'Confirm' })
      .afterClosed().subscribe((res: boolean) => {
        if (res) {
          const attr = this.visitSummaryService.checkIfAttributeExists(this.visit.attributes);
          if (attr) {
            this.visitService.updateAttribute(this.visit.uuid, attr.uuid, { attributeType: attr.attributeType.uuid, value: this.referSpecialityForm.value.specialization }).subscribe((result: VisitAttributeModel) => {
              if (result) {
                this.updateEncounterForRefer();
              }
            });
          } else {
            this.visitService.postAttribute(this.visit.uuid, { attributeType: attr.attributeType.uuid, value: this.referSpecialityForm.value.specialization }).subscribe((result: VisitAttributeModel) => {
              if (result) {
                this.updateEncounterForRefer();
              }
            });
          }
        }
      });
  }

  /**
  * Refer visit to another speciality
  * @return {void}
  */
  updateEncounterForRefer(): void {
    const timestamp = new Date(Date.now() - 30000);
    const patientUuid = this.visit.patient.uuid;
    const providerUuid = this.provider.uuid;
    const json = {
      patient: patientUuid,
      encounterType: '8d5b27bc-c2cc-11de-8d13-0010c6dffd0f', // ADULTINITIAL encounter
      encounterProviders: [
        {
          provider: providerUuid,
          encounterRole: '73bbb069-9781-4afc-a9d1-54b6b2270e04', // Doctor encounter role
        },
      ],
      visit: this.visit.uuid,
      encounterDatetime: timestamp,
    };
    this.encounterService.postEncounter(json).subscribe((response) => {
      if (response) {
        this.router.navigate(['/dashboard']);
        this.coreService.showToast('success','Visit has been re-assigned to the another speciality doctor successfully.','Visit Re-assigned!','visit-reassigned-toast');
      }
    });
  }

  /**
  * Start chat with HW/patient
  * @return {void}
  */
  startChat(): void {
    if (this.dialogRef1) {
      this.dialogRef1.close();
      this.isCalling = false;
      return;
    }
    this.isCalling = true;
    this.dialogRef1 = this.coreService.openChatBoxModal({
      patientId: this.visit.patient.uuid,
      visitId: this.visit.uuid,
      patientName: this.patient.person.display,
      patientPersonUuid: this.patient.person.uuid,
      patientOpenMrsId: this.getPatientIdentifier('OpenMRS ID')
    });

    this.dialogRef1.afterClosed().subscribe((res) => {
      this.dialogRef1 = undefined;
      this.isCalling = false;
    });
  }

  maybeAutoStartCall(): void {
    if (!environment.isTurnServer || this.autoCallStarted) {
      return;
    }
    if (this.route.snapshot.queryParamMap.get('startCall') !== 'video') {
      return;
    }
    this.autoCallStarted = true;
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {},
      replaceUrl: true
    });
    this.startCall('video');
  }

  /**
  * Start video call with HW/patient
  * @return {void}
  */
  startCall(callType:string): void {
    if (this.dialogRef2) {
      this.dialogRef2.close();
      this.isCalling = false;
      return;
    }
    this.analytics.logEvent('start_call', 'engagement', 'call_button', 1, {
      doctorUserId: this.visitSummaryService.userId,
      doctorName: getCacheData(true, doctorDetails.USER)?.person?.display,
      patientOpenMrsId: this.getPatientIdentifier('OpenMRS ID'),
      hwName : getCacheData(true, visitTypes.PATIENT_VISIT_PROVIDER)?.display?.split(":")?.[0],
      hwId : getCacheData(true, visitTypes.PATIENT_VISIT_PROVIDER) && getCacheData(true, visitTypes.PATIENT_VISIT_PROVIDER)?.provider ? getCacheData(true, visitTypes.PATIENT_VISIT_PROVIDER).provider?.uuid : null,
      visitId: this.visit.uuid,
      location:this.clinicName,
      callType: callType,
      screen: 'visit_summary'
    });
    
    // WhatsApp patients have no app to ring, so send them the join link.
    // Fire-and-forget: the doctor's call must not wait on the message.
    if (this.isTurnServer && this.visit.patient?.uuid) {
      const doctorName = getCacheData(false, doctorDetails.DOCTOR_NAME) || this.provider?.person?.display;
      const patientPhone = this.getPatientTelephone();
      if (!patientPhone) {
        console.error('no Telephone Number on this patient; call link will not be sent');
      }
      this.webrtcSvc.generateMagicLink(
        this.visit.uuid,
        this.visit.patient.uuid,
        doctorName,
        this.patient?.person?.display,
        true,
        patientPhone || undefined
      ).subscribe({
        next: (res: any) => {
          if (res?.notified === false) {
            console.error(' call link not sent to patient:', res?.notifyError);
          } else if (res?.notified === undefined) {
            console.warn(' backend did not attempt to notify (notified is undefined)');
          }
        },
        error: (err) => console.error('magic-link request failed:', err?.status, err?.error || err),
      });
    } else {
      console.warn('skipped: isTurnServer is false or visit has no patient uuid');
    }

    this.isCalling = true;
    this.dialogRef2 = this.coreService.openVideoCallModal({
      patientId: this.visit.patient.uuid,
      visitId: this.visit.uuid,
      connectToDrId: this.visitSummaryService.userId,
      patientName: this.patient.person.display,
      patientPersonUuid: this.patient.person.uuid,
      patientOpenMrsId: this.getPatientIdentifier('OpenMRS ID'),
      initiator: 'dr',
      drPersonUuid: this.provider?.person.uuid,
      patientAge: this.patient.person.age,
      patientGender: this.patient.person.gender,
      location:this.clinicName,
      callType: callType
    });

    this.dialogRef2.afterClosed().subscribe((res) => {
      this.dialogRef2 = undefined;
      this.isCalling = false;
    });
  }

  onGenerateMagicLink() {
    if (this.generatingMagicLink || !this.visit?.uuid) return;
    this.generatingMagicLink = true;
    const doctorName = getCacheData(false, doctorDetails.DOCTOR_NAME) || this.provider?.person?.display;
    this.webrtcSvc.generateMagicLink(this.visit.uuid, this.visit.patient?.uuid, doctorName, this.patient?.person?.display).subscribe((res: any) => {
      this.generatingMagicLink = false;
      if (res?.success && res?.url) {
        this.magicLinkUrl = res.url;
      } else {
        this.toastr.error(res?.message || 'Could not generate the video call link.');
      }
    }, () => {
      this.generatingMagicLink = false;
      this.toastr.error('Could not generate the video call link.');
    });
  }

  copyMagicLink() {
    if (!this.magicLinkUrl) return;
    navigator.clipboard.writeText(this.magicLinkUrl).finally(() => {
      this.translationService.getTranslation('Video call magic link copied', '', true);
    });
  }

  /**
  * Get current doctor's phone number from provider attributes
  * @return {string} - Doctor's phone number or empty string if not found
  */
  getCurrentDoctorPhoneNumber(): string {
    if (!this.provider || !this.provider.attributes) {
      return '';
    }
    
    let doctorPhoneNumber = '';
    this.provider.attributes.forEach((attribute) => {
      if (attribute.display.match(doctorDetails.PHONE_NUMBER) != null) {
        doctorPhoneNumber = attribute.value;
      }
    });
    
    return doctorPhoneNumber;
  }

  /**
  * Start Kaleyra call with HW/patient
  * @return {void}
  */
  startKaleyraCall(): void {
    this.analytics.logEvent('kaleyra_call_clicked', 'engagement', 'kaleyra_call_button', 1, {
      ...this.contactAnalyticsPayload(),
      hasHwPhoneNo: !!this.hwPhoneNo
    });
    if (!this.hwPhoneNo) {
      this.toastr.error('Health worker phone number is not available');
      return;
    }
    if (!this.visit?.uuid) {
      this.toastr.error('Visit ID is not available');
      return;
    }
    // Get current doctor's phone number
    const doctorPhoneNumber = this.getCurrentDoctorPhoneNumber();
    if (!doctorPhoneNumber) {
      this.toastr.error('Doctor phone number is not available. Please update your profile with a valid phone number.');
      return;
    }
    // Show loading state
    this.toastr.info('Initiating Kaleyra call...');
    // Construct custom string in the format: doctoruuid:patientuuid:visituuid:nurseuuid
    const doctorUuid = this.provider?.uuid || getCacheData(true, doctorDetails.PROVIDER)?.provider?.uuid;
    const patientUuid = this.visit?.patient?.uuid;
    const visitUuid = this.visit?.uuid;
    const nurseProvider = getCacheData(true, visitTypes.PATIENT_VISIT_PROVIDER);
    const nurseUuid = nurseProvider && nurseProvider.provider ? nurseProvider.provider.uuid : '';
    const custom = `${doctorUuid}:${patientUuid}`;
    const notes = `${visitUuid}:${nurseUuid}`;
    const caller = doctorPhoneNumber ? doctorPhoneNumber : environment.doctorPhoneNumber;
    this.providerService.kaleyraClick2Call(caller, this.hwPhoneNo, custom, '0', notes).subscribe({
      next: (data) => {
        this.analytics.logEvent('kaleyra_call_initiated', 'engagement', 'kaleyra_call_button', 1, {
          doctorUserId: this.visitSummaryService.userId,
          patientOpenMrsId: this.getPatientIdentifier('OpenMRS ID'),
          visitId: visitUuid,
          location: this.clinicName
        });
        this.toastr.success('Kaleyra call initiated successfully. You will be connected to the health worker.');
      },
      error: (error) => {
        this.analytics.logEvent('kaleyra_call_failed', 'engagement', 'kaleyra_call_button', 1, {
          doctorUserId: this.visitSummaryService.userId,
          visitId: visitUuid,
          location: this.clinicName,
          reason: error?.message ?? 'unknown'
        });
        this.toastr.error('Failed to initiate Kaleyra call. Please try again.');
      }
    });
  }

  /**
  * Check how old the date is from now
  * @param {string} data - Date in string format
  * @return {string} - Returns how old the date is from now
  */
  checkIfDateOldThanOneDay(data: string): string {
    const hours = moment().diff(moment(data), 'hours');
    const minutes = moment().diff(moment(data), 'minutes');
    if (hours > 24) {
      return moment(data).format('DD MMM, YYYY');
    }
    if (hours < 1) {
      if (minutes < 0) { return `Due : ${moment(data).format('DD MMM, YYYY hh:mm A')}`; }
      return `${minutes} minutes ago`;
    }
    return `${hours} hrs ago`;
  }

  /**
  * Countdown/label for an upcoming appointment; shows "Due" once it has passed
  * @param {string} data - Appointment date in string format
  * @return {string}
  */
  getAppointmentStartsIn(data: string): string {
    return getAppointmentCountdown(data);
  }

  /**
  * Start visit note
  * @return {void}
  */
  startSpecialistVisitNote(): void {
    // Capture consultation start time
    this.consultationStartTime = new Date();

    const json = {
      patient: this.visit.patient.uuid,
      encounterType: '086f323a-b90b-49aa-a3ca-fb9ed8ab7426', // Visit Note encounter
      encounterProviders: [
        {
          provider: this.provider.uuid,
          encounterRole: '73bbb069-9781-4afc-a9d1-54b6b2270e03', // Doctor encounter role
        },
      ],
      visit: this.visit.uuid,
      encounterDatetime: new Date(Date.now() - 30000),
    };
    this.encounterService.getOrCreateEncounter(json).subscribe({
      next: (response) => {
        this.isCreatingVisitNote = false;
        this.visitNotePresent = response;
        this.notifyHwForVisitStarted();
        // save diagnosis from case summary
        if(environment.brandName == "KCDO" && this.checkUpReasonData.length >= 1){
          let diagnosisData = this.checkUpReasonData[0].data?.find(obj=>obj.key.includes("Diagnosis"));
          if(diagnosisData){
            this.diagnosisSecondaryForm.patchValue({diagnosis:diagnosisData.value})
            this.saveDiagnosisSecondary().subscribe(res=>{
                this.getVisit(this.visit.uuid);
            });
          } else {
            this.getVisit(this.visit.uuid);
          }
        } else {
          this.getVisit(this.visit.uuid);
        }
      },
      error: () => {
        this.isCreatingVisitNote = false;
      }
    });
  }

  /**
  * Start Visit Note, for a NAMCO doctor picking up a NAMCO-referred visit.
  * @return {void}
  */
  // startSpecialistVisitNote(): void {
  startVisitNote(): void {
    if (this.startingVisitNote) return;
    this.startingVisitNote = true;
    this.queueService.prepareVisitNote(this.visit?.uuid).subscribe((result: QueueGateResult) => {
      if (!result.allowed) {
        this.startingVisitNote = false;
        this.isCreatingVisitNote = false;
        this.coreService.showToast('warning', result.message, result.title, 'warning-not-next-in-queue-toast');
        return;
      }
      this.createVisitNote(result.claimedQueueEntryId);
    });
  }

  /**
  * Create the visit note encounter
  * @param {number} claimedQueueEntryId - Queue entry claimed for this visit, released again if the visit note fails
  * @return {void}
  */
  createVisitNote(claimedQueueEntryId?: number): void {
    // Capture consultation start time
    this.consultationStartTime = new Date();

    const json = {
      patient: this.visit.patient.uuid,
      encounterType: 'd7151f82-c1f3-4152-a605-2f9ea7414a79', // Specialist Visit Note encounter
      encounterProviders: [
        {
          provider: this.provider.uuid,
          encounterRole: '73bbb069-9781-4afc-a9d1-54b6b2270e03', // Doctor encounter role
        },
      ],
      visit: this.visit.uuid,
      encounterDatetime: new Date(Date.now() - 30000),
    };
    this.encounterService.getOrCreateEncounter(json).subscribe({
      next: (response) => {
        this.isCreatingVisitNote = false;
        this.startingVisitNote = false;
        this.visitNotePresent = response;
        this.notifyHwForVisitStarted();
        // save diagnosis from case summary
        if(environment.brandName == "KCDO" && this.checkUpReasonData.length >= 1){
          let diagnosisData = this.checkUpReasonData[0].data?.find(obj=>obj.key.includes("Diagnosis"));
          if(diagnosisData){
            this.diagnosisSecondaryForm.patchValue({diagnosis:diagnosisData.value})
            this.saveDiagnosisSecondary().subscribe(res=>{
                this.getVisit(this.visit.uuid);
            });
          } else {
            this.getVisit(this.visit.uuid);
          }
        } else {
          this.getVisit(this.visit.uuid);
        }
      },
      error: () => {
        this.isCreatingVisitNote = false;
        this.startingVisitNote = false;
        if (claimedQueueEntryId) {
          this.queueService.releaseQueueEntry(claimedQueueEntryId, 'Visit note creation failed').subscribe();
        }
      }
    });
  }

  /**
  * Check if patient interaction visit attrubute present or not
  * @param {VisitAttributeModel[]} attributes - Array of visit attributes
  * @returns {void}
  */
  checkIfPatientInteractionPresent(attributes: VisitAttributeModel[]): void {
    attributes.forEach((attr: VisitAttributeModel) => {
      if (attr.attributeType.display === visitTypes.PATIENT_INTERACTION) {
        this._patientInteraction = attr.value
        this.patientInteractionUuid = attr.uuid
      }
      if (attr.attributeType.display === visitTypes.HW_INTERACTION) {
        this._hwInteraction = attr.value
        this.hwInteractionUuid = attr.uuid
      }
      if (attr.attributeType.display === visitTypes.PATIENT_INTERACTION_COMMENT) {
        this.patientInteractionCommentForm.patchValue(attr)
      }
    });
  }

  /**
  * Check if a referral decision (NAMCO/PHC/No referral), with patient consent for NAMCO, is present for this visit
  * @returns {void}
  */
  checkIfReferralConsentPresent(): void {
    const sourceEncounterUuids = getSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptReferralConsent)
      .subscribe((response: ObsApiResponseModel) => {
        const results = response.results || [];
        const obs = results.find((o: ObsModel) => sourceEncounterUuids.includes(o.encounter?.uuid))
          || results.find((o: ObsModel) => o.encounter?.visit?.uuid === this.visit.uuid);
        if (obs) {
          const [decision, consent] = obs.value.split(':');
          this.referralConsentForm.patchValue({ uuid: obs.uuid, decision, consent: consent || null }, { emitEvent: false });
          this.obsData.referralConsent = { decision, consent: consent || null };
        }
      });
  }

  saveDDxNotes(): void {
    if (this.patientInteractionNotesForm.value.uuid) {
      this.encounterService.updateObs(this.patientInteractionNotesForm.value.uuid, {
        concept: conceptIds.conceptNote,
        person: this.visit.patient.uuid,
        obsDatetime: new Date(),
        value: this.patientInteractionNotesForm.value.value,
        encounter: this.visitNotePresent.uuid
      }).subscribe({
        next: (res: ObsModel) => {
          this.patientInteractionNotesForm.patchValue({ uuid: res.uuid })
          // Drop the previous suggestions so the loader replaces them and stale questions
          // can't linger if the regenerated response comes back without any.
          this.furtherQuestionsList = [];
          this.ddxCompRef.instance.saveDDxNotes();
        }
      });
    } else {
      this.encounterService.postObs({
        concept: conceptIds.conceptNote,
        person: this.visit.patient.uuid,
        obsDatetime: new Date(),
        value: this.patientInteractionNotesForm.value.value,
        encounter: this.visitNotePresent.uuid
      }).subscribe({
        next: (res: ObsModel) => {
          this.patientInteractionNotesForm.patchValue({ uuid: res.uuid })
          // Drop the previous suggestions so the loader replaces them and stale questions
          // can't linger if the regenerated response comes back without any.
          this.furtherQuestionsList = [];
          this.ddxCompRef.instance.saveDDxNotes();
        }
      });
    }
  }

  /**
  * Get additional notes from visit attributes
  * @param {VisitAttributeModel[]} attributes - Array of visit attributes
  * @returns {void}
  */
  getAdditionalNote(attributes: VisitAttributeModel[]): void {
    attributes.forEach((attr: VisitAttributeModel) => {
      if (attr.attributeType.display === 'AdditionalNote') {
        this.additionalNotes = attr.value;
      }
    });
  }

  /**
  * Save HW interaction visit attribute
  * @param {String} val - Array of visit attributes
  * @returns {void}
  */
  saveHWInteraction(): Observable<any> {
    if (this.hwInteraction == undefined) return of(false)
    const payload = {
      attributeType: visitAttributeTypes.HWInteraction,
      value: this.hwInteraction
    };
    if (this.hwInteractionUuid)
      return this.visitService.updateAttribute(this.visit.uuid, this.hwInteractionUuid, payload);
    else
      return this.visitService.postAttribute(this.visit.uuid, payload).pipe(tap((res: VisitAttributeModel) => this.hwInteractionUuid = res.uuid));
  };

  /**
  * Save patient interaction visit attribute
  * @returns {void}
  */
  savePatientInteraction(): Observable<any> {
    if (this.patientInteraction == undefined) return of(false)
    const payload = {
      attributeType: visitAttributeTypes.PatientInteraction,
      value: this.patientInteraction
    };
    if (this.patientInteractionUuid)
      return this.visitService.updateAttribute(this.visit.uuid, this.patientInteractionUuid, payload);
    else
      return this.visitService.postAttribute(this.visit.uuid, payload).pipe(tap((res: VisitAttributeModel) => this.patientInteractionUuid = res.uuid));
  };

  /**
  * Format the referral decision + (optional) patient consent into a single obs value
  * @returns {string}
  */
  formatReferralConsentValue(): string {
    const { decision, consent } = this.referralConsentForm.value;
    return consent ? `${decision}:${consent}` : decision;
  }

  /**
  * Save the referral decision (NAMCO/PHC/No referral), with patient consent for NAMCO, as a single observation
  * @returns {Observable<any>}
  */
  saveReferralConsent(): Observable<any> {
    if (!this.appConfigService.namco_referral_section) {
      return of(false);
    }
    if (this.referralConsentForm.value.uuid) {
      if (this.referralConsentForm.valid)
        return this.encounterService.updateObs(this.referralConsentForm.value.uuid, { value: this.formatReferralConsentValue() });
      return of(false);
    } else if (this.referralConsentForm.valid) {
      return this.encounterService.postObs({
        concept: conceptIds.conceptReferralConsent,
        person: this.visit.patient.uuid,
        obsDatetime: new Date(),
        value: this.formatReferralConsentValue(),
        encounter: this.visitNotePresent.uuid
      }).pipe(tap((res: ObsModel) => this.referralConsentForm.patchValue({ uuid: res.uuid })));
    }
    return of(false);
  };

  /**
  * Save HW interaction visit attribute
  * @param {String} val - Array of visit attributes
  * @returns {void}
  */
  savePatientInteractionComment(): Observable<any> {
    if (!this.isSubSectionEnabled("patient_interaction", 'Comment') || this.patientInteractionCommentForm.invalid || !this.patientInteractionCommentForm.value.value) return of(false)
    const payload = {
      attributeType: visitAttributeTypes.patientInteractionComment,
      value: this.patientInteractionCommentForm.value.value
    };
    if (this.patientInteractionCommentForm.value.uuid)
      return this.visitService.updateAttribute(this.visit.uuid, this.patientInteractionCommentForm.value.uuid, payload);
    else
      return this.visitService.postAttribute(this.visit.uuid, payload).pipe(tap((res: VisitAttributeModel) => this.patientInteractionCommentForm.patchValue({ uuid: res.uuid })));
  };

  /**
  * Save patient interaction visit attribute
  * @returns {void}
  */
  saveCallStatus(): Observable<any> {
    if (this.patientCallStatusForm.valid) {
      const payload = {
        attributeType: visitAttributeTypes.callStatus,
        value: `${obsStringify({ ...this.patientCallStatusForm.value })}`,
      };
      if (this.patientCallStatusForm.value.uuid)
        return this.visitService.updateAttribute(this.visit.uuid, this.patientCallStatusForm.value.uuid, payload);
      else
        return this.visitService.postAttribute(this.visit.uuid, payload).pipe(tap((res: VisitAttributeModel) => this.patientCallStatusForm.patchValue({ uuid: res.uuid })));
    } else {
      return of(false)
    }
  };

  /**
  * Toggle diagnosis add form, show/hide add more diagnosis button
  * @returns {void}
  */
  toggleDiagnosis(): void {
    this.addMoreDiagnosis = !this.addMoreDiagnosis;
    this.diagnosisForm.reset();
  }

  /**
  * Get diagnosis for the visit
  * @returns {void}
  */
  checkIfDiagnosisPresent(): void {
    this.existingDiagnosis = [];
    const sourceEncounterUuids = getSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptDiagnosis).subscribe((response: ObsApiResponseModel) => {
      response.results.forEach((obs: ObsModel) => {
        if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
          if (obs.value.includes("}") && this.appConfigService.patient_visit_summary?.dp_dignosis_secondary) {
            this.diagnosisSecondaryForm.patchValue(obsParse(obs.value, obs.uuid))
          } else {
            if (obs.value.includes("}")) {
              let obsData: any = obsParse(obs.value, obs.uuid)
              this.existingDiagnosis.push({
                diagnosisName: obsData.diagnosis,
                diagnosisStatus: obsData.type,
                uuid: obsData.uuid,
              });
            } else {
              if (this.appConfigService.patient_visit_summary?.dp_dignosis_secondary)
                this.diagnosisService.deleteObs(obs.uuid).subscribe()
              else {
                let obsValues = obs.value.split(':');
                if (obs.value.includes("::")) {
                  obsValues = obs.value.split("::").pop()?.split(":");
                }
                const obsValuesOne = obsValues?.[1]?.split('&');
                this.existingDiagnosis.push({
                  diagnosisName: obsValues?.[0]?.trim() ?? '',
                  diagnosisType: obsValuesOne?.[0]?.trim() ?? '',
                  diagnosisStatus: obsValuesOne?.[1]?.trim() ?? '',
                  uuid: obs.uuid,
                });
              }
            }
          }
        }
      });
    });
  }

  /**
  * Callback for key up event diagnosis input
  * @returns {void}
  */
  onKeyUp(event: { term: string; }): void {
    this.diagnosisForm.controls.diagnosisName.reset();
    this.diagnosisValidated = false;
    this.dSearchSubject.next(event.term);
  }

  //  add a diagnosis typed in free text
  addDiagnosisTag = (term: string): { name: string } => ({ name: term.trim() });

  /**
   * Search diagnosis for a given value
   * @param {string} val - search value
   * @returns {void}
   */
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

    // // Helper to process OpenMRS diagnosis response
    // const processOpenMrsDiagnosis = (response: any) => {
    //   if (response.results && response.results.length) {
    //     const data = response.results
    //       .filter((element: any) => element && element.conceptClass && element.conceptClass.uuid === conceptIds.conceptDiagnosisClass)
    //       .map((element: any) => ({
    //         name: element?.name?.display,
    //         snomedId: element?.mappings?.[0],
    //       }));
    //     this.diagnosisSubject.next(data);
    //   } else if (isFeaturePresent("snomedCtDiagnosis")) {
    //     // If no results and SNOMED is enabled, fallback to SNOMED search
    //     this.diagnosisService.getSnomedDiagnosisList(val).subscribe({
    //       next: processSnomedDiagnosis,
    //       error: () => this.diagnosisSubject.next([])
    //     });
    //   } else {
    //     this.diagnosisSubject.next([]);
    //   }
    // };

    // // Helper to process SNOMED diagnosis response
    // const processSnomedDiagnosis = (res: any) => {
    //   if (res && res.result) {
    //     const data = res.result.map((element: { term: string, conceptId: string }) => ({
    //       name: element.term,
    //       conceptId: element.conceptId
    //     }));
    //     this.diagnosisSubject.next(data);
    //   } else {
    //     this.diagnosisSubject.next([]);
    //   }
    // };

    // // Main OpenMRS diagnosis search
    // this.diagnosisService.getDiagnosisList(val, isFeaturePresent("snomedCtDiagnosis") ? 'SNOMED' : 'ICD10').subscribe({
    //   next: processOpenMrsDiagnosis,
    //   error: () => this.diagnosisSubject.next([])
    // });
  }

  /**
  * Save disgnosis for a given value
  * @returns {void}
  */
  saveDiagnosis(): void {
    if (this.diagnosisForm.invalid) {
      return; 
    }
    if (this.existingDiagnosis.find(o => o.diagnosisName.toLocaleLowerCase() === this.diagnosisForm.value.diagnosisName.toLocaleLowerCase())) {
      this.coreService.showToast("warning", 'Diagnosis Already Exist','Duplicate Diagnosis','warning-toast');
      return;
    }

    // Update updatedObsData and enable save as draft button
    // this.updatedObsData.diagnosis = true;
    // this.checkChanges(this.updatedObsData);

    const diagnosisName = this.diagnosisForm.value.diagnosisName?.replace(/:/g, ' ');
    this.existingDiagnosis.push({ ...this.diagnosisForm.value, diagnosisName: diagnosisName });
    this.diagnosisForm.reset();

    // this.encounterService.postObs({
    //   concept: conceptIds.conceptDiagnosis,
    //   person: this.visit.patient.uuid,
    //   obsDatetime: new Date(),
    //   value: `${this.diagnosisCode?.value ? this.diagnosisCode?.value : 'NA'}::${diagnosisName}:${this.diagnosisForm.value.diagnosisType} & ${this.diagnosisForm.value.diagnosisStatus}`,
    //   encounter: this.visitNotePresent.uuid
    // }).subscribe((res: ObsModel) => {
    //   if (res) {

    //   }
    // });

    // if (this.diagnosisForm?.value?.isSnomed && isFeaturePresent("snomedCtDiagnosis")) {
    //   this.diagnosisService.addSnomedDiagnosis(this.diagnosisForm.value.diagnosisName, this.diagnosisForm.value.diagnosisCode)
    //     .subscribe({
    //       next: (res) => {
    //         if (res) {
    //           this.diagnosisForm.reset();
    //         }
    //       }
    //   });
    // }
  }

  get diagnosisCode(): AbstractControl | null {
    return this.diagnosisForm.get('diagnosisCode');
  }

  onDiagnosisChange(event: any): void {
    this.diagnosisValidated = true;
    if (this.appConfigService?.patient_visit_summary?.diagnosis_snomedct) {
      if (event.conceptId) {
        this.diagnosisForm.addControl('diagnosisCode', new FormControl(null));
        this.diagnosisForm.addControl('isSnomed', new FormControl(null));
        this.diagnosisForm.patchValue({ diagnosisCode: event.conceptId });
        this.diagnosisForm.patchValue({ isSnomed: true });
      }
      else if (event.snomedId) {
        this.diagnosisForm.addControl('diagnosisCode', new FormControl(null));
        this.diagnosisForm.patchValue({ diagnosisCode: event.snomedId?.display.split(': ')[1] });
      }
      else if (event.snomedCTCode) {
        this.diagnosisForm.addControl('diagnosisCode', new FormControl(null));
        this.diagnosisForm.addControl('isSnomed', new FormControl(null));
        this.diagnosisForm.patchValue({ diagnosisCode: event.snomedCTCode });
        this.diagnosisForm.patchValue({ isSnomed: true });
      }
    }
  }

  /**
  * Delete disgnosis for a given index and uuid
  * @param {number} index - Index
  * @param {string} uuid - Diagnosis obs uuid
  * @returns {void}
  */
  deleteDiagnosis(index: number, uuid: string): void {
    if (uuid) {
      this.diagnosisService.deleteObs(uuid).subscribe(() => {
        this.existingDiagnosis.splice(index, 1);
      });
    } else {
      this.existingDiagnosis.splice(index, 1);
    }
  }

  /**
  * Toggle medicine add form, show/hide add more medicine button
  * @returns {void}
  */
  toggleMedicine(): void {
    this.addMoreMedicine = !this.addMoreMedicine;
    this.addMedicineForm.reset();
  }

  /**
  * Get medicines for the visit
  * @returns {void}
  */
  checkIfMedicationPresent(): void {
    this.medicines = [];
    this.standardMedicines = [];
    const sourceEncounterUuids = getSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptMed).subscribe((response: ObsApiResponseModel) => {
      response.results.forEach((obs: ObsModel) => {
        if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
          if(this.appConfigService.patient_visit_summary?.standard_medication){
            this.standardMedicines.push(this.visitService.formatMedicineDisplay(obs.value, obs.uuid));
          } else {
            this.medicines.push({
              drug: obs.value?.split(':')[0],
              strength: obs.value?.split(':')[1],
              days: obs.value?.split(':')[2],
              timing: obs.value?.split(':')[3],
              remark: obs.value?.split(':')[4],
              frequency: obs.value?.split(':')[5] ? obs.value?.split(':')[5] : "",
              uuid: obs.uuid
            });
          }
        }
      });
    });
  }

  /**
  * Save medicine
  * @returns {void}
  */
  addMedicine(): void {
    if (this.addMedicineForm.invalid) {
      return;
    }
    if (this.medicines.find((o: MedicineModel) => o.drug === this.addMedicineForm.value.drug)) {
      this.coreService.showToast("warning", 'Drug already added, please add another drug.','Already Added','warning-toast');
      return;
    }

    const similarDrug = this.findSimilarBaseDrug(this.addMedicineForm.value.drug, this.medicines);
    if (similarDrug) {
      const baseName = this.extractBaseDrugName(this.addMedicineForm.value.drug);
      this.toastr.warning(
        this.translateService.instant(`Please review the medications selected, "${baseName}" appears twice in the prescription and may cause confusion to the patient. Please proceed with caution.`),
        this.translateService.instant('Duplicate Drug Warning')
      );
    }

    this.medicines.push({ ...this.addMedicineForm.value});
    this.addMedicineForm.reset();
  }

  /**
  * Save medicine
  * @returns {void}
  */
  addStandardMedicine(): void {
    if (this.addStandardMedicineForm.invalid) {
      return;
    }
    if (this.standardMedicines.find((o: StandardMedicineModel) => o.drug === this.addStandardMedicineForm.value.drug)) {
      this.coreService.showToast("warning",'Drug already added, please add another drug.','Already Added','addmedicine-warning-toast');
      return;
    }

    const similarDrug = this.findSimilarBaseDrug(this.addStandardMedicineForm.value.drug, this.standardMedicines);
    if (similarDrug) {
      const baseName = this.extractBaseDrugName(this.addStandardMedicineForm.value.drug);
      this.toastr.warning(
        this.translateService.instant(`Please review the medications selected, "${baseName}" appears twice in the prescription and may cause confusion to the patient. Please proceed with caution.`),
        this.translateService.instant('Duplicate Drug Warning')
      );
    }

    this.standardMedicines.push({ ...this.addStandardMedicineForm.value});
    this.addStandardMedicineForm.reset();
  }

  extractBaseDrugName(drugName: string): string {
    if (!drugName) return '';
    const base = drugName.replace(/\s*\d.*$/, '').trim();
    return (base || drugName.split(' ')[0]).toLowerCase();
  }

  findSimilarBaseDrug(drugName: string, medicineList: any[]): string | null {
    const baseName = this.extractBaseDrugName(drugName);
    if (!baseName) return null;
    const match = medicineList.find(m => m.drug && this.extractBaseDrugName(m.drug) === baseName);
    return match ? match.drug : null;
  }

  // Additional Instructions shares conceptAdvice with Advice 
  static readonly ADDITIONAL_INSTRUCTION_PREFIX = '[ADDITIONAL_INSTRUCTION]';

  /**
  * Save additional instruction
  * @returns {void}
  */
  saveAdditionalInstruction(): Observable<any> {
    const markedValue = `${VisitSummaryComponent.ADDITIONAL_INSTRUCTION_PREFIX}${this.additionalInstructionForm.value.value}`;
    if (this.additionalInstructionForm.value.uuid) {
      if (this.additionalInstructionForm.valid)
        return this.encounterService.updateObs(this.additionalInstructionForm.value.uuid, {
          value: markedValue
        })
      else
        return this.diagnosisService.deleteObs(this.additionalInstructionForm.value.uuid).pipe(tap((response: ObsModel) => this.additionalInstructionForm.patchValue({ uuid: null })))
    } else if (this.additionalInstructionForm.valid) {
      return this.encounterService.postObs({
        concept: conceptIds.conceptMed,
        person: this.visit.patient.uuid,
        obsDatetime: new Date(),
        value: markedValue,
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
      if(this.appConfigService?.patient_visit_summary?.standard_medication){
        this.standardMedicines.splice(index, 1);
      } else {
       this.medicines.splice(index, 1);
      }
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

  /**
  * Get frequency list
  * @returns {void}
  */
  getFrequencyList(): void {
    this.diagnosisService.concept(conceptIds.conceptFrequencyList).subscribe(res => {
      const result = res.answers;
      this.frequencyList = [];
      result.forEach((ans: { display: string; }) => {
        this.frequencyList.push(ans.display);
      });
    });
  }

  /**
  * Toggle advice add form, show/hide add more advice button
  * @returns {void}
  */
  toggleAdvice(): void {
    this.addMoreAdvice = !this.addMoreAdvice;
    this.addAdviceForm.reset();
  }

  /**
  * Get additional instructions for the visit
  * @returns {void}
  */
  checkIfAdditionalInstructionPresent(): void {
    const sourceEncounterUuids = getSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptAdvice)
      .subscribe((response: ObsApiResponseModel) => {
        response.results.forEach((obs: ObsModel) => {
          if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
            if (this.additionalInstructionForm && obs.value.startsWith(VisitSummaryComponent.ADDITIONAL_INSTRUCTION_PREFIX)) {
              this.additionalInstructions = obs;
              const value = obs.value.slice(VisitSummaryComponent.ADDITIONAL_INSTRUCTION_PREFIX.length);
              this.additionalInstructionForm.patchValue({ uuid: obs.uuid, value });
            }
          }
        });
      });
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
            // Additional Instructions shares this concept but is marked, so exclude it here.
            if (!obs.value.includes('</a>') && !obs.value.startsWith(VisitSummaryComponent.ADDITIONAL_INSTRUCTION_PREFIX)) {
              this.advices.push(obs);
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
    if (this.addAdviceForm.invalid) {
      return;
    }
    if (this.advices.find((o: ObsModel) => o.value === this.addAdviceForm.value.advice)) {
      this.coreService.showToast("warning", 'Advice already added, please add another advice.', 'Already Added', 'add-advice-warning-toast');
      return;
    }
    this.advices.push({ value: this.addAdviceForm.value.advice });
    this.addAdviceForm.reset();

    // this.encounterService.postObs({
    //   concept: conceptIds.conceptAdvice,
    //   person: this.visit.patient.uuid,
    //   obsDatetime: new Date(),
    //   value: this.addAdviceForm.value.advice,
    //   encounter: this.visitNotePresent.uuid,
    // }).subscribe((response: ObsModel) => {

    // });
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
    });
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
            if(this.appConfigService.patient_visit_summary.dp_investigations_secondary)
              this.testForm.patchValue({uuid:obs.uuid, test:obs.value})
            else
              this.tests.push(obs);
          }
        });
      });
  }

  /**
  * Get tests for the visit
  * @returns {void}
  */
  checkIfDiscussionSummaryPresent(): void {
    const sourceEncounterUuids = getSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptDiscussionSummary)
      .subscribe((response: ObsApiResponseModel) => {
        response.results.forEach((obs: ObsModel) => {
          if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
            this.discussionSummaryForm.patchValue({ uuid: obs.uuid, value: obs.value })
          }
        });
      });
  }

  /**
  * Add test
  * @returns {void}
  */
  addTest() {
    if (this.addTestForm.invalid) {
      return;
    }
    if (this.tests.find((o: TestModel) => o.value === this.addTestForm.value.test)) {
      this.coreService.showToast("warning", 'Test already added, please add another test.', 'Already Added', 'warning-test-toast');
      return;
    }
    this.tests.push({value: this.addTestForm.value.test });
    this.addTestForm.reset();
  }


  /**
  * Save test
  * @returns {Observable<any>}
  */
  saveTest(): Observable<any> {
    if(this.testForm.value.uuid){
      if(this.testForm.valid && this.obsData.test !== this.testForm.value.test)
        return this.encounterService.updateObs(this.testForm.value.uuid,{
          value: this.testForm.value.test,
        })
      else
        return this.diagnosisService.deleteObs(this.testForm.value.uuid).pipe(tap((response: ObsModel) => this.testForm.patchValue({ uuid: null })));
    } else if (this.testForm.valid) {
      return this.encounterService.postObs({
        concept: conceptIds.conceptTest,
        person: this.visit.patient.uuid,
        obsDatetime: new Date(),
        value: this.testForm.value.test,
        encounter: this.visitNotePresent.uuid,
      }).pipe(tap((response: ObsModel) => this.testForm.patchValue({ uuid: response.uuid })));
    } else {
      return of(false)
    }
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
    });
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
    if (this.appConfigService?.namco_referral_section && this.isNamcoReferralTarget(this.addReferralForm.value.speciality, this.addReferralForm.value.facility)) {
      // The patient declined consent for the NAMCO referral.
      if (this.isNamcoConsentDeclined) {
        this.coreService.showToast("warning", "This visit will not be referred to a NAMCO doctor because 'Refer to NAMCO' is set to 'No'.", 'Referral Not Allowed', 'warning-referral-consent-declined-toast');
        return;
      }
      // A NAMCO referral only fills once per visit.
      if (this.hasNamcoReferralAdded) {
        this.coreService.showToast("warning", 'A NAMCO referral has already been added for this visit.', 'Referral Already Added', 'warning-referral-already-added-toast');
        return;
      }
    }

    if (this.addReferralForm.invalid) {
      return;
    }
    if (this.referrals.find((o: ReferralModel) => o.speciality === this.addReferralForm.value.speciality)) {
      this.coreService.showToast("warning", 'Referral already added, please add another referral.', 'Already Added', 'warning-referral-toast');
      return;
    }

    // Update updatedObsData and enable save as draft button
    // this.updatedObsData.addReferral = true;
    // this.checkChanges(this.updatedObsData);

    const refer_reason = this.addReferralForm.value.reason ? this.addReferralForm.value.reason : '';
    const isNamcoReferral = this.appConfigService?.namco_referral_section && this.isNamcoReferralTarget(this.addReferralForm.value.speciality, this.addReferralForm.value.facility);
    this.referrals.push({ speciality: this.addReferralForm.value.speciality, facility: this.addReferralForm.value.facility, priority: this.addReferralForm.value.priority_refer, reason: refer_reason });
    this.addReferralForm.reset();
    this.addReferralForm.controls.priority_refer.setValue('Elective');
    if (isNamcoReferral) { this.removeFollowUpForNamcoReferral(); }
    // this.encounterService.postObs({
    //   concept: conceptIds.conceptReferral,
    //   person: this.visit.patient.uuid,
    //   obsDatetime: new Date(),
    //   value: `${this.addReferralForm.value.speciality}:${this.addReferralForm.value.facility}:${this.addReferralForm.value.priority_refer}:${refer_reason}`,
    //   encounter: this.visitNotePresent.uuid,
    // }).subscribe((response: ObsModel) => {

    // });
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
      this.followUpForm.patchValue({ wantFollowUp: '', followUpDate: null, followUpReason: null, followUpType: environment.isTurnServer ? 'Telemedicine' : null });
    }
    this.coreService.showToast('warning', 'Follow-up is not applicable for a Namco referral, so it has been removed.', 'Follow-up Removed', 'warning-follow-up-removed-toast');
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
    });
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

            if (this.isFeatureAvailable('followUpTime')) {
              const time = result.find((v: string) => v.includes('Time:'))?.split('Time:')?.[1]?.trim();
              followUpTime = time ? time : null;
            }

            if (this.isFeatureAvailable('followUpType')) {
              const type = result.find((v: string) => v.includes('Type:'))?.split('Type:')?.[1]?.trim();
              followUpType = type && type !== 'null' ? type : null;
            }
          }
          this.followUpDatetime = obs.value;
          this.followUpForm.patchValue({
            present: true,
            wantFollowUp,
            followUpDate,
            followUpTime: this.isFeatureAvailable('followUpTime') ? followUpTime : null,
            followUpReason,
            uuid: obs.uuid,
            followUpType: this.isFeatureAvailable('followUpType') && wantFollowUp === 'Yes'
              ? (followUpType ?? (environment.isTurnServer ? '-' : null))
              : null
          });
        }
      });
    });
  }

  /**
  * Save followup
  * @returns {Observable<any>}
  */
  saveFollowUp() {
    let value = 'No';
    if (this.followUpForm.value.wantFollowUp === 'Yes') {
      value = `${moment(this.followUpForm.value.followUpDate ?? new Date()).format('YYYY-MM-DD')},Time:${this.followUpForm.value.followUpTime ?? 'NA'},Remark:${this.followUpForm.value.followUpReason || 'NA'},Type:${this.followUpForm.value.followUpType || 'NA'}`;
    }
    const followUpDate = this.followUpForm.value.wantFollowUp === 'Yes'
      ? `${this.followUpForm.value.followUpDate},Time:${this.followUpForm.value.followUpTime}`
      : null;

    const followUpType = this.followUpForm.value.wantFollowUp === 'Yes' ? this.followUpForm.value.followUpType : null;

    if (this.followUpForm.value.uuid) {
      this.encounterService.updateObs(this.followUpForm.value.uuid, { value }).pipe(tap((response: ObsModel) => {
        this.followUpForm.patchValue({ present: true, followUpType });
        this.notifyHwForAvailablePrescription(`Follow-up scheduled for ${this.visit?.patient?.person?.display || 'Patient'}`, "", followUpDate);
      })).subscribe();
    } else {
        this.encounterService.postObs({
          concept: conceptIds.conceptFollow,
          person: this.visit.patient.uuid,
          obsDatetime: new Date(),
          value: value,
          encounter: this.visitNotePresent.uuid
        }).pipe(tap((response: ObsModel) => {
          this.followUpForm.patchValue({ present: true, followUpType });
          this.notifyHwForAvailablePrescription(`Follow-up scheduled for ${this.visit?.patient?.person?.display || 'Patient'}`, "", followUpDate);
        })).subscribe();
     }
  }

  /**
  * Delete followup
  * @returns {void}
  */
  deleteFollowUp(): void {
    this.diagnosisService.deleteObs(this.followUpForm.value.uuid).subscribe(() => {
      this.followUpForm.patchValue({ present: false, uuid: null, wantFollowUp: '', followUpDate: null, /* followUpTime: null, */ followUpReason: null, followUpType: environment.isTurnServer ? 'Telemedicine' : null });
      this.followUpDatetime = null;
    });
  }

  /**
  * Resolve the NORMAL doctor's own "Visit Note" encounter on this visit — used only when the
  * currently logged in doctor is NOT a NAMCO doctor.
  * @param {EncounterModel[]} encounters - This visit's encounters
  * @returns {EncounterModel}
  */
  getVisitNotePresentForNormalDoctor(encounters: EncounterModel[]): EncounterModel {
    return (encounters || []).find(({ display = '' }) =>
      display.includes(visitTypes.VISIT_NOTE) && !display.includes(visitTypes.SPECIALIST_VISIT_NOTE)
    );
  }

  /**
  * Resolve the NAMCO doctor's own "Specialist Visit Note" encounter on this visit — used only
  * when the currently logged in doctor IS a NAMCO doctor.
  * @param {EncounterModel[]} encounters - This visit's encounters
  * @returns {EncounterModel}
  */
  getVisitNotePresentForNamcoDoctor(encounters: EncounterModel[]): EncounterModel {
    return (encounters || []).find(({ display = '' }) => display.includes(visitTypes.SPECIALIST_VISIT_NOTE));
  }

  /**
  * Find this visit's referral entry (from the referral capture form's `this.referrals` array)
  * that both targets NAMCO and has been consented to via the Referral Consent form — i.e. the
  * exact referral createReferralEncounterForNamco() will act on. Shared with the Share
  * Prescription confirmation modal (sharePrescription()) so what it shows the doctor can never
  * diverge from what actually happens once they confirm.
  * @returns {ReferralModel | null}
  */
  getConfirmedNamcoReferral(): ReferralModel | null {
    if (!this.appConfigService.namco_referral_section) {
      return null;
    }
    const isNamcoConsented = this.referralConsentForm.value.decision === 'NAMCO' && this.referralConsentForm.value.consent === 'Yes';
    if (!isNamcoConsented) {
      return null;
    }
    return this.referrals.find((r: ReferralModel) => this.isNamcoReferralTarget(r.speciality, r.facility)) || null;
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
  * True once a NAMCO referral has already been added to this visit's Referral section —
  * used to cap NAMCO referrals at one per visit without affecting other specialists/facilities.
  * @returns {boolean}
  */
  get hasNamcoReferralAdded(): boolean {
    return this.referrals.some((r: ReferralModel) => this.isNamcoReferralTarget(r.speciality, r.facility));
  }

  /**
  * True when the patient has declined consent for the NAMCO referral (Referral Consent
  * decision = NAMCO, consent = No) — blocks selecting/saving a NAMCO referral for this visit.
  * @returns {boolean}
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

  /**
  * Creates a NAMCO Referral encounter when consent and specialization match,
  * and sets Routing Specialization.
  * Gated by the namco_referral_section feature flag; otherwise uses normal Visit Complete flow.
  * Does not handle Referral Consent or referral capture logic.
  * @returns {Observable<any>}
  */
  createReferralEncounterForNamco(): Observable<any> {
    if (!this.appConfigService.namco_referral_section) {
      return of(null);
    }

    const namcoReferral = this.getConfirmedNamcoReferral();
    if (!namcoReferral || !this.visitNotePresent) {
      return of(null);
    }

    // Guard against a duplicate Referral encounter if this is called again (e.g. a double
    // click on Share Prescription) before the first call has finished creating it.
    if (this.isCreatingNamcoReferralEncounter) {
      return of(null);
    }
    this.isCreatingNamcoReferralEncounter = true;

    const routingSpecialization = (namcoReferral.speciality || '').trim();

    // Re-fetch the visit rather than reusing this.visitNotePresent/this.visit.encounters —
    // those are the in-memory snapshot from the last getVisit() call and don't yet include
    // the obs saveAllObs() just persisted moments earlier in this same sharePrescription().
    return this.visitService.fetchVisitDetails(this.visit.uuid).pipe(
      switchMap((freshVisit: VisitModel) => {
        const freshVisitNote = this.visitSummaryService.checkIfEncounterExists(freshVisit.encounters, visitTypes.VISIT_NOTE);
        const existingReferralEncounter = this.visitSummaryService.checkIfEncounterExists(freshVisit.encounters, 'Referral');
        // Reuse the existing Referral encounter rather than creating a duplicate — but still
        // report a truthy result so the caller skips Visit Complete (the visit is already referred).
        if (existingReferralEncounter) {
          return this.saveRoutingSpecialization(freshVisit.attributes || [], routingSpecialization).pipe(map(() => existingReferralEncounter));
        }
        if (!freshVisitNote) {
          return of(null);
        }

        const json = {
          patient: this.visit.patient.uuid,
          encounterType: '95f4ae7f-6caa-4c66-950f-7f3d6072ce56', // Referral encounter
          encounterProviders: [
            {
              provider: this.provider.uuid,
              encounterRole: '73bbb069-9781-4afc-a9d1-54b6b2270e03', // Doctor encounter role
            },
          ],
          visit: this.visit.uuid,
          encounterDatetime: new Date(Date.now() - 30000),
        };

        return this.encounterService.postEncounter(json).pipe(
          switchMap((referralEncounter: EncounterModel) =>
            this.saveRoutingSpecialization(freshVisit.attributes || [], routingSpecialization).pipe(map(() => referralEncounter))
          )
        );
      }),
      finalize(() => { this.isCreatingNamcoReferralEncounter = false; })
    );
  }

  /**
  * Set the visit's "Routing Specialization" attribute to the given specialization, so the
  * second (specialist) doctor's queue picks up this visit — mirrors how the "Visit Speciality"
  * attribute routes a visit to the first doctor, but kept as a separate attribute type so the
  * first doctor's own speciality attribute is never overwritten by a mid-visit referral.
  * @param {VisitAttributeModel[]} attributes - Visit attributes to check for an existing value
  * @param {string} specialization - Specialization to route this visit to
  * @returns {Observable<any>}
  */
  saveRoutingSpecialization(attributes: VisitAttributeModel[], specialization: string): Observable<any> {
    const routingSpecializationAttributeType = '8128ee6a-af76-4c79-8c99-b7de54e13f8d'; // Routing Specialization
    const attr = this.visitSummaryService.checkIfAttributeExists(attributes, 'Routing Specialization');
    if (attr) {
      return this.visitService.updateAttribute(this.visit.uuid, attr.uuid, { attributeType: routingSpecializationAttributeType, value: specialization });
    }
    return this.visitService.postAttribute(this.visit.uuid, { attributeType: routingSpecializationAttributeType, value: specialization });
  }

  /**
  * Share prescription
  * @returns {boolean}
  */
  sharePrescription(): boolean {
    const activeReferralForm = this.hasAILLMEnabled ? this.ddxCompRef?.instance?.addReferralForm : this.addReferralForm;
    if (environment.isTurnServer && activeReferralForm?.value.speciality === this.OTHERS_SPECIALITY && !activeReferralForm.value.reason) {
      this.toastr.warning(this.translateService.instant('Please specify the specialty in Remarks'), this.translateService.instant('Remarks Required'));
      return false;
    }

    if (this.appConfigService.patient_visit_summary?.dp_dignosis_secondary && this.diagnosisSecondaryForm.invalid) {
      this.toastr.warning(this.translateService.instant('Enter Diagnosis'), this.translateService.instant('Diagnosis Required'));
      return false;
    } else if (!this.appConfigService.patient_visit_summary?.dp_dignosis_secondary && this.existingDiagnosis.length === 0 && (this.hasAILLMEnabled && (!this.ddxCompRef || (this.ddxCompRef.instance?.existingDiagnosis || []).length === 0))) {
      this.toastr.warning(this.translateService.instant('Diagnosis not added'), this.translateService.instant('Diagnosis Required'));
      return false;
    } else if (!this.appConfigService.patient_visit_summary?.dp_dignosis_secondary && this.existingDiagnosis.length === 0) {
      this.toastr.warning(this.translateService.instant('Diagnosis not added'), this.translateService.instant('Diagnosis Required'));
      return false;
    }

    // Skip follow-up validation for Namco doctors
    if (!this.sakshamaDiagnosisOnly && this.showAndHideUiElement && this.isFeatureAvailable('visitFollowUp') && !this.followUpForm.value.wantFollowUp && this.visit?.demarcation !== visitTypes.FOLLOW_UP) {
      this.toastr.warning(this.translateService.instant('Follow-up not added'), this.translateService.instant('Follow-up Required'));
      return false;
    }

    if (!this.sakshamaDiagnosisOnly && !this.isNamcoDoctorLoggedIn && this.appConfigService.namco_referral_section && !this.referralConsentForm.value.decision) {
      this.toastr.warning(this.translateService.instant('Referral consent not added'), this.translateService.instant('Referral Consent Required'));
      return false;
    }

    if (!this.sakshamaDiagnosisOnly && !this.isNamcoDoctorLoggedIn && this.appConfigService.namco_referral_section && this.referralConsentForm.value.decision === 'NAMCO' && !this.referralConsentForm.value.consent) {
      this.toastr.warning(this.translateService.instant('Patient consent is required for NAMCO referral'), this.translateService.instant('Consent Required'));
      return false;
    }

    if (!this.sakshamaDiagnosisOnly && !this.isNamcoDoctorLoggedIn && this.appConfigService.namco_referral_section && this.referralConsentForm.value.decision === 'NAMCO' && this.referralConsentForm.value.consent === this.translateService.instant('Yes') && !this.getConfirmedNamcoReferral()) {
      this.toastr.warning(this.translateService.instant('As you have provided your consent for the referral, please complete the Referral section before sharing the prescription.'), this.translateService.instant('Referral Section Required'));
      return false;
    }

    // Track Share/Update Prescription button usage
    this.analytics.logEvent('share_prescription', 'engagement', 'share_prescription_button', 1, {
      actionType: (this.visitCompleted || this.hasReferral) ? 'Update' : 'Share',
      doctorUserId: this.visitSummaryService.userId,
      doctorName: getCacheData(true, doctorDetails.USER)?.person?.display,
      patientOpenMrsId: this.getPatientIdentifier('OpenMRS ID'),
      visitId: this.visit.uuid,
      location: this.clinicName,
      timestamp: new Date().toISOString()
    });

    this.changedFields = [];
    this.gateOnPendingOverrides(() => {
      this.saveAllObs().subscribe({
        next: (responses) => {
          this.changesMade = false;
          //Calculate consultation duration
          const consultationDuration = this.consultationStartTime
            ? (new Date().getTime() - this.consultationStartTime.getTime()) / 1000 // duration in seconds
            : null;
          const isFollowUpVisit = this.visit?.demarcation === visitTypes.FOLLOW_UP;
          const isRapidCompletion = this.hasAILLMEnabled && !this.hasFollowUp && !isFollowUpVisit && consultationDuration !== null && consultationDuration < 60; // less than 1 minute
          //Open Share Prescription Confirmation Modal
          const namcoReferral = this.getConfirmedNamcoReferral();
          // Mobilab tests not booked yet: shown in the Share dialog, booked on its Confirm (one Confirm, like the NAMCO referral)
          const mobilabBooking = this.mobilabTestEnabled ? this.mobilabService.pendingBooking(this.tests) : null;
          // ABDM: let the doctor pick HI types first. Popup opens only if ABDM M2 is on (abha_section + abdmM2 feature) and the patient has
          // ABHA number + ABHA address; otherwise (or on visit already completed / NAMCO referral) it emits [] and share continues.
          let abdmHiTypes: string[] = [];
          this.abdmService.selectHiTypes(this.getAbdmCareContextData(), !!this.visitCompleted || !!namcoReferral).pipe(
            filter((hiTypes) => hiTypes !== null), // doctor closed the ABDM popup -> abort share
            tap((hiTypes) => abdmHiTypes = hiTypes),
            switchMap(() => this.coreService.openSharePrescriptionConfirmModal({ isRapidCompletion, namcoReferral, mobilabBooking })),
            switchMap((res: boolean) => res && mobilabBooking
              ? this.mobilabService.book(this.visit, this.tests).pipe(
                tap(tests => this.tests = tests), // booked tests are now marked (and may have new obs uuids)
                map(() => true))
              : of(res))
          ).subscribe((res: boolean) => {
            if (res) {
              const completeVisit = () => {
                if (this.isVisitNoteProvider) {
                  if (this.provider.attributes.length) {
                    if (navigator.onLine) {
                      if (!this.visitCompleted) {
                        this.encounterService.postEncounter({
                          patient: this.visit.patient.uuid,
                          encounterType: 'bd1fbfaa-f5fb-4ebd-b75c-564506fc309e', // visit complete encounter type uuid
                          encounterProviders: [
                            {
                              provider: this.provider.uuid,
                              encounterRole: '73bbb069-9781-4afc-a9d1-54b6b2270e03', // Doctor encounter role
                            },
                          ],
                          visit: this.visit.uuid,
                          encounterDatetime: new Date(Date.now() - 30000),
                          obs: [
                            {
                              concept: '7a9cb7bc-9ab9-4ff0-ae82-7a1bd2cca93e', // Doctor details concept uuid
                              value: JSON.stringify(this.getDoctorDetails()),
                            },
                          ]
                        }).subscribe((post) => {
                          this.visitCompleted = true;
                          this.queueService.markPrescriptionShared(this.visit.uuid).subscribe();
                          const followUpDate = `${this.followUpForm.value.followUpDate}`; // Removed ,Time:${this.followUpForm.value.followUpTime}
                          // Prescription just shared -> notify the patient on WhatsApp.
                          // Fetch the visit fresh (now that the encounter above is confirmed
                          // created) and send it along. Turn saves the patient's held feedback
                          // before answering; the visit is ended only after that (autoEndVisit).
                          if (environment.isTurnServer) {
                            this.visitService.getVisitForPrescription(this.visit.uuid).subscribe({
                            next: (freshVisit) => this.mindmapService.notifyPrescriptionOnTurn(this.visit.uuid, freshVisit, false, () => this.autoEndVisit()),
                            error: () => this.mindmapService.notifyPrescriptionOnTurn(this.visit.uuid, undefined, false, () => this.autoEndVisit()),
                          });
                          }
                          this.notifyHwForAvailablePrescription("","",followUpDate);
                          this.appointmentService.completeAppointment({ visitUuid: this.visit.uuid }).subscribe();

                          // ABDM: link this visit's care context with the selected HI types
                          this.abdmService.linkVisitToABDM({ visit: this.visit, patient: this.patient, encounterUuid: post.uuid, hiTypes: abdmHiTypes });

                          this.linkSvc.shortUrl(`/i/${this.visit.uuid}`).subscribe({
                            next: (linkSvcRes: ApiResponseModel) => {
                              const link = linkSvcRes.data.hash;
                              this.visitService.postAttribute(
                                this.visit.uuid,
                                {
                                  attributeType: '1e02db7e-e117-4b16-9a1e-6e583c3994da', /** Visit Attribute Type for Prescription Link */
                                  value: `/i/${link}`,
                                }).subscribe();
                              this.showShareSuccessFlow();
                            },
                            error: (err) => {
                            this.coreService.showToast("error",err.message,"Error","error-share-prescription-toast");
                              this.showShareSuccessFlow();
                            }
                          });
                        });
                      } else {
                        // Update Prescription: re-notify the patient on WhatsApp, same as Share
                        // Prescription; then end a visit completed before auto-end existed.
                        if (environment.isTurnServer) {
                          this.visitService.getVisitForPrescription(this.visit.uuid).subscribe({
                            next: (freshVisit) => this.mindmapService.notifyPrescriptionOnTurn(this.visit.uuid, freshVisit, true, () => this.autoEndVisit()),
                            error: () => this.mindmapService.notifyPrescriptionOnTurn(this.visit.uuid, undefined, true, () => this.autoEndVisit()),
                          });
                        }
                        this.coreService.openSharePrescriptionSuccessModal().subscribe((result: string | boolean) => {
                          if (result === 'view') {
                            // Open visit summary modal here....
                            this.coreService.openVisitPrescriptionModal({ uuid: this.visit.uuid });
                          } else if (result === 'dashboard') {
                            this.router.navigate(['/dashboard']);
                          }
                        });
                      }
                    } else {
                      this.coreService.openSharePrescriptionErrorModal({ msg: 'Unable to send prescription due to poor network connection. Please try again or come back later', confirmBtnText: 'Try again' }).subscribe((c: boolean) => {
                        if (c) {
                          // Do nothing
                        }
                      });
                    }
                  } else {
                    this.coreService.openSharePrescriptionErrorModal({ msg: 'Unable to send prescription since your profile is not complete.', confirmBtnText: 'Go to profile' }).subscribe((c: boolean) => {
                      if (c) {
                        this.router.navigate(['/dashboard/profile']);
                      }
                    });
                  }
                } else {
                  this.coreService.openSharePrescriptionErrorModal({ msg: 'Unable to send prescription since this visit already in progress with another doctor.', confirmBtnText: 'Go to dashboard' }).subscribe((c: boolean) => {
                    if (c) {
                      this.router.navigate(['/dashboard']);
                    }
                  });
                }
              };

              this.createReferralEncounterForNamco().subscribe({
                next: (referralEncounter) => {
                  if (referralEncounter) {
                    this.hasReferral = referralEncounter;
                    // The visit stays open (referred to a specialist) instead of being completed,
                    // so completeVisit()'s own success modal never runs for this path — show one
                    // here instead, so the doctor still gets closing confirmation for their referral.
                    this.coreService.openSharePrescriptionSuccessModal({ isReferral: true }).subscribe((result: string | boolean) => {
                      if (result === 'view') {
                        this.coreService.openVisitPrescriptionModal({ uuid: this.visit.uuid });
                      } else if (result === 'dashboard') {
                        this.router.navigate(['/dashboard']);
                      }
                    });
                  } else {
                    completeVisit();
                  }
                },
                error: (error) => {
                  console.error('Error creating Referral encounter', error);
                  completeVisit();
                }
              });
            }
          });
        },
        error: (error) => {
          console.error('Error saving observations', error);
        }
      });
    });
    return true;
  }

  /**
  * Save as Draft, for a NAMCO specialist working their own Specialist Visit Note encounter.
  * @returns {void}
  */
  saveSpecialistDraft(): void {
    this.saveAsDraft();
  }

  createVisitNoteEncounter(): void {
    if (this.isCreatingVisitNote) { return; }
    this.isCreatingVisitNote = true;
    if (this.isNamcoDoctorLoggedIn) {
      return this.startSpecialistVisitNote()
    } else {
      return this.startVisitNote()
    }
  }


  /**
  * Share/complete prescription, for a NAMCO specialist completing their own Specialist Visit
  * Note encounter.
  * @returns {boolean}
  */
  shareSpecialistPrescription(): boolean {
    if (this.appConfigService.patient_visit_summary?.dp_dignosis_secondary && this.diagnosisSecondaryForm.invalid) {
      this.toastr.warning(this.translateService.instant('Enter Diagnosis'), this.translateService.instant('Diagnosis Required'));
      return false;
    } else if (!this.appConfigService.patient_visit_summary?.dp_dignosis_secondary && this.existingDiagnosis.length === 0 && (this.hasAILLMEnabled && (!this.ddxCompRef || (this.ddxCompRef.instance?.existingDiagnosis || []).length === 0))) {
      this.toastr.warning(this.translateService.instant('Diagnosis not added'), this.translateService.instant('Diagnosis Required'));
      return false;
    } else if (!this.appConfigService.patient_visit_summary?.dp_dignosis_secondary && this.existingDiagnosis.length === 0) {
      this.toastr.warning(this.translateService.instant('Diagnosis not added'), this.translateService.instant('Diagnosis Required'));
      return false;
    }

    // Track Share/Update Prescription button usage
    this.analytics.logEvent('share_prescription', 'engagement', 'share_specialist_prescription_button', 1, {
      actionType: this.visitCompleted ? 'Update' : 'Share',
      doctorUserId: this.visitSummaryService.userId,
      doctorName: getCacheData(true, doctorDetails.USER)?.person?.display,
      patientOpenMrsId: this.getPatientIdentifier('OpenMRS ID'),
      visitId: this.visit.uuid,
      location: this.clinicName,
      timestamp: new Date().toISOString()
    });

    this.changedFields = [];
    this.saveAllObs().subscribe({
      next: (responses) => {
        this.changesMade = false;
        const consultationDuration = this.consultationStartTime
          ? (new Date().getTime() - this.consultationStartTime.getTime()) / 1000 // duration in seconds
          : null;
        const isFollowUpVisit = this.visit?.demarcation === visitTypes.FOLLOW_UP;
        const isRapidCompletion = this.hasAILLMEnabled && !this.hasFollowUp && !isFollowUpVisit && consultationDuration !== null && consultationDuration < 60; // less than 1 minute

        this.coreService.openSharePrescriptionConfirmModal({ isRapidCompletion }).subscribe((res: boolean) => {
          if (!res) {
            return;
          }
          if (!this.isVisitNoteProvider) {
            this.coreService.openSharePrescriptionErrorModal({ msg: 'Unable to send prescription since this visit already in progress with another doctor.', confirmBtnText: 'Go to dashboard' }).subscribe((c: boolean) => {
              if (c) {
                this.router.navigate(['/dashboard']);
              }
            });
            return;
          }
          if (!this.provider.attributes.length) {
            this.coreService.openSharePrescriptionErrorModal({ msg: 'Unable to send prescription since your profile is not complete.', confirmBtnText: 'Go to profile' }).subscribe((c: boolean) => {
              if (c) {
                this.router.navigate(['/dashboard/profile']);
              }
            });
            return;
          }
          if (!navigator.onLine) {
            this.coreService.openSharePrescriptionErrorModal({ msg: 'Unable to send prescription due to poor network connection. Please try again or come back later', confirmBtnText: 'Try again' }).subscribe(() => { });
            return;
          }
          if (this.visitCompleted) {
            this.coreService.openSharePrescriptionSuccessModal().subscribe((result: string | boolean) => {
              if (result === 'view') {
                this.coreService.openVisitPrescriptionModal({ uuid: this.visit.uuid });
              } else if (result === 'dashboard') {
                this.router.navigate(['/dashboard']);
              }
            });
            return;
          }

          this.encounterService.postEncounter({
            patient: this.visit.patient.uuid,
            encounterType: 'bd1fbfaa-f5fb-4ebd-b75c-564506fc309e', // visit complete encounter type uuid
            encounterProviders: [
              {
                provider: this.provider.uuid,
                encounterRole: '73bbb069-9781-4afc-a9d1-54b6b2270e03', // Doctor encounter role
              },
            ],
            visit: this.visit.uuid,
            encounterDatetime: new Date(Date.now() - 30000),
            obs: [
              {
                concept: '7a9cb7bc-9ab9-4ff0-ae82-7a1bd2cca93e', // Doctor details concept uuid
                value: JSON.stringify(this.getDoctorDetails()),
              },
            ]
          }).subscribe((post) => {
            this.visitCompleted = true;
            const followUpDate = `${this.followUpForm.value.followUpDate}`;
            if (environment.isTurnServer) {
              // Turn saves held feedback first, then the visit is ended.
              this.mindmapService.notifyPrescriptionOnTurn(this.visit.uuid, undefined, false, () => this.autoEndVisit());
            }
            this.notifyHwForAvailablePrescription("", "", followUpDate);
            this.appointmentService.completeAppointment({ visitUuid: this.visit.uuid }).subscribe();

            // ABDM linking is done only by the primary doctor in sharePrescription(). To enable it for
            // specialists too, add abdmService.selectHiTypes(...) before the confirm modal and call:
            // this.abdmService.linkVisitToABDM({ visit: this.visit, patient: this.patient, encounterUuid: post.uuid, hiTypes });

            this.linkSvc.shortUrl(`/i/${this.visit.uuid}`).subscribe({
              next: (linkSvcRes: ApiResponseModel) => {
                const link = linkSvcRes.data.hash;
                this.visitService.postAttribute(
                  this.visit.uuid,
                  {
                    attributeType: '1e02db7e-e117-4b16-9a1e-6e583c3994da', /** Visit Attribute Type for Prescription Link */
                    value: `/i/${link}`,
                  }).subscribe();
                this.showShareSuccessFlow();
              },
              error: (err) => {
                this.coreService.showToast("error", err.message, "Error", "error-share-prescription-toast");
                this.showShareSuccessFlow();
              }
            });
          });
        });
      },
      error: (error) => {
        console.error('Error saving observations', error);
      }
    });
  }

  /**
  * Get doctor details for the visit complete/encounter share prescription
  * @returns {any} - Doctor details completing the visit
  */
  getDoctorDetails(): any {
    const d: any = {};
    const attrs: string[] = [
      doctorDetails.QUALIFICATION,
      doctorDetails.FONT_OF_SIGN,
      doctorDetails.WHATS_APP,
      doctorDetails.REGISTRATION_NUMBER,
      doctorDetails.CONSULTATION_LANGUAGE,
      doctorDetails.TYPE_OF_PROFESSION,
      doctorDetails.ADDRESS,
      doctorDetails.WORK_EXPERIENCE,
      doctorDetails.RESEARCH_EXPERIENCE,
      doctorDetails.TEXT_OF_SIGN,
      doctorDetails.SPECIALIZATION,
      doctorDetails.PHONE_NUMBER,
      doctorDetails.COUNTRY_CODE,
      doctorDetails.EMAIL_ID,
      doctorDetails.WORK_EXPERIENCE_DETAILS,
      doctorDetails.SIGNATURE_TYPE,
      doctorDetails.SIGNATURE
    ];
    d.name = this.provider.person.display;
    d.uuid = this.provider.uuid;
    attrs.forEach((attr: string) => {
      this.provider.attributes.forEach((pattr: ProviderAttributeModel) => {
        if (pattr.attributeType.display === attr && !pattr.voided) {
          d[attr] = pattr.value;
        }
      });
    });
    return d;
  }

  /**
  * Get all past visits for the patient
  * @returns {void}
  */
  getPastVisitHistory(): void {
    this.pastVisits = [];
    this.visitService.recentVisits(this.visit.patient.uuid).subscribe((res: RecentVisitsApiResponseModel) => {
      const visits = res.results;
      if (visits.length > 1) {
        visits.forEach((visit: VisitModel) => {
          if (visit.uuid !== this.visit.uuid) {
            this.visitService.fetchVisitDetails(visit.uuid).subscribe((visitdetail: VisitModel) => {
              visitdetail.created_on = visitdetail.startDatetime;
              visitdetail.cheif_complaint = this.visitSummaryService.getCheifComplaint(visitdetail);
              visitdetail.encounters.forEach((encounter: EncounterModel) => {
                if (encounter.encounterType.display === visitTypes.VISIT_COMPLETE) {
                  visitdetail.prescription_sent = this.checkIfDateOldThanOneDay(encounter.encounterDatetime);
                  encounter.obs.forEach((o: ObsModel) => {
                    if (o.concept.display === 'Doctor details') {
                      visitdetail.doctor = JSON.parse(o.value);
                    }
                  });
                  encounter.encounterProviders.forEach((p: EncounterProviderModel) => {
                    visitdetail.doctor.gender = p.provider.person.gender;
                    visitdetail.doctor.person_uuid = p.provider.person.uuid;
                  });
                  this.pastVisits.push(visitdetail);
                  this.dataSource = new MatTableDataSource(this.pastVisits);
                }
              });
            });
          }
        });
      }
    });
  }

  /**
  * Check if current visit is a follow-up visit
  * @returns {boolean} - True if current visit is a follow-up visit
  */
  isFollowUpVisit(): boolean {
    return this.visit?.demarcation === visitTypes.FOLLOW_UP;
  }

  /**
  * Open view visit summary modal
  * @returns {void}
  */
  openVisitSummaryModal(uuid: string): void {
    this.coreService.openVisitSummaryModal({ uuid });
  }

  /**
  * Open view visit prescription modal
  * @returns {void}
  */
  openVisitPrescriptionModal(uuid: string): void {
    this.coreService.openVisitPrescriptionModal({ uuid });
  }

  ngOnDestroy(): void {
    // Log back event
    if (environment.brandName === 'KCDO' && this.visit && this.visit.uuid && !this.visitNotePresent) {
      this.logUserEvent('back from visit summary');
    }
    deleteCacheData(visitTypes.PATIENT_VISIT_PROVIDER);
    if (this.dialogRef1) this.dialogRef1.close();
    if(this.callTimerInterval && !this.callTimerInterval.closed) this.callTimerInterval.unsubscribe();
    // Add unsubscribe from form tracking
    this.unsubscribeFromFormTracking();
  }

  /**
  * Getting Images by section
  * @param {string} section - Section Title
  * @returns {Array}
  */
  getImagesBySection(section: string): Array<DocImagesModel> {
    return this.eyeImages.filter(o => (o.section || '').split(' - ')[0].trim().toLowerCase() === (section || '').trim().toLowerCase());
  }

  notifyHwForVisitStarted(): void {
    const hwUuid = getCacheData(true, visitTypes.PATIENT_VISIT_PROVIDER)?.provider?.uuid;
    this.mindmapService.notifyHwForVisitStarted(hwUuid, {
      visitUuid: this.visit?.uuid,
      patientUuid: this.patient?.uuid,
      patientOpenMrsId: this.getPatientIdentifier("OpenMRS ID"),
      doctorUuid: this.provider?.uuid
    });
  }

  /**
  * After a prescription is first shared: on Turn (IS_TURN_SERVER) the optional doctor
  * intake-satisfaction feedback opens first, then the share success modal. Elsewhere the
  * success modal opens straight away. Handles the success modal's View / Dashboard choice.
  */
  private showShareSuccessFlow(): void {
    this.coreService.openDoctorIntakeFeedbackModal({
      visitUuid: this.visit.uuid,
      patientUuid: this.visit.patient.uuid,
      doctorUuid: this.provider?.uuid,
    }).pipe(
      switchMap(() => this.coreService.openSharePrescriptionSuccessModal())
    ).subscribe((result: string | boolean) => {
      if (result === 'view') {
        this.coreService.openVisitPrescriptionModal({ uuid: this.visit.uuid });
      } else if (result === 'dashboard') {
        this.router.navigate(['/dashboard']);
      }
    });
  }

  /**
  * Turn deployments only (environment.isTurnServer): ends the visit from the doctor side
  * once the prescription is shared (Sign & Submit). Called from notifyPrescriptionOnTurn's
  * onDone, i.e. after Turn has answered -- Turn saves the patient's held feedback (Patient
  * Exit Survey encounter) before answering, and OpenMRS rejects encounters dated after
  * the visit's stop time, so the feedback must be written first. Sets stopDatetime (same call as the
  * HW webapp's "End visit"), which moves the visit from In-progress to Completed visits.
  * A failure is logged and does not affect the share.
  * @returns {void}
  */
  private autoEndVisit(): void {
    // Turn deployments only: there is no health worker to end the visit.
    if (!environment.isTurnServer || this.visitEnded || !this.visit?.uuid) return;
    const visitUuid = this.visit.uuid;
    this.visitService.endVisit(visitUuid).subscribe({
      next: (res: any) => {
        // Same shape as on load (`... || visit.stopDatetime`): the stop time string.
        this.visitEnded = res?.stopDatetime || new Date().toISOString();
        console.log(`[visit-summary] visit ${visitUuid} ended after prescription was shared`);
      },
      error: (err) => console.error(`[visit-summary] could not end visit ${visitUuid} after prescription share`, err),
    });
  }

  /**
  * Send notification to health worker for available prescription
  * @returns {void}
  */
  notifyHwForAvailablePrescription(title = null, type = null,followupDatetime = null): void {
    const hwUuid = getCacheData(true, visitTypes.PATIENT_VISIT_PROVIDER)?.provider?.uuid;

    if (!hwUuid) {
      console.warn('Cannot send notification: Health worker UUID is not available');
      return;
    }

    const openMRSID = this.getPatientIdentifier("OpenMRS ID");
    const payload = {
      title: title || `Prescription available for ${this.visit?.patient?.person?.display || 'Patient'}`,
      body: "Click notification to see!",
      type: type,
      data: {
        patientFirstName: this.patient.person.preferredName.givenName ?? '',
        patientMiddleName: this.patient.person.preferredName.middleName ?? '',
        patientLastName: this.patient.person.preferredName.familyName ?? '',
        patientUuid: this.patient.uuid,
        patientOpenMrsId: openMRSID,
        visitUuid: this.visit.uuid,
        followupDatetime: followupDatetime
      }
    }
    this.mindmapService.notifyApp(hwUuid, payload).subscribe({
      next: () => {},
      error: (err) => console.error('Failed to send notification:', err)
    });
  }

  /**
   * ABDM: visit data previewed in the HI-type selection popup
   * @returns {AbdmCareContextData}
   */
  getAbdmCareContextData(): AbdmCareContextData {
    return {
      visit: this.visit,
      patient: this.patient,
      provider: this.provider,
      vitals: this.vitalObs,
      cheifComplaints: this.cheifComplaints,
      diagnosis: this.existingDiagnosis,
      medicines: [...(this.medicines ?? []), ...(this.standardMedicines ?? [])],
      tests: this.tests,
      advices: this.advices,
      followUp: this.followUpForm?.value,
      physicalExaminations: this.physicalExaminationData,
      patientHistoryData: this.patientHistoryData
    };
  }

  checkPatientRegField(fieldName: string): boolean {
    return this.patientRegFields.indexOf(fieldName) !== -1;
  }

  collapsedButton() {
    this.collapsed = !this.collapsed
  }

  getUrl(): string {
    return `assets/svgs/Vector${this.collapsed ? '-top' : '-bottom'}.svg`;
  }

  checkIsVisibleSection(pvsConfig: { key: string; is_enabled: boolean; }) {
    return checkIsEnabled(pvsConfig.key,
      pvsConfig.is_enabled, {
      visitCompleted: this.visitCompleted,
      visitEnded: this.visitEnded,
      visitNotePresent: this.visitNotePresent,
      hasVitalsEnabled: this.hasVitalsEnabled,
      notes_section: this.patientVisitSummary.notes_section,
      attachment_section: this.patientVisitSummary.attachment_section
    })
  }

  /**
  * Retrieve the appropriate language value from an element.
  * @param {any} element - An object containing `lang` and `name`.
  * @return {string} - The value in the selected language or the first available one.
  * Defaults to `element.name` if no language value is found.
  */
  getLanguageValue(element: any): string {
    return getFieldValueByLanguage(element)
  }

  /**
   * Handles changes to the call status and updates the reasons list accordingly.
   * @param {Event} event - The change event from the call status input.
   * @return {void}
   */
  onCallStatusChange(isLoad: boolean = false): void {
    if (this.patientCallStatusForm.value.callStatus) {
      this.reasonsList = this.reasons[this.patientCallStatusForm.value.callStatus] || [];
      if (!isLoad) {
        this.patientCallStatusForm.patchValue({ reason: null });
        this.editFormValues = true;
        setTimeout(() => this.reasonSelectComponent?.open(), 0);
      }
    }
  }

  /**
   * @param {string} sectionKey - The key of the section.
   * @param {string} [subSectionName] - The name of the subsection (optional).
   * @returns {boolean} - True if the subsection is enabled, false otherwise.
   */
  isSubSectionEnabled(sectionKey: string, subSectionName?: string): boolean {
    const section = this.pvsConfigs.find(sec => sec.key === sectionKey);

    if (!section || !section.is_enabled) return false;
    if (!subSectionName) return true;

    const subSection = section.sub_sections?.find(sub => sub.name === subSectionName);
    return subSection ? subSection.is_enabled : false;
  }

  /**
   * Retrieves the configuration for a specific section in the PVS (Patient Visit Summary).
   *
   * @param sectionKey - The key identifying the section for which the configuration is to be retrieved.
   * @returns The configuration object for the specified section.
   */
  getPvsSectionConfig(sectionKey: string): any {
    return this.pvsConfigs.find(config => config.key === sectionKey);
  }

  isFeatureAvailable(featureName: string, notInclude = false): boolean {
    if ((featureName === 'followUpType' || featureName === 'followUpTime') && !this.showAndHideUiElement) return !notInclude;
    return isFeaturePresent(featureName, notInclude);
  }

  /**
  * End WhatsApp Call
  * @returns {void}
  */
  endWhatsAppCall() {
    this.isCallInProgress = false;
    this.isWhatsappCallWarningShown = false;
    this.callTimerInterval.unsubscribe();
    this.analytics.logEvent('whatsapp_call_ended', 'engagement', 'whatsapp_call_button', this.callDuration, {
      doctorUserId: this.visitSummaryService.userId,
      patientOpenMrsId: this.getPatientIdentifier('OpenMRS ID'),
      visitId: this.visit?.uuid,
      location: this.clinicName,
      callDuration: this.callDuration
    });
    this.arrCallDurations.push({ callDuration: this.callDuration, timestamp: this.callDurationTimeStamp })
    if (this.callDurationsUuid)
      this.visitService.updateAttribute(this.visit.uuid, this.callDurationsUuid, { attributeType: visitAttributeTypes.patientCallDuration, value: JSON.stringify(this.arrCallDurations) }).subscribe();
    else
      this.visitService.postAttribute(this.visit.uuid, { attributeType: visitAttributeTypes.patientCallDuration, value: JSON.stringify(this.arrCallDurations) }).subscribe();
  }

  contactAnalyticsPayload() {
    return {
      doctorUserId: this.visitSummaryService.userId,
      patientOpenMrsId: this.getPatientIdentifier('OpenMRS ID'),
      visitId: this.visit?.uuid,
      location: this.clinicName,
      screen: 'visit_summary'
    };
  }

  /**
  * Track the patient WhatsApp icon, then start the timed call if enabled
  * @param {boolean} isScroll - Scroll to the interaction form
  * @returns {void}
  */
  onPatientWhatsAppClick(isScroll: boolean = false) {
    this.analytics.logEvent('whatsapp_link_opened', 'engagement', 'patient_contact', 1, this.contactAnalyticsPayload());
    this.startWhatsAppCall(isScroll);
  }

  /**
  * Track the patient phone icon; the tel: href does the dialling
  * @returns {void}
  */
  onPatientPhoneClick() {
    this.analytics.logEvent('patient_phone_dialled', 'engagement', 'patient_contact', 1, this.contactAnalyticsPayload());
  }

  /**
  * Start WhatsApp Call
  * @param {boolean} isScroll - Array of visit attributes
  * @returns {void}
  */
  startWhatsAppCall(isScroll: boolean = false) {
    if (this.isFeatureAvailable('callDuration') && this.isVisitNoteProvider) {
      if (isScroll) document.getElementById('patientInteractionFormTemplate').scrollIntoView({ behavior: 'smooth' })
      if (!this.isCallInProgress) {
        this.isCallInProgress = true;
        this.callDurationTimeStamp = Date.now()
        this.analytics.logEvent('whatsapp_call_started', 'engagement', 'whatsapp_call_button', 1, {
          doctorUserId: this.visitSummaryService.userId,
          patientOpenMrsId: this.getPatientIdentifier('OpenMRS ID'),
          visitId: this.visit?.uuid,
          location: this.clinicName
        });
        this.callTimerInterval = interval(1000).subscribe(val => {
          this.callDuration = val;
        })
      }
    }
  }

  /**
  * Check if patient call durations visit attrubute present or not
  * @param {VisitAttributeModel[]} attributes - Array of visit attributes
  * @returns {void}
  */
  checkIfPatientCallDurationPresent(attributes: VisitAttributeModel[]): void {
    this.callDuration = 0;
    attributes.forEach((attr: VisitAttributeModel) => {
      if (attr.attributeType.uuid === visitAttributeTypes.patientCallDuration && attr.value) {
        this.arrCallDurations = JSON.parse(attr.value);
        this.callDuration = this.arrCallDurations?.slice(-1).pop()?.callDuration
        this.callDurationsUuid = attr.uuid
      }
    });
  }

  /**
  * Check if patient call status visit attrubute present or not
  * @param {VisitAttributeModel[]} attributes - Array of visit attributes
  * @returns {void}
  */
  checkIfCallStatusPresent(attributes: VisitAttributeModel[]): void {
    if (this.isMCCUser || !this.isVisitNoteProvider || this.visitEnded) this.patientCallStatusForm.get('reason').disable()
    attributes.forEach((attr: VisitAttributeModel) => {
      if (attr.attributeType.uuid === visitAttributeTypes.callStatus && attr.value) {
        this.patientCallStatusForm.patchValue({ ...obsParse(attr.value, attr.uuid) })
        this.onCallStatusChange(true)
      }
    });
  }

  openPatientCallHistory() {
    this.coreService.openPatientCallDurationHistoryModel({
      data: this.arrCallDurations?.slice(0, -1)
    })
  }

  getCallDuration(val: number) {
    return getCallDuration(val)
  }

  autoGrowTextZone(e: any) {
    return autoGrowTextZone(e)
  }

  saveReferralSecondary(): Observable<any> {
    if (this.referralSecondaryForm.value.uuid) {
      if (this.referralSecondaryForm.valid)
        return this.encounterService.updateObs(this.referralSecondaryForm.value.uuid, {
          value: `${this.referralSecondaryForm.value.ref}`,
        }).pipe(tap((res: ObsModel) => this.referralSecondaryForm.patchValue({ uuid: res.uuid })))
      else
        return this.diagnosisService.deleteObs(this.referralSecondaryForm.value.uuid).pipe(tap((res) => this.referralSecondaryForm.patchValue({ uuid: null })))
    } else if (this.referralSecondaryForm.valid) {
      return this.encounterService.postObs({
        concept: conceptIds.conceptReferral,
        person: this.visit.patient.uuid,
        obsDatetime: new Date(),
        value: `${this.referralSecondaryForm.value.ref}`,
        encounter: this.visitNotePresent.uuid,
      }).pipe(tap((res: ObsModel) => this.referralSecondaryForm.patchValue({ uuid: res.uuid })))
    } else {
      return of(false)
    }
  }

  saveDiagnosisSecondary(): Observable<any> {
    if (this.diagnosisSecondaryForm.value.uuid) {
      if (this.diagnosisSecondaryForm.valid)
        return this.encounterService.updateObs(this.diagnosisSecondaryForm.value.uuid, {
          value: `${obsStringify({ ...this.diagnosisSecondaryForm.value })}`,
        }).pipe(tap((res: ObsModel) => this.diagnosisSecondaryForm.patchValue({ uuid: res.uuid })))
      else
        return this.diagnosisService.deleteObs(this.diagnosisSecondaryForm.value.uuid).pipe(tap((res: ObsModel) => this.diagnosisSecondaryForm.patchValue({ uuid: null })))
    } else if (this.diagnosisSecondaryForm.valid) {
      return this.encounterService.postObs({
        concept: conceptIds.conceptDiagnosis,
        person: this.visit.patient.uuid,
        obsDatetime: new Date(),
        value: `${obsStringify({ ...this.diagnosisSecondaryForm.value })}`,
        encounter: this.visitNotePresent.uuid,
      }).pipe(tap((res: ObsModel) => this.diagnosisSecondaryForm.patchValue({ uuid: res.uuid })))
    } else {
      return of(false)
    }
  }

  formatMedicineSave(medicine: StandardMedicineModel): string {
    // Check if medication has been modified (for AI medications)
    this.checkMedicationModification(medicine);

    return `${medicine.drug ?? ''}:${medicine.dose ?? ''}:${medicine.durationNo ?? ''}:${medicine.durationUnit ?? ''}:${medicine.instructRemark ?? ''}:${medicine.frequency ?? ''}`;
  }

  saveDiscussionSummary(): Observable<any>{
    if(this.discussionSummaryForm.value.uuid){
      if(this.discussionSummaryForm.valid)
        return this.encounterService.updateObs(this.discussionSummaryForm.value.uuid,{
          value: `${this.discussionSummaryForm.value.value}`,
        }).pipe(tap((res: ObsModel) => this.discussionSummaryForm.patchValue({ uuid: res.uuid })))
      else
        return this.diagnosisService.deleteObs(this.discussionSummaryForm.value.uuid).pipe(tap((res) => this.discussionSummaryForm.patchValue({ uuid: null })))
    } else if (this.discussionSummaryForm.valid) {
      return this.encounterService.postObs({
        concept: conceptIds.conceptDiscussionSummary,
        person: this.visit.patient.uuid,
        obsDatetime: new Date(),
        value: `${this.discussionSummaryForm.value.value}`,
        encounter: this.visitNotePresent.uuid,
      }).pipe(tap((res: ObsModel) => this.discussionSummaryForm.patchValue({ uuid: res.uuid })))
    } else {
      return of(false)
    }
  }

  private collectPendingOverrides(): OverrideReasonItem[] {
    if (!this.hasAILLMEnabled || this.appConfigService?.ai_llm?.ai_override_reason_required !== true) return [];
    const items: OverrideReasonItem[] = [];

    for (const diagnosis of (this.ddxCompRef?.instance?.existingDiagnosis || [])) {
      if (!diagnosis?.uuid && !diagnosis?.from) {
        items.push({ surface: 'diagnosis', surfaceLabel: 'Diagnosis', selectedValue: diagnosis.diagnosisName, target: diagnosis });
      }
    }
    for (const medicine of (this.standardMedicines || [])) {
      if (!medicine?.uuid && !medicine?.aiGenerated) {
        items.push({ surface: 'medication', surfaceLabel: 'Medication', selectedValue: medicine.drug, target: medicine });
      }
    }

    return items;
  }

  private gateOnPendingOverrides(proceed: () => void): void {
    const items = this.collectPendingOverrides();
    if (!items.length) {
      proceed();
      return;
    }
    this.coreService.openDdxTtxOverrideReasonModal({ items }).subscribe((result: OverrideReasonItem[] | null) => {
      if (result) {
        result.forEach(item => { if (item.target) item.target.overrideReason = item.reason; });
        proceed();
      }
    });
  }

  saveAllObs(): Observable<any> {
    const postObsRequests = [];

    // Additional instructions for AI-LLM visits are entered in the dynamically-loaded
    if (this.hasAILLMEnabled && this.ddxCompRef?.instance) {
      postObsRequests.push(this.ddxCompRef.instance.saveAdditionalInstruction());
    }

    // If changedFields is empty, save all fields
    if (!this.changedFields.length) {
      // Basic observations
      postObsRequests.push(
        this.saveHWInteraction(),
        this.savePatientInteraction(),
        this.saveAdditionalInstruction(),
        this.saveTest(),
        this.savePatientInteractionComment(),
        this.saveReferralConsent()
      );

      // Conditional observations based on config
      if (this.isFeatureAvailable('dp_diagnosis_secondary')) {
        postObsRequests.push(this.saveDiagnosisSecondary());
      }
      if (this.isFeatureAvailable('dp_discussion_summary')) {
        postObsRequests.push(this.saveDiscussionSummary());
      }
      if (this.isFeatureAvailable('follow-up-instruction')) {
        postObsRequests.push(this.followUpInstructionComponentRef?.addInstructions());
      }
      if (this.isFeatureAvailable('dp_call_status')) {
        postObsRequests.push(this.saveCallStatus());
      }

      // Handle medicines
      for (const medicine of this.medicines) {
        if (medicine?.uuid) continue;

        postObsRequests.push(
          this.encounterService.postObs({
            concept: conceptIds.conceptMed,
            person: this.visit.patient.uuid,
            obsDatetime: new Date(),
            value: `${medicine.drug ?? ''}:${medicine.strength ?? ''}:${medicine.days ?? ''}:${medicine.timing ?? ''}:${medicine.remark ?? ''}:${medicine.frequency ?? ''}`,
            encounter: this.visitNotePresent.uuid
          }).pipe(tap((res: ObsModel) => medicine.uuid = res.uuid))
        );
      }

      // Handle standard medicines
      for (const medicine of this.standardMedicines) {
        if (medicine?.uuid) continue;
        postObsRequests.push(
          this.encounterService.postObs({
            concept: conceptIds.conceptMed,
            person: this.visit.patient.uuid,
            obsDatetime: new Date(),
            value: this.formatMedicineSave(medicine),
            encounter: this.visitNotePresent.uuid
          }).pipe(tap((res: ObsModel) => medicine.uuid = res.uuid))
        );
      }

      // Handle advices
      for (const advice of this.advices) {
        if (advice?.uuid) continue;
        postObsRequests.push(
          this.encounterService.postObs({
            concept: conceptIds.conceptAdvice,
            person: this.visit.patient.uuid,
            obsDatetime: new Date(),
            value: advice.value,
            encounter: this.visitNotePresent.uuid
          }).pipe(tap((res: ObsModel) => advice.uuid = res.uuid))
        );
      }

      // Handle tests
      for (const test of this.tests) {
        if (test?.uuid) continue;
        postObsRequests.push(
          this.encounterService.postObs({
            concept: conceptIds.conceptTest,
            person: this.visit.patient.uuid,
            obsDatetime: new Date(),
            value: test.value,
            encounter: this.visitNotePresent.uuid
          }).pipe(tap((res: ObsModel) => test.uuid = res.uuid))
        );
      }

      // Handle diagnosis
      if (!this.isFeatureAvailable('dp_diagnosis_secondary')) {
        if (!this.hasAILLMEnabled) {
          for (const diagnosis of this.existingDiagnosis) {
            if (diagnosis?.uuid) continue;

            postObsRequests.push(
              this.encounterService.postObs({
                concept: conceptIds.conceptDiagnosis,
                person: this.visit.patient.uuid,
                obsDatetime: new Date(),
                value: `${diagnosis.diagnosisCode ? diagnosis.diagnosisCode : 'NA'}::${diagnosis.diagnosisName ?? ''}:${diagnosis.diagnosisType ?? ''} & ${diagnosis.diagnosisStatus ?? ''}`,
                encounter: this.visitNotePresent.uuid
              }).pipe(tap((res: ObsModel) => diagnosis.uuid = res.uuid))
            );
            if (diagnosis?.isSnomed && this.appConfigService?.patient_visit_summary?.diagnosis_snomedct) {
              postObsRequests.push(this.diagnosisService.addSnomedDiagnosis(diagnosis.diagnosisName, diagnosis.diagnosisCode));
            }
          }
        }
      }

      if (this.hasAILLMEnabled && this.ddxCompRef?.instance) {
        for (const diagnosis of this.ddxCompRef.instance.existingDiagnosis) {
          if (diagnosis?.uuid) continue;
          postObsRequests.push(
            this.encounterService.postObs({
              concept: conceptIds.conceptDiagnosis,
              person: this.visit.patient.uuid,
              obsDatetime: new Date(),
              value: `${diagnosis.diagnosisCode ? diagnosis.diagnosisCode : 'NA'}::${diagnosis.diagnosisName}:${diagnosis.diagnosisType} & ${diagnosis.diagnosisStatus}`,
              encounter: this.visitNotePresent.uuid
            }).pipe(tap((res: ObsModel) => diagnosis.uuid = res.uuid))
          );
          if (diagnosis?.isSnomed && this.appConfigService?.patient_visit_summary?.diagnosis_snomedct) {
            postObsRequests.push(this.diagnosisService.addSnomedDiagnosis(diagnosis.diagnosisName, diagnosis.diagnosisCode))
          }
        }
      }

      // Handle referrals
      for (const referral of this.referrals) {
        if (referral.uuid || referral.pendingSave) continue;
        referral.pendingSave = true;
        postObsRequests.push(
          this.encounterService.postObs({
            concept: conceptIds.conceptReferral,
            person: this.visit.patient.uuid,
            obsDatetime: new Date(),
            value: `${referral.speciality??''}:${referral.facility??''}:${referral.priority??''}:${referral?.reason??''}`,
            encounter: this.visitNotePresent.uuid
          }).pipe(
            tap((res: ObsModel) => referral.uuid = res.uuid),
            finalize(() => { referral.pendingSave = false; })
          )
        );
      }

      // Handle notes
      if (this.notesRef) {
        for (const note of this.notesRef.notes) {
          if (note.uuid) continue;
          postObsRequests.push(
            this.encounterService.postObs({
              concept: conceptIds.conceptNote,
              person: this.visit.patient.uuid,
              obsDatetime: new Date(),
              value: note.value,
              encounter: this.visitNotePresent.uuid
            }).pipe(tap((res: ObsModel) => note.uuid = res.uuid))
          );
        }
      }

      // Handle family history notes
      if (this.familyHistoryNoteRef) {
        for (const note of this.familyHistoryNoteRef.notes) {
          if (note.uuid) continue;
          postObsRequests.push(
            this.encounterService.postObs({
              concept: conceptIds.conceptFamilyHistoryNotes,
              person: this.visit.patient.uuid,
              obsDatetime: new Date(),
              value: note.value,
              encounter: this.visitNotePresent.uuid
            }).pipe(tap((res: ObsModel) => note.uuid = res.uuid))
          );
        }
      }

      // Handle past medical history notes
      if (this.pastMedicalHistoryNoteRef) {
        for (const note of this.pastMedicalHistoryNoteRef.notes) {
          if (note.uuid) continue;
          postObsRequests.push(
            this.encounterService.postObs({
              concept: conceptIds.conceptPastMedicalHistoryNotes,
              person: this.visit.patient.uuid,
              obsDatetime: new Date(),
              value: note.value,
              encounter: this.visitNotePresent.uuid
            }).pipe(tap((res: ObsModel) => note.uuid = res.uuid))
          );
        }
      }
    } else {
      // If changedFields has values, only save those specific fields
      const observationHandlers = {
        hwInteraction: () => this.saveHWInteraction(),
        patientInteraction: () => this.savePatientInteraction(),
        additionalInstruction: () => this.saveAdditionalInstruction(),
        test: () => this.saveTest(),
        patientInteractionComment: () => this.savePatientInteractionComment(),
        referralConsent: () => this.saveReferralConsent(),
        diagnosisSecondary: () => this.isFeatureAvailable('dp_diagnosis_secondary') ? this.saveDiagnosisSecondary() : of(null),
        discussionSummary: () => this.isFeatureAvailable('dp_discussion_summary') ? this.saveDiscussionSummary() : of(null),
        followUpInstruction: () => this.isFeatureAvailable('follow-up-instruction') ? this.followUpInstructionComponentRef.addInstructions() : of(null),
        patientCallStatus: () => this.isFeatureAvailable('dp_call_status') ? this.saveCallStatus() : of(null)
      };

      // Add handlers for specific fields
      this.changedFields.forEach(field => {
        if (observationHandlers[field]) {
          postObsRequests.push(observationHandlers[field]());
        }
      });

      // Handle medicines if addMedicine is in changedFields
      if (this.changedFields.includes('addMedicine')) {
        for (const medicine of this.medicines) {
          if (medicine?.uuid) continue;
          postObsRequests.push(
            this.encounterService.postObs({
              concept: conceptIds.conceptMed,
              person: this.visit.patient.uuid,
              obsDatetime: new Date(),
              value: `${medicine.drug ?? ''}:${medicine.strength ?? ''}:${medicine.days ?? ''}:${medicine.timing ?? ''}:${medicine.remark ?? ''}:${medicine.frequency ?? ''}`,
              encounter: this.visitNotePresent.uuid
            }).pipe(tap((res: ObsModel) => medicine.uuid = res.uuid))
          );
        }
      }

      // Handle standardMedicines if addStandardMedicine is in changedFields
      if (this.changedFields.includes('addStandardMedicine')) {
        for (const medicine of this.standardMedicines) {
          if (medicine?.uuid) continue;
          postObsRequests.push(
            this.encounterService.postObs({
              concept: conceptIds.conceptMed,
              person: this.visit.patient.uuid,
              obsDatetime: new Date(),
              value: this.formatMedicineSave(medicine),
              encounter: this.visitNotePresent.uuid
            }).pipe(tap((res: ObsModel) => medicine.uuid = res.uuid))
          );
        }
      }

      // Advices - only save new advices
      if (this.changedFields.includes('addAdvice')) {
        for (const advice of this.advices) {
          if(advice?.uuid) continue;
          postObsRequests.push(
            this.encounterService.postObs({
              concept: conceptIds.conceptAdvice,
              person: this.visit.patient.uuid,
              obsDatetime: new Date(),
              value: advice.value,
              encounter: this.visitNotePresent.uuid
            }).pipe(tap((res:ObsModel)=>advice.uuid=res.uuid))
          );
        }
      }

      // Advices - only save new advices
      if (this.changedFields.includes('addTests')) {
        for (const test of this.tests) {
          if(test?.uuid) continue;
          postObsRequests.push(
          this.encounterService.postObs({
            concept: conceptIds.conceptTest,
            person: this.visit.patient.uuid,
            obsDatetime: new Date(),
            value: test.value,
            encounter: this.visitNotePresent.uuid
          }).pipe(tap((res:ObsModel)=>test.uuid=res.uuid)));
        }
      }

      // Diagnosis - only save new diagnoses
      if (this.changedFields.includes('diagnosis') && !this.isFeatureAvailable('dp_diagnosis_secondary')) {
        for (const diagnosis of this.existingDiagnosis) {
          if (diagnosis?.uuid) continue;
          postObsRequests.push(
            this.encounterService.postObs({
              concept: conceptIds.conceptDiagnosis,
              person: this.visit.patient.uuid,
              obsDatetime: new Date(),
              value: `${diagnosis.diagnosisCode ? diagnosis.diagnosisCode : 'NA'}::${diagnosis.diagnosisName ?? ''}:${diagnosis.diagnosisType ?? ''} & ${diagnosis.diagnosisStatus ?? ''}`,
              encounter: this.visitNotePresent.uuid
            }).pipe(tap((res:ObsModel)=>diagnosis.uuid=res.uuid))
          );
          if (diagnosis?.isSnomed && this.appConfigService?.patient_visit_summary?.diagnosis_snomedct) {
            postObsRequests.push(this.diagnosisService.addSnomedDiagnosis(diagnosis.diagnosisName, diagnosis.diagnosisCode))
          }
        }
      }

      // Referrals - only save new referrals
      if (this.changedFields.includes('addReferral')) {
        for (const referral of this.referrals) {
          if(referral.uuid) continue;
          postObsRequests.push(
            this.encounterService.postObs({
              concept: conceptIds.conceptReferral,
              person: this.visit.patient.uuid,
              obsDatetime: new Date(),
              value: `${referral.speciality ?? ''}:${referral.facility ?? ''}:${referral.priority ?? ''}:${referral?.reason ?? ''}`,
              encounter: this.visitNotePresent.uuid
            }).pipe(tap((res:ObsModel)=>referral.uuid=res.uuid))
          );
        }
      }

      // Notes - only save new notes
      if (this.changedFields.includes('notes') && this.notesRef) {
        for (const note of this.notesRef.notes) {
          if(note.uuid) continue;
          postObsRequests.push(
            this.encounterService.postObs({
              concept: conceptIds.conceptNote,
              person: this.visit.patient.uuid,
              obsDatetime: new Date(),
              value: note.value,
              encounter: this.visitNotePresent.uuid
            }).pipe(tap((res:ObsModel)=>note.uuid=res.uuid))
          );
        }
      }

      // Family History Notes - only save new notes
      if (this.changedFields.includes('familyHistoryNote') && this.familyHistoryNoteRef) {
        for (const note of this.familyHistoryNoteRef.notes) {
          if(note.uuid) continue;
          postObsRequests.push(
            this.encounterService.postObs({
              concept: conceptIds.conceptFamilyHistoryNotes,
              person: this.visit.patient.uuid,
              obsDatetime: new Date(),
              value: note.value,
              encounter: this.visitNotePresent.uuid
            }).pipe(tap((res:ObsModel)=>note.uuid=res.uuid))
          );
        }
      }

      // Past Medical History Notes - only save new notes
      if (this.changedFields.includes('pastMedicalHistoryNote') && this.pastMedicalHistoryNoteRef) {
        for (const note of this.pastMedicalHistoryNoteRef.notes) {
          if(note.uuid) continue;
          postObsRequests.push(
            this.encounterService.postObs({
              concept: conceptIds.conceptPastMedicalHistoryNotes,
              person: this.visit.patient.uuid,
              obsDatetime: new Date(),
              value: note.value,
              encounter: this.visitNotePresent.uuid
            }).pipe(tap((res:ObsModel)=>note.uuid=res.uuid))
          );
        }
      }
    }

    const diagnosisSource = this.hasAILLMEnabled && this.ddxCompRef?.instance?.existingDiagnosis
      ? this.ddxCompRef.instance.existingDiagnosis
      : this.existingDiagnosis;

    const newlyAddedDiagnoses = !this.isFeatureAvailable('dp_diagnosis_secondary')
      ? diagnosisSource.filter((d: DiagnosisModel) =>
          !d.uuid && !this.sentDiagnosisNames.has(d.diagnosisName?.toLowerCase() || '')
        )
      : [];

    // When there are new diagnoses, send full payload (all AI list + all selected)
    const allSelectedDiagnoses = newlyAddedDiagnoses.length > 0 ? diagnosisSource : [];
    const aiDiagnosisList = newlyAddedDiagnoses.length > 0
      && this.hasAILLMEnabled && this.ddxCompRef?.instance?.aillmddxComponent?.diagnosisList
      ? this.ddxCompRef.instance.aillmddxComponent.diagnosisList
      : [];

    const newlyAddedMedications = this.standardMedicines.filter((m: StandardMedicineModel) =>
      !m.uuid && !this.sentMedicationNames.has(m.drug?.toLowerCase() || '')
    );

    // When there are new medications, send full payload (all AI list + all selected)
    const allSelectedMedications = newlyAddedMedications.length > 0 ? this.standardMedicines : [];
    const aiMedicationList = newlyAddedMedications.length > 0
      && this.hasAILLMEnabled && this.ddxCompRef?.instance?.aillmtxMedicationComponent?.medicationList
      ? this.ddxCompRef.instance.aillmtxMedicationComponent.medicationList
      : [];

    const saveObs$ = postObsRequests.length ? forkJoin(postObsRequests) : of(null);

    return saveObs$.pipe(
      switchMap(responses =>
        forkJoin([
          this.sendDiagnosisToManualDDxAPI(allSelectedDiagnoses, aiDiagnosisList),
          this.sendMedicationToManualTTxAPI(allSelectedMedications, aiMedicationList)
        ]).pipe(
          map(() => {
            // Add to Sets to prevent duplicate sends
            newlyAddedDiagnoses.forEach((d: DiagnosisModel) => {
              if (d.diagnosisName) {
                this.sentDiagnosisNames.add(d.diagnosisName.toLowerCase());
              }
            });
            newlyAddedMedications.forEach((m: StandardMedicineModel) => {
              if (m.drug) {
                this.sentMedicationNames.add(m.drug.toLowerCase());
              }
            });
            return responses;
          }),
          catchError(error => {
            console.error('Error sending data to manual APIs:', error);
            return of(responses);
          })
        )
      )
    );
  }

  /**
   * Save all changes as draft
   */

  
  saveAsDraft() {
    // Get all fields that have been changed
    this.changedFields = Object.keys(this.updatedObsData).filter(key =>
      this.updatedObsData[key] !== this.obsData[key]
    );

    this.gateOnPendingOverrides(() => {
      this.saveAllObs().subscribe({
        next: (responses) => {
          // Unsubscribe from all existing subscriptions
          this.unsubscribeFromFormTracking();

          // Reset tracking states
          this.obsData = {
            notes: [],
            familyHistoryNote: [],
            pastMedicalHistoryNote: [],
            followUp: false,
            followUpInstruction: this.followUpInstructionComponentRef?.addInstructionForm?.value?.instructions || [],
            diagnosis: [],
            addMedicine: [],
            addStandardMedicine: [],
            additionalInstruction: null,
            addAdvice: [],
            addTests: [],
            test: null,
            addReferral: [],
            discussionSummary: null,
            patientCallStatus: null,
            diagnosisSecondary: null,
            referralSecondary: null,
            patientInteractionComment: null,
            hwInteraction: null,
            patientInteraction: null,
            referralConsent: null,
            medicine: []
          };

          // Update base state and reset tracking state
          this.updatedObsData = {...this.obsData};
          this.changesMade = false;

          // Reinitialize form tracking
          this.trackFormChanges();

          this.coreService.showToast("success", 'Changes saved successfully', 'Success', 'success-changes-saved-toast');
        },
        error: (error) => {
          console.error('Error saving observations', error);
          this.coreService.showToast("error", 'Error saving changes', 'Error', 'error-saving-changes-toast');
        }
      });
    });
  }

  // Add new method to handle unsubscribing
  private formSubscriptions: Subscription[] = [];

  private unsubscribeFromFormTracking() {
    this.formSubscriptions.forEach(sub => {
      if (sub && !sub.closed) {
        sub.unsubscribe();
      }
    });
    this.formSubscriptions = [];
  }

  private trackFormChanges() {
    // Initialize updatedObsData with initial values from obsData
    this.updatedObsData = {...this.obsData};
    this.changesMade = false;

    // Track follow-up instructions
    if (this.followUpInstructionComponentRef) {
      // Store initial value
      this.obsData.followUpInstruction = this.followUpInstructionComponentRef.addInstructionForm?.value?.instructions || [];
      
      // Subscribe to the entire form value changes
      this.formSubscriptions.push(
        this.followUpInstructionComponentRef.addInstructionForm?.valueChanges.subscribe(() => {
          const newValue = this.followUpInstructionComponentRef.addInstructionForm?.value?.instructions || [];
          if (JSON.stringify(newValue) !== JSON.stringify(this.obsData.followUpInstruction)) {
            this.updatedObsData.followUpInstruction = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }

    // Track patient interaction comment form
    if (this.patientInteractionCommentForm) {
      this.obsData.patientInteractionComment = this.patientInteractionCommentForm.value.value;
      
      this.formSubscriptions.push(
        this.patientInteractionCommentForm.valueChanges.subscribe(() => {
          const newValue = this.patientInteractionCommentForm.value.value;
          if (newValue !== this.obsData.patientInteractionComment) {
            this.updatedObsData.patientInteractionComment = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }

    // Track notes forms
    if (this.notesRef) {
      this.obsData.notes = [...this.notesRef.notes];
      
      this.formSubscriptions.push(
        this.notesRef.addNoteForm.valueChanges.subscribe(() => {
          const newValue = [...this.notesRef.notes];
          if (JSON.stringify(newValue) !== JSON.stringify(this.obsData.notes)) {
            this.updatedObsData.notes = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }

    if (this.familyHistoryNoteRef) {
      this.obsData.familyHistoryNote = [...this.familyHistoryNoteRef.notes];
      
      this.formSubscriptions.push(
        this.familyHistoryNoteRef.addNoteForm.valueChanges.subscribe(() => {
          const newValue = [...this.familyHistoryNoteRef.notes];
          if (JSON.stringify(newValue) !== JSON.stringify(this.obsData.familyHistoryNote)) {
            this.updatedObsData.familyHistoryNote = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }

    if (this.pastMedicalHistoryNoteRef) {
      this.obsData.pastMedicalHistoryNote = [...this.pastMedicalHistoryNoteRef.notes];
      
      this.formSubscriptions.push(
        this.pastMedicalHistoryNoteRef.addNoteForm.valueChanges.subscribe(() => {
          const newValue = [...this.pastMedicalHistoryNoteRef.notes];
          if (JSON.stringify(newValue) !== JSON.stringify(this.obsData.pastMedicalHistoryNote)) {
            this.updatedObsData.pastMedicalHistoryNote = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }

    // Track diagnosis form
    if (this.diagnosisForm) {
      this.obsData.diagnosis = [...this.existingDiagnosis];
      
      this.formSubscriptions.push(
        this.diagnosisForm.valueChanges.subscribe(() => {
          const newValue = [...this.existingDiagnosis];
          if (JSON.stringify(newValue) !== JSON.stringify(this.obsData.diagnosis)) {
            this.updatedObsData.diagnosis = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }

    // Track medicine form
    if (this.addMedicineForm) {
      this.obsData.addMedicine = [...this.medicines];
      
      this.formSubscriptions.push(
        this.addMedicineForm.valueChanges.subscribe(() => {
          const newValue = [...this.medicines];
          if (JSON.stringify(newValue) !== JSON.stringify(this.obsData.addMedicine)) {
            this.updatedObsData.addMedicine = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }

    // Track standard medicine form
    if (this.addStandardMedicineForm) {
      this.obsData.addStandardMedicine = [...this.standardMedicines];
      
      this.formSubscriptions.push(
        this.addStandardMedicineForm.valueChanges.subscribe(() => {
          const newValue = [...this.standardMedicines];
          if (JSON.stringify(newValue) !== JSON.stringify(this.obsData.addStandardMedicine)) {
            this.updatedObsData.addStandardMedicine = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }

    // Track additional instruction form
    if (this.additionalInstructionForm) {
      this.obsData.additionalInstruction = this.additionalInstructionForm.value.value;
      
      this.formSubscriptions.push(
        this.additionalInstructionForm.valueChanges.subscribe(() => {
          const newValue = this.additionalInstructionForm.value.value;
          if (newValue !== this.obsData.additionalInstruction) {
            this.updatedObsData.additionalInstruction = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }

    // Track advice form
    if (this.addAdviceForm) {
      this.obsData.addAdvice = [...this.advices];
      
      this.formSubscriptions.push(
        this.addAdviceForm.valueChanges.subscribe(() => {
          const newValue = [...this.advices];
          if (JSON.stringify(newValue) !== JSON.stringify(this.obsData.addAdvice)) {
            this.updatedObsData.addAdvice = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }

    // Track add test form
    if (this.addTestForm) {
      this.obsData.addTests = [...this.tests];
      
      this.formSubscriptions.push(
        this.addTestForm.valueChanges.subscribe(() => {
          const newValue = [...this.tests];
          if (JSON.stringify(newValue) !== JSON.stringify(this.obsData.addTests)) {
            this.updatedObsData.addTests = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }

    // Track test form
    if (this.testForm) {
      this.obsData.test = this.testForm.value.test;

      this.formSubscriptions.push(
        this.testForm.valueChanges.subscribe(() => {
          const newValue = this.testForm.value.test;
          if (newValue !== this.obsData.test) {
            this.updatedObsData.test = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }

    // Track referral decision form (decision + patient consent, stored as one observation)
    if (this.referralConsentForm) {
      this.obsData.referralConsent = { decision: this.referralConsentForm.value.decision, consent: this.referralConsentForm.value.consent };

      this.formSubscriptions.push(
        this.referralConsentForm.valueChanges.subscribe(() => {
          const newValue = { decision: this.referralConsentForm.value.decision, consent: this.referralConsentForm.value.consent };
          if (JSON.stringify(newValue) !== JSON.stringify(this.obsData.referralConsent)) {
            this.updatedObsData.referralConsent = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }

    // Track referral form
    if (this.addReferralForm) {
      this.obsData.addReferral = [...this.referrals];
      
      this.formSubscriptions.push(
        this.addReferralForm.valueChanges.subscribe(() => {
          const newValue = [...this.referrals];
          if (JSON.stringify(newValue) !== JSON.stringify(this.obsData.addReferral)) {
            this.updatedObsData.addReferral = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }

    // Track discussion summary form
    if (this.discussionSummaryForm) {
      this.obsData.discussionSummary = this.discussionSummaryForm.value.value;
      
      this.formSubscriptions.push(
        this.discussionSummaryForm.valueChanges.subscribe(() => {
          const newValue = this.discussionSummaryForm.value.value;
          if (newValue !== this.obsData.discussionSummary) {
            this.updatedObsData.discussionSummary = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }

    // Track diagnosis secondary form
    if (this.diagnosisSecondaryForm) {
      this.obsData.diagnosisSecondary = this.diagnosisSecondaryForm.value;
      
      this.formSubscriptions.push(
        this.diagnosisSecondaryForm.valueChanges.subscribe(() => {
          const newValue = this.diagnosisSecondaryForm.value;
          if (JSON.stringify(newValue) !== JSON.stringify(this.obsData.diagnosisSecondary)) {
            this.updatedObsData.diagnosisSecondary = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }

    // Track referral secondary form
    if (this.referralSecondaryForm) {
      this.obsData.referralSecondary = this.referralSecondaryForm.value;
      
      this.formSubscriptions.push(
        this.referralSecondaryForm.valueChanges.subscribe(() => {
          const newValue = this.referralSecondaryForm.value;
          if (JSON.stringify(newValue) !== JSON.stringify(this.obsData.referralSecondary)) {
            this.updatedObsData.referralSecondary = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }

    // Track patient call status form
    if (this.patientCallStatusForm) {
      this.obsData.patientCallStatus = {
        callStatus: this.patientCallStatusForm.value.callStatus,
        reason: this.patientCallStatusForm.value.reason
      };
      
      this.formSubscriptions.push(
        this.patientCallStatusForm.valueChanges.subscribe(() => {
          const newValue = {
            callStatus: this.patientCallStatusForm.value.callStatus,
            reason: this.patientCallStatusForm.value.reason
          };
          if (JSON.stringify(newValue) !== JSON.stringify(this.obsData.patientCallStatus)) {
            this.updatedObsData.patientCallStatus = newValue;
            this.checkChanges(this.updatedObsData);
          }
        })
      );
    }
    this.updatedObsData = {...this.obsData};
  }

  /**
   * Check for changes and update changesMade flag
   * @param updatedObsData - The updated observation data to check against the base state
   * @returns {boolean} - Returns true if edit form values are disabled
   */
  private checkChanges(updatedObsData: any): boolean {
    if (!this.editFormValues) {
      return true;
    }

    if(this.isFeatureAvailable("callDuration") && this.isCallInProgress && (!this.isWhatsappCallWarningShown)){
      this.onWhatsappOngoingDialog();
    }

    // Compare actual values instead of just checking boolean flags
    const changedFields = Object.keys(updatedObsData).filter(key => {
      // For arrays, compare stringified versions
      if (Array.isArray(updatedObsData[key])) {
        return JSON.stringify(updatedObsData[key]) !== JSON.stringify(this.obsData[key]);
      }
      // For objects, compare stringified versions
      if (typeof updatedObsData[key] === 'object' && updatedObsData[key] !== null) {
        return JSON.stringify(updatedObsData[key]) !== JSON.stringify(this.obsData[key]);
      }
      // For primitive values, compare directly
      return updatedObsData[key] !== this.obsData[key];
    });

    this.changesMade = changedFields.length > 0;
    return false;
  }

  /**
   * Handler for instructions changes from follow-up instruction component
   */
  onInstructionsChanged(): void {
    this.updatedObsData.followUpInstruction = true;
    this.checkChanges(this.updatedObsData);
  }

  /**
  * confirm exit this page without saving data
  * @return {void}
  */
  public onExitPageConfirmDialog(nextRouteURL, msg: string): void{
    this.coreService.openConfirmationDialog({ confirmationMsg: msg, cancelBtnText: 'Stay Here', confirmBtnText: 'Exit' }).afterClosed().subscribe(res=>{
      if(res){
        this.changesMade = false;
        this.isCallInProgress = false;
        this.router.navigate([nextRouteURL]);
      }
    });
  }

  /**
  * confirm exit this page without saving data
  * @return {void}
  */
  public onWhatsappOngoingDialog(): void{
    this.coreService.openConfirmationDialog({ confirmationMsg: "Please end the call to proceed", cancelBtnText: 'Close', confirmBtnText: 'End Call' }).afterClosed().subscribe(res=>{
      if(res){
        this.endWhatsAppCall();
      } else {
        this.isWhatsappCallWarningShown = true;
      }
    });
  }

  /**
  * page click event
  * @return {void}
  */
  pageClick(event: any): void{
  }


  onCallStatusClick(value: string): void{
    if(this.patientCallStatusForm.get('callStatus').value === value){
      this.patientCallStatusForm.get('callStatus').setValue(null)
    }
    return null;
  }

  /**
  * Patient's phone from the Telephone Number attribute shown on this page.
  * Matched by attribute type uuid as well as display, since the display name can differ by locale/config.
  * @return {string} - Phone number, or '' when the patient has none
  */
  getPatientTelephone(): string {
    const TELEPHONE_ATTR_UUID = '14d4f066-15f5-102d-96e4-000c29c2a5d7';
    const attr = this.patient?.person?.attributes?.find((a: PersonAttributeModel) =>
      a?.attributeType?.uuid === TELEPHONE_ATTR_UUID || a?.attributeType?.display === 'Telephone Number'
    );
    const value = String(attr?.value ?? '').trim();
    return value && value !== 'NA' ? value : '';
  }

  getPhoneNumber(getPatientNo: boolean = false): string{
    if(["KCDO"].includes(environment.brandName) || getPatientNo){
      return this.getPersonAttributeValue('Telephone Number') != "NA" ? this.getPersonAttributeValue('Telephone Number') : "";
    } else {
      return this.hwPhoneNo;
    } 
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

  get visitDemarcation() {
    return this.visitService.getDemarcation(this.visit?.encounters);
  }

  getInstructionRemarks() {
    this.instructionRemarks = [];
    this.visitService.getInstructionRemarks().subscribe((data: DataItemModel[]) => {
      if (data) {
        this.instructionRemarks = data;
      }
    });
  }

  updateInstructionRemarks(medicine:MedicineModel) {
    const exists = this.instructionRemarks.some(item => item.name?.trim().toLowerCase() === medicine.remark?.trim().toLowerCase());
    if (!exists) {
      const newItem = { id: Date.now(), name: medicine.remark };
      this.visitService.addInstructionRemarks(newItem).subscribe((data: DataItemModel[]) => {
        if (data) {
          this.getInstructionRemarks();
        }
      });
    }
  }

  getOptions(term: string): Observable<string[]> {
    // This could be an API call
    let data = this.instructionRemarks.map((val) => val.name);
    return of(data.filter(v => v.toLowerCase().includes(term.toLowerCase())));
  }

  // Add this method to receive questions from AILLMDDX
  onFurtherQuestionsReceived(questions: string[]) {
    this.furtherQuestionsList = questions;
  }

  /**
  * Loading state of the AI (Ayu) suggestions, mirrored from the lazily created DDx component.
  * Lets the "Ayu suggested questions" box render the same loader the diagnosis panel shows
  * while the DDx call is in flight, instead of staying hidden until the response arrives.
  * @return {boolean}
  */
  get ayuSuggestionsLoading(): boolean {
    return !!this.ddxCompRef?.instance?.aillmddxComponent?.isLoading;
  }

  openReportIssue(aiSurface: ReportAiIssueDialogData['aiSurface']): void {
    const doctor = getCacheData(true, doctorDetails.PROVIDER);
    this.coreService.openReportAiIssueModal({
      visitUuid: this.visit?.uuid,
      doctorUuid: doctor?.uuid,
      patientUuid: this.visit?.patient?.uuid,
      aiSurface,
      doctorName: getCacheData(true, doctorDetails.USER)?.person?.display,
      patientOpenMrsId: this.getPatientIdentifier('OpenMRS ID'),
    }).subscribe();
  }

  // SaveAIDiagosisHistory(visit:any, diagnosisData:any){
  //   let checkAIDiagnosisEncounter = this.visitSummaryService.checkIfEncounterExists(visit.encounters, visitTypes.AI_DIAGNOSIS_SUPPORT);
  //   if(checkAIDiagnosisEncounter){
  //     let checkLLMRegenerationEncounter = this.visitSummaryService.checkIfEncounterExists(visit.encounters, visitTypes.LLM_REGENERATION);
  //     if(checkLLMRegenerationEncounter){
  //       this.deleteExistingLLMObs(checkLLMRegenerationEncounter.obs).subscribe(res=>{
  //         this.createLLMObs(checkLLMRegenerationEncounter.uuid,diagnosisData,true).subscribe();
  //       })
  //     } else {
  //       this.createLLMEncounter(true).subscribe(res=>{
  //         if(res){
  //           this.createLLMObs(res.uuid,diagnosisData,true).subscribe();
  //         }
  //       })
  //     }
  //   } else {
  //     this.createLLMEncounter().subscribe(res=>{
  //       if(res){
  //         this.createLLMObs(res.uuid,diagnosisData).subscribe();
  //       }
  //     })
  //   }
  // }

  // deleteExistingLLMObs(obs: ObsModel[]):Observable<any>{
  //   let deleteAllObs = obs.map(o=>this.diagnosisService.deleteObs(o.uuid,true))
  //   return forkJoin(deleteAllObs)
  // }

  // createLLMEncounter(revised:boolean = false):Observable<any>{
  //   const json = {
  //     patient: this.visit.patient.uuid,
  //     encounterType: revised ? visitEncounters.llmRegeneration : visitEncounters.aiDiagnosis, // Visit Note encounter
  //     encounterProviders: [
  //       {
  //         provider: this.provider.uuid,
  //         encounterRole: visitEncounters.doctorProviderId, // Doctor encounter role
  //       },
  //     ],
  //     visit: this.visit.uuid,
  //     encounterDatetime: new Date(Date.now() - 30000),
  //   };
  //   return this.encounterService.postEncounter(json);
  // }

  // createLLMObs(encounterUUID:string, diagnosisData:any, revised: boolean = false):Observable<any>{
  //     let diagnosisObs = diagnosisData.map((diagnosisAIData:any,rank:number)=>{
  //       let diagnosisRecord = {
  //         concept: conceptIds.conceptLLM,
  //         person: this.visit.patient.uuid,
  //         obsDatetime: new Date(),
  //         encounter: encounterUUID,
  //         groupMembers: [
  //           {
  //             concept: conceptIds.conceptDiagnosisName,
  //             value: diagnosisAIData.diagnosis,
  //             obsDatetime: new Date(),
  //             person: this.visit.patient.uuid,
              
  //           },
  //           {
  //             concept: conceptIds.conceptDiagnosisLikelihood,
  //             value: diagnosisAIData.likelihood + " likely",
  //             obsDatetime: new Date(),
  //             person: this.visit.patient.uuid,
  //           },
  //           {
  //             concept: conceptIds.conceptRationale,
  //             value: diagnosisAIData.summarised_rationale.map(obj=>Object.values(obj).pop()).join(":"),
  //             obsDatetime: new Date(),
  //             person: this.visit.patient.uuid,
  //           },
  //           {
  //             concept: conceptIds.conceptRank,
  //             value: (rank+1),
  //             obsDatetime: new Date(),
  //             person: this.visit.patient.uuid,
  //           },
  //           {
  //             concept: conceptIds.conceptVersion,
  //             value: revised ? 'revised' : 'initial',
  //             obsDatetime: new Date(),
  //             person: this.visit.patient.uuid,
  //           },
  //           {
  //             concept: conceptIds.conceptWasRegenerated,
  //             value: revised,
  //             obsDatetime: new Date(),
  //             person: this.visit.patient.uuid,
  //           }
  //         ]
  //       }

  //       return this.encounterService.postObs(diagnosisRecord, true)
  //     })
  //     return forkJoin(diagnosisObs)
  // }

  /**
  * Send selected diagnoses to manual DDx API
  * @param {DiagnosisModel[]} diagnosesToSend - Array of diagnoses to send to the API
  * @returns {Observable<any>}
  */
  sendDiagnosisToManualDDxAPI(selectedDiagnoses: DiagnosisModel[], aiDiagnosisList: any[]): Observable<any> {
    const selected = selectedDiagnoses || [];
    const aiList = aiDiagnosisList || [];

    if (!selected.length && !aiList.length) {
      return of(null);
    }

    const diagnoses: any[] = [];

    // Track AI diagnosis names to reliably identify non-AI diagnoses later
    const aiDiagNames = new Set(
      aiList.map((d: any) => d.diagnosis?.toLowerCase() || '')
    );

    // AI diagnoses with their original rank (1, 2, 3...)
    aiList.forEach((aiDiag: any, index: number) => {
      const selectedDiag = selected.find(
        d => d.diagnosisName?.toLowerCase() === aiDiag.diagnosis?.toLowerCase()
      );

      const payload: any = {
        diagnosis: aiDiag.diagnosis || '',
        ...(aiDiag.summarised_rationale?.length && { summarised_rationale: aiDiag.summarised_rationale }),
        ...(aiDiag.rationale?.length && { rationale: aiDiag.rationale }),
        ...(aiDiag.likelihood && { likelihood: aiDiag.likelihood }),
        rank: String(index + 1),
      };

      // Doctor selected this AI diagnosis — add type/status and flag
      if (selectedDiag) {
        if (selectedDiag.diagnosisType) payload["Diagnosis type"] = selectedDiag.diagnosisType;
        if (selectedDiag.diagnosisStatus) payload["Diagnosis status"] = selectedDiag.diagnosisStatus;
        payload.ai_assisted = 'Y';
        if (selectedDiag.overrideReason) payload.reason = selectedDiag.overrideReason;
      }

      diagnoses.push(payload);
    });

    // Non-AI diagnoses: any selected diagnosis whose name is NOT in the AI list
    let nonAiRank = 99;
    selected
      .filter(d => !aiDiagNames.has(d.diagnosisName?.toLowerCase() || ''))
      .forEach(diagnosis => {
        diagnoses.push({
          diagnosis: diagnosis.diagnosisName || '',
          ...(diagnosis.diagnosisType && { "Diagnosis type": diagnosis.diagnosisType }),
          ...(diagnosis.diagnosisStatus && { "Diagnosis status": diagnosis.diagnosisStatus }),
          rationale: [{"NA": "N/A"}],
          rank: String(nonAiRank++),
          ai_assisted: 'N',
          ...(diagnosis.overrideReason && { reason: diagnosis.overrideReason }),
        });
      });

    return diagnoses.length
      ? this.diagnosisService.saveManualDiagnosis({ visitUuid: this.visit.uuid, diagnoses })
      : of(null);
  }

  /**
  * Check if AI-generated medication has been modified
  */
  checkMedicationModification(medication: StandardMedicineModel): void {
    if (!medication.aiGenerated || !medication.originalAiData) {
      return;
    }

    const isModified =
      medication.dose !== medication.originalAiData.dose ||
      medication.durationNo !== medication.originalAiData.durationNo ||
      medication.durationUnit !== medication.originalAiData.durationUnit ||
      medication.instructRemark !== medication.originalAiData.instructRemark ||
      medication.frequency !== medication.originalAiData.frequency;

    medication.modified = isModified;
  }

  /**
  * Send all medications (AI + manual) to manual TTx API in a single payload.
  */
  sendMedicationToManualTTxAPI(selectedMedications: StandardMedicineModel[], aiMedicationList: any[]): Observable<any> {
    const selected = selectedMedications || [];
    const aiList = aiMedicationList || [];

    if (!selected.length && !aiList.length) {
      return of(null);
    }

    const medications: any[] = [];
    const matchedSelectedNames = new Set<string>();

    // AI medications
    aiList.forEach((aiMed: any, index: number) => {
      const aiMedName = (aiMed.name || aiMed.drug || aiMed.medication || '').toLowerCase().trim();
      const selectedMed = selected.find(
        m => m.drug?.toLowerCase().trim() === aiMedName
          || aiMedName.includes(m.drug?.toLowerCase().trim() || '')
          || (m.drug?.toLowerCase().trim() || '').includes(aiMedName)
      );

      const payload: any = {
        medication: aiMed.name || aiMed.drug || aiMed.medication || '',
        ...(aiMed.rationale?.length && { rationale: Array.isArray(aiMed.rationale) ? aiMed.rationale.join('\n') : aiMed.rationale }),
        ...(aiMed.likelihood && { likelihood: aiMed.likelihood }),
        rank: String(index + 1),
      };

      if (selectedMed) {
        // Doctor selected this AI medication — use doctor's values and flag
        matchedSelectedNames.add(selectedMed.drug?.toLowerCase().trim() || '');
        this.checkMedicationModification(selectedMed);
        payload.dose = selectedMed.dose;
        payload.duration = selectedMed.durationNo;
        payload.duration_unit = selectedMed.durationUnit;
        payload.instructions = selectedMed.instructRemark;
        payload.frequency = selectedMed.frequency;
        payload.ai_assisted = selectedMed.modified ? 'M' : 'Y';
        if (selectedMed.overrideReason) payload.reason = selectedMed.overrideReason;
      } else {
        // Unselected AI medication — use AI-suggested values, no ai_assisted flag
        payload.dose = aiMed?.dosage || aiMed?.dose;
        payload.duration = aiMed?.duration;
        payload.duration_unit = aiMed?.duration_unit;
        payload.instructions = aiMed?.instructions;
        payload.frequency = aiMed?.frequency;
      }

      medications.push(payload);
    });

    // Remaining medications not in the latest AI list → always 'N' (Non-AI)
    let nonAiRank = 99;
    selected
      .filter(m => !matchedSelectedNames.has(m.drug?.toLowerCase().trim() || ''))
      .forEach(medication => {
        medications.push({
          medication: medication.drug || '',
          dose: medication.dose,
          duration: medication.durationNo,
          duration_unit: medication.durationUnit,
          instructions: medication.instructRemark,
          frequency: medication.frequency,
          ...(medication.rationale?.length
            ? { rationale: Array.isArray(medication.rationale) ? medication.rationale.join('\n') : medication.rationale }
            : { rationale: 'N/A' }),
          ...(medication.likelihood && { likelihood: medication.likelihood }),
          rank: String(nonAiRank++),
          ai_assisted: 'N',
          ...(medication.overrideReason && { reason: medication.overrideReason }),
        });
      });

    return medications.length
      ? this.diagnosisService.saveManualTreatment({ visitUuid: this.visit.uuid, medications })
      : of(null);
  }

  /**
  * Log user event and save to visit attribute
  */
  logUserEvent(eventType: string) {
    const event = {
      type: eventType,
      timestamp: new Date().toISOString()
    };
    this.eventLog.push(event);
    const payload = {
      attributeType: '98660a74-9f8b-41d5-b142-ed3f22684068', // TODO: Visit_Provider_Activity_Logs
      value: JSON.stringify(this.eventLog)
    };
    if (this.eventLogAttributeUuid) {
      this.visitService.updateAttribute(this.visit.uuid, this.eventLogAttributeUuid, payload).subscribe();
    } else {
      this.visitService.postAttribute(this.visit.uuid, payload).subscribe((res: any) => {
        this.eventLogAttributeUuid = res.uuid;
      });
    }
  }

  onNotesChanged(newNotes: ObsModel[]) {
    this.updatedObsData.notes = [...newNotes];
    this.checkChanges(this.updatedObsData);
  }
  onFamilyHistoryNotesChanged(newNotes: ObsModel[]) {
    this.updatedObsData.familyHistoryNote = [...newNotes];
    this.checkChanges(this.updatedObsData);
  }
  onPastMedicalHistoryNotesChanged(newNotes: ObsModel[]) {
    this.updatedObsData.pastMedicalHistoryNote = [...newNotes];
    this.checkChanges(this.updatedObsData);
  }

  /**
  * Check if login profile then show/hide features accondingly
  * @returns {boolean}
  */
  showAndHideUiElements(): boolean {
    const doctorName = getCacheData(true, doctorDetails.USER)?.person?.display;
    const isNamcoDoctor = doctorName && doctorName.includes('Namco');

    // Hide AI features for Namco doctors
    if (isNamcoDoctor) {
      this.hasAILLMEnabled = false;
    }

    return this.showAndHideUiElement = !isNamcoDoctor;
  }
}