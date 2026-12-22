import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { environment } from "../../environments/environment";
import { Observable } from 'rxjs';
import { VoiceTranscriptFlags } from '../utils/voice-transcript';
import { LanguageModel, PatientRegistrationFieldsConfigModel, VitalModel, SpecializationModel, WebRTCConfigModel, PatientVisitSummaryConfigModel, PatientVisitSection, DropdownValuesModel } from '../model/model';

@Injectable({
  providedIn: 'root'
})
export class AppConfigService {

  private baseURL = environment.configURL;
  public version: string;
  public apiEndpoint: string;
  public specialization: SpecializationModel[];
  public language: LanguageModel[];
  public patient_registration: PatientRegistrationFieldsConfigModel;
  public theme_config: any[];
  public patient_vitals: VitalModel[];
  public patient_diagnostics:any[];
  public digital_stethoscope:any[];
  public digital_stethoscope_section: boolean;
  public webrtc_section: boolean;
  public webrtc: WebRTCConfigModel;
  public patient_visit_summary: PatientVisitSummaryConfigModel;
  public patient_vitals_section: boolean;
  public patient_reg_other: boolean;
  public patient_reg_address: boolean;
  public abha_section: boolean;
  public qms_section: boolean;
  public sidebar_menus: { [key: string]: boolean };
  public patient_visit_sections: PatientVisitSection[]
  public dropdown_values: DropdownValuesModel[]
  public patient_diagnostics_section: boolean;
  public ai_llm_section: boolean;
  public ai_llm: { [key: string]: boolean };
  public ai_llm_recording_section:  boolean;
  public ai_llm_recording: { ai_video?: boolean; ai_audio?: boolean };
  public namco_referral_section: boolean;
  public ai_llm_voice_transcript_section: boolean;
  public ai_llm_voice_transcript: VoiceTranscriptFlags;
  public visit_summary_v2_section: boolean;
  public ncd_section: boolean;
  public mobilab_section: boolean;
  public turn_server_section: boolean;
  public prescription_notes_section: boolean;
  public prescription_notes: { specialty: string; notes: string[]; is_enabled: boolean }[];
  constructor(private http: HttpClient) { }

  load(): Promise<any> {
    const promise = this.http.get(`${this.baseURL}/config/getPublishedConfig?ngsw-bypass=true`)
      .toPromise()
      .then((data) => {
        this.setPatientVisitSections(data)
        Object.assign(this, data);
        this.applyTurnServerSwitch(data);
        return data;
      });
    return promise;
  }

  /**
  * Admin "Turn Server" switch (turn_server_section). Once published it overrides IS_TURN_SERVER
  * from the env; until then the env value stays. Runs in APP_INITIALIZER, before any component
  * reads environment.isTurnServer (ih-library gets the same environment object).
  */
  private applyTurnServerSwitch(data: any): void {
    const value = data?.turn_server_section;
    if (value === undefined || value === null || value === '') { return; }
    (environment as any).isTurnServer = AppConfigService.isOn(value);
  }

  /**
  * Turn mode from the admin "Turn Server" switch (published turn_server_section).
  * Falls back to IS_TURN_SERVER from the env only while the switch has never been published.
  */
  get isTurnServerEnabled(): boolean {
    const value = this.turn_server_section as unknown;
    if (value === undefined || value === null || value === '') { return !!(environment as any).isTurnServer; }
    return AppConfigService.isOn(value);
  }

  /** Published booleans can arrive as true/1/"1"/"true". */
  private static isOn(value: unknown): boolean {
    return value === true || value === 1 || value === '1' || value === 'true';
  }

  setPatientVisitSections(data: any) {
    data.patient_visit_sections = (data?.patient_visit_sections ?? [])
    .map((pvs: PatientVisitSection) => {
      return {
        ...pvs,
        lang: pvs.lang ? (typeof pvs.lang === 'object' ? pvs.lang : JSON.parse(pvs.lang)) : null,
      }
    })
  }

  public get tourConfig(){
    try {
      return JSON.parse(this.theme_config.find((config: any) => config.key === 'help_tour_config').value);
    } catch (error) {
      return null;
    }
  }

  public get patientRegFields() {
    const fields = [];
    Object.keys(this.patient_registration).forEach(obj=>{
      fields.push(...this.patient_registration[obj]
        .filter((e: { is_enabled: any; })=>e.is_enabled)
        .map((e: { name: any; })=>e.name));
    });

    return fields;
  }

  public checkPatientRegField(fieldName: any, fields: string | any[]): boolean{
    return fields.indexOf(fieldName) !== -1;
  }
  fetchAllLanguage(): Observable<any> {
    return this.http.get<any>(`${this.baseURL}/language/getallEnabledLanguages`);
  } 
}
    