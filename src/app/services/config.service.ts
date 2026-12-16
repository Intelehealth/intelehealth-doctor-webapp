import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from "../../environments/environment";

@Injectable({
  providedIn: 'root'
})
export class ConfigService {
  private baseURL = environment.configURL;

  constructor(private http: HttpClient) { }

  /**
   * Get doctor specialties
   * @return {Observable<any>}
   */
  getDoctorSpecialities(): Observable<any> {
    const url = `${this.baseURL}/specialization/all`;
    return this.http.get(url);
  }

  /**
   * Update speciality enabled status
   * @param {boolean} id - id of speciality
   * @param {boolean} is_enabled - enabled status true/false
   * @return {Observable<any>}
   */
  updateSpecialityStatus(id: number, is_enabled: boolean): Observable<any> {
    const url = `${this.baseURL}/specialization/updateIsEnabled/${id}`;
    return this.http.put(url, { is_enabled });
  }

  /**
   * Get languages
   * @return {Observable<any>}
   */
  getAppLanguages(): Observable<any> {
    const url = `${this.baseURL}/language/all`;
    return this.http.get(url);
  }

  /**
   * Update language enabled status
   * @param {boolean} id - id of speciality
   * @param {boolean} is_enabled - enabled status true/false
   * @return {Observable<any>}
   */
  updateLanguageStatus(id: number, is_enabled: boolean): Observable<any> {
    const url = `${this.baseURL}/language/updateIsEnabled/${id}`;
    return this.http.put(url, { is_enabled });
  }

  /**
   * Set language as default
   * @param {boolean} id - id of language
   * @return {Observable<any>}
   */
  setAsDefaultLanguage(id: number): Observable<any> {
    const url = `${this.baseURL}/language/default/${id}`;
    return this.http.put(url, null);
  }

  /**
   * Publish config
   * @return {Observable<any>}
   */
  publishConfig_logo(){
   const url = `${this.baseURL}/config/publish`;
    return this.http.post(url, null);
  }

  publishConfig(): Observable<any> {
    const url = `${this.baseURL}/config/publish`;
    return this.http.post(url, null);
  }

  /**
   * Get patient registartion fields
   * @return {Observable<any>}
   */
  getPatientRegistrationFields(): Observable<any> {
    const url = `${this.baseURL}/pr/all`;
    return this.http.get(url);
  }

  /**
   * Update Patient Registration enabled status
   * @param {boolean} id - id of speciality
   * @param {boolean} is_enabled - enabled status true/false
   * @return {Observable<any>}
   */
  updatePatientRegistrationStatus(id: number, is_enabled: boolean): Observable<any> {
    const url = `${this.baseURL}/pr/updateIsEnabled/${id}`;
    return this.http.put(url, { is_enabled });
  }

  /**
   * Update Patient Registration Mandatory status
   * @param {boolean} id - id of speciality
   * @param {boolean} is_mandatory - enabled status true/false
   * @return {Observable<any>}
   */
  updatePatientRegistrationMandatoryStatus(id: number, is_mandatory: boolean): Observable<any> {
    const url = `${this.baseURL}/pr/updateIsMandatory/${id}`;
    return this.http.put(url, { is_mandatory });
  }

  /**
   * Update Patient Registration Editable status
   * @param {boolean} id - id of speciality
   * @param {boolean} is_editable - enabled status true/false
   * @return {Observable<any>}
   */
  updatePatientRegistrationEditableStatus(id: number, is_editable: boolean): Observable<any> {
    const url = `${this.baseURL}/pr/updateIsEditable/${id}`;
    return this.http.put(url, { is_editable });
  }

  /**
   * Get Theme config
   * @return {Observable<any>}
   */
  getThemeConfig(): Observable<any> {
    const url = `${this.baseURL}/theme_config/all`;
    return this.http.get(url);
  }

  /**
   * Upload Image
   * @param {string} url - api URL
   * @param {FormData} formData - form data
   * @return {Observable<any>}
   */
  uploadImage(url: string, method: string, formData: FormData): Observable<any> {
    if (method === 'POST')
      return this.http.post(url, formData);
    else
      return this.http.put(url, formData);
  }

  /**
   * Donwload File
   * @param {string} url - api URL
   * @return {Observable<any>}
   */
  downloadImage(url: string): Observable<any> {
    return this.http.get(url, { responseType: 'blob' });
  }

  /**
   * Delete Image
   * @param {string} url - api URL
   * @param {string} filePath - file path
   * @return {Observable<any>}
   */
  deleteImage(url: string, filePath: string): Observable<any> {
    return this.http.delete(url, { body: { filePath } });
  }


  /**
   * Delete Image
   * @param {string} url - api URL
   * @param {string} filePath - file path
   * @return {Observable<any>}
   */
  updateImagesWithText(data: any): Observable<any> {
    const url = `${this.baseURL}/theme_config/updateImagesText`;
    return this.http.put(url, data);
  }

  /**
   * Update help tour config
   * @param {string} url - api URL
   * @param {string} config - help tour config in string
   * @return {Observable<any>}
   */
  updateHelpTour(help_tour_config: string): Observable<any> {
    const url = `${this.baseURL}/theme_config/updateHelpTour`;
    return this.http.put(url, { help_tour_config });
  }

  /**
   * Get patient vitals
   * @return {Observable<any>}
   */
  getPatientVitals(): Observable<any> {
    const url = `${this.baseURL}/vitals/all`;
    return this.http.get(url);
  }

  /**
   * Update patient vital enabled status
   * @param {boolean} id - id of vital
   * @param {boolean} is_enabled - enabled status true/false
   * @return {Observable<any>}
   */
  updateVitalEnabledStatus(id: number, is_enabled: boolean): Observable<any> {
    const url = `${this.baseURL}/vitals/updateIsEnabled/${id}`;
    return this.http.put(url, { is_enabled });
  }

  /**
   * Update patient vital name
   * @param {boolean} id - id of vital
   * @param {any} lang - update vital name
   * @return {Observable<any>}
   */
  updateVitalName(id: number, lang: any): Observable<any> {
    const url = `${this.baseURL}/vitals/updateVitalName/${id}`;
    return this.http.put(url, { lang });
  }


  /**
   * Update patient vital enabled status
   * @param {boolean} id - id of vital
   * @param {boolean} is_mandatory - mandatory status true/false
   * @return {Observable<any>}
   */
  updateVitalMandatoryStatus(id: number, is_mandatory: boolean): Observable<any> {
    const url = `${this.baseURL}/vitals/updateIsMandatory/${id}`;
    return this.http.put(url, { is_mandatory });
  }

  /**
   * Get diagnostics
   * @return {Observable<any>}
   */
  getDiagnostics(): Observable<any> {
    const url = `${this.baseURL}/diagnostics/all`;
    return this.http.get(url);
  }

  /**
   * Update diagnostic enabled status
   * @param {boolean} id - id of diagnostic
   * @param {boolean} is_enabled - enabled status true/false
   * @return {Observable<any>}
   */
  updateDiagnosticEnabledStatus(id: number, is_enabled: boolean): Observable<any> {
    const url = `${this.baseURL}/diagnostics/updateIsEnabled/${id}`;
    return this.http.put(url, { is_enabled });
  }

  /**
   * Update diagnostic mandatory status
   * @param {boolean} id - id of diagnostic
   * @param {boolean} is_mandatory - mandatory status true/false
   * @return {Observable<any>}
   */
  updateDiagnosticMandatoryStatus(id: number, is_mandatory: boolean): Observable<any> {
    const url = `${this.baseURL}/diagnostics/updateIsMandatory/${id}`;
    return this.http.put(url, { is_mandatory });
  }

  /**
   * Get Webrtc
   * @return {Observable<any>}
   */
  getWebrtcs(): Observable<any> {
    const url = `${this.baseURL}/webrtc/all`;
    return this.http.get(url);
  }

  /**
   * Update webrtc enabled status
   * @param {boolean} id - id of vital
   * @param {boolean} is_enabled - enabled status true/false
   * @return {Observable<any>}
   */
  updateWebrtcEnabledStatus(id: number, is_enabled: boolean): Observable<any> {
    const url = `${this.baseURL}/webrtc/updateIsEnabled/${id}`;
    return this.http.put(url, { is_enabled });
  }

  /**
   * Get Features
   * @return {Observable<any>}
   */
  getFeatures(): Observable<any> {
    const url = `${this.baseURL}/feature/all`;
    return this.http.get(url);
  }

  /**
   * Update feature enabled status
   * @param {boolean} id - id of vital
   * @param {boolean} is_enabled - enabled status true/false
   * @return {Observable<any>}
   */
  updateFeatureEnabledStatus(id: number, is_enabled: boolean): Observable<any> {
    const url = `${this.baseURL}/feature/updateIsEnabled/${id}`;
    return this.http.put(url, { is_enabled });
  }

  /**
   * Get a single feature config by its key
   * @param {string} key - feature key
   * @return {Observable<any>}
   */
  getFeatureByKey(key: string): Observable<any> {
    const url = `${this.baseURL}/feature/getByKey/${key}`;
    return this.http.get(url);
  }

  /*
   * Get patient visit summary sections
   * @return {Observable<any>}
   */
  getPatientVisitSummarySections(): Observable<any> {
    const url = `${this.baseURL}/pvs/all`;
    return this.http.get(url);
  }

  /*
   * Update patient visit summary enabled status
   * @param {boolean} id - id of section
   * @param {boolean} is_enabled - enabled status true/false
   * @return {Observable<any>}
   */
  updatePatientVisitSummaryStatus(id: number, is_enabled: boolean): Observable<any> {
    const url = `${this.baseURL}/pvs/updateIsEnabled/${id}`;
    return this.http.put(url, { is_enabled });
  }

  /*
   * Get Sidebar Menu Config
   * @return {Observable<any>}
   */
  getSidebarMenuConfig(): Observable<any> {
    const url = `${this.baseURL}/sidebar-menu/all`;
    return this.http.get(url);
  }

  /*
   * Update Sidebar Menu Config enabled status
   * @param {boolean} id - id of Sidebar Menu
   * @param {boolean} is_enabled - enabled status true/false
   * @return {Observable<any>}
   */
  updateSidebarMenuConfig(id: number, is_enabled: boolean): Observable<any> {
    const url = `${this.baseURL}/sidebar-menu/updateIsEnabled/${id}`;
    return this.http.put(url, { is_enabled });
  }


  /**
   * Get patient visit section
   * @return {Observable<any>}
   */
  getPatientVisitSections(): Observable<any> {
    const url = `${this.baseURL}/patient-visit-sections/all`;
    return this.http.get(url);
  }

  /**
   * Update Patient Visit Sections status
   * @param {boolean} id - id of section
   * @param {boolean} is_enabled - enabled status true/false
   * @return {Observable<any>}
   */
  updatePVSEnabledStatus(id: number, is_enabled: boolean): Observable<any> {
    const url = `${this.baseURL}/patient-visit-sections/updateIsEnabled/${id}`;
    return this.http.put(url, { is_enabled });
  }


  /**
   * Update Patient Visit Sections Name
   * @param {boolean} id - id of section
   * @param {any} lang - update lang
   * @return {Observable<any>}
   */
  updatePVSName(id: number, lang: any): Observable<any> {
    const url = `${this.baseURL}/patient-visit-sections/updateName/${id}`;
    return this.http.put(url, { lang });
  }

  /**
   * Update Patient Visit Sections Order
   * @param {any} newOrder - update newOrder
   * @return {Observable<any>}
   */
  updatePVSOrder(newOrder: any): Observable<any> {
    const url = `${this.baseURL}/patient-visit-sections/update-order`;
    return this.http.put(url, { order: newOrder });
  }

  /**
   * Update Patient Visit Sub Sections status
   * @param {boolean} id - id of section
   * @param {string} sub_section - sub section name
   * @param {boolean} is_enabled - enabled status true/false
   * @return {Observable<any>}
   */
  updatePVSSEnabledStatus(id: number, sub_section: string, is_enabled: boolean): Observable<any> {
    const url = `${this.baseURL}/patient-visit-sections/updateSubSectionIsEnabled/${id}`;
    return this.http.put(url, { sub_section, is_enabled });
  }

  /**
   * Get Patient Details Sections
   * @returns {Observable<any>}
   */
  getPatientDetailsSections(): Observable<any> {
    const url = `${this.baseURL}/pds/all`;
    return this.http.get(url);
  }

  /**
   * Get diagnostics
   * @return {Observable<any>}
   */
  getRosterQuestionnaire(): Observable<any> {
    const url = `${this.baseURL}/roster-questionnaire/all`;
    return this.http.get(url);
  }
  /**
   * Update feature enabled status
   * @param {boolean} id - id of vital
   * @param {boolean} is_enabled - enabled status true/false
   * @return {Observable<any>}
   */
  updateRosterQuestionnaireStatus(
    id: number,
    is_enabled: boolean
  ): Observable<any> {
    const url = `${this.baseURL}/roster-questionnaire/updateIsEnabled/${id}`;
    return this.http.put(url, { is_enabled });
  }

  /**
   * @returns {Observable<any>}
   */
  getRosterQuestionnaireByKey(key: String): Observable<any> {
    const url = `${this.baseURL}/roster-questionnaire/getByKey/${key}`;
    return this.http.get(url);
  }

  /**
   * Update patient reg field validations
   * @param {boolean} id - id of patient reg field
   * @param {any} validations - validations
   * @return {Observable<any>}
   */
  updatePatientRegValidations(
    id: number,
    validations: any
  ): Observable<any> {
    const url = `${this.baseURL}/pr/updateValidations/${id}`;
    return this.http.put(url, { validations });
  }

  /**
   * Get patient visit dropdown fields
   * @return {Observable<any>}
   */
  getPatientVisitDropdownFields(): Observable<any> {
    const url = `${this.baseURL}/dropdown/all`;
    return this.http.get(url);
  }

  /**
   * Update Patient visit dropdown enabled status
   * @param {boolean} id - id of speciality
   * @param {boolean} is_enabled - enabled status true/false
   * @return {Observable<any>}
   */
  updatePatientVisitDropdown(id: number, is_enabled: boolean): Observable<any> {
    const url = `${this.baseURL}/dropdown/updateIsEnabled/${id}`;
    return this.http.put(url, { is_enabled });
  }

  /**
  * Get patient visit HomeScreen fields
  * @return {Observable<any>}
  */
  getHomeScreenFields(): Observable<any> {
    const url = `${this.baseURL}/home-screen/all`;
    return this.http.get(url);
  }

  /**
   * Update Patient visit homescreen enabled status
   * @param {boolean} id - id of speciality
   * @param {boolean} is_enabled - enabled status true/false
   * @return {Observable<any>}
   */
  updateHomeScreenEnabledStatus(id: number, is_enabled: boolean): Observable<any> {
    const url = `${this.baseURL}/home-screen/updateIsEnabled/${id}`;
    return this.http.put(url, { is_enabled });
  }

  /**
   * Update patient vital name
   * @param {boolean} id - id of vital
   * @param {any} lang - update vital name
   * @return {Observable<any>}
   */
  updateHomeScreenName(id: number, lang: any): Observable<any> {
    const url = `${this.baseURL}/home-screen/updateHomeScreenName/${id}`;
    return this.http.put(url, { lang });
  }

  /**
 * Get AI LLM
 * @return {Observable<any>}
 */
  getAILLM(): Observable<any> {
    const url = `${this.baseURL}/ai-llm/all`;
    return this.http.get(url);
  }

  /**
   * Update AI LLM enabled status
   * @param {boolean} id - id of vital
   * @param {boolean} is_enabled - enabled status true/false
   * @return {Observable<any>}
   */
  updateAILLMEnabledStatus(id: number, is_enabled: boolean): Observable<any> {
    const url = `${this.baseURL}/ai-llm/updateIsEnabled/${id}`;
    return this.http.put(url, { is_enabled });
  }

  /**
   * @returns {Observable<any>}
   */
  getAILLMByKey(key: String): Observable<any> {
    const url = `${this.baseURL}/ai-llm/getByKey/${key}`;
    return this.http.get(url);
  }

  /**
   * Get AI LLM Recording
   * @return {Observable<any>}
   */
  getAILLMRecording(): Observable<any> {
    const url = `${this.baseURL}/ai-llm-recording/all`;
    return this.http.get(url);
  }

  /**
   * Update AI LLM  recording enabled status
   * @param {boolean} id - id of vital
   * @param {boolean} is_enabled - enabled status true/false
   * @return {Observable<any>}
   */
  updateAILLMRecordingEnabledStatus(id: number, is_enabled: boolean): Observable<any> {
    const url = `${this.baseURL}/ai-llm-recording/updateIsEnabled/${id}`;
    return this.http.put(url, { is_enabled });
  } 

  /**
   * @returns {Observable<any>}
   */
  getAILLMRecordingByKey(key: String): Observable<any> {
    const url = `${this.baseURL}/ai-llm-recording/getByKey/${key}`;
    return this.http.get(url);
  }

  getAILLMVoiceTranscript(): Observable<any> {
    const url = `${this.baseURL}/ai-llm-voice-transcript/all`;
    return this.http.get(url);
  }

  updateAILLMVoiceTranscriptEnabledStatus(id: number, is_enabled: boolean): Observable<any> {
    const url = `${this.baseURL}/ai-llm-voice-transcript/updateIsEnabled/${id}`;
    return this.http.put(url, { is_enabled });
  }

  getAILLMVoiceTranscriptByKey(key: String): Observable<any> {
    const url = `${this.baseURL}/ai-llm-voice-transcript/getByKey/${key}`;
    return this.http.get(url);
  }

   /**
   * Update language platform mobile/webapp/both
   * @param {boolean} id - id of language
   * @return {Observable<any>}
   */
  updatePlatform(id: number, platform: string): Observable<any> {
    const url = `${this.baseURL}/language/updatePlatform/${id}`;
    return this.http.put(url, {platform});
  }

  /**
   * Get specialty-wise prescription notes (admin view).
   * @return {Observable<any>}
   */
  getPrescriptionNotes(): Observable<any> {
    const url = `${this.baseURL}/prescription-notes/all`;
    return this.http.get(url);
  }

  /**
   * Add a specialty with its prescription notes.
   * @param {{ specialty: string; notes: string[]; platform?: string }} body - specialty name, non-empty notes, platform
   * @return {Observable<any>}
   */
  createPrescriptionNote(body: { specialty: string; notes: string[]; platform?: string }): Observable<any> {
    const url = `${this.baseURL}/prescription-notes/create`;
    return this.http.post(url, body);
  }

  /**
   * Toggle is_enabled for a specialty's prescription notes.
   * @param {number} id - id of the prescription-notes row
   * @param {boolean} is_enabled - enabled status true/false
   * @return {Observable<any>}
   */
  updatePrescriptionNoteEnabledStatus(id: number, is_enabled: boolean): Observable<any> {
    const url = `${this.baseURL}/prescription-notes/updateIsEnabled/${id}`;
    return this.http.put(url, { is_enabled });
  }

  /**
   * Replace the notes array (bullet list) for a specialty.
   * @param {number} id - id of the prescription-notes row
   * @param {string[]} notes - non-empty array of bullet strings
   * @return {Observable<any>}
   */
  updatePrescriptionNotesContent(id: number, notes: string[]): Observable<any> {
    const url = `${this.baseURL}/prescription-notes/updateNotes/${id}`;
    return this.http.put(url, { notes });
  }
}
