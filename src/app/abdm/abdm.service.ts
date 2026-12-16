import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { environment } from 'src/environments/environment';
import { AppConfigService } from '../services/app-config.service';
import { VisitService } from '../services/visit.service';
import { PatientModel, VisitAttributeModel } from '../model/model';
import { isFeaturePresent } from '../utils/utility-functions';
import {
  ABDM_API,
  ABDM_M2_FEATURE,
  ABDM_DOCTOR_DOCUMENT,
  ABDM_VISIT_ATTRIBUTE_TYPES,
  ABHA_IDENTIFIER_TYPES,
  DEFAULT_ABHA_ADDRESS_SUFFIX,
} from './abdm.constants';
import { AbdmCareContextData, AbdmDoctorDocument, AbdmLinkVisitParams } from './abdm.models';
import { VisitCareContextComponent } from './visit-care-context/visit-care-context.component';

/**
 * Single entry point for ABDM M2 (care-context linking / HI types) in the doctor webapp.
 *
 * Usage from a page:
 *  1. resolveAbhaDetails(patient, visit.attributes)   - after the patient is loaded
 *  2. selectHiTypes(careContextData)                  - before the share-prescription confirm
 *  3. linkVisitToABDM({ visit, patient, encounterUuid, hiTypes }) - after the visit-complete encounter
 *  4. <app-abdm-doctor-documents> in the doctor note - upload/list/delete PDFs ("Health Document")
 */
@Injectable({
  providedIn: 'root'
})
export class AbdmService {
  private readonly baseURLAbha: string = environment.abhaURL;
  private readonly baseURL: string = environment.baseURL;

  constructor(
    private http: HttpClient,
    private dialog: MatDialog,
    private appConfigService: AppConfigService,
    private visitService: VisitService
  ) { }

  /**
   * ABHA switch: the admin config "ABHA section" (abha_section).
   * Only resolveAbhaDetails() uses it on its own, because the patient header shows the ABHA number/address too.
   */
  get isEnabled(): boolean {
    return !!this.appConfigService.abha_section;
  }

  /**
   * ABDM M2 switch: abha_section on AND 'abdmM2' in FEATURES_LIST.
   * Gates the HI-type popup (selectHiTypes), linkVisitToABDM() and the doctor's additional documents.
   */
  get isM2Enabled(): boolean {
    return this.isEnabled && isFeaturePresent(ABDM_M2_FEATURE);
  }

  // ---------------------------------------------------------------------------
  // ABHA details
  // ---------------------------------------------------------------------------

  /**
   * Populate patient.person.abhaNumber / abhaAddress from patient identifiers
   * (the visit's ABHA_ADDRESS_ASSOCIATED attribute takes priority for the address).
   * @param {PatientModel} patient - Patient to update (mutated in place)
   * @param {VisitAttributeModel[]} visitAttributes - Attributes of the current visit
   */
  resolveAbhaDetails(patient: PatientModel, visitAttributes: VisitAttributeModel[] = []): void {
    if (!this.isEnabled || !patient?.person) return;

    const identifier = (type: string) => patient.identifiers
      ?.find((v) => v.identifierType?.display?.toLowerCase() === type)?.identifier;
    const visitAbhaAddress = visitAttributes
      ?.find((attr) => attr.attributeType?.display === ABDM_VISIT_ATTRIBUTE_TYPES.ABHA_ADDRESS_ASSOCIATED)?.value;

    const abhaNumber = identifier(ABHA_IDENTIFIER_TYPES.ABHA_NUMBER);
    patient.person.abhaNumber = abhaNumber;
    // Address must really exist (visit attribute or patient identifier) - it is not derived from the number.
    patient.person.abhaAddress = this.normalizeAbhaAddress(
      visitAbhaAddress || identifier(ABHA_IDENTIFIER_TYPES.ABHA_ADDRESS)
    );
  }

  /**
   * Whether the patient can be linked to ABDM: ABDM M2 enabled (isM2Enabled) AND patient has
   * both an ABHA number and an ABHA address. Gates the HI-type popup and the linking.
   * @param {PatientModel} patient - Patient
   */
  canLinkPatient(patient: PatientModel): boolean {
    const { abhaNumber, abhaAddress } = this.getLinkIdentifiers(patient);
    return this.isM2Enabled && !!abhaNumber && !!abhaAddress;
  }

  // ---------------------------------------------------------------------------
  // HI type selection popup
  // ---------------------------------------------------------------------------

  /**
   * Open the care-context popup so the doctor can pick which HI types to push to ABDM.
   * Emits:
   *  - selected HI types, when the doctor clicks "Send Data"
   *  - [] when ABDM is not applicable (M2 disabled / patient cannot be linked / skipped) - share continues
   *  - null when the doctor closes the popup - caller should abort sharing
   * @param {AbdmCareContextData} data - Visit data to preview in the popup
   * @param {boolean} skip - Pass true to bypass the popup (e.g. visit already completed)
   */
  selectHiTypes(data: AbdmCareContextData, skip = false): Observable<string[] | null> {
    if (skip || !this.canLinkPatient(data?.patient)) {
      return of([]);
    }
    // Load the doctor uploaded documents for the "Health Document" tab unless the caller passed them
    const docs$ = data.doctorUploadedDocs
      ? of(data.doctorUploadedDocs)
      : this.getDoctorDocuments(data.patient?.uuid, data.visit?.uuid).pipe(catchError(() => of([])));

    return docs$.pipe(
      switchMap((doctorUploadedDocs) => this.dialog.open(VisitCareContextComponent, {
        panelClass: 'modal-lg',
        data: { ...data, doctorUploadedDocs },
        hasBackdrop: true,
        disableClose: true
      }).afterClosed()),
      map((res: { selectedTabs?: string[] } | undefined) => res?.selectedTabs ?? null)
    );
  }

  // ---------------------------------------------------------------------------
  // Doctor uploaded documents ("Health Document" HI type)
  // ---------------------------------------------------------------------------

  /**
   * Get the PDFs the doctor uploaded for a visit
   * @param {string} patientUuid - Patient uuid
   * @param {string} visitUuid - Visit uuid (only obs of this visit are returned)
   */
  getDoctorDocuments(patientUuid: string, visitUuid: string): Observable<AbdmDoctorDocument[]> {
    if (!patientUuid || !visitUuid) return of([]);
    const url = `${this.baseURL}/obs?patient=${patientUuid}&concept=${ABDM_DOCTOR_DOCUMENT.CONCEPT_UUID}`
      + `&v=custom:(uuid,display,concept:(display),encounter:(uuid,visit:(uuid)))`;
    return this.http.get<{ results: any[] }>(url).pipe(
      map((res) => (res?.results ?? [])
        .filter((obs) => obs?.encounter?.visit?.uuid === visitUuid)
        .map((obs) => this.toDoctorDocument(obs)))
    );
  }

  /**
   * Upload a PDF as a complex obs on the visit-note encounter
   * @param {File} file - PDF file
   * @param {string} patientUuid - Patient (person) uuid
   * @param {string} encounterUuid - Visit-note encounter uuid
   */
  uploadDoctorDocument(file: File, patientUuid: string, encounterUuid: string): Observable<AbdmDoctorDocument> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('name', file.name);
    formData.append('json', JSON.stringify({
      obsDatetime: new Date().toISOString(),
      person: patientUuid,
      concept: ABDM_DOCTOR_DOCUMENT.CONCEPT_UUID,
      encounter: encounterUuid
    }));
    return this.http.post<any>(`${this.baseURL}/obs`, formData).pipe(
      map((obs) => this.toDoctorDocument(obs))
    );
  }

  /**
   * Delete a doctor uploaded document
   * @param {string} obsUuid - Obs uuid of the document
   */
  deleteDoctorDocument(obsUuid: string): Observable<any> {
    return obsUuid ? this.http.delete(`${this.baseURL}/obs/${obsUuid}`) : of(false);
  }

  /**
   * Validate a picked file against the allowed type/size. Returns an error message or null.
   * @param {File} file - Picked file
   */
  validateDoctorDocument(file: File): string | null {
    if (!file) return 'No file selected';
    const name = file.name.toLowerCase();
    if (!ABDM_DOCTOR_DOCUMENT.ALLOWED_EXTENSIONS.some((ext) => name.endsWith(ext))) {
      return `Invalid file type. Allowed types: ${ABDM_DOCTOR_DOCUMENT.ALLOWED_EXTENSIONS.join(', ')}`;
    }
    if (file.size > ABDM_DOCTOR_DOCUMENT.MAX_FILE_SIZE) {
      return `File size exceeds the maximum limit of ${ABDM_DOCTOR_DOCUMENT.MAX_FILE_SIZE / (1024 * 1024)}MB`;
    }
    return null;
  }

  private toDoctorDocument(obs: any): AbdmDoctorDocument {
    const conceptName = obs?.concept?.display ?? '';
    return {
      uuid: obs?.uuid,
      src: `${this.baseURL}/obs/${obs?.uuid}/value`,
      section: conceptName,
      fileName: (obs?.display ?? '').replace(`${conceptName}: `, '') || ABDM_DOCTOR_DOCUMENT.DEFAULT_FILE_NAME
    };
  }

  // ---------------------------------------------------------------------------
  // Linking
  // ---------------------------------------------------------------------------

  /**
   * Mark the visit as not-yet-linked (isABDMLinked = false) and post the care context with the
   * selected HI types to the ABHA backend. Fire-and-forget; errors are only logged.
   * @param {AbdmLinkVisitParams} params - Visit, patient, visit-complete encounter uuid and HI types
   */
  linkVisitToABDM(params: AbdmLinkVisitParams): void {
    const { visit, patient, encounterUuid, hiTypes } = params;
    if (!visit?.uuid || !this.canLinkPatient(patient)) return;

    const { abhaNumber, abhaAddress, mobileNumber } = this.getLinkIdentifiers(patient);
    this.visitService.postAttribute(visit.uuid, {
      attributeType: ABDM_VISIT_ATTRIBUTE_TYPES.IS_ABDM_LINKED,
      value: false,
    }).pipe(
      switchMap(() => this.postCareContext({
        openMRSID: this.getIdentifier(patient, 'OpenMRS ID'),
        mobileNumber,
        visitUUID: visit.uuid,
        name: patient?.person?.display,
        gender: patient?.person?.gender,
        abhaNumber,
        abhaAddress,
        yearOfBirth: patient?.person?.birthdate ? Number(patient.person.birthdate.substring(0, 4)) : null,
        startDateTime: visit.startDatetime,
        encounterUUID: encounterUuid,
        personDisplay: patient?.person?.display,
        hiTypes: hiTypes ?? []
      }))
    ).subscribe({
      error: (err) => console.error('ABDM: failed to link visit care context', err)
    });
  }

  // ---------------------------------------------------------------------------
  // ABHA backend API
  // ---------------------------------------------------------------------------

  /**
   * Post visit care context to ABDM
   * @param {any} payload - Care context payload
   */
  postCareContext(payload: any): Observable<any> {
    return this.http.post(`${this.baseURLAbha}${ABDM_API.POST_CARE_CONTEXT}`, payload);
  }

  /**
   * Get care contexts linked for a visit
   * @param {string} visitUuid - Visit uuid
   */
  getVisitCareContext(visitUuid: string): Observable<any> {
    return this.http.post(`${this.baseURLAbha}${ABDM_API.VISIT_CARE_CONTEXT}`, { visitUUID: visitUuid });
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private getLinkIdentifiers(patient: PatientModel) {
    const mobile = patient?.person?.attributes
      ?.find((attr) => attr.attributeType?.display === 'Telephone Number')?.value;
    return {
      abhaNumber: patient?.person?.abhaNumber?.replace(/-/g, '') || undefined,
      abhaAddress: patient?.person?.abhaAddress || undefined,
      mobileNumber: mobile && mobile !== 'NA' ? mobile : undefined,
    };
  }

  private getIdentifier(patient: PatientModel, type: string): string {
    return patient?.identifiers?.find((idf) => idf.identifierType?.display === type)?.identifier ?? '';
  }

  private normalizeAbhaAddress(address: string): string {
    if (!address) return undefined;
    const suffix: string = (environment as any).abhaAddressSuffix || DEFAULT_ABHA_ADDRESS_SUFFIX;
    return address.includes('@') ? address : `${address}${suffix}`;
  }
}
