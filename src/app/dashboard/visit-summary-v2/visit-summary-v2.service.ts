import { Injectable } from '@angular/core';
import { EMPTY, forkJoin, Observable, of, Subject } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { tap } from 'rxjs/operators';
import { environment } from 'src/environments/environment';
import { visitTypes, conceptIds, doctorDetails, visitAttributeTypes } from 'src/config/constant';
import { stripAiNotePrefix } from 'src/app/utils/voice-transcript';
import { calculateBMI, convertCelsiusToFahrenheit, getAge, getCacheData, getPrescriptionSourceEncounterUuids } from 'src/app/utils/utility-functions';
import { NgxRolesService } from 'ngx-permissions';
import { ToastrService } from 'ngx-toastr';
import { ProviderService } from 'src/app/services/provider.service';
import { AnalyticsService } from 'src/app/services/analytics.service';
import {
  ApiResponseModel, EncounterModel, ObsApiResponseModel, ObsModel,
  PatientModel, VisitModel, VitalModel
} from 'src/app/model/model';
import { VisitService } from 'src/app/services/visit.service';
import { DiagnosisService } from 'src/app/services/diagnosis.service';
import { AppointmentService } from 'src/app/services/appointment.service';
import { EncounterService } from 'src/app/services/encounter.service';
import { LinkService } from 'src/app/services/link.service';
import { MindmapService } from 'src/app/services/mindmap.service';
import { VisitSummaryHelperService } from 'src/app/services/visit-summary-helper.service';
import { AppConfigService } from 'src/app/services/app-config.service';
import { AiddxService, AiTxService } from 'aiddx-library';
import {
  AiDiagnosisGroup, AiDiagnosisGroupMember, AiDiagnosisResult, AiDiagnosisSuggestion, AiDiagnosisToSeparate, AiFollowUp, AiMedicationSuggestion, AiTreatmentResult, AyuSuggestedQuestion,
  ComplaintDetail, DetailRow, DocItem, ImageItem, KaleyraCallContext, Patient, PastVisit, PrescriptionData, SuggestionLikelihood,
  SymptomGroup, TimelineGroup, VitalCell
} from './visit-summary-v2.models';
import {
  ADVICE_SEARCH_MAX_RESULTS, ADVICE_SEARCH_MIN_LENGTH, AI_CONFIDENCE_HIGH, AI_CONFIDENCE_MODERATE,
  DEFAULT_MEDICINE_DURATION_UNIT, DURATION_UNIT_IN_DAYS
} from './doctor-note/doctor-note.constants';
import { isNcdScreeningEncounter, NcdScreening, ncdPhotoObsUuids, parseNcdScreening } from '../ncd-screening/ncd-screening.model';
import { parseFollowUpValue } from 'src/app/utils/follow-up-value';

export interface DraftDiagnosis { name: string; type: string; status: string; code: string; uuid: string; }
export interface DiagnosisOption { name: string; code: string; }
export interface DraftMedication { drug: string; dose: string; durationNo: string; durationUnit: string; instructRemark: string; frequency: string; uuid: string; }
export interface DraftAdvice { value: string; uuid: string; }
export interface DraftTest { value: string; uuid: string; comment?: string; }
export interface DraftReferral { speciality: string; facility: string; priority: string; reason: string; uuid: string; }
export interface DraftFollowUp { wantFollowUp: boolean; date: string; time: string; reason: string; type: string; uuid: string; }
export interface DraftTextItem { value: string; uuid: string; }
/**
 * The additional instruction. 
 */
export interface DraftInstruction extends DraftTextItem { stored: 'advice' | 'medication'; prefixed: boolean; }
export interface DraftReferralConsent { decision: string; consent: string; uuid: string; }
export interface DraftNote {
  diagnoses: DraftDiagnosis[];
  medications: DraftMedication[];
  advices: DraftAdvice[];
  tests: DraftTest[];
  referrals: DraftReferral[];
  followUp: DraftFollowUp | null;
  notes: DraftTextItem[];
  familyHistoryNotes: DraftTextItem[];
  pastMedicalHistoryNotes: DraftTextItem[];
  additionalInstruction: DraftInstruction | null;
}

export interface CurrentVisitData {
  visitUuid: string;
  visit: VisitModel;
  visitNoteExists: boolean;
  visitNoteUuid: string;
  /** Encounters this doctor's note obs are read from — own note (+ Referral encounter for a NAMCO doctor). */
  noteEncounterUuids: string[];
  /** Whether the referring (normal) doctor's own Visit Note exists on this visit. */
  primaryVisitNoteExists: boolean;
  primaryVisitNoteUuid: string;
  patientUuid: string;
  specializations: string[];
  patient: Patient;
  patientModel: PatientModel;
  clinicName: string;
  /** Appointment slot time (slotJsDate) of this visit, '' when it has none. */
  appointmentDate?: string;
  visitEnded: boolean;
  visitReferred: boolean;
  visitCompleted: boolean;
  visitNoteProviderUuids: string[];
  visitNoteDoctorName: string;
  consultationDetails: DetailRow[];
  chiefComplaints: string[];
  complaintDetails: ComplaintDetail[];
  associatedSymptoms: SymptomGroup[];
  patientHistory: DetailRow[];
  familyHistory: DetailRow[];
  vitals: VitalCell[];
  diagnostics: VitalCell[];
  generalExams: DetailRow[];
  abdomenFindings: string[];
  eyeImages: ImageItem[];
  additionalNote: string;
  documents: DocItem[];
  ncdScreening: NcdScreening | null;
  bpReadings: VitalCell[];
}

/** Marker the old non-AI Visit Summary puts in front of an additional instruction's value. */
const ADDITIONAL_INSTRUCTION_PREFIX = '[ADDITIONAL_INSTRUCTION]';
export const AYU_NOTE_PREFIX = '[AYU_NOTES]';
const VISIT_NOTE_ENCOUNTER_TYPE = 'd7151f82-c1f3-4152-a605-2f9ea7414a79';
const SPECIALIST_VISIT_NOTE_ENCOUNTER_TYPE = '086f323a-b90b-49aa-a3ca-fb9ed8ab7426';
const REFERRAL_ENCOUNTER_TYPE = '95f4ae7f-6caa-4c66-950f-7f3d6072ce56';
const ROUTING_SPECIALIZATION_ATTRIBUTE_TYPE = '8128ee6a-af76-4c79-8c99-b7de54e13f8d';
@Injectable({ providedIn: 'root' })
export class VisitSummaryV2Service {
  private baseURL = environment.baseURL;

  constructor(
    private visitService: VisitService,
    private diagnosisService: DiagnosisService,
    private appointmentService: AppointmentService,
    private encounterService: EncounterService,
    private linkService: LinkService,
    private helper: VisitSummaryHelperService,
    private appConfigService: AppConfigService,
    private aiddxService: AiddxService,
    private aiTxService: AiTxService,
    private providerService: ProviderService,
    private rolesService: NgxRolesService,
    private toastr: ToastrService,
    private analytics: AnalyticsService,
    private mindmapService: MindmapService
  ) {}

  /** MCC users don't get the Kaleyra call button, as in the old Visit Summary. */
  readonly kaleyraCallStarted$ = new Subject<KaleyraCallContext>();

  isMCCUser(): boolean {
    return !!this.rolesService.getRole('ORGANIZATIONAL:MCC');
  }

  /** Phone number of the health worker who created the visit (provider of the ADULTINITIAL encounter). */
  getHwPhoneNo(visit: VisitModel): string {
    const encounter = (visit?.encounters || []).find(e =>
      e.display?.match(visitTypes.ADULTINITIAL) !== null && e.encounterProviders?.length);
    let phoneNo = '';
    (encounter?.encounterProviders?.[0]?.provider as any)?.attributes?.forEach((attribute: any) => {
      if (attribute.display?.match(doctorDetails.PHONE_NUMBER) != null && attribute.voided === false) {
        phoneNo = attribute.value;
      }
    });
    return phoneNo;
  }

  /**
  * Connect the logged-in doctor to the visit's health worker through Kaleyra click2call — same
  * checks, payload, toasts and analytics as the old Visit Summary's startKaleyraCall().
  */
  startKaleyraCall(visit: VisitModel, hwPhoneNo: string, screen = 'visit_summary_v2'): void {
    this.analytics.logEvent('kaleyra_call_clicked', 'engagement', 'kaleyra_call_button', 1, {
      ...this.contactAnalyticsPayload(visit, screen),
      hasHwPhoneNo: !!hwPhoneNo
    });
    if (!hwPhoneNo) {
      this.toastr.error('Health worker phone number is not available');
      return;
    }
    if (!visit?.uuid) {
      this.toastr.error('Visit ID is not available');
      return;
    }
    const provider = getCacheData(true, doctorDetails.PROVIDER);
    let doctorPhoneNumber = '';
    provider?.attributes?.forEach((attribute: any) => {
      if (attribute.display?.match(doctorDetails.PHONE_NUMBER) != null) {
        doctorPhoneNumber = attribute.value;
      }
    });
    if (!doctorPhoneNumber) {
      this.toastr.error('Doctor phone number is not available. Please update your profile with a valid phone number.');
      return;
    }
    this.toastr.info('Initiating Kaleyra call...');
    // custom = doctoruuid:patientuuid, notes = visituuid:nurseuuid
    const nurseUuid = getCacheData(true, visitTypes.PATIENT_VISIT_PROVIDER)?.provider?.uuid || '';
    const custom = `${provider?.uuid}:${visit.patient?.uuid}`;
    const notes = `${visit.uuid}:${nurseUuid}`;
    const location = visit.location?.display || '';
    this.providerService.kaleyraClick2Call(doctorPhoneNumber, hwPhoneNo, custom, '0', notes).subscribe({
      next: () => {
        this.analytics.logEvent('kaleyra_call_initiated', 'engagement', 'kaleyra_call_button', 1, {
          doctorUserId: this.helper.userId,
          patientOpenMrsId: this.patientIdentifier(visit.patient as any, 'OpenMRS ID'),
          visitId: visit.uuid,
          location
        });
        this.toastr.success('Kaleyra call initiated successfully. You will be connected to the health worker.');
        this.kaleyraCallStarted$.next({
          visitUuid: visit.uuid,
          patientUuid: visit.patient?.uuid || '',
          doctorUuid: provider?.uuid || '',
          chwUuid: nurseUuid
        });
      },
      error: (error) => {
        this.analytics.logEvent('kaleyra_call_failed', 'engagement', 'kaleyra_call_button', 1, {
          doctorUserId: this.helper.userId,
          visitId: visit.uuid,
          location,
          reason: error?.message ?? 'unknown'
        });
        this.toastr.error('Failed to initiate Kaleyra call. Please try again.');
      }
    });
  }

  /**
  * Common Google Analytics params for patient/HW contact actions, same fields as the old
  * Visit Summary's contactAnalyticsPayload() plus the screen the icon was clicked on.
  */
  contactAnalyticsPayload(visit: VisitModel, screen: string) {
    return {
      doctorUserId: this.helper.userId,
      patientOpenMrsId: this.patientIdentifier(visit?.patient as any, 'OpenMRS ID'),
      visitId: visit?.uuid,
      location: visit?.location?.display || '',
      screen
    };
  }

  /**
  * Track the patient phone / WhatsApp icons; the link itself does the dialling or opening.
  */
  logPatientContact(channel: 'phone' | 'whatsapp', visit: VisitModel, screen: string): void {
    const event = channel === 'whatsapp' ? 'whatsapp_link_opened' : 'patient_phone_dialled';
    this.analytics.logEvent(event, 'engagement', 'patient_contact', 1, this.contactAnalyticsPayload(visit, screen));
  }

  loadInteractionNote(patientUuid: string, visitUuid: string): Observable<DraftTextItem> {
    return this.diagnosisService.getObs(patientUuid, conceptIds.conceptNote).pipe(
      catchError(() => of({ results: [] } as ObsApiResponseModel)),
      map((res: ObsApiResponseModel) => {
        const obs = (res.results || [])
          .filter((o: ObsModel) => o.encounter?.visit?.uuid === visitUuid && typeof o.value === 'string' && o.value.startsWith(AYU_NOTE_PREFIX))
          .pop();
        return { value: obs ? obs.value.slice(AYU_NOTE_PREFIX.length) : '', uuid: obs?.uuid || '' };
      })
    );
  }

  saveInteractionNote(patientUuid: string, encounterUuid: string, value: string, existingUuid?: string): Observable<ObsModel> {
    return this.writeObs(conceptIds.conceptNote, patientUuid, encounterUuid, `${AYU_NOTE_PREFIX}${value}`, existingUuid);
  }

  /**
  * Read the 'Patient Interaction' visit attribute for a visit
  */
  getPatientInteraction(visit: VisitModel): { value: string; uuid: string } {
    const attr = (visit?.attributes || []).find(
      (a: any) => a?.attributeType?.display === visitTypes.PATIENT_INTERACTION
    );
    return { value: (attr as any)?.value || '', uuid: (attr as any)?.uuid || '' };
  }

  /**
  * Create or update the 'Patient Interaction' visit attribute
  */
  savePatientInteraction(visitUuid: string, value: string, existingUuid?: string): Observable<any> {
    const payload = { attributeType: visitAttributeTypes.PatientInteraction, value };
    return existingUuid
      ? this.visitService.updateAttribute(visitUuid, existingUuid, payload)
      : this.visitService.postAttribute(visitUuid, payload);
  }

  loadAiDiagnosis(patientInfo: PatientModel, visit: VisitModel, notes = '', prescriptionShared = false, recompute = false, force = false): Observable<AiDiagnosisResult> {
    const casehistory = this.aiddxService.getDDxPayload(patientInfo, visit, stripAiNotePrefix(notes));
    return this.aiddxService.getAIDiagnosis(casehistory, visit?.uuid, prescriptionShared, recompute && (force || !!stripAiNotePrefix(notes).trim())).pipe(
      map((res: any) => this.buildAiDiagnosisResult(res))
    );
  }

  private buildAiDiagnosisResult(res: any): AiDiagnosisResult {
    const results = res?.result?.data?.result || [];
    const questions = res?.result?.data?.further_questions || [];
    const suggestions: AiDiagnosisSuggestion[] = results.map((r: any) => ({
      name: r?.diagnosis || '',
      likelihood: this.mapLikelihood(r?.likelihood),
      confidence: this.mapProbability(r?.probability),
      reasons: this.buildRationale(r)
    })).filter((s: AiDiagnosisSuggestion) => !!s.name);
    return {
      summary: res?.conclusion || res?.result?.data?.conclusion || '',
      raw: results,
      suggestions,
      groups: this.buildDiagnosisGroups(res?.result?.data?.differential_groups, suggestions),
      questions: questions.map((q: any) => {
        const key = Object.keys(q || {})[0] || '';
        const text = q?.[key] || '';
        const hint = text.match(/\(([^)]*)\)\s*$/);
        return {
          category: /^\d+$/.test(key) ? '' : key,
          question: hint ? text.replace(hint[0], '').trim() : text,
          hint: hint ? hint[1] : '',
          answer: ''
        };
      }).filter((q: AyuSuggestedQuestion) => !!q.question)
    };
  }

  private buildDiagnosisGroups(input: any, suggestions: AiDiagnosisSuggestion[]): AiDiagnosisGroup[] {
    let raw = input;
    if (raw === null || raw === undefined || raw === '') { return []; }
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch {
        console.warn('[VS2 DDx groups] malformed JSON string, groups ignored');
        return [];
      }
    }
    if (!Array.isArray(raw)) {
      console.warn('[VS2 DDx groups] not an array, groups ignored');
      return [];
    }
    const num = (v: any): number | null => {
      const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
      return isNaN(n) || !isFinite(n) ? null : n;
    };
    const percent = (v: number | null): number | null => (v === null ? null : Math.min(100, Math.max(0, Math.round(v * 100))));
    const text = (v: any): string => (typeof v === 'string' ? v.trim() : '');
    const byName = new Map<string, AiDiagnosisSuggestion>();
    suggestions.forEach(s => {
      const key = s.name.trim().toLowerCase();
      if (!byName.has(key)) { byName.set(key, s); }
    });
    let droppedItems = 0;
    let droppedGroups = 0;
    let invalidFamilyPercent = 0;
    let invalidMemberPercent = 0;
    const built: { group: AiDiagnosisGroup; weight: number; index: number; rank: number }[] = [];
    raw.forEach((g: any, index: number) => {
      const family = text(g?.family);
      if (!g || typeof g !== 'object' || !family || !Array.isArray(g.diagnoses)) {
        droppedGroups++;
        return;
      }
      const members: AiDiagnosisGroupMember[] = [];
      g.diagnoses.forEach((d: any) => {
        const name = text(d?.diagnosis);
        if (!name) {
          droppedItems++;
          return;
        }
        const existing = byName.get(name.toLowerCase());
        const why = text(d?.why_above_next);
        const whyTidy = this.tidyFindings(why.split(';')).join(', ');
        const suggestion: AiDiagnosisSuggestion = existing || {
          name,
          likelihood: this.mapLikelihood('low'),
          confidence: null,
          reasons: why ? [why] : []
        };
        const inFamilyPercent = percent(num(d?.probability_in_family));
        if (inFamilyPercent === null) { invalidMemberPercent++; }
        members.push({ suggestion, inFamilyPercent, whyAboveNext: whyTidy });
      });
      if (!members.length) {
        droppedGroups++;
        return;
      }
      const conf = (m: AiDiagnosisGroupMember): number => (m.suggestion.confidence === null ? -1 : m.suggestion.confidence);
      members.sort((a, b) => ((b.inFamilyPercent ?? -1) - (a.inFamilyPercent ?? -1)) || (conf(b) - conf(a)));
      const toSeparate: AiDiagnosisToSeparate[] = (Array.isArray(g.to_separate) ? g.to_separate : [])
        .map((t: any) => ({ ask: text(t?.ask), favours: text(t?.favours), rate: text(t?.rate) }))
        .filter((t: AiDiagnosisToSeparate) => !!t.ask);
      const whyFamily: string[] = this.tidyFindings(Array.isArray(g.why_family) ? g.why_family : []);
      const weight = num(g.family_probability);
      if (weight === null) { invalidFamilyPercent++; }
      const rank = num(g.rank);
      built.push({
        group: { family, familyPercent: percent(weight) ?? 0, lessLikely: g.less_likely === true, whyFamily, toSeparate, members },
        weight: weight ?? -1,
        index,
        rank: rank === null ? Number.MAX_SAFE_INTEGER : rank
      });
    });
    if (droppedItems || droppedGroups || invalidFamilyPercent || invalidMemberPercent) {
      console.warn(`[VS2 DDx groups] invalid entries: groups dropped=${droppedGroups}, diagnoses dropped=${droppedItems}, family percent missing=${invalidFamilyPercent}, in-family percent missing=${invalidMemberPercent}, kept groups=${built.length}`);
    }
    return built.sort((a, b) => (b.weight - a.weight) || (a.rank - b.rank) || (a.index - b.index)).map(b => b.group);
  }

  tidyFinding(token: string): string | null {
    if (typeof token !== 'string') { return null; }
    const t = token.trim();
    const lower = t.toLowerCase();
    if (!t || lower.startsWith('age:') || lower === 'pregnancy: not pregnant' || lower === 'allergies: no known allergies') { return null; }
    const vital = /^vital:([^:]+):\s*(.*)$/i.exec(t);
    if (vital) {
      const name = vital[1].trim();
      const value = vital[2].trim();
      if (!name) { return null; }
      const label = name.length <= 4 ? name.toUpperCase() : name.charAt(0).toUpperCase() + name.slice(1);
      return value ? `${label} ${value}` : label;
    }
    const parts = t.split(':');
    if (parts.length === 2 && parts[0].trim() && parts[1].trim()) {
      return `${parts[0].trim()} (${parts[1].trim()})`;
    }
    return t;
  }

  private tidyFindings(tokens: any[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    tokens.forEach(token => {
      const tidy = this.tidyFinding(token);
      if (tidy === null) { return; }
      const key = tidy.toLowerCase();
      if (seen.has(key)) { return; }
      seen.add(key);
      out.push(tidy);
    });
    return out;
  }

  private mapProbability(value: any): number | null {
    if (value === null || value === undefined || value === '') { return null; }
    const num = Number(value);
    if (isNaN(num)) { return null; }
    return Math.round(num <= 1 ? num * 100 : num);
  }

  /**
  * Converts a duration to days, as the medication card edits days only: '2' 'Weeks' → '14' 'Days'
  * (a month counts as 30 days, no unit means days). A non-numeric duration or unknown unit is kept as is.
  */
  toDurationInDays(durationNo: any, durationUnit: any): { durationNo: string; durationUnit: string } {
    const no = `${durationNo ?? ''}`.trim();
    const unit = `${durationUnit ?? ''}`.trim();
    const factor = unit ? DURATION_UNIT_IN_DAYS[unit.toLowerCase().replace(/s$/, '')] : 1;
    if (!no || !factor || isNaN(Number(no))) {
      return { durationNo: no, durationUnit: unit };
    }
    return { durationNo: `${Number(no) * factor}`, durationUnit: DEFAULT_MEDICINE_DURATION_UNIT };
  }

  private mapLikelihood(value: string): SuggestionLikelihood {
    const likelihood = (value || '').toLowerCase();
    if (likelihood.includes('high')) { return 'High'; }
    if (likelihood.includes('moderate') || likelihood.includes('medium')) { return 'Moderate'; }
    return 'Less';
  }

  loadAiTreatment(patientInfo: PatientModel, visit: VisitModel, diagnosis: string, prescriptionShared = false): Observable<AiTreatmentResult> {
    const casehistory = this.aiTxService.getTxPayload(patientInfo, visit);
    this.aiTxService.clearCache();
    return this.aiTxService.getAITTx(casehistory, diagnosis, visit?.uuid, prescriptionShared).pipe(
      map((res: any) => this.buildAiTreatmentResult(res))
    );
  }

  private buildAiTreatmentResult(res: any): AiTreatmentResult {
    const data = res?.result?.data || {};
    return {
      rawMedicines: data.medications || data.result || [],
      medicines: (data.medications || data.result || []).map((m: any) => {
        const duration = this.toDurationInDays(m?.duration, m?.duration_unit);
        return {
          name: m?.name || '',
          label: m?.name || '',
          likelihood: this.mapConfidence(m?.confidence),
          confidence: this.mapProbability(m?.confidence),
          reasons: this.toReasonList(m?.rationale),
          timing: m?.frequency || '',
          strength: m?.dosage || '',
          days: duration.durationNo,
          durationUnit: duration.durationUnit,
          remarks: m?.instructions || ''
        };
      }).filter((m: AiMedicationSuggestion) => !!m.name),
      advices: this.toSuggestionList(data.medical_advice).map((a: any) => a?.v || a).filter((a: any) => typeof a === 'string' && !!a),
      tests: this.toSuggestionList(data.tests_to_be_done).map((t: any) => t?.test_name || t).filter((t: any) => typeof t === 'string' && !!t),
      referrals: this.toReferralList(data.referral),
      followUps: this.toFollowUps(data.follow_up)
    };
  }

  private toSuggestionList(value: any): any[] {
    if (Array.isArray(value)) { return value; }
    if (typeof value !== 'string' || !value.trim()) { return []; }
    return this.splitSentences(value);
  }

  private splitSentences(text: string): string[] {
    const sentences: string[] = [];
    let current = '';
    for (let i = 0; i < text.length; i++) {
      current += text[i];
      if ('.!?'.includes(text[i]) && (i + 1 === text.length || /\s/.test(text[i + 1]))) {
        if (current.trim()) { sentences.push(current.trim()); }
        current = '';
      }
    }
    if (current.trim()) { sentences.push(current.trim()); }
    return sentences;
  }

  private toReferralList(value: any): { speciality: string; facility: string; priority: string; reason: string }[] {
    if (typeof value === 'string') {
      return value.trim() ? [{ speciality: '', facility: '', priority: '', reason: value.trim() }] : [];
    }
    if (value !== undefined && value !== null && !Array.isArray(value)) {
      console.warn('AI referral ignored: unexpected response type', typeof value);
    }
    return (Array.isArray(value) ? value : []).filter((r: any) => {
      if (!r || typeof r !== 'object') {
        console.warn('AI referral item skipped: not an object');
        return false;
      }
      const flag = r.referral_required;
      return !(flag === false || (typeof flag === 'string' && flag.trim().toLowerCase() === 'false'));
    }).map((r: any) => ({
      speciality: typeof r.referral_to === 'string' ? r.referral_to.trim() : '',
      facility: typeof r.referral_facility === 'string' ? r.referral_facility.trim() : '',
      priority: '',
      reason: typeof r.remark === 'string' ? r.remark.trim() : ''
    })).filter((r: any) => !!r.speciality || !!r.reason);
  }

  private toFollowUps(value: any): AiFollowUp[] {
    if (typeof value === 'string') {
      return this.toSuggestionList(value).map((reason: string) => ({
        required: true,
        duration: reason.match(/\d+\s*(day|week|month)s?/i)?.[0] || '',
        reason
      }));
    }
    return (Array.isArray(value) ? value : []).filter((f: any) => f?.follow_up_duration).map((f: any) => ({
      required: f?.follow_up_required,
      duration: f?.follow_up_duration || '',
      reason: f?.reason_for_follow_up || ''
    })).slice(0, 1);
  }


  private mapConfidence(value: any): SuggestionLikelihood {
    if (typeof value === 'string') { return this.mapLikelihood(value); }
    const confidence = Number(value);
    if (isNaN(confidence)) { return 'Less'; }
    const score = confidence > 1 ? confidence / 100 : confidence;
    if (score >= AI_CONFIDENCE_HIGH) { return 'High'; }
    if (score >= AI_CONFIDENCE_MODERATE) { return 'Moderate'; }
    return 'Less';
  }

  private toReasonList(rationale: any): string[] {
    if (!rationale) { return []; }
    if (Array.isArray(rationale)) {
      return rationale.reduce((acc: string[], r: any) =>
        acc.concat(typeof r === 'string' ? [r] : Object.values(r || {}) as string[]), []);
    }
    return [`${rationale}`];
  }

  private buildRationale(result: any): string[] {
    if (result?.summarised_rationale?.length) { return result.summarised_rationale; }
    if (Array.isArray(result?.rationale)) {
      return result.rationale.flatMap((r: any) => Object.values(r || {})) as string[];
    }
    return [];
  }

  loadCurrentVisit(uuid: string, isNamcoDoctor = false): Observable<CurrentVisitData> {
    return this.visitService.fetchVisitDetails(uuid).pipe(
      switchMap((visit: VisitModel) => {
        if (!visit) { return EMPTY; }
        const patientUuid = visit.patient?.uuid || '';
        return forkJoin({
          patient: this.visitService.patientInfo(patientUuid),
          appointment: this.appointmentService.getAppointment(visit.uuid).pipe(catchError(() => of(null))),
          eyeImages: this.diagnosisService.getObs(patientUuid, conceptIds.conceptPhysicalExamination).pipe(catchError(() => of({ results: [] } as ObsApiResponseModel))),
          docs: this.diagnosisService.getObs(patientUuid, conceptIds.conceptAdditionlDocument).pipe(catchError(() => of({ results: [] } as ObsApiResponseModel)))
        }).pipe(map(res => this.assemble(visit, res.patient, res.appointment, res.eyeImages, res.docs, isNamcoDoctor)));
      })
    );
  }

  loadPastVisits(patientUuid: string, currentVisitUuid: string): Observable<TimelineGroup[]> {
    return this.visitService.recentVisits(patientUuid).pipe(
      switchMap((res: any) => {
        const visits: VisitModel[] = (res?.results || []).filter((v: VisitModel) => v.uuid !== currentVisitUuid);
        if (!visits.length) { return of([] as TimelineGroup[]); }
        return forkJoin(
          visits.map(v => this.visitService.fetchVisitDetails(v.uuid).pipe(catchError(() => of(null))))
        ).pipe(map((details: (VisitModel | null)[]) => this.groupPastVisits(details.filter(Boolean) as VisitModel[])));
      })
    );
  }

  private groupPastVisits(visits: VisitModel[]): TimelineGroup[] {
    const sorted = [...visits].sort((a, b) => this.time(b.startDatetime) - this.time(a.startDatetime));
    const groups: TimelineGroup[] = [];
    sorted.forEach(v => {
      const date = this.formatGroupDate(v.startDatetime);
      let g = groups.find(x => x.date === date);
      if (!g) { g = { date, visits: [] }; groups.push(g); }
      g.visits.push(this.buildPastVisit(v));
    });
    if (groups.length) { groups[0].current = true; }
    return groups;
  }

  private buildPastVisit(visit: VisitModel): PastVisit {
    const encounters = visit.encounters || [];
    const cc = this.parseCheckUpReason(encounters);
    const mh = this.parseMedicalHistory(encounters);
    const pe = this.parsePhysicalExam(encounters);
    // Only the logged-in doctor's own prescription (normal doctor: Visit Note, NAMCO doctor: Specialist
    // Visit Note) — never the two doctors' blended. No note of their own on this visit → the existing one.
    const ownNote = this.ownNoteEncounters(visit);
    const rxEncounters = ownNote.length ? ownNote : encounters;
    const prescription = this.parsePrescription(rxEncounters);
    if (ownNote.length) { prescription.doctor = this.doctorForNote(ownNote[0], encounters); }
    const referred = this.obsByConcept(rxEncounters, conceptIds.conceptReferral).length > 0;
    const docName = prescription.doctor.name || '';
    const firstMed = prescription.meds[0];
    const bpReadings = this.buildBpReadings(encounters);
    return {
      key: visit.uuid,
      title: prescription.diagnosis[0]?.name || cc.chiefComplaints[0] || 'Visit',
      med: firstMed ? `${firstMed.drug} ${firstMed.dose}`.trim() : '',
      by: docName ? (referred ? `Reff. to ${docName}` : `Seen by ${docName}`) : '',
      referred,
      diagnosis: prescription.diagnosis[0]?.name || '',
      consultation: this.buildPastConsultation(visit),
      chiefComplaints: cc.chiefComplaints,
      prescription,
      complaintDetails: cc.complaintDetails,
      associatedSymptoms: cc.associatedSymptoms,
      patientHistory: mh.patientHistory,
      familyHistory: mh.familyHistory,
      vitals: this.buildVitals(encounters, bpReadings.length > 0),
      bpReadings,
      diagnostics: this.buildDiagnostics(encounters),
      generalExams: pe.generalExams,
      abdomenFindings: pe.abdomenFindings,
      eyeImages: this.imageSrcsFromEncounters(encounters.filter(e => !isNcdScreeningEncounter(e)), conceptIds.conceptPhysicalExamination),
      documents: this.docsFromEncounters(encounters)
    };
  }

  private buildPastConsultation(visit: VisitModel): DetailRow[] {
    return [
      { label: 'Visit ID', value: this.maskVisitId(visit.uuid) },
      { label: 'Visit started', value: this.formatDateTime(visit.startDatetime) },
      { label: 'Status', value: this.getVisitStatus(visit.encounters || []) }
    ];
  }

  private parsePrescription(encounters: EncounterModel[]): PrescriptionData {
    const diagnosis = this.obsByConcept(encounters, conceptIds.conceptDiagnosis)
      .map(o => this.diagnosisFromValue(o.value)).filter(d => d.name);
    const meds = this.obsByConcept(encounters, conceptIds.conceptMed).filter(o => !!o.value && !this.isMedicationInstruction(o.value)).map(o => this.medFromValue(o.value));
    const notes = this.obsByConcept(encounters, conceptIds.conceptNote).map(o => o.value).filter(v => !!v && !!String(v).trim() && !String(v).startsWith(AYU_NOTE_PREFIX));
    const advice = this.obsByConcept(encounters, conceptIds.conceptAdvice).filter(o => !o.value.includes('</a>') && !o.value.startsWith(ADDITIONAL_INSTRUCTION_PREFIX)).map(o => o.value);
    const tests = this.obsByConcept(encounters, conceptIds.conceptTest).map(o => o.value);
    const instructions = this.obsByConcept(encounters, conceptIds.conceptFollowUpInstruction).map(o => o.value);
    const refObs = this.obsByConcept(encounters, conceptIds.conceptReferral);
    const fuObs = this.obsByConcept(encounters, conceptIds.conceptFollow);
    return {
      doctor: this.doctorFromEncounters(encounters),
      diagnosis,
      notes,
      meds,
      instructions,
      advice,
      tests,
      referral: refObs.length ? this.referralFromValue(refObs[0].value) : { to: '', facility: '', priority: '', reason: '' },
      followUp: fuObs.length ? this.followUpForPrescription(fuObs[0].value) : { suggested: 'No', date: '', time: '', reason: '' },
      docs: this.obsByConcept(encounters, conceptIds.conceptAdditionlDocument).map(o => ({ name: o.comment || 'Attachment' }))
    };
  }

  /** The logged-in doctor's own note encounter on a visit — same rule as View Prescription. */
  private ownNoteEncounters(visit: VisitModel): EncounterModel[] {
    const uuids = getPrescriptionSourceEncounterUuids(visit);
    return (visit.encounters || []).filter(e => uuids.includes(e.uuid));
  }

  /**
  * Doctor who wrote this note: the "Doctor details" saved when that same doctor completed the visit,
  * else their own provider profile (e.g. a normal doctor's referred visit, completed by the NAMCO doctor).
  */
  private doctorForNote(note: EncounterModel, encounters: EncounterModel[]): { name: string; qualifications: string; speciality: string } {
    const provider: any = note.encounterProviders?.[0]?.provider;
    const completedBySameDoctor = encounters.filter(e =>
      e.encounterType?.display === visitTypes.VISIT_COMPLETE &&
      (e.encounterProviders || []).some((p: any) => p?.provider?.uuid && p.provider.uuid === provider?.uuid));
    for (const enc of completedBySameDoctor) {
      const detailsObs = (enc.obs || []).find((o: ObsModel) => o.concept?.display === 'Doctor details');
      if (detailsObs) {
        try {
          const d = JSON.parse(detailsObs.value);
          // "Qualification" is the profile's Type of profession, as in the old UI / prescription PDF.
          return {
            name: d.name || '',
            qualifications: d[doctorDetails.TYPE_OF_PROFESSION] || '',
            speciality: d[doctorDetails.SPECIALIZATION] || ''
          };
        } catch { }
      }
    }
    const attr = (name: string) => (provider?.attributes || []).find((a: any) =>
      !a?.voided && (a?.attributeType?.display || a?.display?.split(':')[0]?.trim()) === name)?.value || '';
    return {
      name: provider?.person?.display || '',
      qualifications: attr(doctorDetails.TYPE_OF_PROFESSION),
      speciality: attr(doctorDetails.SPECIALIZATION)
    };
  }

  private doctorFromEncounters(encounters: EncounterModel[]): { name: string; qualifications: string; speciality: string } {
    let doctor = { name: '', qualifications: '', speciality: '' };
    encounters.forEach(enc => {
      (enc.obs || []).forEach((o: ObsModel) => {
        if (o.concept?.display === 'Doctor details') {
          try {
            const d = JSON.parse(o.value);
            doctor = { name: d.name || '', qualifications: d[doctorDetails.TYPE_OF_PROFESSION] || '', speciality: d.specialization || '' };
          } catch { }
        }
      });
    });
    return doctor;
  }

  private diagnosisFromValue(value: string): { name: string; type: string; status: string } {
    if (value.includes('}')) { return { name: '', type: '', status: '' }; }
    let parts = value.split(':');
    if (value.includes('::')) { parts = value.split('::').pop()?.split(':') || []; }
    const typeStatus = parts?.[1]?.split('&');
    return { name: parts?.[0]?.trim() ?? '', type: typeStatus?.[0]?.trim() ?? '', status: typeStatus?.[1]?.trim() ?? '' };
  }

  private medFromValue(value: string): { drug: string; dose: string; durationNo: string; durationUnit: string; instructRemark: string; frequency: string } {
    const v = value.split(':');
    return { drug: v[0] ?? '', dose: v[1] ?? '', durationNo: v[2] ?? '', durationUnit: v[3] ?? '', instructRemark: v[4] ?? '', frequency: v[5] ?? '' };
  }

  private referralFromValue(value: string): { to: string; facility: string; priority: string; reason: string } {
    const v = value.split(':');
    return { to: v[0]?.trim() ?? '', facility: v[1]?.trim() ?? '', priority: v[2]?.trim() ?? '', reason: v[3]?.trim() ? v[3].trim() : '-' };
  }

  private followUpForPrescription(value: string): { suggested: string; date: string; time: string; reason: string } {
    if (this.isNoFollowUp(value)) { return { suggested: 'No', date: '', time: '', reason: '' }; }
    const parsed = parseFollowUpValue(value);
    return {
      suggested: 'Yes',
      date: this.formatDate(parsed.date),
      time: parsed.time,
      reason: parsed.reason
    };
  }

  private obsByConcept(encounters: EncounterModel[], conceptUuid: string): ObsModel[] {
    const out: ObsModel[] = [];
    encounters.forEach(enc => (enc.obs || []).forEach((o: ObsModel) => {
      if (o.concept?.uuid === conceptUuid) { out.push(o); }
    }));
    return out;
  }

  private imageSrcsFromEncounters(encounters: EncounterModel[], conceptUuid: string): ImageItem[] {
    return this.obsByConcept(encounters, conceptUuid).map(o => ({ src: `${this.baseURL}/obs/${o.uuid}/value`, comment: o.comment || '' }));
  }

  private docsFromEncounters(encounters: EncounterModel[]): DocItem[] {
    return this.obsByConcept(encounters, conceptIds.conceptAdditionlDocument)
      .map(o => ({ type: 'image' as const, src: `${this.baseURL}/obs/${o.uuid}/value`, comment: o.comment || '' }));
  }

  private time(d: any): number { const t = new Date(d).getTime(); return isNaN(t) ? 0 : t; }
  private formatGroupDate(d: any): string {
    const dt = new Date(d);
    return isNaN(dt.getTime()) ? '' : dt.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
  }

  createVisitNote(visit: VisitModel, providerUuid: string, isNamcoDoctor = false): Observable<EncounterModel> {
    return this.encounterService.getOrCreateEncounter({
      patient: visit.patient?.uuid,
      encounterType: isNamcoDoctor ? SPECIALIST_VISIT_NOTE_ENCOUNTER_TYPE : VISIT_NOTE_ENCOUNTER_TYPE,
      encounterProviders: [
        { provider: providerUuid, encounterRole: '73bbb069-9781-4afc-a9d1-54b6b2270e03' }
      ],
      visit: visit.uuid,
      encounterDatetime: new Date(Date.now() - 30000)
    });
  }

  reassignSpeciality(visit: VisitModel, speciality: string, providerUuid: string): Observable<any> {
    const attr = this.helper.checkIfAttributeExists(visit.attributes || []);
    if (attr) {
      return this.visitService
        .updateAttribute(visit.uuid, attr.uuid, { attributeType: attr.attributeType?.uuid, value: speciality })
        .pipe(switchMap(() => this.postReferEncounter(visit, providerUuid)));
    }
    return this.postReferEncounter(visit, providerUuid);
  }

  private postReferEncounter(visit: VisitModel, providerUuid: string): Observable<any> {
    return this.encounterService.postEncounter({
      patient: visit.patient?.uuid,
      encounterType: '8d5b27bc-c2cc-11de-8d13-0010c6dffd0f',
      encounterProviders: [
        { provider: providerUuid, encounterRole: '73bbb069-9781-4afc-a9d1-54b6b2270e04' }
      ],
      visit: visit.uuid,
      encounterDatetime: new Date(Date.now() - 30000)
    });
  }

  loadDraftNote(patientUuid: string, visitUuid: string, encounterUuids: string[] = []): Observable<DraftNote> {
    const ownObs = (res: ObsApiResponseModel): ObsApiResponseModel => encounterUuids.length
      ? { ...res, results: (res.results || []).filter((obs: ObsModel) => encounterUuids.includes(obs.encounter?.uuid || '')) }
      : res;
    const getObs = (concept: string) =>
      this.diagnosisService.getObs(patientUuid, concept).pipe(map(ownObs),
        catchError(() => of({ results: [] } as ObsApiResponseModel))
      );
    return forkJoin({
      diagnosis: getObs(conceptIds.conceptDiagnosis),
      medication: getObs(conceptIds.conceptMed),
      advice: getObs(conceptIds.conceptAdvice),
      test: getObs(conceptIds.conceptTest),
      referral: getObs(conceptIds.conceptReferral),
      followUp: getObs(conceptIds.conceptFollow),
      note: getObs(conceptIds.conceptNote),
      familyHistoryNote: getObs(conceptIds.conceptFamilyHistoryNotes),
      pastMedicalHistoryNote: getObs(conceptIds.conceptPastMedicalHistoryNotes)
    }).pipe(map(res => {
      const { advices, additionalInstruction: adviceInstruction } = this.parseAdviceAndInstruction(res.advice, visitUuid);
      const additionalInstruction = this.parseMedicationInstruction(res.medication, visitUuid) || adviceInstruction;
      return {
        diagnoses: this.parseDiagnoses(res.diagnosis, visitUuid),
        medications: this.parseMedications(res.medication, visitUuid),
        advices,
        additionalInstruction,
        tests: this.parseTests(res.test, visitUuid),
        referrals: this.parseReferrals(res.referral, visitUuid),
        followUp: this.parseFollowUp(res.followUp, visitUuid),
        notes: this.parseTextItems(res.note, visitUuid).filter(n => !String(n.value).startsWith(AYU_NOTE_PREFIX)),
        familyHistoryNotes: this.parseTextItems(res.familyHistoryNote, visitUuid),
        pastMedicalHistoryNotes: this.parseTextItems(res.pastMedicalHistoryNote, visitUuid)
      };
    }));
  }

  private parseTextItems(res: ObsApiResponseModel, visitUuid: string): DraftTextItem[] {
    return (res.results || [])
      .filter((obs: ObsModel) => obs.encounter?.visit?.uuid === visitUuid)
      .map((obs: ObsModel) => ({ value: obs.value, uuid: obs.uuid || '' }));
  }

  /**
  * Split Advice obs into advices and a legacy additional instruction — only an obs marked with
  * the [ADDITIONAL_INSTRUCTION] prefix is an instruction; everything else is advice.
  */
  private parseAdviceAndInstruction(res: ObsApiResponseModel, visitUuid: string): { advices: DraftAdvice[]; additionalInstruction: DraftInstruction | null } {
    const obsList = (res.results || []).filter((obs: ObsModel) =>
      obs.encounter?.visit?.uuid === visitUuid && !!obs.value && !obs.value.includes('</a>'));
    let additionalInstruction: DraftInstruction | null = null;
    const advices: DraftAdvice[] = [];
    obsList.forEach((obs: ObsModel) => {
      if (obs.value.startsWith(ADDITIONAL_INSTRUCTION_PREFIX)) {
        additionalInstruction = { value: obs.value.slice(ADDITIONAL_INSTRUCTION_PREFIX.length), uuid: obs.uuid || '', stored: 'advice', prefixed: true
        };
      } else {
        advices.push({ value: obs.value, uuid: obs.uuid || '' });
      }
    });
    return { advices, additionalInstruction };
  }

  private parseDiagnoses(res: ObsApiResponseModel, visitUuid: string): DraftDiagnosis[] {
    const out: DraftDiagnosis[] = [];
    (res.results || []).forEach((obs: ObsModel) => {
      if (obs.encounter?.visit?.uuid !== visitUuid) { return; }
      if (obs.value.includes('}')) { return; }
      let obsValues = obs.value.split(':');
      const code = obs.value.includes('::') ? (obs.value.split('::')[0]?.trim() || 'NA') : 'NA';
      if (obs.value.includes('::')) { obsValues = obs.value.split('::').pop()?.split(':') || []; }
      const typeStatus = obsValues?.[1]?.split('&');
      out.push({
        name: obsValues?.[0]?.trim() ?? '',
        type: typeStatus?.[0]?.trim() ?? '',
        status: typeStatus?.[1]?.trim() ?? '',
        code,
        uuid: obs.uuid || ''
      });
    });
    return out;
  }

  /**
  * A medication-concept obs that is really the additional instruction: marked with the
  * [ADDITIONAL_INSTRUCTION] prefix, or free text without the "drug:strength:..." fields.
  */
  private isMedicationInstruction(value: string): boolean {
    return value.startsWith(ADDITIONAL_INSTRUCTION_PREFIX) || !value.includes(':');
  }

  private parseMedicationInstruction(res: ObsApiResponseModel, visitUuid: string): DraftInstruction | null {
    let instruction: DraftInstruction | null = null;
    (res.results || []).forEach((obs: ObsModel) => {
      if (obs.encounter?.visit?.uuid !== visitUuid || !obs.value || !this.isMedicationInstruction(obs.value)) { return; }
      const prefixed = obs.value.startsWith(ADDITIONAL_INSTRUCTION_PREFIX);
      const value = prefixed ? obs.value.slice(ADDITIONAL_INSTRUCTION_PREFIX.length) : obs.value;
      instruction = { value, uuid: obs.uuid || '', stored: 'medication', prefixed };
    });
    return instruction;
  }

  private parseMedications(res: ObsApiResponseModel, visitUuid: string): DraftMedication[] {
    const out: DraftMedication[] = [];
    (res.results || []).forEach((obs: ObsModel) => {
      if (obs.encounter?.visit?.uuid !== visitUuid) { return; }
      if (!obs.value || this.isMedicationInstruction(obs.value)) { return; }
      const v = obs.value.split(':');
      out.push({
        drug: v[0] ?? '', dose: v[1] ?? '', durationNo: v[2] ?? '', durationUnit: v[3] ?? '',
        instructRemark: v[4] ?? '', frequency: v[5] ?? '', uuid: obs.uuid || ''
      });
    });
    return out;
  }

  private parseTests(res: ObsApiResponseModel, visitUuid: string): DraftTest[] {
    return (res.results || [])
      .filter((obs: ObsModel) => obs.encounter?.visit?.uuid === visitUuid)
      .map((obs: ObsModel) => ({ value: obs.value, uuid: obs.uuid || '', comment: (obs as any).comment || '' }));
  }

  private parseReferrals(res: ObsApiResponseModel, visitUuid: string): DraftReferral[] {
    const out: DraftReferral[] = [];
    (res.results || []).forEach((obs: ObsModel) => {
      if (obs.encounter?.visit?.uuid !== visitUuid) { return; }
      const v = obs.value.split(':');
      if (v.length <= 1) { return; }
      out.push({
        speciality: v[0]?.trim() ?? '',
        facility: v[1]?.trim() ?? '',
        priority: v[2]?.trim() ?? '',
        reason: v[3]?.trim() ? v[3].trim() : '-',
        uuid: obs.uuid || ''
      });
    });
    return out;
  }

  private parseFollowUp(res: ObsApiResponseModel, visitUuid: string): DraftFollowUp | null {
    let followUp: DraftFollowUp | null = null;
    (res.results || []).forEach((obs: ObsModel) => {
      if (obs.encounter?.visit?.uuid !== visitUuid) { return; }
      // "No follow-up" is stored as the plain value "No", as the old Visit Summary saves it.
      if (this.isNoFollowUp(obs.value)) {
        followUp = { wantFollowUp: false, date: '', time: '', reason: '', type: '', uuid: obs.uuid || '' };
        return;
      }
      let date = '', time = '', reason = '', type = '';
      if (obs.value.includes('Time:') || obs.value.includes('Remark:')) {
        const parsed = parseFollowUpValue(obs.value);
        date = this.toDateInput(parsed.date);
        reason = parsed.reason;
        time = parsed.time;
        type = parsed.type;
        if (type === 'null') { type = ''; }
        if (reason === 'null') { reason = ''; }
      } else {
        date = this.toDateInput(obs.value);
      }
      followUp = { wantFollowUp: true, date, time, reason, type, uuid: obs.uuid || '' };
    });
    return followUp;
  }

  private toDateInput(d: any): string {
    if (!d) { return ''; }
    const date = new Date(d);
    if (isNaN(date.getTime())) { return ''; }
    return date.toISOString().slice(0, 10);
  }

  saveDiagnosis(patientUuid: string, encounterUuid: string, dx: { name: string; type: string; status: string; code?: string }, existingUuid?: string): Observable<ObsModel> {
    const code = dx.code || 'NA';
    return this.writeObs(conceptIds.conceptDiagnosis, patientUuid, encounterUuid, `${code}::${dx.name}:${dx.type} & ${dx.status}`, existingUuid);
  }

  getAdvicesList(): Observable<string[]> {
    return this.conceptAnswers('0308000d-77a2-46e0-a6fa-a8c1dcbc3141');
  }

  /** Test suggestions — answers of the Investigations/Test concept, as in the old Visit Summary. */
  getTestsList(): Observable<string[]> {
    return this.conceptAnswers(conceptIds.conceptInvestigationsTest);
  }

  /**
  * Letters needed before the Medication / Advice / Investigations search shows options.
  * Turn: from the first letter, as the old Visit Summary. Other servers: the v2 default.
  */
  searchMinLength(defaultMin: number): number {
    return this.appConfigService.isTurnServerEnabled ? 1 : defaultMin;
  }

  searchOptions(options: string[], term: string): string[] {
    const query = (term || '').trim().toLowerCase();
    if (query.length < this.searchMinLength(ADVICE_SEARCH_MIN_LENGTH)) { return []; }
    const starts = options.filter(o => o.toLowerCase().startsWith(query));
    const contains = options.filter(o => !o.toLowerCase().startsWith(query) && o.toLowerCase().includes(query));
    const results = [...starts, ...contains].slice(0, ADVICE_SEARCH_MAX_RESULTS);
    if (!results.some(r => r.toLowerCase() === query)) {
      results.push(term.trim());
    }
    return results;
  }

  private conceptAnswers(conceptUuid: string): Observable<string[]> {
    return this.diagnosisService.concept(conceptUuid).pipe(
      map((res: any) => (res?.answers || []).map((a: any) => a.display).filter(Boolean)),
      catchError(() => of([] as string[]))
    );
  }

  searchDiagnosis(term: string): Observable<DiagnosisOption[]> {
    return this.diagnosisService.getSnomedCTDiagnosisList(term).pipe(
      map((res: any) => (res?.data || [])
        .filter((e: any) => e?.concept_name)
        .map((e: any) => ({ name: e.concept_name, code: e.snomedCTCode }))),
      catchError(() => of([] as DiagnosisOption[]))
    );
  }

  saveMedication(patientUuid: string, encounterUuid: string, med: { drug: string; dose: string; durationNo: string; durationUnit: string; instructRemark: string; frequency: string }, existingUuid?: string): Observable<ObsModel> {
    return this.writeObs(conceptIds.conceptMed, patientUuid, encounterUuid, `${med.drug ?? ''}:${med.dose ?? ''}:${med.durationNo ?? ''}:${med.durationUnit ?? ''}:${med.instructRemark ?? ''}:${med.frequency ?? ''}`, existingUuid);
  }

  saveAdvice(patientUuid: string, encounterUuid: string, value: string): Observable<ObsModel> {
    return this.postObs(conceptIds.conceptAdvice, patientUuid, encounterUuid, value);
  }

  saveTest(patientUuid: string, encounterUuid: string, value: string): Observable<ObsModel> {
    return this.postObs(conceptIds.conceptTest, patientUuid, encounterUuid, value);
  }

  saveReferral(patientUuid: string, encounterUuid: string, ref: { speciality: string; facility: string; priority: string; reason: string }): Observable<ObsModel> {
    return this.postObs(conceptIds.conceptReferral, patientUuid, encounterUuid, `${ref.speciality}:${ref.facility}:${ref.priority}:${ref.reason}`);
  }

  saveNote(patientUuid: string, encounterUuid: string, value: string): Observable<ObsModel> {
    return this.postObs(conceptIds.conceptNote, patientUuid, encounterUuid, value);
  }

  saveFamilyHistoryNote(patientUuid: string, encounterUuid: string, value: string): Observable<ObsModel> {
    return this.postObs(conceptIds.conceptFamilyHistoryNotes, patientUuid, encounterUuid, value);
  }

  savePastMedicalHistoryNote(patientUuid: string, encounterUuid: string, value: string): Observable<ObsModel> {
    return this.postObs(conceptIds.conceptPastMedicalHistoryNotes, patientUuid, encounterUuid, value);
  }

  /**
  * Save the additional instruction. A new one is a Medication obs holding the plain text, the
  * same as the old Visit Summary's saveAdditionalInstruction() (diagnosis.component.ts), so the
  * old and new UI read it back the same way. Editing an existing one only updates its value, in
  * the format that obs was stored in.
  * @return {Observable<DraftInstruction>} - The saved instruction
  */
  saveAdditionalInstruction(patientUuid: string, encounterUuid: string, value: string, existing?: DraftInstruction | null): Observable<DraftInstruction> {
    if (existing?.uuid) {
      const stored = existing.prefixed ? `${ADDITIONAL_INSTRUCTION_PREFIX}${value}` : value;
      return this.encounterService.updateObs(existing.uuid, { value: stored }).pipe(
        map((res: ObsModel) => ({ ...existing, value, uuid: res?.uuid || existing.uuid }))
      );
    }
    return this.postObs(conceptIds.conceptMed, patientUuid, encounterUuid, value).pipe(
      map((res: ObsModel) => ({ value, uuid: res?.uuid || '', stored: 'medication' as const, prefixed: false }))
    );
  }

  saveFollowUp(patientUuid: string, encounterUuid: string, fu: { date: string; time: string; reason: string; type: string }, existingUuid?: string): Observable<ObsModel> {
    let value = fu.date;
    if (fu.time) { value += `,Time:${fu.time}`; }
    value += `,Remark:${fu.reason || ''}`;
    if (fu.type) { value += `,Type:${fu.type}`; }
    if (existingUuid) {
      return this.encounterService.updateObs(existingUuid, { concept: conceptIds.conceptFollow, person: patientUuid, obsDatetime: new Date(), value, encounter: encounterUuid });
    }
    return this.postObs(conceptIds.conceptFollow, patientUuid, encounterUuid, value);
  }

  /**
  * Save "No follow-up" — a Follow-up obs with the value "No", updating the existing follow-up obs
  * if there is one, the same as the old Visit Summary's saveFollowUp().
  */
  saveNoFollowUp(patientUuid: string, encounterUuid: string, existingUuid?: string): Observable<ObsModel> {
    return this.writeObs(conceptIds.conceptFollow, patientUuid, encounterUuid, 'No', existingUuid);
  }

  private isNoFollowUp(value: any): boolean {
    return String(value ?? '').trim().toLowerCase() === 'no';
  }

  /**
  * Load the referral decision (NAMCO/PHC/No referral), with patient consent for NAMCO, for this visit
  * @param {string} patientUuid - Patient uuid
  * @param {string} visitUuid - Visit uuid
  * @param {string} visitNoteUuid - The doctor's own Visit Note encounter uuid
  * @return {Observable<DraftReferralConsent | null>}
  */
  loadReferralConsent(patientUuid: string, visitUuid: string, visitNoteUuid: string): Observable<DraftReferralConsent | null> {
    return this.diagnosisService.getObs(patientUuid, conceptIds.conceptReferralConsent).pipe(
      map((res: ObsApiResponseModel) => {
        const results = res.results || [];
        const obs = results.find((o: ObsModel) => !!visitNoteUuid && o.encounter?.uuid === visitNoteUuid)
          || results.find((o: ObsModel) => o.encounter?.visit?.uuid === visitUuid);
        if (!obs?.value) { return null; }
        const [decision, consent] = obs.value.split(':');
        return { decision: decision || '', consent: consent || '', uuid: obs.uuid || '' };
      }),
      catchError(() => of(null))
    );
  }

  /**
  * Save the referral decision + (optional) patient consent as a single obs, e.g. "NAMCO:Yes"
  * @return {Observable<ObsModel>}
  */
  saveReferralConsent(patientUuid: string, encounterUuid: string, decision: string, consent: string, existingUuid?: string): Observable<ObsModel> {
    const value = consent ? `${decision}:${consent}` : decision;
    return this.writeObs(conceptIds.conceptReferralConsent, patientUuid, encounterUuid, value, existingUuid);
  }

  /**
  * Refer this visit to a NAMCO specialist: create the visit's Referral encounter (or reuse an
  * existing one) and set its "Routing Specialization" attribute, which routes the visit to the
  * NAMCO specialist's queue. The visit is NOT completed.
  * @param {VisitModel} visit - The current visit
  * @param {string} providerUuid - Referring doctor's provider uuid
  * @param {string} speciality - NAMCO specialization to route the visit to
  * @return {Observable<EncounterModel | null>} - The Referral encounter, or null if the visit has no Visit Note
  */
  createNamcoReferralEncounter(visit: VisitModel, providerUuid: string, speciality: string): Observable<EncounterModel | null> {
    const routingSpecialization = (speciality || '').trim();
    // Re-fetch the visit so an existing Referral encounter / Routing Specialization is never duplicated.
    return this.visitService.fetchVisitDetails(visit.uuid).pipe(
      switchMap((freshVisit: VisitModel) => {
        const encounters = freshVisit?.encounters || [];
        const attributes = freshVisit?.attributes || [];
        const existingReferral = this.helper.checkIfEncounterExists(encounters, visitTypes.REFERRAL);
        if (existingReferral) {
          return this.saveRoutingSpecialization(visit.uuid, attributes, routingSpecialization).pipe(map(() => existingReferral));
        }
        if (!this.getOwnVisitNote(encounters)) { return of(null); }
        return this.encounterService.postEncounter({
          patient: visit.patient?.uuid,
          encounterType: REFERRAL_ENCOUNTER_TYPE,
          encounterProviders: [
            { provider: providerUuid, encounterRole: '73bbb069-9781-4afc-a9d1-54b6b2270e03' }
          ],
          visit: visit.uuid,
          encounterDatetime: new Date(Date.now() - 30000)
        }).pipe(
          switchMap((referralEncounter: EncounterModel) =>
            this.saveRoutingSpecialization(visit.uuid, attributes, routingSpecialization).pipe(map(() => referralEncounter))
          )
        );
      })
    );
  }

  private saveRoutingSpecialization(visitUuid: string, attributes: any[], specialization: string): Observable<any> {
    const attr = this.helper.checkIfAttributeExists(attributes, visitTypes.ROUTING_SPECIALIZATION);
    const payload = { attributeType: ROUTING_SPECIALIZATION_ATTRIBUTE_TYPE, value: specialization };
    if (attr) {
      return this.visitService.updateAttribute(visitUuid, attr.uuid, payload);
    }
    return this.visitService.postAttribute(visitUuid, payload);
  }

  /**
  * The normal doctor's own "Visit Note" encounter — never the NAMCO specialist's
  * "Specialist Visit Note", which also contains the "Visit Note" substring.
  */
  private getSpecialistVisitNote(encounters: EncounterModel[]): EncounterModel | undefined {
    return (encounters || []).find(({ display = '' }) => display.includes(visitTypes.SPECIALIST_VISIT_NOTE));
  }

  private getOwnVisitNote(encounters: EncounterModel[]): EncounterModel | undefined {
    return (encounters || []).find(({ display = '' }) =>
      display.includes(visitTypes.VISIT_NOTE) && !display.includes(visitTypes.SPECIALIST_VISIT_NOTE));
  }

  getReferralSpecialities(): string[] {
    const values = (this.appConfigService as any).dropdown_values?.['refer specialisation'] || [];
    return values.filter((v: any) => v?.is_enabled).map((v: any) => v.name).filter(Boolean);
  }

  getFollowUpTimeSlots(date?: string): string[] {
    return this.helper.getHours(false, date) || [];
  }

  deleteObs(uuid: string): Observable<any> {
    return this.diagnosisService.deleteObs(uuid);
  }

  /**
  * Remove a note entry: delete its obs (if saved) and drop it from the list. The entry is found
  * again once the delete returns, so another change to the list in the meantime can't make it
  * remove the wrong row.
  */
  removeDraftItem<T extends { uuid?: string }>(list: T[], index: number, uuid?: string, onRemoved?: () => void): void {
    const item = list[index];
    if (!item) { return; }
    if (!uuid) {
      list.splice(index, 1);
      onRemoved?.();
      return;
    }
    this.deleteObs(uuid).subscribe(() => {
      const at = list.indexOf(item);
      if (at > -1) { list.splice(at, 1); }
      onRemoved?.();
    });
  }

  /** WhatsApp chat link for a phone number, or null when there's no number. */
  whatsAppLink(phoneNo: string | null | undefined): string | null {
    return phoneNo ? `https://wa.me/${phoneNo.replace(/[^\d]/g, '')}` : null;
  }

  removeManualDiagnoses(visitUuid: string, names: any): Observable<any> {
    if (!visitUuid) {
      console.warn('[ddx-manual-remove] skipped', { visitUuid, reason: 'no visit uuid' });
      return of(null);
    }
    if (!Array.isArray(names)) {
      console.warn('[ddx-manual-remove] skipped', { visitUuid, reason: 'names not an array' });
      return of(null);
    }
    const seen = new Set<string>();
    const clean: string[] = [];
    names.forEach(n => {
      if (typeof n !== 'string') { return; }
      const name = n.trim();
      const key = name.toLowerCase();
      if (!name || seen.has(key)) { return; }
      seen.add(key);
      clean.push(name);
    });
    if (!clean.length) {
      console.warn('[ddx-manual-remove] skipped', { visitUuid, reason: 'no valid names' });
      return of(null);
    }
    return this.diagnosisService.removeManualDiagnosis(visitUuid, clean).pipe(
      catchError((err: any) => {
        console.warn('[ddx-manual-remove] failed', { visitUuid, status: err?.status });
        return of(null);
      })
    );
  }

  /**
  * Send the visit's diagnoses to /ddx/manual — same payload as the old Visit Summary's
  * sendDiagnosisToManualDDxAPI(): every AI diagnosis with its AI rank (plus the doctor's type/status
  * and ai_assisted 'Y' when chosen), then each non-AI diagnosis ranked from 99 with ai_assisted 'N'.
  */
  sendManualDiagnoses(visitUuid: string, diagnoses: { name: string; type: string; status: string }[], aiRaw: any[] = []): Observable<any> {
    const selected = diagnoses || [];
    const aiList = aiRaw || [];
    if (!visitUuid || (!selected.length && !aiList.length)) { return of(null); }
    const aiNames = new Set(aiList.map((d: any) => (d?.diagnosis || '').toLowerCase()));
    const payload: any[] = aiList.map((ai: any, index: number) => {
      const chosen = selected.find(d => (d.name || '').toLowerCase() === (ai?.diagnosis || '').toLowerCase());
      const item: any = {
        diagnosis: ai?.diagnosis || '',
        ...(ai?.summarised_rationale?.length && { summarised_rationale: ai.summarised_rationale }),
        ...(ai?.rationale?.length && { rationale: ai.rationale }),
        ...(ai?.likelihood && { likelihood: ai.likelihood }),
        rank: String(index + 1)
      };
      if (chosen) {
        if (chosen.type) { item['Diagnosis type'] = chosen.type; }
        if (chosen.status) { item['Diagnosis status'] = chosen.status; }
        item.ai_assisted = 'Y';
      }
      return item;
    });
    let nonAiRank = 99;
    selected.filter(d => !aiNames.has((d.name || '').toLowerCase())).forEach(d => {
      payload.push({
        diagnosis: d.name || '',
        ...(d.type && { 'Diagnosis type': d.type }),
        ...(d.status && { 'Diagnosis status': d.status }),
        rationale: [{ NA: 'N/A' }],
        rank: String(nonAiRank++),
        ai_assisted: 'N'
      });
    });
    return payload.length
      ? this.diagnosisService.saveManualDiagnosis({ visitUuid, diagnoses: payload }).pipe(catchError(() => of(null)))
      : of(null);
  }

  /**
  * Send the visit's medications to /ttx/manual — same payload as the old Visit Summary's
  * sendMedicationToManualTTxAPI(): every AI medication with its AI rank (the doctor's values and
  * ai_assisted 'Y', or 'M' when changed from the AI values, when chosen), then each non-AI medication
  * ranked from 99 with ai_assisted 'N'.
  */
  sendManualTreatment(visitUuid: string, medicines: DraftMedication[], aiRaw: any[] = []): Observable<any> {
    const selected = medicines || [];
    const aiList = aiRaw || [];
    if (!visitUuid || (!selected.length && !aiList.length)) { return of(null); }
    const norm = (v: any) => `${v ?? ''}`.toLowerCase().trim();
    const matchedNames = new Set<string>();
    const payload: any[] = aiList.map((ai: any, index: number) => {
      const aiName = norm(ai?.name || ai?.drug || ai?.medication);
      const chosen = selected.find(m => norm(m.drug) === aiName || aiName.includes(norm(m.drug)) || norm(m.drug).includes(aiName));
      const item: any = {
        medication: ai?.name || ai?.drug || ai?.medication || '',
        ...(ai?.rationale?.length && { rationale: Array.isArray(ai.rationale) ? ai.rationale.join('\n') : ai.rationale }),
        ...(ai?.likelihood && { likelihood: ai.likelihood }),
        rank: String(index + 1)
      };
      if (chosen) {
        matchedNames.add(norm(chosen.drug));
        const aiDuration = this.toDurationInDays(ai?.duration, ai?.duration_unit);
        const modified = norm(chosen.dose) !== norm(ai?.dosage || ai?.dose)
          || norm(chosen.durationNo) !== norm(aiDuration.durationNo)
          || norm(chosen.durationUnit) !== norm(aiDuration.durationUnit)
          || norm(chosen.instructRemark) !== norm(ai?.instructions)
          || norm(chosen.frequency) !== norm(ai?.frequency);
        Object.assign(item, {
          dose: chosen.dose, duration: chosen.durationNo, duration_unit: chosen.durationUnit,
          instructions: chosen.instructRemark, frequency: chosen.frequency, ai_assisted: modified ? 'M' : 'Y'
        });
      } else {
        Object.assign(item, {
          dose: ai?.dosage || ai?.dose, duration: ai?.duration, duration_unit: ai?.duration_unit,
          instructions: ai?.instructions, frequency: ai?.frequency
        });
      }
      return item;
    });
    let nonAiRank = 99;
    selected.filter(m => !matchedNames.has(norm(m.drug))).forEach(m => {
      payload.push({
        medication: m.drug || '',
        dose: m.dose, duration: m.durationNo, duration_unit: m.durationUnit,
        instructions: m.instructRemark, frequency: m.frequency,
        rationale: 'N/A',
        rank: String(nonAiRank++),
        ai_assisted: 'N'
      });
    });
    return payload.length
      ? this.diagnosisService.saveManualTreatment({ visitUuid, medications: payload }).pipe(catchError(() => of(null)))
      : of(null);
  }

  completeVisit(visitUuid: string, patientUuid: string, provider: any): Observable<any> {
    return this.encounterService.postEncounter({
      patient: patientUuid,
      encounterType: 'bd1fbfaa-f5fb-4ebd-b75c-564506fc309e',
      encounterProviders: [
        { provider: provider?.uuid, encounterRole: '73bbb069-9781-4afc-a9d1-54b6b2270e03' }
      ],
      visit: visitUuid,
      encounterDatetime: new Date(Date.now() - 30000),
      obs: [
        { concept: '7a9cb7bc-9ab9-4ff0-ae82-7a1bd2cca93e', value: JSON.stringify(this.buildDoctorDetails(provider)) }
      ]
    }).pipe(tap(() => {
      // Turn: the visit is ended in notifyTurnAndEndVisit(), after Turn has answered.
      this.appointmentService.completeAppointment({ visitUuid }).subscribe({ error: () => {} });
      this.linkService.shortUrl(`/i/${visitUuid}`).subscribe({
        next: (res: ApiResponseModel) => {
          const hash = res?.data?.hash;
          if (hash) {
            this.visitService.postAttribute(visitUuid, {
              attributeType: '1e02db7e-e117-4b16-9a1e-6e583c3994da',
              value: `/i/${hash}`
            }).subscribe({ error: () => {} });
          }
        },
        error: () => {}
      });
    }));
  }

  /**
  * Turn only (same as the old visit summary): notify the patient on WhatsApp that the
  * prescription is ready, then end the visit. Turn saves the patient's held feedback before
  * it answers, and OpenMRS rejects encounters dated after the visit's stop time, so the visit
  * is ended only after Turn has answered. A failure is logged and does not affect the share.
  * @param {string} visitUuid - Visit whose prescription was shared
  * @param {boolean} resend - Update Prescription: send again even if already sent once
  */
  notifyTurnAndEndVisit(visitUuid: string, resend = false, onEnded?: () => void): void {
    if (!this.appConfigService.isTurnServerEnabled || !visitUuid) { return; }
    const endVisit = () => this.visitService.endVisit(visitUuid).subscribe({
      next: () => onEnded?.(),
      error: (err) => console.error(`[visit-summary-v2] could not end visit ${visitUuid} after prescription share`, err),
    });
    this.visitService.getVisitForPrescription(visitUuid).subscribe({
      next: (freshVisit) => this.mindmapService.notifyPrescriptionOnTurn(visitUuid, freshVisit, resend, endVisit),
      error: () => this.mindmapService.notifyPrescriptionOnTurn(visitUuid, undefined, resend, endVisit),
    });
  }

  private buildDoctorDetails(provider: any): any {
    const d: any = {};
    if (!provider) { return d; }
    const attrs: string[] = [
      doctorDetails.QUALIFICATION, doctorDetails.FONT_OF_SIGN, doctorDetails.WHATS_APP,
      doctorDetails.REGISTRATION_NUMBER, doctorDetails.CONSULTATION_LANGUAGE, doctorDetails.TYPE_OF_PROFESSION,
      doctorDetails.ADDRESS, doctorDetails.WORK_EXPERIENCE, doctorDetails.RESEARCH_EXPERIENCE,
      doctorDetails.TEXT_OF_SIGN, doctorDetails.SPECIALIZATION, doctorDetails.PHONE_NUMBER,
      doctorDetails.COUNTRY_CODE, doctorDetails.EMAIL_ID, doctorDetails.WORK_EXPERIENCE_DETAILS,
      doctorDetails.SIGNATURE_TYPE, doctorDetails.SIGNATURE
    ];
    d.name = provider.person?.display;
    d.uuid = provider.uuid;
    (provider.attributes || []).forEach((pattr: any) => {
      if (!pattr.voided && attrs.includes(pattr.attributeType?.display)) {
        d[pattr.attributeType.display] = pattr.value;
      }
    });
    return d;
  }

  private postObs(concept: string, patientUuid: string, encounterUuid: string, value: string): Observable<ObsModel> {
    return this.encounterService.postObs({
      concept,
      person: patientUuid,
      obsDatetime: new Date(),
      value,
      encounter: encounterUuid
    });
  }

  private writeObs(concept: string, patientUuid: string, encounterUuid: string, value: string, existingUuid?: string): Observable<ObsModel> {
    if (existingUuid) {
      return this.encounterService.updateObs(existingUuid, {
        concept, person: patientUuid, obsDatetime: new Date(), value, encounter: encounterUuid
      });
    }
    return this.postObs(concept, patientUuid, encounterUuid, value);
  }

  private assemble(
    visit: VisitModel,
    patient: PatientModel,
    appointment: ApiResponseModel | null,
    eyeImagesRes: ObsApiResponseModel,
    docsRes: ObsApiResponseModel,
    isNamcoDoctor: boolean
  ): CurrentVisitData {
    const encounters = visit.encounters || [];
    const clinicName = visit.location?.display || '';
    const visitStatus = this.getVisitStatus(encounters);
    const bpReadings = this.buildBpReadings(encounters);
    const vitals = this.buildVitals(encounters, bpReadings.length > 0);
    const { chiefComplaints, complaintDetails, associatedSymptoms } = this.parseCheckUpReason(encounters);
    const { generalExams, abdomenFindings } = this.parsePhysicalExam(encounters);
    const { patientHistory, familyHistory } = this.parseMedicalHistory(encounters);

    const primaryVisitNote = this.getOwnVisitNote(encounters);
    // A NAMCO doctor works in their own "Specialist Visit Note"; everyone else in the "Visit Note".
    const visitNote = isNamcoDoctor ? this.getSpecialistVisitNote(encounters) : primaryVisitNote;
    const referralEncounter = this.helper.checkIfEncounterExists(encounters, visitTypes.REFERRAL);
    const noteEncounterUuids = (isNamcoDoctor ? [visitNote?.uuid, referralEncounter?.uuid] : [visitNote?.uuid]).filter(Boolean) as string[];
    return {
      visitUuid: visit.uuid,
      visit,
      visitNoteExists: !!visitNote,
      visitNoteUuid: visitNote?.uuid || '',
      noteEncounterUuids,
      primaryVisitNoteExists: !!primaryVisitNote,
      primaryVisitNoteUuid: primaryVisitNote?.uuid || '',
      patientUuid: visit.patient?.uuid || '',
      specializations: ((this.appConfigService as any).specialization || []).map((s: any) => s.name).filter(Boolean),
      patient: this.buildPatient(patient, vitals, patientHistory),
      patientModel: patient,
      clinicName,
      appointmentDate: appointment?.data?.slotJsDate || '',
      // Turn: the exit survey holds the patient's WhatsApp feedback (saved before the doctor
      // shares), so only stopDatetime means the visit ended.
      visitEnded: environment.isTurnServer
        ? !!visit.stopDatetime
        : !!this.helper.checkIfEncounterExists(encounters, visitTypes.PATIENT_EXIT_SURVEY) || !!visit.stopDatetime,
      visitReferred: !!this.helper.checkIfEncounterExists(encounters, visitTypes.REFERRAL),
      visitCompleted: !!this.helper.checkIfEncounterExists(encounters, visitTypes.VISIT_COMPLETE),
      visitNoteProviderUuids: (visitNote?.encounterProviders || []).map((ep: any) => ep?.provider?.uuid).filter(Boolean),
      visitNoteDoctorName: this.helper.getVisitNoteDoctorName(visitNote),
      consultationDetails: this.buildConsultationDetails(visit, appointment, visitStatus, clinicName),
      chiefComplaints,
      complaintDetails,
      associatedSymptoms,
      patientHistory,
      familyHistory,
      vitals,
      diagnostics: this.buildDiagnostics(encounters),
      generalExams,
      abdomenFindings,
      eyeImages: this.buildImageSources(eyeImagesRes, visit.uuid, ncdPhotoObsUuids(encounters)),
      additionalNote: this.appConfigService.patient_visit_summary?.notes_section
        ? ((visit.attributes || []).find((a: any) => a.attributeType?.display === 'AdditionalNote')?.value || '')
        : '',
      documents: this.buildDocuments(docsRes, visit.uuid),
      ncdScreening: this.appConfigService.ncd_section ? parseNcdScreening(encounters) : null,
      bpReadings
    };
  }

  private buildPatient(patient: PatientModel, vitals: VitalCell[], patientHistory: DetailRow[]): Patient {
    const p: any = patient.person;
    const name = [p?.preferredName?.givenName, p?.preferredName?.middleName, p?.preferredName?.familyName]
      .filter(Boolean).join(' ').trim();

    const weightVital = vitals.find(v => /weight/i.test(v.label));
    const allergyRow = patientHistory.find(r => /allergies/i.test(r.label));
    const pregnancyRow = patientHistory.find(r => /pregnan/i.test(r.label));

    const allergyNames = this.parseAllergyNames(allergyRow?.value);
    const contactNo = this.personAttr(patient, 'Telephone Number');
    const gender = this.mapGender(p?.gender);
    const isMale = gender === 'Male';
    const abhaEnabled = !!this.appConfigService?.abha_section;

    const pregnancy = pregnancyRow?.value || '';
    const isPregnant = !isMale && /\bpregnant\b/i.test(pregnancy) && !/\bno[nt]?\b/i.test(pregnancy);

    return {
      name: name || (p?.display || ''),
      gender,
      tag: isPregnant ? 'Pregnant' : '',
      openMrsId: this.patientIdentifier(patient, 'OpenMRS ID'),
      avatar: `${this.baseURL}/personimage/${p?.uuid}`,
      age: (p?.birthdate && getAge(p.birthdate)) || (p?.age != null ? `${p.age} years` : ''),
      weight: weightVital?.value ? `${weightVital.value}Kg` : '',
      allergies: allergyNames.slice(0, 2),
      extraAllergiesCount: Math.max(allergyNames.length - 2, 0),
      abhaNumber: abhaEnabled ? this.patientIdentifierCI(patient, 'abha number') : '',
      abhaAddress: abhaEnabled ? this.patientIdentifierCI(patient, 'abha address') : '',
      pregnancy: isPregnant ? pregnancy : '',
      contactNo: contactNo !== 'NA' ? contactNo : '',
      occupation: this.valOrEmpty(this.personAttr(patient, 'occupation')),
      dateOfBirth: this.formatDate(p?.birthdate),
      allAllergies: allergyNames.map(n => ({ name: n, severe: false })),
      contacts: contactNo !== 'NA' ? [{ no: contactNo, type: 'call' }] : [],
      address: this.buildAddress(p?.preferredAddress),
      other: this.buildOther(patient)
    };
  }

  private buildAddress(addr: any): DetailRow[] {
    if (!addr) { return []; }
    const enabledFields = this.enabledPatientRegFields();
    const rows: { field: string; label: string; value: any }[] = [
      { field: 'Household Number', label: 'Household number', value: addr.address6 },
      { field: 'Corresponding Address 1', label: 'Corresponding address 1', value: addr.address1 },
      { field: 'Corresponding Address 2', label: 'Corresponding address 2', value: addr.address2 },
      { field: 'Block', label: 'Block', value: addr.address3 },
      { field: 'Village/Town/City', label: 'Village/Town/City', value: addr.cityVillage },
      { field: 'District', label: 'District', value: addr.countyDistrict },
      { field: 'State', label: 'State', value: addr.stateProvince },
      { field: 'Country', label: 'Country', value: addr.country },
      { field: 'Postal Code', label: 'Postal Code', value: addr.postalCode }
    ];
    return rows
      .filter(r => enabledFields.has(r.field) && r.value)
      .map(r => ({ label: r.label, value: String(r.value) }));
  }

  /** Names of the patient registration fields enabled in the app config (old checkPatientRegField). */
  private enabledPatientRegFields(): Set<string> {
    const config: any = this.appConfigService.patient_registration || {};
    const names = Object.keys(config).reduce((all: string[], group: string) =>
      all.concat((config[group] || []).filter((f: any) => f.is_enabled).map((f: any) => f.name)), []);
    return new Set(names);
  }

  private buildOther(patient: PatientModel): DetailRow[] {
    const enabledFields = this.enabledPatientRegFields();
    // field (registration config name) / label / person attribute type
    const rows: { field: string; label: string; attr: string }[] = [
      { field: 'Occupation', label: 'Occupation', attr: 'occupation' },
      { field: 'Education', label: 'Education', attr: 'Education Level' },
      { field: 'National ID', label: 'National ID', attr: 'NationalID' },
      { field: 'Economic Category', label: 'Economic Category', attr: 'Economic Status' },
      { field: 'Social Category', label: 'Social Category', attr: 'Caste' },
      { field: 'TMH Case Number', label: 'TMH Case Number', attr: 'TMH Case Number' },
      { field: 'Discipline', label: 'Discipline', attr: 'Discipline' },
      { field: 'Department', label: 'Department', attr: 'Department' },
      { field: 'Relative Phone Number', label: 'Relative Phone Number', attr: 'Relative Phone Number' }
    ];
    return rows
      .filter(r => enabledFields.has(r.field))
      .map(r => ({ label: r.label, value: this.personAttr(patient, r.attr) }))
      .filter(r => r.value && r.value !== 'NA');
  }

  private buildConsultationDetails(
    visit: VisitModel, appointment: ApiResponseModel | null, visitStatus: string, clinicName: string
  ): DetailRow[] {
    const apptDate = appointment?.data?.slotJsDate;
    return [
      { label: 'Visit ID', value: this.maskVisitId(visit.uuid) },
      { label: 'Appointment on', value: apptDate ? this.formatDate(apptDate) : 'No appointment' },
      { label: 'Visit created', value: this.formatDateTime(visit.startDatetime) },
      { label: 'Status', value: visitStatus, highlight: visitStatus === visitTypes.PRIORITY_VISIT, 
        success: [
          visitTypes.AWAITING_VISIT, visitTypes.IN_PROGRESS_VISIT, visitTypes.COMPLETED_VISIT, visitTypes.ENDED_VISIT
        ].includes(visitStatus)
      },
      { label: 'Visit uploaded', value: this.formatDateTime((visit as any).dateCreated) },
      { label: 'Location', value: this.titleCase(clinicName) },
      { label: 'Provided by', value: this.getVisitProviderName(visit.encounters || []) }
    ];
  }

  private getVisitProviderName(encounters: EncounterModel[]): string {
    const adultInitial = encounters.find(e => e.display?.match(visitTypes.ADULTINITIAL) !== null && e.encounterProviders?.length);
    const name = adultInitial?.encounterProviders[0]?.provider?.person?.display;
    return name ? `Nurse : ${name}` : 'NA';
  }

  private getVisitStatus(encounters: EncounterModel[]): string {
    // Turn: an exit survey is only the patient's feedback, not the visit ending.
    if (!environment.isTurnServer && this.helper.checkIfEncounterExists(encounters, visitTypes.PATIENT_EXIT_SURVEY)) { return visitTypes.ENDED_VISIT; }
    if (this.helper.checkIfEncounterExists(encounters, visitTypes.VISIT_COMPLETE)) { return visitTypes.COMPLETED_VISIT; }
    if (this.helper.checkIfEncounterExists(encounters, visitTypes.VISIT_NOTE)) { return visitTypes.IN_PROGRESS_VISIT; }
    if (this.helper.checkIfEncounterExists(encounters, visitTypes.FLAGGED)) { return visitTypes.PRIORITY_VISIT; }
    if (this.helper.checkIfEncounterExists(encounters, visitTypes.ADULTINITIAL) ||
        this.helper.checkIfEncounterExists(encounters, visitTypes.VITALS)) { return visitTypes.AWAITING_VISIT; }
    return '';
  }

  private buildVitals(encounters: EncounterModel[], hideBp = false): VitalCell[] {
    const vitalObs = this.getVitalObs(encounters);
    const config: VitalModel[] = [...(this.appConfigService.patient_vitals || [])];
    return config.filter(v => !(hideBp && [conceptIds.conceptBpSystolic, conceptIds.conceptBpDiastolic].includes(v.uuid))).map(v => {
      const value = this.getObsValue(v.uuid, v.key, vitalObs, config);
      return {
        label: v.name,
        value: value ?? (/blood\s*group/i.test(v.name || '') ? 'NA' : '')
      };
    });
  }

  /**
  * NCD: BP Reading 1..3 + Final Reading. The SBP/DBP obs on the Vitals encounter carry the reading
  * number in their comment ("1", "2", "3"); the highest number is the final reading.
  * Empty for a normal single-reading visit (no comment) or when the NCD feature is off.
  */
  private buildBpReadings(encounters: EncounterModel[]): VitalCell[] {
    if (!this.appConfigService.ncd_section) { return []; }
    const readings: { [n: number]: { sbp?: any; dbp?: any } } = {};
    this.getVitalObs(encounters).forEach(o => {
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

  /** Diagnostic test results — recorded on the Vitals encounter, configured via Admin > Diagnostics. */
  private buildDiagnostics(encounters: EncounterModel[]): VitalCell[] {
    if (!this.appConfigService.patient_diagnostics_section) { return []; }
    const vitalObs = this.getVitalObs(encounters);
    const config: VitalModel[] = [...(this.appConfigService.patient_diagnostics || [])];
    // HbA1c and RBS drive the NCD flow, so they stand out on visits with NCD screening data.
    const hasNcdData = !!this.appConfigService.ncd_section && encounters.some(isNcdScreeningEncounter);
    const isNcdTest = (d: VitalModel) => d.name === 'HbA1c' || d.key === 'random_blood_sugar';
    return config.map(d => ({
      label: d.name,
      value: this.getObsValue(d.uuid, d.key, vitalObs, config) || 'No information',
      bold: d.name === 'HbA1c',
      highlight: hasNcdData && isNcdTest(d)
    }));
  }

  private getVitalObs(encounters: EncounterModel[]): ObsModel[] {
    const enc = encounters.find(e => e.encounterType?.display === visitTypes.VITALS);
    return enc?.obs || [];
  }

  private getObsValue(uuid: string, key: string, vitalObs: ObsModel[], config: VitalModel[]): any {
    const v = vitalObs.find(e => e.concept?.uuid === uuid);
    const value: any = v?.value ? (typeof v.value === 'object' ? (v.value as any)?.display : v.value) : null;
    if (!value && key === 'bmi') {
      return calculateBMI(config, vitalObs);
    }
    if (value && key && key.toLowerCase().includes('temp')) {
      const converted = convertCelsiusToFahrenheit(parseFloat(value));
      return converted !== null ? converted : value;
    }
    return value;
  }

 
  private getObsText(obs: ObsModel): string {
    const value = this.visitService.getData(obs)?.value;
    if (typeof value !== 'string') { return value; }
    return value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  }

  private parseCheckUpReason(encounters: EncounterModel[]): {
    chiefComplaints: string[]; complaintDetails: ComplaintDetail[]; associatedSymptoms: SymptomGroup[];
  } {
    const chiefComplaints: string[] = [];
    const complaintDetails: ComplaintDetail[] = [];
    const associatedSymptoms: SymptomGroup[] = [];

    encounters.forEach((enc: EncounterModel) => {
      if (enc.encounterType?.display !== visitTypes.ADULTINITIAL) { return; }
      enc.obs.forEach((obs: ObsModel) => {
        if (obs.concept?.display !== visitTypes.CURRENT_COMPLAINT) { return; }
        const parsed = this.getObsText(obs);
        if (!parsed) { return; }
        const currentComplaint = parsed.split('<b>');
        for (let i = 0; i < currentComplaint.length; i++) {
          if (!currentComplaint[i] || currentComplaint[i].length <= 1) { continue; }
          const obs1 = currentComplaint[i].split('<');
          if (!obs1[0].match(visitTypes.ASSOCIATED_SYMPTOMS)) {
            chiefComplaints.push(obs1[0]);
          }
          const splitByBr = currentComplaint[i].split('<br/>');
          if (splitByBr[0].includes(visitTypes.ASSOCIATED_SYMPTOMS)) {
            for (let j = 1; j < splitByBr.length; j = j + 2) {
              if (splitByBr[j] && splitByBr[j].trim().length > 1) {
                associatedSymptoms.push({
                  label: splitByBr[j].replace('• ', '').replace(' -', ''),
                  text: (splitByBr[j + 1] || '').trim()
                });
              }
            }
          } else {
            const rows: DetailRow[] = [];
            for (let k = 1; k < splitByBr.length; k++) {
              if (splitByBr[k] && splitByBr[k].trim().length > 1) {
                const splitByDash = splitByBr[k].split('-');
                const processed = splitByDash.slice(1).join('-').split('.').map((itemList: string) => {
                  const splitByHyphen = itemList.split(' - ');
                  const value = splitByHyphen.pop() || '';
                  splitByHyphen.push(value);
                  return splitByHyphen.join(' - ');
                });
                rows.push({ label: splitByDash[0].replace('• ', ''), value: processed.join('. ').trim() });
              }
            }
            complaintDetails.push({ title: splitByBr[0].replace('</b>:', ''), rows });
          }
        }
      });
    });

    return { chiefComplaints, complaintDetails, associatedSymptoms };
  }

  private parsePhysicalExam(encounters: EncounterModel[]): { generalExams: DetailRow[]; abdomenFindings: string[] } {
    const generalExams: DetailRow[] = [];
    const abdomenFindings: string[] = [];

    encounters.forEach((enc: EncounterModel) => {
      if (enc.encounterType?.display !== visitTypes.ADULTINITIAL) { return; }
      enc.obs.forEach((obs: ObsModel) => {
        if (obs.concept?.display !== 'PHYSICAL EXAMINATION') { return; }
        const parsed = this.getObsText(obs)?.replace(new RegExp('<br/>►', 'g'), '');
        if (!parsed) { return; }
        const physicalExam = parsed.split('<b>');
        for (let i = 0; i < physicalExam.length; i++) {
          if (!physicalExam[i]) { continue; }
          const splitByBr = physicalExam[i].split('<br/>');
          if (splitByBr[0].includes('Abdomen')) {
            for (let k = 1; k < splitByBr.length; k++) {
              if (splitByBr[k].trim()) { abdomenFindings.push(splitByBr[k].replace('• ', '')); }
            }
          } else {
            for (let k = 1; k < splitByBr.length; k++) {
              if (splitByBr[k].trim()) {
                const splitByDash = splitByBr[k].split('-');
                generalExams.push({
                  label: splitByDash[0].replace('• ', ''),
                  value: splitByDash.slice(1).join('-').trim()
                });
              }
            }
          }
        }
      });
    });

    return { generalExams, abdomenFindings };
  }

  private parseMedicalHistory(encounters: EncounterModel[]): { patientHistory: DetailRow[]; familyHistory: DetailRow[] } {
    const patientHistory: DetailRow[] = [];
    const familyHistory: DetailRow[] = [];

    encounters.forEach((enc: EncounterModel) => {
      if (enc.encounterType?.display !== visitTypes.ADULTINITIAL) { return; }
      enc.obs.forEach((obs: ObsModel) => {
        if (obs.concept?.display === visitTypes.MEDICAL_HISTORY) {
          const parsed = this.getObsText(obs)?.split('<br/>') || [];
          parsed.forEach((line: string) => {
            if (!line) { return; }
            const splitByDash = line.split('-');
            patientHistory.push({
              label: splitByDash[0].replace('• ', '').trim(),
              value: splitByDash.slice(1).join('-').trim()
            });
          });
        }
        if (obs.concept?.display === visitTypes.FAMILY_HISTORY) {
          const parsed = this.getObsText(obs)?.split('<br/>') || [];
          parsed.forEach((line: string) => {
            if (!line) { return; }
            if (line.includes(':')) {
              const splitByColon = line.split(':');
              const splitByDot = splitByColon[1].trim().split('•');
              splitByDot.forEach((element: string) => {
                if (element.trim()) {
                  const splitByComma = element.split(',');
                  familyHistory.push({
                    label: (splitByComma.shift() || '').trim(),
                    value: splitByComma.length ? splitByComma.toString().trim() : ' '
                  });
                }
              });
            } else {
              familyHistory.push({ label: line.replace('•', '').trim(), value: '' });
            }
          });
        }
      });
    });

    return { patientHistory, familyHistory };
  }

  private buildImageSources(res: ObsApiResponseModel, visitUuid: string, exclude: Set<string> = new Set()): ImageItem[] {
    return (res.results || [])
      .filter(obs => obs.encounter?.visit?.uuid === visitUuid && !exclude.has(obs.uuid))
      .map(obs => ({ src: `${this.baseURL}/obs/${obs.uuid}/value`, comment: obs.comment || '' }));
  }

  private buildDocuments(res: ObsApiResponseModel, visitUuid: string): DocItem[] {
    return (res.results || [])
      .filter(obs => obs.encounter?.visit?.uuid === visitUuid)
      .map(obs => ({ type: 'image' as const, src: `${this.baseURL}/obs/${obs.uuid}/value`, comment: obs.comment || '' }));
  }

  private personAttr(patient: PatientModel, attrType: string): string {
    let val = 'NA';
    patient?.person?.attributes?.forEach((attr: any) => {
      if (attr.attributeType?.display === attrType) { val = attr.value; }
    });
    return val;
  }

  private patientIdentifierCI(patient: PatientModel, identifierType: string): string {
    return patient?.identifiers?.find(
      (idf: any) => idf.identifierType?.display?.toLowerCase() === identifierType
    )?.identifier || '';
  }

  private patientIdentifier(patient: PatientModel, identifierType: string): string {
    let identifier = '';
    patient?.identifiers?.forEach((idf: any) => {
      if (idf.identifierType?.display === identifierType) { identifier = idf.identifier; }
    });
    return identifier;
  }

  private parseAllergyNames(value?: string): string[] {
    if (!value || /no known/i.test(value)) { return []; }
    return value.split(',').map(s => s.trim()).filter(Boolean);
  }

  private mapGender(gender?: string): string {
    if (!gender) { return ''; }
    const g = gender.toUpperCase();
    if (g === 'M' || g === 'MALE') { return 'Male'; }
    if (g === 'F' || g === 'FEMALE') { return 'Female'; }
    if (g === 'O' || g === 'OTHER') { return 'Other'; }
    return gender;
  }

  private valOrEmpty(v: string): string {
    return v && v !== 'NA' ? v : '';
  }

  private maskVisitId(uuid: string): string {
    if (!uuid) { return ''; }
    return uuid.replace(uuid.substring(0, uuid.length - 4), '*****').toUpperCase();
  }

  private titleCase(s: string): string {
    return (s || '').replace(/\w\S*/g, t => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase());
  }

  private formatDate(d: any): string {
    if (!d) { return ''; }
    const date = new Date(d);
    if (isNaN(date.getTime())) { return ''; }
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  private formatDateTime(d: any): string {
    if (!d) { return ''; }
    const date = new Date(d);
    if (isNaN(date.getTime())) { return ''; }
    return date.toLocaleString('en-US', {
      month: 'short', day: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true
    });
  }
}
