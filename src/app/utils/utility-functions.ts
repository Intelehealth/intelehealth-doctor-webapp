import { languages, visitTypes, doctorDetails, TESTING_FACILITIES } from "src/config/constant";
import * as moment from 'moment';
import { EncounterModel, PatientIdentifierModel, PatientModel, ProviderAttributeModel } from '../model/model';
import { DecimalPipe } from "@angular/common";
import { environment } from "src/environments/environment";

export function isDebugEnabled(): boolean {
  try {
    const value = String(localStorage.getItem('debug') ?? '').trim().toLowerCase();
    return value === '1' || value === 'true' || value === 'yes' || value === 'on';
  } catch (_e) {
    return false;
  }
}

export function getCacheData(parse: boolean, key: string) {
  if (parse) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch (error) {
      return null
    }
  } else {
    return localStorage.getItem(key);
  }
}

export function setCacheData(key: string, value: string) {
  localStorage.setItem(key, value);
}

export function deleteCacheData(key: string) {
  localStorage.removeItem(key);
}

export function isJsonString(str) {
  try {
    const json = JSON.parse(str);
    return (typeof json === 'object');
  } catch (e) {
    return false;
  }
}

// A UUID (e.g. room_id) falls back into patientId when there's no matching OpenMRS patient identifier.
export function isUuid(value: any): boolean {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function getEncounterProviderUUID() {
  return getCacheData(true, visitTypes.VISIT_NOTE_PROVIDER).encounterProviders[0].provider.uuid;
}

export function getEncounterUUID() {
  return getCacheData(true, visitTypes.VISIT_NOTE_PROVIDER).uuid;
}

/**
  * Check how old the date is from now
  * @param {string} data - Date in string format
  * @return {string} - Returns how old the date is from now
  */
export function checkIfDateOldThanOneDay(data: string) {
  let hours = moment(data).diff(moment(), 'hours');
  let minutes = moment(data).diff(moment(), 'minutes');
  minutes = minutes - (hours * 60);

  if (environment.isTurnServer) {
    return minutes < 0
      ? `Due : ${moment(data).format('DD MMM, YYYY hh:mm A')}`
      : moment(data).format('DD MMM, YYYY hh:mm A');
  }

  let resString = "";
  if (hours >= 24) {
    resString = moment(data).format('DD MMM, YYYY hh:mm A');
  } else {
    if (hours > 1) {
      resString += hours + " Hours";
    } else if(hours === 1) {
      resString += hours + " Hour";
    }
    if (minutes < 0) {
      resString = `Due : ${moment(data).format('DD MMM, YYYY hh:mm A')}`;
    } else if (minutes === 1){
      resString += " " + minutes + " Minute"
    } else {
      resString += " " + minutes + " Minutes"
    }
  }
  return resString.trim();
}
/**
  * Compare data for sorting
  * @param {number|string} a
  * @param {number|string} b
  * @param {boolean} isAsc
  * @return {number} - Returns order as 1 or -1
  */
export function compare(a: number | string, b: number | string, isAsc: boolean) {
  return (a < b ? -1 : 1) * (isAsc ? 1 : -1);
}

/**
* Get speciality
* @param {ProviderAttributeModel[]} attr - Array of provider attributes
* @return {string} - Speciality
*/
export function getSpecialization(attr: ProviderAttributeModel[] = []): string {
  let specialization = '';
  for (const a of attr) {
    if (a.attributeType.uuid == 'ed1715f5-93e2-404e-b3c9-2a2d9600f062' && !a.voided) {
      specialization = a.value;
      break;
    }
  }
  return specialization;
}

/**
 * Checks whether the provider is a NAMCO doctor using the provider name
 * heuristic and their specialization attribute's "Namco" prefix.
* @param {{ person?: { display?: string }, attributes?: ProviderAttributeModel[] }} provider - Provider profile
* @return {boolean}
*/
export function isNamcoDoctor(provider: { person?: { display?: string }, attributes?: ProviderAttributeModel[] } = {}): boolean {
  const doctorName = provider?.person?.display || '';
  if (doctorName.toLowerCase().includes('namco')) {
    return true;
  }
  const specialization = getSpecialization(provider?.attributes || []);
  return specialization.trim().toLowerCase().startsWith('namco');
}

/**
 * Returns encounter UUIDs to scope Visit Summary obs reads to.
 * Normal doctors use their "Visit Note" encounter.
 * NAMCO doctors use both "Referral" and "Specialist Visit Note"
 * encounters to retain inherited and newly added data.
 * Match exact encounter display names to avoid substring conflicts.
 * @param {{ encounters?: EncounterModel[] }} visit
 * @return {string[]}
 */
export function getSourceEncounterUuids(visit: { encounters?: EncounterModel[] } = {}): string[] {
  const encounters = visit?.encounters || [];
  const findEncounter = (label: string, exclude?: string) =>
    encounters.find((e: EncounterModel) => (e?.display || '').includes(label) && (!exclude || !(e?.display || '').includes(exclude)));

  const provider = getCacheData(true, doctorDetails.PROVIDER);
  if (isNamcoDoctor(provider)) {
    const referralEncounter = findEncounter(visitTypes.REFERRAL);
    const specialistVisitNote = findEncounter(visitTypes.SPECIALIST_VISIT_NOTE);
    return [referralEncounter?.uuid, specialistVisitNote?.uuid].filter(Boolean);
  }
  const visitNote = findEncounter(visitTypes.VISIT_NOTE, visitTypes.SPECIALIST_VISIT_NOTE);
  return [visitNote?.uuid].filter(Boolean);
}

/**
Resolve which encounter's prescription the currently logged-in doctor should see in View
Prescription — their own, and only their own: a normal doctor sees their "Visit Note"
encounter, a NAMCO doctor sees their own "Specialist Visit Note" encounter. Deliberately
login-dependent (mirrors getSourceEncounterUuids() above) so the two doctors' contributions are
never shown blended together.
* @param {{ encounters?: EncounterModel[] }} visit - The current visit
* @return {string[]} - Encounter uuids this visit's prescription should be read from
*/
export function getPrescriptionSourceEncounterUuids(visit: { encounters?: EncounterModel[] } = {}): string[] {
  const encounters = visit?.encounters || [];
  const findEncounter = (label: string, exclude?: string) =>
    encounters.find((e: EncounterModel) => (e?.display || '').includes(label) && (!exclude || !(e?.display || '').includes(exclude)));

  const provider = getCacheData(true, doctorDetails.PROVIDER);
  if (isNamcoDoctor(provider)) {
    const specialistVisitNote = findEncounter(visitTypes.SPECIALIST_VISIT_NOTE);
    return [specialistVisitNote?.uuid].filter(Boolean);
  }
  const visitNote = findEncounter(visitTypes.VISIT_NOTE, visitTypes.SPECIALIST_VISIT_NOTE);
  return [visitNote?.uuid].filter(Boolean);
}

/**
* Get patient identifier value for a given identifier type
* @param {PatientModel} patient - Patient
* @param {string} identifierType - Identifier type
* @return {string} - Identifier value, or '' if not found
*/
export function getPatientIdentifier(patient: PatientModel, identifierType: string): string {
  let identifier: string = '';
  if (patient) {
    patient.identifiers.forEach((idf: PatientIdentifierModel) => {
      if (idf.identifierType.display === identifierType) {
        identifier = idf.identifier;
      }
    });
  }
  return identifier;
}

/**
* Retrieve the appropriate language value from an element.
* @param {any} element - An object containing `lang` and `name`.
* @return {string} - The value in the selected language or the first available one.
* Defaults to `element.name` if no language value is found.
*/
interface ElementLang {
  [key: string]: string; // Represents language code to string mappings
}

interface Element {
  lang: ElementLang;
  name: string;
}

export function getFieldValueByLanguage(element: Element | null | undefined): string {
  const selectedLanguage = getCacheData(false, languages.SELECTED_LANGUAGE) as string;

  // Check if selected language exists in the lang object and is not empty
  if (element?.lang?.[selectedLanguage]?.trim()) {
    return element.lang[selectedLanguage].trim();
  }

  // Return the first non-empty language value
  for (const langValue of Object.values(element?.lang || {})) {
    if (langValue.trim()) {
      return langValue.trim();
    }
  }

  // Fallback to element.name if no valid language value found or element is invalid
  return element?.name || "";
}

export function calculateBMI(vitals: any, vitalObs: any, _locale: string = 'en') {
  const heightUUID = vitals?.find((v: any) => v.key === 'height_cm')?.uuid;
  const weightUUID = vitals?.find((v: any) => v.key === 'weight_kg')?.uuid;
  let height = null, weight = null;
  if(heightUUID && weightUUID) {
    height = vitalObs.find((e: { concept: { uuid: any; }; }) => e.concept.uuid === heightUUID)?.value;
    weight = vitalObs.find((e: { concept: { uuid: any; }; }) => e.concept.uuid === weightUUID)?.value;
  }
  if(height && weight) {
    const decimalPipe = new DecimalPipe(_locale)
    return decimalPipe.transform(weight / ((height/100) * (height/100)), "1.2-2")
  }
  return null;
}

/**
 * Convert Celsius to Fahrenheit
 * @param {number} celsius - Temperature in Celsius
 * @param {string} _locale - Locale for number formatting (default: 'en')
 * @return {string|null} - Temperature in Fahrenheit formatted to 1 decimal place
 */
export function convertCelsiusToFahrenheit(celsius: number, _locale: string = 'en'): string | null {
  if (celsius === null || celsius === undefined || isNaN(celsius)) {
    return null;
  }
  const fahrenheit = (celsius * 9 / 5) + 32;
  const decimalPipe = new DecimalPipe(_locale);
  return decimalPipe.transform(fahrenheit, "1.1-1");
}

export function isFeaturePresent(featureName: string, notInclude = false): boolean {
  const featureList = environment.featureList ?? []; // Extract from ENV file
  if(notInclude) return !featureList.includes(featureName);
  return featureList.includes(featureName);
}

export function getAge(birthdate: string, translateService?: { instant: (key: string) => string }, short = false): string {
  if (!birthdate) return '';
  const now = moment();
  const dob = moment(birthdate);
  if (!dob.isValid() || dob.isAfter(now)) return '';

  const years = now.diff(dob, 'years');
  const totalMonths = now.diff(dob, 'months');
  const days = now.diff(dob, 'days');

  const t = (key: string) => translateService ? translateService.instant(key) : key;
  const y = short ? 'y,' : t('years');
  const m = short ? 'm' : t('months');
  const d = short ? 'd' : t('days');

  if (days <= 28) {
    return `${days || 1} ${d}`;
  } else if (totalMonths < 24) {
    return `${totalMonths || 1} ${m}`;
  } else if (years < 18) {
    const remainingMonths = totalMonths - (years * 12);
    if (remainingMonths > 0) {
      return `${years} ${y} ${remainingMonths} ${m}`;
    }
    return `${years} ${y.replace(',', '')}`;
  } else {
    return `${years} ${y.replace(',', '')}`;
  }
}

export function getCallDuration(given_seconds: number){
  let dateObj = new Date(given_seconds * 1000);
  let hours = dateObj.getUTCHours();
  let minutes = dateObj.getUTCMinutes();
  let seconds = dateObj.getSeconds();
  return hours.toString().padStart(2, '0') + ':' + 
      minutes.toString().padStart(2, '0') + ':' + 
      seconds.toString().padStart(2, '0');
}

export function autoGrowTextZone(e:any) {
  e.target.style.height = "0px";
  e.target.style.height = (e.target.scrollHeight+5)+"px";
}

export function autoGrowAllTextAreaZone(e: HTMLTextAreaElement[]) {
  e.forEach(element => {
    element.style.height = (element.scrollHeight+5)+"px";
  });
}

export function obsStringify(obs: any): string {
  try {
    delete obs['uuid'];
    Object.keys(obs).forEach((k) => obs[k] == null && delete obs[k]);
    return JSON.stringify(obs)
  } catch (error) {
    return ""
  }
}

export function obsParse(obs: string, uuid: string = ""): object {
  try {
    if(uuid)
      return { uuid: uuid, ...JSON.parse(obs) }
    else
      return { ...JSON.parse(obs) }
  } catch (error) {
    return { uuid: uuid }
  }
}

export  function isValidBase64Image(base64String) {
  try {
    // Optional: Remove Data URI scheme if present
    const cleaned = base64String.includes(',') ? base64String.split(',')[1] : base64String;

    // Step 1: Check if it's valid base64
    if (!/^([A-Za-z0-9+/]{4})*([A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(cleaned)) {
      return false;
    }

    // Step 2: Decode and check if it creates a valid image
    const byteCharacters = atob(cleaned);
    const byteNumbers = new Array(byteCharacters.length).fill(0).map((_, i) => byteCharacters.charCodeAt(i));
    const byteArray = new Uint8Array(byteNumbers);

    const blob = new Blob([byteArray]);

    // Try to load it as an image
    const url = URL.createObjectURL(blob);
    const img = new Image();

    return new Promise((resolve) => {
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(true);  // Valid image
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(false);  // Not a valid image
      };
      img.src = url;
    });
  } catch (e) {
    return Promise.resolve(false);
  }
}

export interface PatientDisplayId {
  /** The ID to show; empty when the patient has neither a TMH Case Number nor an OpenMRS ID */
  id: string;
  /** Translation key of the label to show with the id */
  label: string;
}

/**
 * ID shown under the patient's name on TMH deployments (tnmStaging): the TMH Case Number,
 * or the OpenMRS ID when the patient has none, so the header never shows just "NA".
 * An identifier is only used as the OpenMRS ID when it is typed "OpenMRS ID", or has no type at all
 * (the server did not return identifier type names); an identifier of another type is never relabelled.
 * @param patient - patient with person attributes and identifiers
 */
export function getPatientDisplayId(patient: PatientModel): PatientDisplayId {
  const tmhCaseNumber = patient?.person?.attributes?.find((attr) => attr.attributeType?.display === 'TMH Case Number')?.value;
  if (tmhCaseNumber && tmhCaseNumber !== 'NA') {
    return { id: tmhCaseNumber, label: 'TMH Case Number' };
  }
  const openMrsId = patient?.identifiers?.find((idf) => idf.identifierType?.display === 'OpenMRS ID')?.identifier
    || patient?.identifiers?.find((idf) => !idf.identifierType)?.identifier;
  return openMrsId ? { id: openMrsId, label: 'OpenMRS ID' } : { id: '', label: 'TMH Case Number' };
}

/**
 * Split a Test obs value "<Testing Facility>:<Test>". A listed facility is matched first; otherwise
 * the text before the first ":" is a facility the doctor typed in. facility is undefined for a value
 * without any "<facility>:" prefix (tests saved before the Test section had facilities); name is
 * then the whole value.
 */

export function splitTestValue(value: any): { facility?: string; name: string } {
  const text = `${value ?? ''}`;
  const facility = TESTING_FACILITIES.find(f => text.startsWith(`${f}:`));
  if (facility) { return { facility, name: text.slice(facility.length + 1).trim() }; }
  const i = text.indexOf(':');
  if (i > 0) {
    const custom = text.slice(0, i).trim();
    const name = text.slice(i + 1).trim();
    if (custom && name) { return { facility: custom, name }; }
  }
  return { name: text.trim() };
}