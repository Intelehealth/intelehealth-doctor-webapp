import { Injectable } from "@angular/core";
import { HttpClient, HttpHeaders } from "@angular/common/http";
import { Observable, Subject } from "rxjs";
import { environment } from "../../environments/environment";
import { visitTypes } from "src/config/constant";

@Injectable({
  providedIn: "root",
})
export class VisitService {

  private baseURL = environment.baseURL;
  private baseURLMindmap = environment.mindmapURL;
  public isVisitSummaryShow: boolean = false;
  public isHelpButtonShow: boolean = false;
  public triggerAction: Subject<any> = new Subject();
  public chatVisitId: string;

  constructor(private http: HttpClient) { }

  /**
  * Get visit
  * @param {string} uuid - Visit uuid
  * @return {Observable<any>}
  */
  getVisit(uuid): Observable<any> {
    // tslint:disable-next-line:max-line-length
    const url = `${this.baseURL}/visit/${uuid}?includeInactive=false&v=custom:(uuid,patient:(uuid,identifiers:(identifier,identifierType:(name,uuid,display)),person:(display,gender,age,birthdate)),location:(display),encounters:(display,encounterDatetime,voided,encounterType:(display),encounterProviders),attributes)`;
    return this.http.get(url);
  }

  /**
  * Turn-server only: full visit representation the Turn prescription PDF is built
  * from, sent along with the Turn notify call so Turn builds the PDF from this
  * payload instead of re-reading OpenMRS right after the encounter was created.
  * @param {string} uuid - Visit uuid
  * @return {Observable<any>}
  */
  getVisitForPrescription(uuid: string): Observable<any> {
    // Must match turn-io/prescription/openmrs.js's VISIT_CUSTOM_REP exactly.
    const v =
      "custom:(uuid,location:(display)," +
      "patient:(uuid,identifiers:(identifier,identifierType:(name,display))," +
      "person:(display,gender,age,birthdate,preferredName:(givenName,middleName,familyName)," +
      "attributes:(value,attributeType:(display,uuid)),preferredAddress:(address1,address2,cityVillage,countyDistrict,stateProvince,postalCode)))," +
      "encounters:(encounterDatetime,encounterType:(uuid,display)," +
      "obs:(uuid,display,value,concept:(uuid,display),groupMembers:(uuid,display,value,concept:(uuid,display)))," +
      "encounterProviders:(provider:(uuid,display,attributes:(value,attributeType:(display))))))";
    const url = `${this.baseURL}/visit/${uuid}?v=${v}`;
    return this.http.get(url);
  }

  /**
  * Get visits for a patient
  * @param {string} id - Patient uuid
  * @return {Observable<any>}
  */
  recentVisits(id): Observable<any> {
    const url = `${this.baseURL}/visit?patient=${id}&v=full`;
    return this.http.get(url);
  }

  /**
  * Get visit
  * @param {string} uuid - Visit uuid
  * @param {string} v - response version format
  * @return {Observable<any>}
  */
  fetchVisitDetails(
    uuid,
    v = "custom:(location:(display),uuid,display,startDatetime,dateCreated,stopDatetime,encounters:(display,uuid,encounterDatetime,encounterType:(display),obs:(display,uuid,value,comment,concept:(uuid,display)),encounterProviders:(display,provider:(uuid,attributes,person:(uuid,display,gender,age)))),patient:(uuid,identifiers:(identifier,identifierType:(name,uuid,display)),attributes,person:(display,gender,age)),attributes)"
  ): Observable<any> {
    // tslint:disable-next-line:max-line-length
    const url = `${this.baseURL}/visit/${uuid}?v=${v}`;
    return this.http.get(url);
  }

  /**
  * Get visit
  * @param {string} uuid - Visit uuid
  * @param {string} v - response version format
  * @return {Observable<any>}
  */
  fetchVisitDetails2(
    uuid: string,
    v: string = "custom:(location:(display),uuid,display,startDatetime,dateCreated,stopDatetime,encounters:(display,uuid,encounterDatetime,encounterType:(display),obs:(display,uuid,value,comment,concept:(uuid,display)),encounterProviders:(display,provider:(uuid,attributes,person:(uuid,display,gender,age)))),patient:(uuid,identifiers:(identifier,identifierType:(name,uuid,display)),attributes,person:(display,gender,age)),attributes)"
  ): Observable<any> {
    // tslint:disable-next-line:max-line-length
    let headers: HttpHeaders = new HttpHeaders();
    headers = headers.append('Authorization', 'Basic ' + environment.externalPrescriptionCred);
    const url = `${this.baseURL}/visit/${uuid}?v=${v}`;
    return this.http.get(url, { headers });
  }

  /**
  * Get visit
  * @param {string} uuid - Visit uuid
  * @param {string} v - response format
  * @return {Observable<any>}
  */
  fetchVisitPatient(uuid: string, v: string = "custom:(uuid,patient:(attributes,identifiers:(identifier,identifierType:(name,uuid,display))))"): Observable<any> {
    let headers: HttpHeaders = new HttpHeaders();
    headers = headers.append('Authorization', 'Basic ' + environment.externalPrescriptionCred);
    const url = `${this.baseURL}/visit/${uuid}?v=${v}`;
    return this.http.get(url, { headers });
  }

  /**
  * Get visit
  * @param {string} uuid - Visit uuid
  * @param {string} v - response version format
  * @return {Observable<any>}
  */
  getVisitDetails(
    uuid: string,
    v: string = "custom:(location:(display),uuid,display,startDatetime,stopDatetime,encounters:(display,uuid,encounterDatetime,encounterType:(display),obs:(display,uuid,value),encounterProviders:(display,provider:(uuid,person:(uuid,display,gender,age),attributes))),patient:(uuid,identifiers:(identifier,identifierType:(name,uuid,display)),person:(display,gender,age)))"
  ): Observable<any> {
    // tslint:disable-next-line:max-line-length
    const url = `${this.baseURL}/visit/${uuid}?v=${v}`;
    return this.http.get(url);
  }

  /**
  * Get visit attributes
  * @param {string} visitId - Visit uuid
  * @return {Observable<any>}
  */
  getAttribute(visitId): Observable<any> {
    const url = `${this.baseURL}/visit/${visitId}/attribute`;
    return this.http.get(url);
  }

  /**
  * Post visit attribute
  * @param {string} visitId - Visit uuid
  * @param {any} json - Attribute payload
  * @return {Observable<any>}
  */
  postAttribute(visitId, json): Observable<any> {
    const url = `${this.baseURL}/visit/${visitId}/attribute`;
    return this.http.post(url, json);
  }

  /**
  * End (close) a visit by setting its stopDatetime -- same call the HW webapp's
  * "End visit" makes. Ended visits are listed under Completed visits (getEndedVisits).
  * @param {string} visitId - Visit uuid
  * @return {Observable<any>}
  */
  endVisit(visitId: string): Observable<any> {
    return this.http.post(`${this.baseURL}/visit/${visitId}`, { stopDatetime: new Date().toISOString() });
  }
  getDemarcation(enc) {
    let isFollowUp = false;
    const adlIntl = enc?.find?.(e => [e?.type?.name, e?.encounterType?.display].includes(visitTypes.ADULTINITIAL));
    if (Array.isArray(adlIntl?.obs)) {
      adlIntl?.obs.forEach(obs => {
        const val = obs?.value_text || obs?.value;
        if (!isFollowUp)
          isFollowUp = val?.toLowerCase?.()?.includes?.("follow up");
      });
    }
    return isFollowUp ? visitTypes.FOLLOW_UP : visitTypes.NEW;
  }
  /**
  * Update visit attribute
  * @param {string} visitId - Visit uuid
  * @param {string} attributeUuid - Visit attribute uuid
  * @param {any} json - Attribute payload
  * @return {Observable<any>}
  */
  updateAttribute(visitId, attributeUuid, json): Observable<any> {
    const url = `${this.baseURL}/visit/${visitId}/attribute/${attributeUuid}`;
    return this.http.post(url, json);
  }

  /**
  * Delete visit attribute
  * @param {string} visitId - Visit uuid
  * @param {string} uuid - Visit attribute uuid
  * @return {Observable<any>}
  */
  deleteAttribute(visitId, uuid): Observable<any> {
    const url = `${this.baseURL}/visit/${visitId}/attribute/${uuid}`;
    return this.http.delete(url);
  }

  /**
  * Get patient details
  * @param {string} id - Patient uuid
  * @param {string} v - response format
  * @return {Observable<any>}
  */
  patientInfo(id, v?: string): Observable<any> {
    // On Turn deployments, expand `identifiers` to include identifierType.display
    // so getPatientIdentifier('OpenMRS ID') can resolve the ID (otherwise the
    // Visit Summary header / prescription show "NA"). Non-Turn servers keep the
    // original flat `identifiers` representation, gated by environment.isTurnServer.
    const identifiersRep = environment.isTurnServer
      ? 'identifiers:(identifier,identifierType:(name,uuid,display))'
      : 'identifiers';
    const defaultV = `custom:(uuid,attributes,${identifiersRep},person:(uuid,display,gender,preferredName:(givenName,familyName,middleName),birthdate,age,preferredAddress:(cityVillage,address1,address2,address3,address6,country,stateProvince,countyDistrict,postalCode),attributes:(value,attributeType:(display))))`;
    // tslint:disable-next-line: max-line-length
    const url = `${this.baseURL}/patient/${id}?v=${v || defaultV}`;
    return this.http.get(url);
  }

  /**
  * Get whatsapp link
  * @param {string} whatsapp - Whatspp number
  * @param {string} msg - Message to be sent
  * @return {Observable<any>}
  */
  getWhatsappLink(whatsapp: string, msg: string = `Hello I'm calling for consultation`) {
    let text = encodeURI(msg);
    let whatsappLink = `https://wa.me/${whatsapp}?text=${text}`;
    return whatsappLink;
  }

  /**
  * Parse observation data
  * @param {any} data - Observation data
  * @return {any} - Observation data with parsed value
  */
  getData(data: any) {
    if (data?.value.toString().startsWith("{")) {
      let value = JSON.parse(data.value.toString());
      data.value = value["en"];
    }
    // Some obs arrive HTML-escaped ("&lt;b&gt;", "&lt;br/&gt;"), but the
    // visit-summary parsers split on the real tags, so decode the entities first.
    if (typeof data?.value === 'string' && /&(lt|gt|amp|quot|#39);/.test(data.value)) {
      data.value = data.value
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&');
    }
    return data;
  }

  /**
  * Some clients save obs text HTML-escaped (&lt;b&gt;, &lt;br/&gt;), which breaks the
  * '<b>' / '<br/>' based parsing. Restore only these structural tags; every other entity
  * stays escaped because some callers render the result with bypassSecurityTrustHtml.
  */
  private restoreEscapedTags(value: any): any {
    if (typeof value !== 'string' || !value.includes('&lt;')) {
      return value;
    }
    return value
      .replace(/&lt;b&gt;/gi, '<b>')
      .replace(/&lt;\/b&gt;/gi, '</b>')
      .replace(/&lt;br\s*\/?&gt;/gi, '<br/>');
  }

  /**
  * Parse custom observation data
  * @param {any} data - Custom observation data
  * @return {any} - Observation data with parsed value
  */
  getData2(data: any) {
    if (data?.value_text.toString().startsWith("{")) {
      let value = JSON.parse(data.value_text.toString());
      data.value_text = value["en"];
    }
    if (data) {
      data.value_text = this.restoreEscapedTags(data.value_text);
    }
    return data;
  }

  parseChiefComplaints(rawValue: string | null | undefined): string[] {
    if (!rawValue) {
      return [];
    }
    const sections = `${rawValue}`.replace(new RegExp('\u25ba', 'g'), '').split('<b>');
    const complaints: string[] = [];
    for (let i = 1; i < sections.length; i++) {
      const title = sections[i].split('<')[0]?.trim();
      if (title && !title.match(visitTypes.ASSOCIATED_SYMPTOMS)) {
        complaints.push(title);
      }
    }
    return complaints;
  }

  /**
  * Get awaiting visits
  * @param {string} speciality - Visit speciality
  * @param {number} page - Page number
  * @param {boolean} countOnly - When true, skip fetching the visit list and only return totalCount (much faster)
  * @return {Observable<any>}
  */
  getAwaitingVisits(speciality: string, page: number = 1, countOnly: boolean = false): Observable<any> {
    return this.http.get(`${this.baseURLMindmap}/openmrs/getAwaitingVisits?speciality=${speciality}&page=${page}&countOnly=${countOnly}`);
  }

  /**
  * Get priority visits
  * @param {string} speciality - Visit speciality
  * @param {number} page - Page number
  * @param {boolean} countOnly - When true, skip fetching the visit list and only return totalCount (much faster)
  * @return {Observable<any>}
  */
  getPriorityVisits(speciality: string, page: number = 1, countOnly: boolean = false): Observable<any> {
    return this.http.get(`${this.baseURLMindmap}/openmrs/getPriorityVisits?speciality=${speciality}&page=${page}&countOnly=${countOnly}`);
  }

  /**
  * Get inprogress visits
  * @param {string} speciality - Visit speciality
  * @param {number} page - Page number
  * @param {boolean} countOnly - When true, skip fetching the visit list and only return totalCount (much faster)
  * @return {Observable<any>}
  */
  getInProgressVisits(speciality: string, page: number = 1, countOnly: boolean = false): Observable<any> {
    return this.http.get(`${this.baseURLMindmap}/openmrs/getInProgressVisits?speciality=${speciality}&page=${page}&countOnly=${countOnly}`);
  }

  /**
  * Get completed visits
  * @param {string} speciality - Visit speciality
  * @param {number} page - Page number
  * @return {Observable<any>}
  */
  getCompletedVisits(speciality: string, page: number = 1, countOnly: boolean = false): Observable<any> {
    return this.http.get(`${this.baseURLMindmap}/openmrs/getCompletedVisits?speciality=${speciality}&page=${page}&countOnly=${countOnly}`);
  }

  /**
   * Get follow up visits
   * @param {string} speciality - Visit speciality
   * @param {number} page - Page number
   * @return {Observable<any>}
   */
  getFollowUpVisits(speciality: string, page: number = 1, countOnly: boolean = false): Observable<any> {
    return this.http.get(`${this.baseURLMindmap}/openmrs/getFollowUpVisits?speciality=${speciality}&page=${page}&countOnly=${countOnly}`);
  }

  /**
  * Get ended visits
  * @param {string} speciality - Visit speciality
  * @param {number} page - Page number
  * @return {Observable<any>}
  */
  getEndedVisits(speciality: string, page: number = 1): Observable<any> {
    return this.http.get(`${this.baseURLMindmap}/openmrs/getEndedVisits?speciality=${speciality}&page=${page}`);
  }

  /**
  * Get referred visits
  * @param {string} speciality - Visit speciality
  * @param {number} page - Page number
  * @return {Observable<any>}
  */
  getReferredVisits(speciality: string, page: number = 1, countOnly: boolean = false): Observable<any> {
    return this.http.get(`${this.baseURLMindmap}/openmrs/getReferredVisits?speciality=${speciality}&page=${page}&countOnly=${countOnly}`);
  }

  /**
   * get InstructionRemarks of Medication
   *  @return {Observable<any>}
   */
  getInstructionRemarks() : Observable<any> {
    return this.http.get(`${this.baseURLMindmap}/instructionRemarkList`);
  }

  /**
   * Add InstructionRemarks of Medication
   *  @return {Observable<any>}
   */
   addInstructionRemarks(json: Object) : Observable<any>{
    return this.http.post(`${this.baseURLMindmap}/instructionRemarks`, json);
   }

  formatMedicineDisplay(medicine: string, uuid?: string): object {
    const splitMed = medicine?.split?.(':');
    let med: any = {
      drug: splitMed?.[0] ?? '-',
      dose: splitMed?.[1] ?? '-'  ,
      durationNo: splitMed?.[2] ?? '-',
      durationUnit: splitMed?.[3] ?? '-',
      instructRemark: splitMed?.[4] ?? '-',
      frequency: splitMed?.[5] ?? '-'
    };
    if (uuid) med.uuid = uuid;

    // Restore AI metadata from 7th field (JSON object, may contain colons)
    const aiMetaStr = splitMed?.slice(6).join(':');
    if (aiMetaStr) {
      try {
        const aiMeta = JSON.parse(aiMetaStr);
        med.aiGenerated = true;
        if (aiMeta.r) med.rationale = aiMeta.r;
        if (aiMeta.l) med.likelihood = aiMeta.l;
      } catch {
        if (aiMetaStr === 'Y') med.aiGenerated = true;
      }
    }

    return med;
  }
}
