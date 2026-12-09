import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';

export interface AiIssueReportPayload {
  visit_uuid: string;
  doctor_uuid: string;
  patient_uuid: string;
  ai_surface: string;
  reason: string;
  details?: string;
  suggestion_ref?: string;
  raw_suggestion?: any;
  doctor_name?: string;
  patient_openmrs_id?: string;
}

export function toMedicationPanelSuggestion(list: unknown, visitUuid?: string): { medications: any[] } | undefined {
  if (!Array.isArray(list)) {
    console.warn('[ai-issue-report] medication panel report without a medication list', { visitUuid, reason: list == null ? 'missing' : typeof list });
    return undefined;
  }
  const medications = list.filter(m => !!m && typeof m === 'object' && !Array.isArray(m));
  if (!medications.length) {
    console.warn('[ai-issue-report] medication panel report with no usable medications', { visitUuid, received: list.length });
    return undefined;
  }
  if (medications.length !== list.length) {
    console.warn('[ai-issue-report] dropped malformed medication entries', { visitUuid, dropped: list.length - medications.length });
  }
  return { medications };
}

@Injectable({
  providedIn: 'root'
})
export class AiIssueReportService {
  private base = environment.mindmapURL;

  constructor(private http: HttpClient) { }

  create(payload: AiIssueReportPayload): Observable<any> {
    const target = payload.ai_surface?.startsWith('ttx') ? 'ttx' : 'ddx';
    return this.http.post(`${this.base}/${target}/error`, payload);
  }
}
