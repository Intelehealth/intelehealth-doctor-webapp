/**
 * ABDM (Ayushman Bharat Digital Mission) M2 constants.
 * Keep every ABDM-specific UUID / key / label here so the rest of the app stays ABDM-agnostic.
 */

/**
 * Feature flag (FEATURES_LIST env) that turns on ABDM M2: the HI-type popup on share prescription,
 * care-context linking and the doctor's additional documents. Needs abha_section on as well.
 */
export const ABDM_M2_FEATURE = 'abdmM2';

/** Health Information (HI) types a doctor can choose to push to ABDM for a visit. */
export enum AbdmHiType {
  OP_CONSULT_RECORD = 'OP Consult Record',
  WELLNESS_RECORD = 'Wellness Record',
  PRESCRIPTION_RECORD = 'Prescription Record',
  HEALTH_DOCUMENT = 'Health Document',
}

/** Visit attribute type UUIDs used by the ABDM flow. */
export const ABDM_VISIT_ATTRIBUTE_TYPES = {
  /** isABDMLinked - set to false when the care context is posted; backend flips it once linked. */
  IS_ABDM_LINKED: '8ac6b1c7-c781-494a-b4ef-fb7d7632874f',
  /** Display name of the visit attribute holding the ABHA address chosen for this visit. */
  ABHA_ADDRESS_ASSOCIATED: 'ABHA_ADDRESS_ASSOCIATED',
};

/** Patient identifier type display names (compared in lower case). */
export const ABHA_IDENTIFIER_TYPES = {
  ABHA_NUMBER: 'abha number',
  ABHA_ADDRESS: 'abha address',
};

/** Fallback ABHA address suffix used when the environment does not define `abhaAddressSuffix`. */
export const DEFAULT_ABHA_ADDRESS_SUFFIX = '@sbx';

/**
 * ABHA backend endpoints, relative to environment.abhaURL.
 * abhaURL already includes the `/abha` prefix (e.g. https://nasstaging.intelehealth.org/abha),
 * so do not repeat it here.
 */
export const ABDM_API = {
  POST_CARE_CONTEXT: '/post-care-context',
  VISIT_CARE_CONTEXT: '/visit/carecontext',
};

/**
 * Doctor uploaded documents (shared with ABDM as the "Health Document" HI type).
 * Stored as complex OpenMRS obs on the visit-note encounter.
 */
export const ABDM_DOCTOR_DOCUMENT = {
  CONCEPT_UUID: '173ff1b6-8bc0-4d2f-b273-1fcf0c5c9454',
  ALLOWED_EXTENSIONS: ['.pdf'],
  ACCEPT: '.pdf',
  MAX_FILE_SIZE: 5 * 1024 * 1024, // 5 MB
  DEFAULT_FILE_NAME: 'document.pdf',
};
