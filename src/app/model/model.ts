export interface BaseModel {
  key?: string
  createdAt?: string
  id: number
  is_enabled: boolean
  name: string
  updatedAt?: string
}
export interface LoginResponseModel {
  authenticated: boolean,
  sessionId: string,
  verified?: boolean,
  locale: string,
  currentProvider: {
    display: string,
    uuid: string
  },
  user: UserModel
}

export interface UserModel {
  uuid: string,
  username: string,
  display: string,
  systemId: string,
  person: {
    display: string,
    uuid: string
  },
  roles: RolesModel[],
  privileges: PrivilegesModel[],
  dateCreated? : string
}

export interface RolesModel {
  display: string,
  name: string,
  uuid: string
}

export interface PrivilegesModel {
  display: string,
  name: string,
  uuid: string
}

export interface AuthGatewayLoginResponseModel {
  status: boolean,
  token: string
}

export interface ProviderResponseModel {
  results: ProviderModel[]
}

export interface ProviderAttributeTypesResponseModel {
  results: ProviderAttributeTypeModel[]
}

export interface ObsApiResponseModel {
  results: ObsModel[]
}

export interface ProviderAttributeTypeModel {
  uuid: string,
  display: string
}

export interface ProviderModel {
  uuid: string,
  attributes?: ProviderAttributeModel[],
  person?: {
    age: number,
    birthdate: string,
    display: string,
    gender: string,
    uuid: string,
    preferredName: {
      display: string,
      familyName: string,
      givenName: string,
      middleName: string,
      uuid: string,
      voided: boolean
    }
  }
}

export interface CheckSessionResponseModel {
  rememberme: boolean
}

export interface RequestOtpModel {
  otpFor?: string,
  phoneNumber?: string,
  countryCode?: string,
  email?: string,
  username?: string
}

export interface RequestOtpResponseModel {
  success: boolean,
  message: string,
  data?: {
    userUuid: string
  }
}

export interface VerifyOtpModel {
  verifyFor?: string,
  phoneNumber?: string,
  countryCode?: string,
  email?: string,
  username?: string,
  otp?: string
}

export interface VerifyOtpResponseModel {
  success: boolean,
  message: string,
  data?: any
}

export interface ApiResponseModel {
  success?: boolean,
  status?: boolean,
  message?: string,
  data?: any,
  dates?: SlotModel[],
  totalCount?: number,
  rescheduledAppointments?: AppointmentModel[]
}

export interface SlideModel {
  img_url: string,
  title: string,
  description: string,
  heartbeat1: string,
  heartbeat2: string
}

export interface DataItemModel {
  id: number,
  name: string,
  code?: string,
  text?: string,
  shortName?: string
}

export interface MindmapKeyModel {
  expiry: string,
  imageName: string,
  imageValue: string,
  keyName: string
}

export interface MindmapModel {
  createdAt: string,
  id: number,
  isActive: boolean,
  json: string,
  keyName: string,
  name: string,
  updatedAt: string
}

export interface UploadMindmapResponseModel {
  filename: string,
  value: string,
  key?: string
}

export interface ConversationModel {
  createdAt: string,
  doctorName: string,
  from: string,
  id: number,
  personUuid: string,
  unread: number,
  userUuid: string,
  message?: string,
  patientName?: string,
  patientId?: string,
  visitId?: string,
  fromUser?: string,
  toUser?: string,
  latestMessage?: string,
  messages?: MessageModel[],
  hwName?: string,
  patientPic?: string,
  openMrsId?: string,
  count?: number
}

export interface MessageModel {
  createdAt?: string,
  from?: string,
  id?: number,
  isRead?: boolean,
  message?: string,
  to?: string,
  type?: string,
  me?: boolean,
  fromUser?: string
}

export interface AppointmentModel {
  createdAt: string,
  drName: string,
  hwAge: string,
  hwGender: string,
  hwName: string,
  hwPic?: string,
  hwUuid: string,
  id: number,
  locationUuid: string,
  openMrsId: string,
  patientAge: string,
  patientGender: string,
  patientId: string,
  patientName: string,
  patientPic?: string,
  reason?: string,
  slotDate: string,
  slotDay: string,
  slotDuration: any,
  slotDurationUnit: string,
  slotJsDate: string,
  slotTime: string | SlotModel,
  speciality: string,
  status: string,
  type: string,
  updatedAt: string,
  userUuid: string,
  visitUuid: string,
  visit: CustomVisitModel,
  visitStatus: string,
  cheif_complaint?: string[],
  starts_in?: string,
  appointmentId?: number,
  telephone?: string,
  TMH_patient_id?: any
}

export interface CustomVisitModel {
  uuid: string,
  encounters: CustomEncounterModel[],
  location?: {
    name: string
  },
  patient?: {
    identifier?: string
  },
  patient_name?: {
    family_name?: string,
    given_name?: string
  },
  person?: {
    birthdate?: string,
    gender?: string,
    uuid?: string
    person_attribute?: any[]
  }
  prescription_started?:any
  attributes?: any[]
  routing_specialization?: string
  status?: string
  referral_status?: { label: string, statusClass: string }
}

export interface CustomEncounterModel {
  encounter_datetime: string,
  encounter_provider?: CustomEncounterProviderModel,
  obs: CustomObsModel[],
  type?: {
    name?: string
  }
}

export interface CustomObsModel {
  value_text?: string,
  concept_id?: number,
  value_numeric?: number
}

export interface CustomEncounterProviderModel {
  uuid?: string,
  provider?: {
    identifier?: string,
    uuid?: string,
    person?: {
      uuid?: string,
      gender?: string,
      person_name?: {
        family_name?: string,
        given_name?: string
      }
    }
  }
}

export interface SlotModel {
  slotTime: string,

}

export interface RescheduleAppointmentModalResponseModel {
  date: string,
  slot: SlotModel
}

export interface ScheduleDataModel {
  morning: string[],
  afternoon: string[],
  evening: string[]
}

export interface ProviderAttributeModel {
  uuid: string,
  voided?: boolean,
  value: string,
  display?: string,
  attributeType?: {
    uuid: string,
    display: string
  }
}

export interface PatientVisitsModel {
  createdAt?: string,
  visitId: string
}

export interface SerachPatientApiResponseModel {
  results: PatientModel[]
}

export interface RecentVisitsApiResponseModel {
  results: VisitModel[]
}

export interface PatientModel {
  uuid: string,
  identifiers: PatientIdentifierModel[],
  attributes?: PersonAttributeModel[],
  person: {
    uuid?: string,
    age?: number,
    birthdate?: string,
    display?: string,
    gender?: string,
    attributes?: PersonAttributeModel[],
    preferredAddress?: {
      address6: string,
      address3: string,
      address2: string,
      address1: string,
      cityVillage?: string,
      countyDistrict?: string,
      stateProvince?: string,
      country?: string,
      postalCode?: string
    }
    preferredName?: {
      givenName?: string,
      middleName?: string,
      familyName?: string
    }
    abhaNumber?: string
    abhaAddress?: string
  }
}

export interface PatientIdentifierModel {
  identifier: string,
  identifierType: {
    name: string
    display?: string,
  }
}

export interface PersonAttributeModel {
  uuid: string,
  display?: string,
  attributeType?: {
    uuid: string,
    display: string
  },
  value?: any
}

export interface BreadcrumbModel {
  label: string,
  url: string
}

export interface FollowUpModel {
  visit_id?: string,
  followup_text?: string
}

export interface EncounterModel {
  uuid?: string
  display?: string,
  encounterDatetime?: string,
  encounterProviders?: EncounterProviderModel[],
  encounterType?: {
    display?: string
  },
  obs: ObsModel[]
}

export interface EncounterProviderModel {
  display?: string,
  provider?: ProviderModel
}

export interface ObsModel {
  uuid?: string,
  display?: string,
  value?: any,
  concept?: {
    uuid?: string,
    display?: string
  },
  encounter?: {
    uuid?: string,
    visit?: {
      uuid?: string
    }
  }
  comment?: string
}

export interface ScheduleModel {
  type?: string,
  month: string,
  year: string,
  daysOff: string[],
  slotSchedule: ScheduleSlotModel[],
  startDate: string,
  endDate: string,
  drName?: string,
  userUuid?: string,
  speciality?: string,
  slotDays: string,
  createdAt?: string,
  updatedAt?: string,
  id?: number,
  added?: boolean,
  timings?: any
}

export interface ScheduleSlotModel {
  id?: string,
  startTime: string,
  endTime: string,
  day?: string,
  date?: string
}

export interface AppointmentDetailResponseModel {
  markAs: string,
  from: string,
  to: string
}

export interface ScheduledMonthModel {
  name: string,
  year: string
}

export interface VisitModel {
  uuid: string,
  attributes?: VisitAttributeModel[],
  display?: string,
  encounters?: EncounterModel[],
  location?: {
    display?: string
  },
  patient?: PatientModel,
  startDatetime?: string,
  stopDatetime?: string,
  doctor?: any,
  created_on?: string,
  cheif_complaint?: string[],
  prescription_sent?: string,
  visitUploadTime?: string,
  dateCreated?: string,
  demarcation?: string
}

export interface VisitAttributeModel {
  uuid: string,
  voided?: boolean,
  value?: any,
  display?: string,
  attributeType?: {
    uuid?: string,
    display?: string
  }
}

export interface ReferralModel {
  uuid?: string,
  speciality?: string,
  facility?: string,
  priority?: string,
  reason?: string,
  pendingSave?: boolean
}

export interface TestModel {
  uuid?: string,
  value?: string
}

export interface MedicineModel {
  drug?: string,
  strength?: string,
  days?: string,
  timing?: string,
  remark?: string,
  frequency?: string,
  uuid?: string,
}

export interface StandardMedicineModel {
  drug?: string,
  dose?: string,
  durationNo?: string,
  durationUnit?: string,
  instructRemark?: string,
  frequency?: string,
  uuid?: string,
  aiGenerated?: boolean,
  modified?: boolean,
  rationale?: string[],
  likelihood?: string,
  overrideReason?: string,
  originalAiData?: {
    dose?: string,
    durationNo?: string,
    durationUnit?: string,
    instructRemark?: string,
    frequency?: string
  }
}

export interface PatientHistoryModel {
  title?: string,
  data?: KeyValueModel[]
}

export interface KeyValueModel {
  key?: string,
  value?: any
}

export interface DiagnosisModel {
  diagnosisName?: string,
  diagnosisType?: string,
  diagnosisStatus?: string,
  uuid?: string,
  diagnosisCode?: string,
  isSnomed? : boolean,
  diagnosisAiGenerated?: string,
  rationale?: string[],
  from?: string,
  likelihood?: string,
  overrideReason?: string,
}

export interface DocImagesModel {
  src: string,
  section: string,
  base64?: string,
  /** Shown in the image preview's top bar (e.g. the image obs comment). */
  comment?: string
}

export interface SocketUserModel {
  callStatus?: string,
  name?: string,
  socketId: string,
  status?: string,
  uuid: string
}

export interface LivekitTokenModel {
  token: string,
  appToken: string
}

export interface FollowUpDataModel {
  present?: boolean,
  wantFollowUp?: string,
  followUpDate?: string,
  followUpTime?: string,
  followUpReason?: string,
  followUpType?: string
}

export interface HwModel {
  hwName: string,
  hwAge: number,
  hwGender: string,
  hwProviderUuid: string
}

export interface DoctorSpecialityModel {
  createdAt?: string,
  id: number,
  isActive: boolean,
  specialization: string,
  doctorsMapped: number,
  updatedAt: string
}

export interface MobileAppLanguageModel {
  createdAt?: string,
  id: number,
  isActive: boolean,
  name: string,
  en_name: string,
  updatedAt: string
  isDefault: boolean
}

export interface PatientRegistrationFieldsModel {
  createdAt?: string,
  id?: number,
  is_enabled: boolean,
  name: string,
  updatedAt?: string
  is_mandatory: boolean,
  is_editable: boolean,
  is_locked: boolean
  validations?: any
}

export interface SpecializationModel {
  name: string,
  key?: string
}

export interface LanguageModel {
  name: string,
  code: string,
  is_default: boolean
}

export interface PatientRegistrationFieldsConfigModel {
  personal: PatientRegistrationFieldsModel[],
  address: PatientRegistrationFieldsModel[],
  other: PatientRegistrationFieldsModel[]
}

export interface PatientVitalModel {
  id?: number,
  name: string,
  key: string;
  createdAt?: string,
  updatedAt?: string
  is_mandatory: boolean,
  is_enabled: boolean,
}

export interface PatientDiagnosticModel {
  id?: number,
  name: string,
  key: string;
  createdAt?: string,
  updatedAt?: string
  is_mandatory: boolean,
  is_enabled: boolean,
}

export interface VitalModel {
  name: string,
  key: string,
  uuid: string,
  is_mandatory: boolean,
  lang: object;
}

export interface DiagnosticModel {
  name: string,
  key: string,
  uuid: string,
  is_mandatory: boolean,
  lang: object;
}

export interface FeatureModel extends BaseModel {}
export interface WebrtcModel extends BaseModel {}
export interface WebrtcDataModel {
  webrtc_section: FeatureModel,
  webrtc: WebrtcModel[]
}

export interface WebRTCConfigModel {
  chat: boolean;
  video_call: boolean;
  audio_call: boolean;
}

export interface PatientVisitSummaryModel {
  id?: number,
  name: string,
  is_enabled: boolean,
  createdAt?: string,
  updatedAt?: string,
}

export interface PrescriptionNotesModel {
  id: number,
  specialty: string,
  notes: string[],
  is_enabled: boolean,
  platform?: 'Mobile' | 'Webapp' | 'Both' | null,
  createdAt?: string,
  updatedAt?: string,
}

export interface PatientVisitSummaryConfigModel {
  allow_duplicate_phoneno_and_email: boolean
  appointment_button: boolean
  attachment_section: boolean
  doctor_specialty_section: boolean
  facility_to_visit_section: boolean
  notes_section: boolean
  priority_visit_section: boolean
  severity_of_case_section: boolean
  completed_visit_section: boolean
  follow_up_visit_section: boolean
  awaiting_visits_patient_type_demarcation: boolean
  awaiting_visit_section: boolean
  diagnosis_at_secondary_level: boolean
  dp_recommendation_group: boolean
  dp_call_status: boolean
  dp_dignosis_secondary: boolean
  dp_medication_secondary: boolean
  dp_investigations_secondary: boolean
  dp_referral_secondary: boolean
  dp_discussion_summary: boolean
  inprogress_visit_section: boolean
  diagnosis_snomedct: boolean
  standard_medication: boolean
  family_history_notes?: boolean
  past_medical_history_notes?: boolean
}

export interface PagerdutyList {
  currentPage: number,
  tickets: PagerdutyModel[],
  totalItems: number,
  totalPages: number,
  openItems?: number
}

export interface PagerdutyModel{
  id: number,
  incident_key: string,
  incident_id: string,
  title: string,
  priority: string,
  status: string,
  createdAt: string,
  updatedAt: string
}

export interface PagerDutyDetail {
  incident: PagerdutyModel
}

export interface MenuConfig {
  createdAt?: string,
  id: number,
  is_enabled: boolean,
  name: string,
  key: string,
  updatedAt?: string
  is_locked: boolean
}

export interface PatientVisitSection {
  id: number;
  is_enabled: boolean;
  is_locked: boolean;
  is_editable: boolean;
  name: string;
  lang: string;
  key: string;
  order: number;
  sub_sections?: any;
  updatedAt?: string;
  createdAt?: string
}

export interface DiagnosticUnit {
  name: string;
  unit: string;
  min: number;
  max?: number;
  percentageMin?: number;
  percentageMax?: number;
  percentageUnit?: string;
  gender?: string;
}

export interface DiagnosticName {
  name: string;
  testName: string;
}

export interface PatientVisitDropdownFieldsModel{
  id?:number,
  name?:string,
  is_enabled: boolean,
  updatedAt: string
}

export interface DropdownItemModel {
  id: number,
  is_enabled: boolean,
  key: string,
  name: string,
}
export interface DropdownValuesModel {
  advice: DropdownItemModel[],
  diagnosis: DropdownItemModel[],
  medication: DropdownItemModel[],
  refer_specialisation: DropdownItemModel[],
  referral_facility: DropdownItemModel[],
  test: DropdownItemModel[]
}

export interface RecordingResponse {
  recordingId: number;
}

export interface ScreeningResult {
  confidence_score: number;
  condition: string;
  description: string;
  condition_detected: string;
  type?: string;
}

export interface LungData {
  lung_bpm: string;
  location: string;
  position: string;
  point?: number;
  report_url: string;
  recorded_time?: string;
  device?: string;
  screening_results: ScreeningResult[];
}

export interface HeartData {
  heart_bpm: number | string;
  breathing_rate?: number | string;
  location: string;
  position: string;
  point?: number;
  report_url: string;
  recorded_time?: string;
  device?: string;
  screening_results: ScreeningResult[];
}
export interface DetectedCondition {
  condition: string;
  confidence: number;
}

export interface MeasurementPoint {
  id: number;
  top: string;
  left: string;
}