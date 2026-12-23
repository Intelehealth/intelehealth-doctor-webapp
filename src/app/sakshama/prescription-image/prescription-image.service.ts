import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from 'src/environments/environment';
import { PRESCRIPTION_IMAGE } from './prescription-image.constants';

export interface PrescriptionImage {
  uuid: string;
  src: string;
  fileName: string;
}

@Injectable({ providedIn: 'root' })
export class PrescriptionImageService {
  private readonly baseURL: string = environment.baseURL;

  constructor(private http: HttpClient) { }

  validate(file: File | null | undefined): string | null {
    if (!file || typeof file.name !== 'string') return 'No file selected';
    const name = file.name.toLowerCase();
    if (!PRESCRIPTION_IMAGE.ALLOWED_EXTENSIONS.some((ext) => name.endsWith(ext))) {
      return `Invalid file type. Allowed types: ${PRESCRIPTION_IMAGE.ALLOWED_EXTENSIONS.join(', ')}`;
    }
    if (file.type && !PRESCRIPTION_IMAGE.ALLOWED_MIME_TYPES.includes(file.type.toLowerCase())) {
      return `Invalid file type. Allowed types: ${PRESCRIPTION_IMAGE.ALLOWED_EXTENSIONS.join(', ')}`;
    }
    if (typeof file.size !== 'number' || !(file.size > 0)) return 'The selected file is empty';
    if (file.size > PRESCRIPTION_IMAGE.MAX_FILE_SIZE) {
      return `File size exceeds the maximum limit of ${PRESCRIPTION_IMAGE.MAX_FILE_SIZE / (1024 * 1024)}MB`;
    }
    return null;
  }

  list(patientUuid: string, visitUuid: string): Observable<PrescriptionImage[]> {
    if (!patientUuid || !visitUuid) return of([]);
    const url = `${this.baseURL}/obs?patient=${patientUuid}&concept=${PRESCRIPTION_IMAGE.CONCEPT_UUID}`
      + `&v=custom:(uuid,display,concept:(display),encounter:(uuid,visit:(uuid)))`;
    return this.http.get<{ results: any[] }>(url).pipe(
      map((res) => {
        const results = Array.isArray(res?.results) ? res.results : [];
        if (!Array.isArray(res?.results)) console.warn('prescription image: obs results missing or not a list', visitUuid);
        return results
          .filter((obs) => obs?.encounter?.visit?.uuid === visitUuid)
          .map((obs) => this.toImage(obs))
          .filter((img): img is PrescriptionImage => !!img);
      })
    );
  }

  upload(file: File, patientUuid: string, encounterUuid: string): Observable<PrescriptionImage | null> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('name', file.name);
    formData.append('json', JSON.stringify({
      obsDatetime: new Date().toISOString(),
      person: patientUuid,
      concept: PRESCRIPTION_IMAGE.CONCEPT_UUID,
      encounter: encounterUuid
    }));
    return this.http.post<any>(`${this.baseURL}/obs`, formData).pipe(map((obs) => this.toImage(obs, file.name)));
  }

  delete(obsUuid: string): Observable<any> {
    return obsUuid ? this.http.delete(`${this.baseURL}/obs/${obsUuid}`) : of(false);
  }

  fetchBlob(src: string): Observable<Blob> {
    return this.http.get(src, { responseType: 'blob' });
  }

  private toImage(obs: any, fallbackName?: string): PrescriptionImage | null {
    const uuid = typeof obs?.uuid === 'string' ? obs.uuid : '';
    if (!uuid) {
      console.warn('prescription image: obs without uuid skipped');
      return null;
    }
    const conceptName = typeof obs?.concept?.display === 'string' ? obs.concept.display : '';
    const display = typeof obs?.display === 'string' ? obs.display : '';
    return {
      uuid,
      src: `${this.baseURL}/obs/${uuid}/value`,
      fileName: (conceptName ? display.replace(`${conceptName}: `, '') : display) || fallbackName || PRESCRIPTION_IMAGE.DEFAULT_FILE_NAME
    };
  }
}
