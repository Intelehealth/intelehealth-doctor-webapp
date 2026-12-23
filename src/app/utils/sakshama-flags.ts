import { environment } from 'src/environments/environment';

export const SAKSHAMA_STUDY_FLAG = 'sakshamaStudy';

export const SAKSHAMA_NOT_REQUIRED_HINT = 'Not required for this study';

export function isSakshamaStudyOn(list: unknown = (environment as any)?.featureList): boolean {
  if (!Array.isArray(list)) {
    if (list !== undefined && list !== null) {
      console.warn('sakshama flags: featureList is not an array, treating sakshamaStudy as off');
    }
    return false;
  }
  return list.includes(SAKSHAMA_STUDY_FLAG);
}
