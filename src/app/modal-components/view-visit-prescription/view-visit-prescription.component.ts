import { Component, Inject, Input, OnDestroy, OnInit } from '@angular/core';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { DiagnosisService } from 'src/app/services/diagnosis.service';
import { VisitService } from 'src/app/services/visit.service';
import { environment } from 'src/environments/environment';
import * as moment from 'moment';
import { ProfileService } from 'src/app/services/profile.service';
import * as pdfMake from 'pdfmake/build/pdfmake';
import * as pdfFonts from 'pdfmake/build/vfs_fonts';
import { Observable, Subscription } from 'rxjs';
import { TranslateService } from '@ngx-translate/core';
import { conceptIds, doctorDetails, TESTING_FACILITIES, visitTypes, NCD_HIGHLIGHT } from 'src/config/constant';
import { isNcdEligible, isNcdScreeningEncounter } from 'src/app/dashboard/ncd-screening/ncd-screening.model';
import { DiagnosisModel, DiagnosticName, DiagnosticUnit, EncounterModel, EncounterProviderModel, FollowUpDataModel, MedicineModel, ObsApiResponseModel, ObsModel, PatientHistoryModel, PatientIdentifierModel, PatientModel, PatientRegistrationFieldsModel, PatientVisitSection, PersonAttributeModel, ProviderAttributeModel, ReferralModel, StandardMedicineModel, TestModel, VisitAttributeModel, VisitModel, VitalModel } from 'src/app/model/model';
(<any>pdfMake).vfs = pdfFonts.pdfMake.vfs;
import { precription } from "../../utils/base64"
import { AppConfigService } from 'src/app/services/app-config.service';
import { calculateBMI, getAge, getFieldValueByLanguage, isFeaturePresent, isValidBase64Image, obsParse, getPatientDisplayId, PatientDisplayId, getPrescriptionSourceEncounterUuids, isNamcoDoctor, getCacheData, splitTestValue } from 'src/app/utils/utility-functions';
import { checkIsEnabled, placeAfter, VISIT_SECTIONS } from 'src/app/utils/visit-sections';
import { buildBpReadings, BpReading, isBpVital } from 'src/app/utils/bp-readings';
import diagnostics from '../../core/data/diagnostics';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';


@Component({
  selector: 'app-view-visit-prescription',
  templateUrl: './view-visit-prescription.component.html',
  styleUrls: ['./view-visit-prescription.component.scss']
})
export class ViewVisitPrescriptionComponent implements OnInit, OnDestroy {
  @Input() isDownloadPrescription: boolean = false;
  @Input() visitId: string;
  @Input() download: Observable<any>;

  visit: VisitModel;
  patient: PatientModel;
  patientDisplayId: PatientDisplayId;
  // Show or hide the "OpenMRS ID" / "TMH Case Number" label next to the patient ID in the header. The ID itself is always shown.
  showOpenMrsIdLabel = false;
  showTmhCaseNumberLabel = false;
  baseUrl: string = environment.baseURL;
  // Turn: always show the OpenMRS ID under the patient name (Turn patients have no TMH Case Number).
  isTurnServer: boolean = !!environment.isTurnServer;
  visitStatus: string;
  providerName: string;
  hwPhoneNo: string;
  clinicName: string;
  baseURL = environment.baseURL;
  configPublicURL = environment.configPublicURL;
  visitNotePresent: EncounterModel;
  spokenWithPatient: string = 'No';
  notes: ObsModel[] = [];
  medicines: MedicineModel[] = [];
  standardMedicines: StandardMedicineModel[] = [];
  existingDiagnosis: DiagnosisModel[] = [];
  dignosisSecondary: any = {};
  advices: ObsModel[] = [];
  additionalInstructions: ObsModel[] = [];
  tests: TestModel[] = [];
  /** Mobilab on and the patient NCD eligible: tests show as "Test" (Testing Facility | Test), like the visit summary. */
  mobilabTestEnabled = false;
  hasNcdData = false;
  testRows: { facility: string; tests: string[] }[] = [];
  referrals: ReferralModel[] = [];
  followUp: FollowUpDataModel;
  consultedDoctor: any;
  followUpInstructions: ObsModel[] = [];
  discussionSummary: string = "";
  referralSecondary: string = "";


  signaturePicUrl: string = null;
  signatureFile = null;
  completedEncounter: EncounterModel = null;
  cheifComplaints: string[] = [];
  checkUpReasonData: any = []
  vitalObs: ObsModel[] = [];
  eventsSubscription: Subscription;

  patientRegFields: string[] = [];
  logoImageURL: string;
  vitals: VitalModel[] = [];
  hasVitalsEnabled: boolean = false;
  /** NCD: BP Reading 1..3 + Final Reading (empty for a single-reading visit). */
  bpReadings: BpReading[] = [];
  /** Vitals list shown; the single SBP/DBP rows are left out when the BP readings are shown. */
  shownVitals: VitalModel[] = [];
  /** Diagnostic tests (Admin > Patient Diagnostics); their results are saved on the Vitals encounter. */
  diagnosticTests: VitalModel[] = [];
  hasDiagnosticsEnabled: boolean = false;
  hasPatientOtherEnabled: boolean = false;
  hasPatientAddressEnabled: boolean = false;

  pvsConfigs: PatientVisitSection[] = [];
  pvsConstant = VISIT_SECTIONS;

  sanitizedValue: SafeHtml;
  recommendation: { uuid: string; value: any; };
  brandName = environment.brandName === 'KCDO';
  isNamcoDoctorLoggedIn: boolean = isNamcoDoctor(getCacheData(true, doctorDetails.PROVIDER));

  constructor(
    @Inject(MAT_DIALOG_DATA) public data,
    private dialogRef: MatDialogRef<ViewVisitPrescriptionComponent>,
    private visitService: VisitService,
    private profileService: ProfileService,
    private diagnosisService: DiagnosisService,
    private translateService: TranslateService,
    public appConfigService: AppConfigService,
    private sanitizer: DomSanitizer) {
      Object.keys(this.appConfigService.patient_registration).forEach(obj=>{
        this.patientRegFields.push(...this.appConfigService.patient_registration[obj].filter((e: { is_enabled: any; })=>e.is_enabled).map((e: { name: any; })=>e.name));
      });
      this.vitals = [...this.appConfigService.patient_vitals]; 
      this.shownVitals = this.vitals;
      this.hasVitalsEnabled = this.appConfigService.patient_vitals_section;
      this.diagnosticTests = [...(this.appConfigService.patient_diagnostics || [])];
      this.hasDiagnosticsEnabled = !!this.appConfigService.patient_diagnostics_section && this.diagnosticTests.length > 0;
      this.hasPatientAddressEnabled = this.appConfigService?.patient_reg_address;
      this.hasPatientOtherEnabled = this.appConfigService?.patient_reg_other;
      this.pvsConfigs = this.appConfigService.patient_visit_sections?.filter((pvs: { key: string; }) => [
        this.pvsConstant['vitals'].key,
        this.pvsConstant['diagnostics'].key,
        this.pvsConstant['consultation_details'].key,
        this.pvsConstant['check_up_reason'].key
      ].includes(pvs.key));
      this.pvsConfigs = placeAfter(this.pvsConfigs, this.pvsConstant['diagnostics'].key, this.pvsConstant['vitals'].key);
    }

  ngOnInit(): void {
    this.logoImageURL = this.appConfigService.theme_config.find(obj=>obj.key==='logo')?.value;
    this.getVisit(this.isDownloadPrescription ? this.visitId : this.data.uuid);
    pdfMake.fonts = {
      DmSans: {
        normal: `${window.location.origin}${environment.production ? '/intelehealth' : ''}/assets/fonts/DM_Sans/DMSans-Regular.ttf`,
        bold: `${window.location.origin}${environment.production ? '/intelehealth' : ''}/assets/fonts/DM_Sans/DMSans-Bold.ttf`,
        italics: `${window.location.origin}${environment.production ? '/intelehealth' : ''}/assets/fonts/DM_Sans/DMSans-Italic.ttf`,
        bolditalics: `${window.location.origin}${environment.production ? '/intelehealth' : ''}/assets/fonts/DM_Sans/DMSans-BoldItalic.ttf`,
      }
    };
    this.eventsSubscription = this.download?.subscribe((val) => { if (val) { this.downloadPrescription(); } });
  }

  /**
  * Get visit
  * @param {string} uuid - Visit uuid
  * @returns {void}
  */
  getVisit(uuid: string) {
    this.visitService.fetchVisitDetails(uuid).subscribe((visit: VisitModel) => {
      if (visit) {
        this.visit = visit;
        this.mobilabTestEnabled = !!this.appConfigService?.mobilab_section && isNcdEligible(visit.encounters);
        this.hasNcdData = (visit.encounters || []).some(isNcdScreeningEncounter);
        this.checkVisitStatus(visit.encounters);
        this.visitService.patientInfo(visit.patient.uuid).subscribe((patient: PatientModel) => {
          if (patient) {
            this.patient = patient;
            this.patientDisplayId = getPatientDisplayId(patient);
            this.clinicName = visit.location.display;
            this.getVisitProvider(visit.encounters);
            // check if visit note exists for this visit
            this.visitNotePresent = this.checkIfEncounterExists(visit.encounters, visitTypes.VISIT_NOTE);
            if (this.visitNotePresent) {
              this.checkIfPatientInteractionPresent(visit.attributes);
              this.checkIfDiagnosisPresent();
              this.checkIfNotePresent();
              this.checkIfMedicationPresent();
              this.checkIfAdvicePresent();
              this.checkIfTestPresent();
              this.checkIfReferralPresent();
              this.checkIfFollowUpPresent();
              this.checkIfFollowUpInstructionsPresent();
              this.checkIfDiscussionSummaryPresent();
            }
            this.getCheckUpReason(visit.encounters);
            this.getVitalObs(visit.encounters);

            visit.encounters.forEach((encounter: EncounterModel) => {
              if (encounter.encounterType.display === visitTypes.VISIT_COMPLETE) {
                this.completedEncounter = encounter;
                encounter.obs.forEach((o: ObsModel) => {
                  if (o.concept.display === 'Doctor details') {
                    this.consultedDoctor = JSON.parse(o.value);
                  }
                });
                encounter.encounterProviders.forEach((p: EncounterProviderModel) => {
                  if (!this.consultedDoctor) { return; }
                  this.consultedDoctor.gender = p.provider.person.gender;
                  this.consultedDoctor.person_uuid = p.provider.person.uuid;
                  this.consultedDoctor.attributes = p.provider.attributes;
                  if (this.isDownloadPrescription) {
                    this.setSignature(this.signature?.value, this.signatureType?.value);
                  }
                });
              }
            });

            // Not completed yet (e.g. referred to NAMCO, or viewed before sharing): there is no
            // Visit Complete "Doctor details", so take the consulted doctor from the doctor's note.
            if (!this.consultedDoctor) {
              this.consultedDoctor = this.getDoctorFromVisitNote(visit.encounters);
            }
          }
        });
      }
    }, (error) => {

    });
  }

  /**
  * Consulted doctor from the doctor's note encounter, for a visit not completed yet — same shape as
  * the Visit Complete "Doctor details" (name, uuid, profile attributes by name, e.g. typeOfProfession,
  * specialization). Prefers the NAMCO specialist's note when there is one.
  * @param {EncounterModel[]} encounters - Visit encounters
  * @returns {any} - Doctor details, or undefined when there is no doctor's note
  */
  getDoctorFromVisitNote(encounters: EncounterModel[]): any {
    const noteOf = (type: string) => encounters.find((e: EncounterModel) => e.encounterType?.display === type && e.encounterProviders?.length);
    const note = noteOf(visitTypes.SPECIALIST_VISIT_NOTE) || noteOf(visitTypes.VISIT_NOTE);
    const provider: any = note?.encounterProviders?.[0]?.provider;
    if (!provider) { return undefined; }
    const doctor: any = {
      name: provider.person?.display,
      uuid: provider.uuid,
      gender: provider.person?.gender,
      person_uuid: provider.person?.uuid,
      attributes: provider.attributes
    };
    (provider.attributes || []).forEach((attr: any) => {
      if (attr.voided) { return; }
      const key = attr.attributeType?.display || attr.display?.split(':')[0]?.trim();
      if (key && !(key in doctor)) { doctor[key] = attr.value; }
    });
    return doctor;
  }

  /**
  * Get chief complaints and patient visit reason/summary
  * @param {EncounterModel[]} encounters - Array of encounters
  * @return {void}
  */
  getCheckUpReason(encounters: EncounterModel[]) {
    this.cheifComplaints = [];
    this.checkUpReasonData = [];
    encounters.forEach((enc: EncounterModel) => {
      if (enc.encounterType.display === visitTypes.ADULTINITIAL) {
        enc.obs.forEach((obs: ObsModel) => {
          if (obs.concept.display === visitTypes.CURRENT_COMPLAINT) {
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
                      obj1.data.push({ key: splitByBr[j].replace('• ', '').replace(' -', ''), value: splitByBr[j + 1] });
                    }
                  }
                  this.checkUpReasonData.push(obj1);
                } else {
                  const obj1: PatientHistoryModel = {};
                  obj1.title = splitByBr[0].replace('</b>:', '');
                  obj1.data = [];
                  for (let k = 1; k < splitByBr.length; k++) {
                    if (splitByBr[k].trim() && splitByBr[k].trim().length > 1) {
                      const splitByDash = splitByBr[k].split('-');
                      const processedStrings = splitByDash.slice(1, splitByDash.length).join('-').split(".").map(itemList => {
                        let splitByHyphen = itemList.split(" - ");
                        let value = splitByHyphen.pop() || "";
                        if(this.isValidUnitFormat(value)){
                          if (this.checkTestUnitValues(diagnostics?.testUnits, value, splitByHyphen)) {
                            value = `<span class="light-green">${value}</span>`;
                          } else {
                            value = `<span class="red-color">${value}</span>`;
                          }
                        } else {
                          if(this.checkTestNameValues(diagnostics?.testNames, value)) {
                            value = `<span class="light-green">${value}</span>`;
                          }
                        }
                        splitByHyphen.push(value);
                        return splitByHyphen.join(" - ");
                      });
                      const resultString = processedStrings.join(". ");
                      this.sanitizedValue = this.sanitizer.bypassSecurityTrustHtml(resultString);
                      obj1.data.push({ key: splitByDash[0].replace('• ', ''), value: this.sanitizedValue });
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
  * Get vital observations from the vital encounter
  * @param {EncounterModel[]} encounters - Array of encounters
  * @return {void}
  */
  getVitalObs(encounters: EncounterModel[]) {
    encounters.forEach((enc: EncounterModel) => {
      if (enc.encounterType.display === visitTypes.VITALS) {
        this.vitalObs = enc.obs;
      }
    });
    this.refreshBpReadings();
  }

  /** NCD BP readings; when present they replace the single SBP/DBP rows of the vitals list. */
  /** NCD tests highlighted like Visit Summary V2: HbA1c and RBS, on visits with NCD screening data. */
  isNcdHighlight(d: VitalModel): boolean {
    return !!(this.appConfigService as any)?.ncd_section && this.hasNcdData && (d?.name === 'HbA1c' || d?.key === 'random_blood_sugar');
  }

  /** HbA1c and RBS (the NCD tests) are shown in bold. */
  isNcdBold(d: VitalModel): boolean {
    return d?.name === 'HbA1c' || d?.key === 'random_blood_sugar';
  }

  refreshBpReadings(): void {
    this.bpReadings = (this.appConfigService as any)?.ncd_section ? buildBpReadings(this.vitalObs) : [];
    this.shownVitals = this.bpReadings.length ? this.vitals.filter(v => !isBpVital(v.uuid)) : this.vitals;
  }

  /**
  * Check if patient interaction visit attrubute present or not
  * @param {VisitAttributeModel[]} attributes - Array of visit attributes
  * @returns {void}
  */
  checkIfPatientInteractionPresent(attributes: VisitAttributeModel[]) {
    attributes.forEach((attr: VisitAttributeModel) => {
      if (attr.attributeType.display === visitTypes.PATIENT_INTERACTION) {
        this.spokenWithPatient = attr.value;
      }
    });
  }

  /**
  * Get diagnosis for the visit
  * @returns {void}
  */
  checkIfDiagnosisPresent() {
    this.existingDiagnosis = [];
    const sourceEncounterUuids = getPrescriptionSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptDiagnosis).subscribe((response: ObsApiResponseModel) => {
      response.results.forEach((obs: ObsModel) => {
        if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
          if(this.appConfigService.patient_visit_summary?.dp_dignosis_secondary){
            this.dignosisSecondary = obsParse(obs.value)
          } else {
            if (obs?.uuid)
              this.existingDiagnosis.push(this.extractDiagnosisInfo(obs.value, obs.uuid));
          }
        }
      });
    });
  }

  extractDiagnosisInfo(value, uuid) {
    const parts = value?.split?.('::') || [];
    const diagnosisParts = parts?.[1]?.split?.(':') || [];
    const typeStatusParts = diagnosisParts?.[1]?.split?.(' & ') || [];
    
    return {
      diagnosisName: diagnosisParts?.[0]?.trim?.() || '',
      diagnosisType: typeStatusParts?.[0]?.trim?.() || '',
      diagnosisStatus: typeStatusParts?.[1]?.trim?.() || '',
      uuid
    };
  };

  /**
  * Get notes for the visit
  * @returns {void}
  */
  checkIfNotePresent() {
    this.notes = [];
    const sourceEncounterUuids = getPrescriptionSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptNote).subscribe((response: ObsApiResponseModel) => {
      response.results.forEach((obs: ObsModel) => {
        if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
          this.notes.push(obs);
        }
      });
    });
  }

  /**
  * Get notes for the visit
  * @returns {void}
  */
  checkIfDiscussionSummaryPresent() {
    const sourceEncounterUuids = getPrescriptionSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptDiscussionSummary).subscribe((response: ObsApiResponseModel) => {
      response.results.forEach((obs: ObsModel) => {
        if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
          this.discussionSummary = obs.value
        }
      });
    });
  }

  /**
  * Get medicines for the visit
  * @returns {void}
  */
  checkIfMedicationPresent(): void {
    this.medicines = [];
    this.standardMedicines = [];
    const sourceEncounterUuids = getPrescriptionSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptMed).subscribe((response: ObsApiResponseModel) => {
      response.results.forEach((obs: ObsModel) => {
        if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
          if (obs.value.includes(':')) {
            if(this.appConfigService.patient_visit_summary?.standard_medication){
              this.standardMedicines.push(this.visitService.formatMedicineDisplay(obs.value, obs.uuid));
            } else {
              this.medicines.push({
                drug: obs.value?.split(':')[0],
                strength: obs.value?.split(':')[1],
                days: obs.value?.split(':')[2],
                timing: obs.value?.split(':')[3],
                remark: obs.value?.split(':')[4],
                frequency: obs.value?.split(':')[5] ? obs.value?.split(':')[5] : '',
                uuid: obs.uuid
              });
            }
          }
        }
      });
    });
  }

  // Additional Instructions shares conceptAdvice with Advice

  static readonly ADDITIONAL_INSTRUCTION_PREFIX = '[ADDITIONAL_INSTRUCTION]';

  /**
  * Get advices for the visit
  * @returns {void}
  */
  checkIfAdvicePresent() {
    this.advices = [];
    const sourceEncounterUuids = getPrescriptionSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptAdvice)
      .subscribe((response: ObsApiResponseModel) => {
        response.results.forEach((obs: ObsModel) => {
          if (obs.encounter && obs.encounter.visit.uuid === this.visit.uuid) {
            if (obs.value.includes('</a>')) return;
            if (obs.value.startsWith(ViewVisitPrescriptionComponent.ADDITIONAL_INSTRUCTION_PREFIX)) {
              this.additionalInstructions.push({
                ...obs,
                value: obs.value.slice(ViewVisitPrescriptionComponent.ADDITIONAL_INSTRUCTION_PREFIX.length),
              });
            } else {
              this.advices.push(obs);
            }
          }
        });
      });
  }

  /**
  * Get tests for the visit
  * @returns {void}
  */
  checkIfTestPresent() {
    this.tests = [];
    const sourceEncounterUuids = getPrescriptionSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptTest)
      .subscribe((response: ObsApiResponseModel) => {
        response.results.forEach((obs: ObsModel) => {
          if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
            this.tests.push(obs);
          }
        });
        this.testRows = this.toTestRows(this.tests);
      });
  }

  /** "<Facility>:<Test>" obs → one row per facility, in facility-list order ("Other" for tests without a facility). */
  private toTestRows(tests: TestModel[]): { facility: string; tests: string[] }[] {
    const rows: { facility: string; tests: string[] }[] = [];
    tests.forEach(t => {
      const { facility, name } = splitTestValue(t?.value);
      if (!name) { return; }
      const rowFacility = facility || 'Other';
      let row = rows.find(r => r.facility === rowFacility);
      if (!row) { row = { facility: rowFacility, tests: [] }; rows.push(row); }
      row.tests.push(name);
    });
    const order = (f: string) => { const i = TESTING_FACILITIES.indexOf(f); return i < 0 ? TESTING_FACILITIES.length : i; };
    return rows.sort((a, b) => order(a.facility) - order(b.facility));
  }

  /** PDF body of the Tests section: a Testing Facility | Test table in the "Test" layout, else a list. */
  renderTestSectionPDF(): any {
    if (!this.mobilabTestEnabled) {
      return { colSpan: 2, ul: [...this.getRecords('test')] };
    }
    return {
      colSpan: 2,
      table: {
        widths: ['35%', '65%'],
        headerRows: 1,
        body: [
          [{ text: 'Testing Facility', style: 'tableHeader' }, { text: 'Test', style: 'tableHeader' }],
          ...(this.testRows.length
            ? this.testRows.map(r => [r.facility, r.tests.join(', ')])
            : [[{ text: 'No tests added', colSpan: 2 }, '']])
        ]
      },
      layout: 'lightHorizontalLines'
    };
  }

  /**
  * Get referrals for the visit
  * @returns {void}
  */
  checkIfReferralPresent() {
    this.referrals = [];
    const sourceEncounterUuids = getPrescriptionSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptReferral)
      .subscribe((response: ObsApiResponseModel) => {
        response.results.forEach((obs: ObsModel) => {
          if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
            if(this.appConfigService.patient_visit_summary?.dp_referral_secondary)
              this.referralSecondary = obs.value
            else if(obs.value.includes(":")) {
              const obs_values = obs.value.split(':');
              this.referrals.push({ uuid: obs.uuid, speciality: obs_values[0].trim(), facility: obs_values[1].trim(), priority: obs_values[2].trim(), reason: obs_values[3].trim()? obs_values[3].trim():'-' });
            }
          }
        });
      });
  }

  /**
  * Get followup for the visit
  * @returns {void}
  */
  checkIfFollowUpPresent() {
    const sourceEncounterUuids = getPrescriptionSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptFollow).subscribe((response: ObsApiResponseModel) => {
      response.results.forEach((obs: ObsModel) => {
        if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
          let followUpDate: string, followUpTime: any, followUpReason: any, wantFollowUp: string = 'No', followUpType: string;
          if (obs.value.includes('Time:') || obs.value.includes('Remark:')) {
            const result = obs.value.split(',').filter(Boolean);
            const time = result.find((v: string) => v.includes('Time:'))?.split('Time:')?.[1]?.trim();
            const remark = result.find((v: string) => v.includes('Remark:'))?.split('Remark:')?.[1]?.trim();
            followUpDate = moment(result[0]).format('YYYY-MM-DD');
            followUpTime = time ? time : null;
            followUpReason = remark ? remark : null;
            wantFollowUp = 'Yes';
          }
          // Type: fragment can also be present on a 'No' follow-up obs, so parse it independent of wantFollowUp
          const type = obs.value.includes('Type:') ? obs.value.split('Type:')?.[1]?.trim() : null;
          followUpType = type && type !== 'null' ? type : (environment.isTurnServer ? 'Telemedicine' : null);
          this.followUp = {
            present: true,
            wantFollowUp,
            followUpDate,
            followUpTime,
            followUpReason,
            followUpType
          };
        }
      });
    });
  }

  /**
  * Get patient identifier for a given identifier type
  * @param {string} identifierType - Identifier type
  * @returns {string} - Patient identifier for a given identifier type
  */
  getPatientIdentifier(identifierType: string): string {
    let identifier: string = '';
    if (this.patient) {
      this.patient.identifiers.forEach((idf: PatientIdentifierModel) => {
        if (idf.identifierType?.display == identifierType) {
          identifier = idf.identifier;
        }
      });
    }
    return identifier;
  }

  /**
  * Check visit status
  * @param {EncounterModel[]} encounters - Array of encounters
  * @return {void}
  */
  checkVisitStatus(encounters: EncounterModel[]) {
    // Turn: an exit survey is only the patient's feedback, not the visit ending.
    if (!environment.isTurnServer && this.checkIfEncounterExists(encounters, visitTypes.PATIENT_EXIT_SURVEY)) {
      this.visitStatus = visitTypes.ENDED_VISIT;
    } else if (this.checkIfEncounterExists(encounters, visitTypes.VISIT_COMPLETE)) {
      this.visitStatus = visitTypes.COMPLETED_VISIT;
    } else if (this.checkIfEncounterExists(encounters, visitTypes.VISIT_NOTE)) {
      this.visitStatus = visitTypes.IN_PROGRESS_VISIT;
    } else if (this.checkIfEncounterExists(encounters, visitTypes.FLAGGED)) {
      this.visitStatus = visitTypes.PRIORITY_VISIT;
    } else if (this.checkIfEncounterExists(encounters, visitTypes.ADULTINITIAL) || this.checkIfEncounterExists(encounters, visitTypes.VITALS)) {
      this.visitStatus = visitTypes.AWAITING_VISIT;
    }
  }

  /**
  * Get encounter for a given encounter type
  * @param {EncounterModel[]} encounters - Array of encounters
  * @param {string} encounterType - Encounter type
  * @return {EncounterModel} - Encounter for a given encounter type
  */
  checkIfEncounterExists(encounters: EncounterModel[], encounterType: string) {
    return encounters.find(({ display = '' }) => display.includes(encounterType));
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
  getPersonAttributeValue(attrType: string) {
    let val = this.translateService.instant('NA');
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
  * Replcae the string charaters with *
  * @param {string} str - Original string
  * @return {string} - Modified string
  */
  replaceWithStar(str: string) {
    const n = str.length;
    return str.replace(str.substring(0, n - 4), '******');
  }

  /**
  * Get visit provider details
  * @param {EncounterModel[]} encounters - Array of visit encounters
  * @return {void}
  */
  getVisitProvider(encounters: EncounterModel[]) {
    encounters.forEach((encounter: EncounterModel) => {
      if (encounter.display.match(visitTypes.ADULTINITIAL) !== null) {
        this.providerName = encounter.encounterProviders[0].display;
        encounter.encounterProviders[0].provider.attributes.forEach(
          (attribute) => {
            if (attribute.display.match(doctorDetails.PHONE_NUMBER) != null) {
              this.hwPhoneNo = attribute.value;
            }
          }
        );
      }
    });
  }

  /**
  * Close modal
  * @param {boolean} val - Dialog result
  * @return {void}
  */
  close(val: boolean) {
    this.dialogRef.close(val);
  }

  /**
  * Getter for is prescription modal
  * @return {boolean} - True if prescription modal else false
  */
  get isPrescriptionModal() {
    return location.hash.includes('#/i/');
  }

  /**
  * Getter for doctor provider attributes
  * @return {ProviderAttributeModel[]} - Doctor provider attributes
  */
  get attributes() {
    return Array.isArray(this.consultedDoctor?.attributes) ? this.consultedDoctor.attributes : [];
  }

  /**
  * Getter for signature type
  * @return {any} - Signature type
  */
  get signatureType(): any {
    return this.attributes.find((a: { attributeType: { display: string; }; }) => a?.attributeType?.display === doctorDetails.SIGNATURE_TYPE);
  }

  /**
  * Getter for signature
  * @return {any} - Signature
  */
  get signature(): any {
    return this.attributes.find((a: { attributeType: { display: string; }; }) => a?.attributeType?.display === doctorDetails.SIGNATURE);
  }

  /**
  * Detect MIME type from the base 64 url
  * @param {string} b64 - Base64 url
  * @return {string} - MIME type
  */
  detectMimeType(b64: string): string {
    return this.profileService.detectMimeType(b64);
  }

  /**
  * Set signature
  * @param {string} signature - Signature
  * @param {string} signatureType - Signature type
  * @return {void}
  */
  setSignature(signature: RequestInfo, signatureType: any): void {
    switch (signatureType) {
      case 'Draw':
      case 'Generate':
      case 'Upload':
        this.signaturePicUrl = signature as string;
        fetch(signature)
          .then(res => res.blob())
          .then(blob => {
            this.signatureFile = new File([blob], 'intelehealth', { type: this.detectMimeType(this.signaturePicUrl.split(',')[0]) });
          });
        break;
      default:
        break;
    }
  }

  /**
    * Download prescription
    * @return {Promise<void>}
    */
  async downloadPrescription(): Promise<void> {
    // Same green icon as the on-screen Diagnostics section
    const diagnosticsIcon: string | null = await fetch('assets/svgs/diagnosis-green.svg').then(r => r.ok ? r.text() : null).catch(() => null);
    const userImg: any = await this.toObjectUrl(`${this.baseUrl}/personimage/${this.patient?.person.uuid}`);
    const logo: any = await this.toObjectUrl(`${this.configPublicURL}${this.logoImageURL}`);
    const checkUpReasonConfig = this.pvsConfigs.find((v) => v.key === this.pvsConstant['check_up_reason'].key);
    const isValidSign = this.signature.value && await isValidBase64Image(this.signature.value);
    const vitalsConfig = this.pvsConfigs.find((v) => v.key === this.pvsConstant['vitals'].key); 
    const diagnosticsConfig = this.pvsConfigs.find((v) => v.key === this.pvsConstant['diagnostics'].key);
    
    let signatureValue = this.signature.value;
    if (signatureValue.includes("amazonaws.com")) {
        signatureValue = await this.toObjectUrl(`${this.signature.value}`);
    }

    // ArogyaPath 2.0 branding is Turn-only; other servers keep the Intelehealth name.
    const brandLabel = environment.isTurnServer ? 'ArogyaPath 2.0' : 'Intelehealth';

    const pdfObj = {
      pageSize: 'A4',
      pageOrientation: 'portrait',
      pageMargins: [ 20, 50, 20, 40 ],
      watermark: { text: brandLabel.toUpperCase(), color: 'var(--color-gray)', opacity: 0.1, bold: true, italics: false, angle: 0, fontSize: 50 },
      header: {
        columns: [
          { text: ''},
          { image: (logo && !logo?.includes('application/json')) ? logo : 'logo', width: 90, height: 30, alignment: 'right', margin: [0, 10, 10, 0] }
        ]
      },
      footer: (currentPage: { toString: () => string; }, pageCount: string) => {
        return {
          columns: [
            [ { text: (pageCount === currentPage ? '*The diagnosis and prescription is through telemedicine consultation conducted as per applicable telemedicine guideline\n\n' : '\n\n'),bold: true,fontSize: 9,margin: [10, 0, 0, 0] },{ text: `Copyright ©2023 ${brandLabel}, a 501 (c)(3) & Section 8 non-profit organisation`, fontSize: 8, margin: [5, 0, 0, 0]} ],
            { text: '\n\n'+currentPage.toString() + ' of ' + pageCount, width:"7%", fontSize: 8, margin: [5, 5, 5, 5], alignment: 'right'}
          ]
        };
      },
      content: [
        {
          style: 'tableExample',
          table: {
            widths: ['25%', '30%', '22%', '23%'],
            body: [
              [
                {
                  colSpan: 4,
                  fillColor: '#E6FFF3',
                  text: `${brandLabel} e-Prescription`,
                  alignment: 'center',
                  style: 'header'
                },
                '',
                '',
                ''
              ],
              [
                {
                  colSpan: 4,
                  table: {
                    widths: ['auto', '*'],
                    body: [
                      [
                        {
                          image: (userImg && !userImg?.includes('application/json')) && this.checkPatientRegField('Profile Photo') ? userImg : 'user',
                          width: 30,
                          height: 30,
                          margin: [0, (userImg && !userImg?.includes('application/json')) ? 15 : 5, 0, 5]
                        },
                        [
                          {
                            text: `${this.patient?.person?.preferredName?.givenName?.toUpperCase()}` + (this.checkPatientRegField('Middle Name') && this.patient?.person?.preferredName?.middleName ? ' ' + this.patient?.person?.preferredName?.middleName?.toUpperCase() : '' ) + ` ${this.patient?.person?.preferredName?.familyName?.toUpperCase()}`,
                            bold: true,
                            margin: [10, 10, 0, 5],
                          }
                        ]
                      ]
                    ]
                  },
                  layout: 'noBorders'
                },
              ],
              [
                this.getPersonalInfo()
              ],
              [
                this.getAddress()
              ],
              [
                this.getOtherInfo()
              ],
              [
                {
                  colSpan: 4,
                  table: {
                    widths: [30, '*'],
                    headerRows: 1,
                    body: [
                      [ {image: 'consultation', width: 25, height: 25, border: [false, false, false, true] }, {text: 'Consultation details', style: 'sectionheader', border: [false, false, false, true] }],
                      [
                        {
                          colSpan: 2,
                          ul: [
                            {text: [{text: 'Patient ID:', bold: true}, ` ${getPatientDisplayId(this.patient).id || 'NA'}`], margin: [0, 5, 0, 5]},
                            {text: [{text: 'Date of Consultation:', bold: true}, ` ${moment(this.completedEncounter?.encounterDatetime).format('DD MMM yyyy')}`],  margin: [0, 5, 0, 5]}
                          ]
                        }
                      ]
                    ]
                  },
                  layout: {
                    defaultBorder: false
                  }
                },
                '',
                '',
                ''
              ],
              [
                {
                  colSpan: 4,
                  sectionName:'cheifComplaint',
                  table: {
                    widths: [30, '*'],
                    headerRows: 1,
                    body: [
                      [ {image: 'cheifComplaint', width: 25, height: 25, border: [false, false, false, true] }, {text: this.getLanguageValue(checkUpReasonConfig), style: 'sectionheader', border: [false, false, false, true] }],
                      [
                        {
                          colSpan: 2,
                          ul: [
                            ...this.getRecords('cheifComplaint')
                          ]
                        }
                      ]
                    ]
                  },
                  layout: {
                    defaultBorder: false
                  }
                },
                '',
                '',
                ''
              ],
              [
                {
                  colSpan: 4,
                  sectionName:'vitals',
                  table: {
                    widths: [30, '*'],
                    headerRows: 1,
                    body: [
                      [ {image: 'vitals', width: 25, height: 25, border: [false, false, false, true] }, {text: this.getLanguageValue(vitalsConfig), style: 'sectionheader', border: [false, false, false, true] }],
                      [
                        {
                          colSpan: 2,
                          ul: [
                            ...this.getRecords('Vitals')
                          ]
                        }
                      ]
                    ]
                  },
                  layout: {
                    defaultBorder: false
                  }
                },
                '',
                '',
                ''
              ],
              [
                {
                  colSpan: 4,
                  sectionName:'diagnostics',
                  table: {
                    widths: [30, '*'],
                    headerRows: 1,
                    body: [
                      [ (diagnosticsIcon ? { svg: diagnosticsIcon, width: 25, height: 25, border: [false, false, false, true] } : { image: 'diagnosis', width: 25, height: 25, border: [false, false, false, true] }), {text: diagnosticsConfig ? this.getLanguageValue(diagnosticsConfig) : 'Diagnostics', style: 'sectionheader', border: [false, false, false, true] }],
                      [
                        {
                          colSpan: 2,
                          ul: [
                            ...this.getRecords('Diagnostics')
                          ]
                        }
                      ]
                    ]
                  },
                  layout: {
                    defaultBorder: false
                  }
                },
                '',
                '',
                ''
              ],
              this.getDiagnosis(),
              ...this.getDiscussionSummary(),
              [
                {
                  colSpan: 4,
                  sectionName: "advice",
                  table: {
                    widths: [30, '*'],
                    headerRows: 1,
                    body: [
                      [ {image: 'advice', width: 25, height: 25, border: [false, false, false, true]  }, {text: 'Advice', style: 'sectionheader', border: [false, false, false, true] }],
                      [
                        {
                          colSpan: 2,
                          ul: [
                            ...this.getRecords('advice')
                          ]
                        }
                      ]
                    ]
                  },
                  layout: {
                    defaultBorder: false
                  }
                },
                '',
                '',
                ''
              ],
              ...this.getDoctorRecommandation(),
              [
                {
                  colSpan: 4,
                  table: {
                    widths: [30, '*'],
                    headerRows: 1,
                    body:  [
                      [ {image: 'referral', width: 25, height: 25, border: [false, false, false, true]  }, {text: 'Referral', style: 'sectionheader', border: [false, false, false, true] }],
                      [
                        {
                          colSpan: 2,
                          table: this.renderReferralSectionPDF(),
                          layout: 'lightHorizontalLines'
                        }
                      ]
                    ]
                  },
                  layout: {
                    defaultBorder: false
                  }
                },
                '',
                '',
                ''
              ],
              [
                {
                  colSpan: 4,
                  sectionName:'visitFollowUp',
                  table: {
                    widths: [30, '*'],
                    headerRows: 1,
                    body: [
                      [ {image: 'followUp', width: 25, height: 25, border: [false, false, false, true]  }, {text: 'Follow-up', style: 'sectionheader', border: [false, false, false, true] }],
                      [
                        {
                          colSpan: 2,
                          table: {
                            widths:['*', '*', '*', '*', '*'],
                            headerRows: 1,
                            body: [
                              [{text: 'Follow-up Requested', style: 'tableHeader'}, (this.isFeatureAvailable('followUpType') ? {text: 'Type', style: 'tableHeader'} : []), {text: 'Date', style: 'tableHeader'}, (this.isFeatureAvailable('followUpTime') ? {text: 'Time', style: 'tableHeader'} : []), {text: 'Reason', style: 'tableHeader'}],
                              ...this.getRecords('followUp')
                            ]
                          },
                          layout: 'lightHorizontalLines'
                        }
                      ]
                    ]
                  },
                  layout: {
                    defaultBorder: false
                  }
                },
                '',
                '',
                ''
              ],
              [
                {
                  colSpan: 4,
                  alignment: 'right',
                  stack: isValidSign
                  ? [
                      { image: `${this.signature.value}`, width: 100, height: 60, margin: [0, 5, 0, 0] },
                      { text: `Dr. ${this.consultedDoctor?.name}`, margin: [0, -10, 0, 0] },
                      { text: `${this.consultedDoctor?.typeOfProfession}` },
                      { text: `Registration No. ${this.consultedDoctor?.registrationNumber}` }
                    ]
                  : [
                      { text: `Dr. ${this.consultedDoctor?.name}`, margin: [0, 20, 0, 0] },
                      { text: `${this.consultedDoctor?.typeOfProfession}` },
                      { text: `Registration No. ${this.consultedDoctor?.registrationNumber}` }
                    ]
                },
                '',
                '',
                ''
              ]
            ]
          },
          layout: 'noBorders'
        }
      ],
      images: {...precription, ...logo},
      styles: {
        header: {
          fontSize: 14,
          bold: true,
          margin: [0, 10, 0, 10]
        },
        subheader: {
          fontSize: 12,
          bold: true,
          margin: [0, 2, 0, 2],
        },
        subsubheader: {
          fontSize: 10,
          bold: true,
          margin: [0, 2, 0, 2]
        },
        pval: {
          fontSize: 10,
          margin: [0, 2, 0, 2]
        },
        tableExample: {
          margin: [0, 5, 0, 5],
          fontSize: 12
        },
        tableHeader: {
          bold: true,
          fontSize: 12,
          color: 'black'
        },
        sectionheader: {
          fontSize: 12,
          bold: true,
          margin: [0, 5, 0, 10]
        }
      },
      defaultStyle: {
        font: 'DmSans'
      }
    };
    pdfObj.content[0].table.body = pdfObj.content[0].table.body.filter((section:any)=>{
      if(section[0].sectionName === 'vitals' && (!this.hasVitalsEnabled || !vitalsConfig?.is_enabled )) return false;
      if(section[0].sectionName === 'diagnostics' && (!this.hasDiagnosticsEnabled || !diagnosticsConfig?.is_enabled)) return false;
      if(section[0].sectionName === 'cheifComplaint' && !checkUpReasonConfig?.is_enabled) return false;
      if(section[0].sectionName === 'followUpInstructions' && !this.isFeatureAvailable('follow-up-instruction')) return false;
      if(section[0].sectionName === 'visitFollowUp' && !this.isFeatureAvailable('visitFollowUp')) return false;
      if(section[0].sectionName === 'advice' && !this.isFeatureAvailable('advice')) return false;
      return true;
    });
    pdfMake.createPdf(pdfObj).download(`e-prescription_${this.openMrsId || Date.now()}`);
  }

  /**
  * Get rows for make pdf doc defination for a given type
  * @param {string} type - row type
  * @return {any} - Rows
  */
  getRecords(type: string) {
    const records = [];
    switch (type) {
      case 'diagnosis':
        if(this.isFeatureAvailable('dp_diagnosis_secondary')){
          const diagnosisRow = [
            this.dignosisSecondary['diagnosis'] || "",
            this.dignosisSecondary['type'] || "",
            this.dignosisSecondary['tnm'] || "",
            this.dignosisSecondary['otherStaging'] || ""
          ];
          records.push(diagnosisRow);
        } else if (this.existingDiagnosis.length) {
          this.existingDiagnosis.forEach((d) => {
            const row = [d.diagnosisName ?? '', d.diagnosisType ?? '', d.diagnosisStatus ?? ''];
            records.push(row);
          });
        } else {
          records.push([{ text: 'No diagnosis added', colSpan: 3, alignment: 'center' }]);
        }
        break;
      case 'medication':
        if(this.appConfigService.patient_visit_summary?.standard_medication){
          if (this.standardMedicines.length) {
            this.standardMedicines.forEach(m => {
              records.push([m.drug, m.dose, m.frequency, m.durationNo, m.durationUnit, m.instructRemark]);
            });
          } else {
            records.push([{ text: 'No medicines added', colSpan: 6, alignment: 'center' }]);
          }
        } else {
          if (this.medicines.length) {
            this.medicines.forEach(m => {
              records.push([m.drug, m.strength, m.days, m.timing, m.frequency, m.remark]);
            });
          } else {
            records.push([{ text: 'No medicines added', colSpan: 6, alignment: 'center' }]);
          }
        }        
        break;
      case 'additionalInstruction':
        if (this.additionalInstructions.length) {
          this.additionalInstructions.forEach(ai => {
            records.push({ text: ai.value, margin: [0, 5, 0, 5] });
          });
        } else if(!this.appConfigService?.patient_visit_summary?.dp_medication_secondary) {
          records.push([{ text: 'No additional instructions added'}]);
        }
        break;
      case 'advice':
        if (this.advices.length) {
          this.advices.forEach(a => {
            records.push({ text: a.value, margin: [0, 5, 0, 5] });
          });
        } else {
          records.push([{ text: 'No advices added'}]);
        }
        break;
      case 'test':
        if (this.tests.length) {
          this.tests.forEach(t => {
            records.push({ text: t.value, margin: [0, 5, 0, 5] });
          });
        } else {
          records.push([{ text: 'No tests added'}]);
        }
        break;
      case 'referral':
        const referralFacility = this.isFeatureAvailable('referralFacility', true)
        const priorityOfReferral = this.isFeatureAvailable('priorityOfReferral', true)
        let length = 2;
        if(this.appConfigService.patient_visit_summary?.dp_referral_secondary && this.referralSecondary){
          records.push([{ text: this.referralSecondary, colSpan: length}]);
        } else if (this.referrals.length) {
          this.referrals.forEach(r => {
            const referral = [r.speciality];
            if(referralFacility) referral.push(r.facility)
            if(priorityOfReferral) referral.push(r.priority)
            referral.push(r.reason? r.reason : '-')
            records.push(referral);
            length = referral.length
          });
        } else {
          if(referralFacility) length += 1;
          if(priorityOfReferral) length += 1;
          records.push([{ text: 'No referrals added', colSpan: length, alignment: 'center' }]);
        }
        break;
      case 'followUp':
          if (this.followUp) {
            records.push([this.followUp.wantFollowUp, (this.isFeatureAvailable('followUpType') ? [this.followUp.followUpType ?? '-'] : []), this.followUp.followUpDate ? moment(this.followUp.followUpDate).format('DD MMM YYYY') : '-', 
             (this.isFeatureAvailable('followUpTime') ? this.followUp.followUpTime ?? '-' : ''), this.followUp.followUpReason ?? '-']);
          } else {
            records.push([{ text: 'No follow-up added', colSpan: (this.isFeatureAvailable('followUpType') ? 5 : this.isFeatureAvailable('followUpTime') ? 4 : 3), alignment: 'center' }]);
          }
          break;
      case 'cheifComplaint':
        // Show every complaint's name plus its detail rows (onset, duration, etc.),
        // not just the bare complaint name -- dp_dignosis_secondary only changes
        // where the detail value's HTML comes from, not whether details show at all.
        if (this.checkUpReasonData.length > 0) {
          this.checkUpReasonData.forEach((complaint: any) => {
            records.push({ text: [{ text: complaint.title, bold: true }], margin: [0, 5, 0, 2] });
            (complaint.data || []).forEach((cc: any) => {
              const value = cc.value?.changingThisBreaksApplicationSecurity ?? cc.value ?? '';
              records.push({ text: [{ text: `${cc.key}: `, bold: true }, value], margin: [10, 0, 0, 2] });
            });
          });
        } else if (this.cheifComplaints.length) {
          this.cheifComplaints.forEach(cc => {
            records.push({text: [{text: cc, bold: true}, ``], margin: [0, 5, 0, 5]});
          });
        }
        break;
      case visitTypes.VITALS:
        this.shownVitals.forEach((v: VitalModel) => {
          records.push({ text: [{ text: `${v.lang !== null ? this.getLanguageValue(v) : v.name } : `, bold: true }, `${this.getObsValue(v.uuid, v.key) ? this.getObsValue(v.uuid, v.key) : `No information`}`], margin: [0, 5, 0, 5] });        });
        if (this.bpReadings.length) {
          // One unbreakable block, so the "Blood Pressure" heading never sits alone at a page end
          records.push({
            listType: 'none',
            unbreakable: true,
            stack: [
              { text: 'Blood Pressure', bold: true, margin: [0, 8, 0, 3] },
              {
                ul: this.bpReadings.map(r => ({ text: [{ text: `${r.label} : `, bold: true, background: NCD_HIGHLIGHT }, { text: r.value, bold: true, background: NCD_HIGHLIGHT }], margin: [0, 5, 0, 5] })),
                margin: [-12, 0, 0, 0] // line the bullets up with the vitals list
              }
            ]
          });
        }
        break;
      case 'Diagnostics':
        this.diagnosticTests.forEach((d: VitalModel) => {
          const value = this.getObsValue(d.uuid, d.key, this.diagnosticTests);
          const highlight = this.isNcdHighlight(d) ? { background: NCD_HIGHLIGHT } : {};
          records.push({ text: [{ text: `${d.lang !== null ? this.getLanguageValue(d) : d.name} : `, bold: true, ...highlight }, { text: `${value ? value : 'No information'}`, bold: this.isNcdBold(d), ...highlight }], margin: [0, 5, 0, 5] });
        });
        break;
      case 'followUpInstructions':
        if (this.followUpInstructions) {
          this.followUpInstructions.forEach(t => {
            records.push({ text: t.value, margin: [0, 5, 0, 5] });
          });
        } else {
          records.push([{ text: 'No Follow Up Instructions added'}]);
        }
        break;
    }
    return records;
  }

  /**
  * Get image from url as a base64
  * @param {string} url - Image url
  * @return {Promise} - Promise containing base64 image
  */
  toObjectUrl(url: string) {
    return fetch(url)
        .then((response) => {
          return response.blob();
        })
        .then(blob => {
          return new Promise((resolve, _) => {
              if (!blob) { resolve(''); }
              const reader = new FileReader();
              reader.onloadend = () => resolve(reader.result);
              reader.readAsDataURL(blob);
          });
        });
  }

  ngOnDestroy() {
    this.eventsSubscription?.unsubscribe();
  }

  /**
  * Get vital value for a given vital uuid
  * @param {string} uuid - Vital uuid
  * @return {any} - Obs value
  */
  getObsValue(uuid: string, key?: string, config: VitalModel[] = this.vitals): any {
    const v = this.vitalObs.find(e => e.concept.uuid === uuid);
    const value = v?.value ? ( typeof v.value == 'object') ? v.value?.display : v.value : null;
    if(!value && key === 'bmi') {
     return calculateBMI(config, this.vitalObs);
    }
    return value
  }

  checkPatientRegField(fieldName: string): boolean{
    return this.patientRegFields.indexOf(fieldName) !== -1;
  }

  getPersonalInfo() {
    const data = {
      colSpan: 4,
      layout: 'noBorders',
      table: {
        widths: ['*','*','*','*'],
        body: [
          [
            {
              colSpan: 4,
              text: `Personal Information`,
              style: 'subheader'
            },
            '',
            '',
            ''
          ]
        ]
      }
    };

    let other = [];
    this.appConfigService.patient_registration['personal'].forEach((e: PatientRegistrationFieldsModel) => {
      let value: any;
      switch (e.name) {
        case 'Gender':
          value = this.patient?.person.gender == 'M' ? 'Male' : 'Female';
          break;
        case 'Age':
          value = this.patient?.person.age + ' years';
          break;
        case 'Date of Birth':
          value = new Date(this.patient?.person.birthdate).toDateString();
          break;
        case 'Request ID':
          value = this.getPersonAttributeValue('Request ID');
          break;
        case 'Phone Number':
          value = this.getPersonAttributeValue('Telephone Number');
          break;
        case 'Guardian Type':
          value = this.getPersonAttributeValue('Guardian Type');
          break;
        case 'Guardian Name':
          value = this.getPersonAttributeValue('Guardian Name');
          break;
        case 'Emergency Contact Name':
          value = this.getPersonAttributeValue('Emergency Contact Name');
          break;
        case 'Emergency Contact Number':
          value = this.getPersonAttributeValue('Emergency Contact Number');
          break;
        case 'Contact Type':
          value = this.getPersonAttributeValue('Contact Type');
          break;
        case 'Email':
          value = this.getPersonAttributeValue('Email');
          break;
        default:
          break;
      }
      if (value !== 'NA' && value) {
        other.push({
          stack: [
            { text: e.name, style: 'subsubheader' },
            { text: value, style: 'pval' }
          ]
        });
      }
    });
    const chunkSize = 4;
    for (let i = 0; i < other.length; i += chunkSize) {
      const chunk = other.slice(i, i + chunkSize);
      if (chunk.length == chunkSize) {
        data.table.body.push([...chunk]);
      } else {
        for (let x = chunk.length; x < chunkSize; x++) {
          chunk[x] = '';
        }
        data.table.body.push([...chunk]);
      }
    }

    return data;
  }

  getAddress() {
    const data = {
      colSpan: 4,
      layout: 'noBorders',
      table: {
        widths: ['*','*','*','*'],
        body: []
      }
    };
    if (this.hasPatientAddressEnabled) {
      data.table.body.push([
        {
          colSpan: 4,
          text: `Address`,
          style: 'subheader'
        },
        '',
        '',
        ''
      ]);
      let other = [];
      this.appConfigService.patient_registration['address'].forEach((e: PatientRegistrationFieldsModel) => {
        let value: any;
        switch (e.name) {
          case 'Household Number':
            value = this.patient?.person?.preferredAddress?.address6;
            break;
          case 'Corresponding Address 1':
            value = this.patient?.person?.preferredAddress?.address1;
            break;
          case 'Corresponding Address 2':
            value = this.patient?.person?.preferredAddress?.address2;
            break;
          case 'Block':
            value = this.patient?.person?.preferredAddress?.address3;
            break;
          case 'Village/Town/City':
            value = this.patient?.person.preferredAddress.cityVillage;
            break;
          case 'District':
            value = this.patient?.person.preferredAddress.countyDistrict;
            break;
          case 'State':
            value = this.patient?.person.preferredAddress.stateProvince;
            break;
          case 'Country':
            value = this.patient?.person.preferredAddress.country;
            break;
          case 'Postal Code':
            value = this.patient?.person.preferredAddress.postalCode;
            break;
          default:
            break;
        }
        if (value) {
          other.push({ 
            stack: [
              { text: e.name, style: 'subsubheader' },
              { text: value, style: 'pval' }
            ] 
          });
        }
      });
      const chunkSize = 4;
      for (let i = 0; i < other.length; i += chunkSize) {
          const chunk = other.slice(i, i + chunkSize);
          if (chunk.length == chunkSize) {
            data.table.body.push([...chunk]);
          } else {
            for (let x = chunk.length; x < chunkSize; x++) {
              chunk[x] = '';
            }
            data.table.body.push([...chunk]);
          }
      }
    } else {
      data.table.body.push(['','','','']);
    }
    return data;
  }

  getOtherInfo() {
    const data = {
      colSpan: 4,
      layout: 'noBorders',
      table: {
        widths: ['*','*','*','*'],
        body: []
      }
    };
    if (this.hasPatientOtherEnabled) {
      data.table.body.push([
        {
          colSpan: 4,
          text: `Other Information`,
          style: 'subheader'
        },
        '',
        '',
        ''
      ]);
      let other = [];
      this.appConfigService.patient_registration['other'].forEach((e: PatientRegistrationFieldsModel) => {
        let value: any;
        switch (e.name) {
          case 'Occupation':
            value = this.getPersonAttributeValue('occupation');
            break;
          case 'Education':
            value = this.getPersonAttributeValue('Education Level');
            break;
          case 'National ID':
            value = this.getPersonAttributeValue('NationalID');
            break;
          case 'Economic Category':
            value = this.getPersonAttributeValue('Economic Status');
            break;
          case 'Social Category':
            value = this.getPersonAttributeValue('Caste');
            break;
          // case 'TMH Case Number':
          //   value = this.getPersonAttributeValue('TMH Case Number');
          //   break;
          case 'Discipline':
            value = this.getPersonAttributeValue('Discipline');
            break;
          case 'Department':
            value = this.getPersonAttributeValue('Department');
            break;
          case 'Relative Phone Number':
            value = this.getPersonAttributeValue('Relative Phone Number');
            break;
          default:
            break;
        }
        if (value != 'NA' && value) {
          other.push({ 
            stack: [
              { text: e.name, style: 'subsubheader' },
              { text: value, style: 'pval' }
            ] 
          });
        }
      });
      const chunkSize = 4;
      for (let i = 0; i < other.length; i += chunkSize) {
          const chunk = other.slice(i, i + chunkSize);
          if (chunk.length == chunkSize) {
            data.table.body.push([...chunk]);
          } else {
            for (let x = chunk.length; x < chunkSize; x++) {
              chunk[x] = '';
            }
            data.table.body.push([...chunk]);
          }
      }
    } else {
      data.table.body.push(['','','','']);
    }
    return data;
  }

  checkIsVisibleSection(pvsConfig: { key: string; is_enabled: boolean; }) {
    if (pvsConfig.key === this.pvsConstant['diagnostics'].key) {
      return { is_enabled: !!pvsConfig.is_enabled && this.hasDiagnosticsEnabled, expanded: true };
    }
    return checkIsEnabled(pvsConfig.key, 
      pvsConfig.is_enabled, {
      visitNotePresent: this.visitNotePresent,
      hasVitalsEnabled: this.hasVitalsEnabled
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

  isFeatureAvailable(featureName: string, notInclude = false): boolean {
    if ((featureName === 'followUpType' || featureName === 'followUpTime') && this.isNamcoDoctorLoggedIn) return !notInclude;
    return isFeaturePresent(featureName, notInclude);
  }

  renderReferralSectionPDF() {
    const referralFacility = this.isFeatureAvailable('referralFacility', true)
    const priorityOfReferral = this.isFeatureAvailable('priorityOfReferral', true)

    if (this.appConfigService.patient_visit_summary?.dp_referral_secondary) {
      return {
        widths: ['50%','50%'],
        headerRows: 1,
        body: [
          ...this.getRecords('referral')
        ]
      }
    }

    if (!referralFacility && !priorityOfReferral) {
      return {
        widths: ['35%', '65%'],
        headerRows: 1,
        body: [
          [{ text: 'Referral to', style: 'tableHeader' }, { text: 'Referral for (Reason)', style: 'tableHeader' }],
          ...this.getRecords('referral')
        ]
      }
    }

    if (!priorityOfReferral) {
      return {
        widths: ['35%', '35%', '30%'],
        headerRows: 1,
        body: [
          [{ text: 'Referral to', style: 'tableHeader' }, { text: 'Referral facility', style: 'tableHeader' }, { text: 'Referral for (Reason)', style: 'tableHeader' }],
          ...this.getRecords('referral')
        ]
      }
    }

    if (!referralFacility) {
      return {
        widths: ['35%', '35%', '30%'],
        headerRows: 1,
        body: [
          [{ text: 'Referral to', style: 'tableHeader' }, { text: 'Priority', style: 'tableHeader' }, { text: 'Referral for (Reason)', style: 'tableHeader' }],
          ...this.getRecords('referral')
        ]
      }
    }

    return {
      widths: ['30%', '30%', '10%', '30%'],
      headerRows: 1,
      body: [
        [{ text: 'Referral to', style: 'tableHeader' }, { text: 'Referral facility', style: 'tableHeader' }, { text: 'Priority', style: 'tableHeader' }, { text: 'Referral for (Reason)', style: 'tableHeader' }],
        ...this.getRecords('referral')
      ]
    }
  }

  /**
   * Get followUpInstructions for the visit
   * @returns {void}
   */
  checkIfFollowUpInstructionsPresent(): void {
    this.followUpInstructions = [];
    const sourceEncounterUuids = getPrescriptionSourceEncounterUuids(this.visit);
    this.diagnosisService.getObs(this.visit.patient.uuid, conceptIds.conceptFollowUpInstruction).subscribe((response: ObsApiResponseModel) => {
      response.results.forEach((obs: ObsModel) => {
        if (sourceEncounterUuids.includes(obs.encounter?.uuid)) {
          this.followUpInstructions.push(obs);
        }
      });
    });
  }

  getDoctorRecommandation(){
    let subFields = [[
      {
        colSpan: 4,
        table: {
          widths: [30, '*'],
          headerRows: 1,
          body: [
            [ {image: 'medication', width: 25, height: 25, border: [false, false, false, true]  }, {text: 'Medications', style: 'sectionheader', border: [false, false, false, true] }],
            ...this.getPrimaryMedicationData(),
            [
              {
                colSpan: 2,
                ul: [
                  ...this.getRecords('additionalInstruction')
                ]
              }
            ]
          ]
        },
        layout: {
          defaultBorder: false
        }
      },
      '',
      '',
      ''
    ],
    [
      {
        colSpan: 4,
        table: {
          widths: [30, '*'],
          headerRows: 1,
          body: [
            [ {image: 'test', width: 25, height: 25, border: [false, false, false, true]  }, {text: this.mobilabTestEnabled ? 'Test' : 'Investigations', style: 'sectionheader', border: [false, false, false, true] }],
            [
              this.renderTestSectionPDF()
            ]
          ]
        },
        layout: {
          defaultBorder: false
        }
      },
      '',
      '',
      ''
    ],
    [
      {
        colSpan: 4,
        sectionName:'followUpInstructions',
        table: {
          widths: [30, '*'],
          headerRows: 1,
          body: [
            [ {image: 'followUp', width: 25, height: 25, border: [false, false, false, true]  }, {text: 'Follow up', style: 'sectionheader', border: [false, false, false, true] }],
            [
              {
                colSpan: 2,
                ul: [
                  ...this.getRecords('followUpInstructions')
                ]
              }
            ]
          ]
        },
        layout: {
          defaultBorder: false
        }
      },
      '',
      '',
      ''
    ]
    ];

    if(this.isFeatureAvailable('doctor-recommendation')){
      return [
        [
          {
            colSpan: 4,
            table: {
              widths: [30, '*','auto','auto'],
              headerRows: 1,
              body: [
                [ {image: 'advice', width: 25, height: 25, border: [false, false, false, true]  }, {colSpan: 3, text: 'Recommendation', style: 'sectionheader', border: [false, false, false, true] },'',''],
                ...subFields
              ]
            },
            layout: {
              defaultBorder: false
            }
          },
          '',
          '',
          ''
        ]
      ]
    } else {
      return subFields;
    }
  }

  getDiagnosis(){
    return [
      {
        colSpan: 4,
        table: {
          widths: [30, '*'],
          headerRows: 1,
          body: [
            [ {image: 'diagnosis', width: 25, height: 25, border: [false, false, false, true]  }, {text: 'Diagnosis Details', style: 'sectionheader', border: [false, false, false, true] }],
            [
              {
                colSpan: 2,
                table: {
                  widths: this.appConfigService.patient_visit_summary?.dp_dignosis_secondary ? ['40%', '*', '*', '*'] : ['*', '*', '*'],
                  headerRows: 1,
                  body: [
                    this.appConfigService.patient_visit_summary?.dp_dignosis_secondary ? [{text: 'Diagnosis', style: 'tableHeader'}, {text: 'Type', style: 'tableHeader'}, {text: 'TNM', style: 'tableHeader'},{text: 'Other Staging', style: 'tableHeader'}] : [{text: 'Diagnosis', style: 'tableHeader'}, {text: 'Type', style: 'tableHeader'}, {text: 'Status', style: 'tableHeader'}],
                    ...this.getRecords('diagnosis')
                  ]
                },
                layout: 'lightHorizontalLines'
              }
            ]
          ]
        },
        layout: {
          defaultBorder: false
        }
      },
      '',
      '',
      ''
    ]
  }

  getPrimaryMedicationData(){
    if(this.appConfigService.patient_visit_summary?.dp_medication_secondary) 
      return [];
    return [[
      {
        colSpan: 2,
        table: {
          widths: ['*', 'auto', 'auto', 'auto', 'auto', 'auto'],
          headerRows: 1,
          body: [
            [{text: 'Drug name', style: 'tableHeader'}, {text: 'Dose', style: 'tableHeader'}, {text: 'Frequency', style: 'tableHeader'}, {text: 'Duration (number)', style: 'tableHeader'}, {text: 'Duration (units)', style: 'tableHeader'}, {text: 'Instruction(Remarks)', style: 'tableHeader'}],
            ...this.getRecords('medication')
          ]
        },
        layout: 'lightHorizontalLines'
      }
    ],
    [{ text: 'Additional Instructions:', style: 'sectionheader', colSpan: 2 }, '']]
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
      if (diagnosticsUnit[unit]?.name?.toLowerCase() === popValue?.toLowerCase()){
        if (value.includes(diagnosticsUnit[unit]?.unit?.toLowerCase()) && (diagnosticsUnit[unit]?.unit?.length === unitType?.length)){
          if (Number(unitCount) >= diagnosticsUnit[unit].min && Number(unitCount) <= diagnosticsUnit[unit].max){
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
      if (diagnosticsName[name]?.testName?.toLowerCase() === value?.toLowerCase()){
        return true;
      }
    }
    return false;
  }

  getDiscussionSummary(){
    if(!this.appConfigService.patient_visit_summary?.dp_discussion_summary) return [];
    return [
      [
        {
          colSpan: 4,
          sectionName: "discussionSummary",
          table: {
            widths: [30, '*'],
            headerRows: 1,
            body: [
              [ {image: 'followUp', width: 25, height: 25, border: [false, false, false, true]  }, {text: 'Discussion Summary', style: 'sectionheader', border: [false, false, false, true] }],
              [
                {
                  colSpan: 2,
                  ul: [
                    { text: this.discussionSummary, margin: [0, 5, 0, 5] }
                  ]
                }
              ]
            ]
          },
          layout: {
            defaultBorder: false
          }
        },
        '',
        '',
        ''
      ]
    ]
  }

  get openMrsId() {
    return this.getPatientIdentifier('OpenMRS ID');
  }
}
