import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';

/** Body of POST /doctor-feedback; option codes match the backend's doctor-feedback.service.js. */
export interface DoctorIntakeFeedbackPayload {
  visit_uuid: string;
  patient_uuid: string;
  doctor_uuid: string;
  intake_completeness: string;
  intake_completeness_other?: string;
  ai_recommendation: string;
  ai_recommendation_other?: string;
  time_effort?: string;
  time_effort_other?: string;
  overall_satisfaction: number;
}

/**
 * Turn: doctor's intake-satisfaction feedback, saved in the mindmap DB.
 */
@Injectable({
  providedIn: 'root'
})
export class DoctorFeedbackService {
  private readonly baseUrl = `${environment.mindmapURL}/doctor-feedback`;

  constructor(private http: HttpClient) { }

  save(payload: DoctorIntakeFeedbackPayload): Observable<any> {
    return this.http.post(this.baseUrl, payload);
  }

  getByVisit(visitUuid: string): Observable<any> {
    return this.http.get(`${this.baseUrl}/visit/${visitUuid}`);
  }
}
