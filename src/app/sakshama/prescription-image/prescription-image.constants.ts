import { conceptIds } from 'src/config/constant';

export const PRESCRIPTION_IMAGE = {
  CONCEPT_UUID: conceptIds.conceptPrescriptionImage,
  ALLOWED_EXTENSIONS: ['.jpg', '.jpeg', '.png'],
  ALLOWED_MIME_TYPES: ['image/jpeg', 'image/png'],
  ACCEPT: '.jpg,.jpeg,.png',
  MAX_FILE_SIZE: 5 * 1024 * 1024,
  DEFAULT_FILE_NAME: 'prescription-image'
};
