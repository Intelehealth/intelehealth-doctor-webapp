import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { EMPTY, Observable, forkJoin, of, throwError } from 'rxjs';
import { catchError, expand, map, reduce, shareReplay, switchMap } from 'rxjs/operators';
import { conceptIds, MOBILAB_FACILITY, TESTING_FACILITIES } from 'src/config/constant';
import { environment } from 'src/environments/environment';
import { CoreService } from './core/core.service';

export interface MobilabLabTest {
  name: string;
  code: string;
  sample_type?: string;
}

interface MobilabPage<T> {
  data: T[];
  meta?: { total?: number; offset?: number; limit?: number };
}

/** A saved Test obs ("<Testing Facility>:<Test>"); the comment marks it as booked with Mobilab. */
export interface MobilabTestObs {
  value?: any;
  uuid?: string;
  comment?: string;
}

/** Result of the Share Prescription Mobilab step. */
export interface MobilabShareStep<T extends MobilabTestObs = MobilabTestObs> {
  /** false = the doctor went back: don't share. */
  proceed: boolean;
  /** The Test obs, with the newly booked ones marked (their uuid can change: OpenMRS re-saves an edited obs). */
  tests: T[];
}

/** Obs comment on a Test obs that has been booked: "MOBILAB_BOOKING:<booking id>". */
export const MOBILAB_BOOKED_PREFIX = 'MOBILAB_BOOKING:';

/** Mobilab caps a page at 200 results. */
const PAGE_SIZE = 200;


/** Standard (CIEL) vitals concepts sent along with the booking. */
const VITAL_CONCEPTS = {
  height: '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  weight: '5089AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  spo2: '5092AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
};

/**
 * Calls the mobilab-microservice (IH integration layer for the Mobilab API). The IH JWT is added
 * by the JwtInterceptor.
 */
@Injectable({ providedIn: 'root' })
export class MobilabService {
  private labTests$?: Observable<MobilabLabTest[]>;

  constructor(private http: HttpClient, private coreService: CoreService) { }

  /**
  * Share Prescription step for Mobilab. When the doctor has picked tests from the Mobilab Test
  * dropdown that aren't booked yet, a confirmation dialog opens: Go back stops the share, Confirm
  * books those tests. Tests booked on an earlier share are skipped, so tests added later get their
  * own booking on the next share. A failed booking never blocks the share: the doctor sees why
  * and can try again or carry on without it.
  * @param {any} visit - The visit (uuid, patient.uuid)
  * @param {T[]} tests - The visit's saved Test obs
  * @return {Observable<MobilabShareStep<T>>}
  */
  confirmAndBook<T extends MobilabTestObs>(visit: any, tests: T[]): Observable<MobilabShareStep<T>> {
    const all = tests || [];
    const pending = this.mobilabTests(all.filter(t => !this.isBooked(t)));
    if (!pending.length) { return of({ proceed: true, tests: all }); }
    const names = Array.from(new Set(pending.map(t => t.name)));
    const facilities = Array.from(new Set(pending.map(t => t.facility)));
    return this.coreService.openMobilabBookingConfirmModal({ tests: names, facility: facilities.join(', ') }).pipe(
      switchMap((confirmed: boolean) => confirmed
        ? this.bookWithRetry(visit?.uuid, visit?.patient?.uuid, all, pending)
        : of({ proceed: false, tests: all }))
    );
  }

  /** The Test obs was already booked with Mobilab. */
  isBooked(test: MobilabTestObs): boolean {
    return `${test?.comment || ''}`.startsWith(MOBILAB_BOOKED_PREFIX);
  }

  private bookWithRetry<T extends MobilabTestObs>(visitUuid: string, patientUuid: string, all: T[],
    pending: { facility: string; name: string; obs: MobilabTestObs }[]): Observable<MobilabShareStep<T>> {
    const names = Array.from(new Set(pending.map(t => t.name)));
    return this.bookVisitTests(visitUuid, patientUuid, names).pipe(
      switchMap(bookingId => this.markBooked(all, pending.map(p => p.obs), bookingId)),
      map(updated => {
        this.coreService.showToast('success', 'Mobilab lab test booking created', 'Lab tests booked', 'success-mobilab-booking-toast');
        return { proceed: true, tests: updated };
      }),
      catchError(err => this.coreService.openSharePrescriptionErrorModal({
        msg: `Lab test booking failed: ${this.bookingErrorMessage(err)} You can try again, or close this to continue without the booking.`,
        confirmBtnText: 'Try again'
      }).pipe(switchMap((retry: boolean) => retry
        ? this.bookWithRetry(visitUuid, patientUuid, all, pending)
        : of({ proceed: true, tests: all }))))
    );
  }

  /**
  * Tag the booked Test obs with the booking id (obs comment), so a later share books only new tests.
  * OpenMRS re-saves an edited obs under a new uuid, so the returned list carries the new uuids.
  */
  private markBooked<T extends MobilabTestObs>(all: T[], booked: MobilabTestObs[], bookingId: string): Observable<T[]> {
    const comment = `${MOBILAB_BOOKED_PREFIX}${bookingId}`;
    const saves = booked.filter(o => !!o.uuid).map(o =>
      this.http.post<any>(`${environment.baseURL}/obs/${o.uuid}`, { comment }).pipe(
        map(res => ({ old: o.uuid, uuid: (res?.uuid || o.uuid) as string })),
        catchError(() => of({ old: o.uuid, uuid: o.uuid as string }))
      ));
    return (saves.length ? forkJoin(saves) : of([] as { old?: string; uuid: string }[])).pipe(map(results => all.map(t => {
      const hit = results.find(r => r.old === t.uuid);
      return hit ? { ...t, uuid: hit.uuid, comment } : t;
    })));
  }

  private get baseURL(): string {
    const url = `${(environment as any).mobilabURL || ''}`.trim();
    return url && url !== 'undefined' ? url.replace(/\/$/, '') : '';
  }

  /**
  * The full Mobilab lab test catalog (all pages), sorted by name. Fetched once and cached.
  * @return {Observable<MobilabLabTest[]>} - Empty when MOBILAB_URL isn't configured or the call fails
  */
  getLabTests(): Observable<MobilabLabTest[]> {
    if (!this.baseURL) {
      console.warn('Mobilab: MOBILAB_URL is not configured — lab test list is empty.');
      return of([]);
    }
    if (!this.labTests$) {
      const page = (offset: number) =>
        this.http.get<MobilabPage<MobilabLabTest>>(`${this.baseURL}/v1/lab-tests`, { params: { limit: PAGE_SIZE, offset } })
          .pipe(map(res => ({ offset, res })));
      this.labTests$ = page(0).pipe(
        expand(({ offset, res }) => {
          const next = offset + PAGE_SIZE;
          return (res?.data?.length === PAGE_SIZE && next < (res?.meta?.total ?? Infinity)) ? page(next) : EMPTY;
        }),
        reduce((all: MobilabLabTest[], { res }) => all.concat(res?.data || []), []),
        map(tests => tests.filter(t => !!t?.name).sort((a, b) => a.name.localeCompare(b.name))),
        catchError(() => {
          this.labTests$ = undefined;
          return of([] as MobilabLabTest[]);
        }),
        shareReplay(1)
      );
    }
    return this.labTests$;
  }

  /**
  * Tests the doctor picked from the Mobilab catalog: saved Test obs of the form
  * "Mobilab Device:<Test>". Tests for the other facilities come from the standard test list and
  * are not booked with Mobilab.
  * @param {MobilabTestObs[]} tests - Saved Test obs
  * @return {{ facility: string; name: string; obs: MobilabTestObs }[]}
  */
  mobilabTests(tests: MobilabTestObs[] = []): { facility: string; name: string; obs: MobilabTestObs }[] {
    const out: { facility: string; name: string; obs: MobilabTestObs }[] = [];
    (tests || []).forEach(t => {
      const value = `${t?.value ?? ''}`;
      const facility = TESTING_FACILITIES.find(f => value.startsWith(`${f}:`));
      const name = facility ? value.slice(facility.length + 1).trim() : '';
      if (facility === MOBILAB_FACILITY && name) { out.push({ facility, name, obs: t }); }
    });
    return out;
  }

  /**
  * Create a Mobilab booking for the given tests. Booking ids are the visit uuid for the first
  * booking, then "<visit uuid>-2", "-3", ... for tests added later.
  * @param {string} visitUuid
  * @param {string} patientUuid
  * @param {string[]} testNames - Mobilab test names
  * @return {Observable<string>} - The booking id; errors carry a doctor-readable message
  */
  bookVisitTests(visitUuid: string, patientUuid: string, testNames: string[]): Observable<string> {
    if (!this.baseURL) { return throwError(() => new Error('Mobilab is not configured (MOBILAB_URL).')); }
    return this.freeBookingId(visitUuid, 1).pipe(
      switchMap(bookingId => this.createBooking(bookingId, visitUuid, patientUuid, testNames))
    );
  }

  /** First booking id of this visit that Mobilab doesn't have yet. */
  private freeBookingId(visitUuid: string, n: number): Observable<string> {
    const id = n === 1 ? visitUuid : `${visitUuid}-${n}`;
    return this.http.get(`${this.baseURL}/v1/bookings/${encodeURIComponent(id)}`).pipe(
      switchMap(() => n < 50 ? this.freeBookingId(visitUuid, n + 1) : throwError(() => new Error('Too many bookings for this visit.'))),
      catchError((err: HttpErrorResponse) => err?.status === 404 ? of(id) : throwError(() => err))
    );
  }

  /**
  * Doctor-readable message for a failed booking.
  * @param {any} err
  * @return {string}
  */
  bookingErrorMessage(err: any): string {
    return err?.error?.message || err?.message || 'Mobilab could not be reached.';
  }

  private createBooking(bookingId: string, visitUuid: string, patientUuid: string, testNames: string[]): Observable<string> {
    const openmrs = environment.baseURL;
    const patient$ = this.http.get<any>(`${openmrs}/patient/${patientUuid}?v=custom:(uuid,person:(display,gender,birthdate,attributes:(value,attributeType:(display))))`);
    const visit$ = this.http.get<any>(`${openmrs}/visit/${visitUuid}?v=custom:(encounters:(encounterType:(display),obs:(value,comment,concept:(uuid))))`);
    return forkJoin({ patient: patient$, visit: visit$, catalog: this.getLabTests() }).pipe(
      switchMap(({ patient, visit, catalog }) => {
        const payload = this.buildPayload(bookingId, patient, visit, catalog, testNames);
        return this.http.post(`${this.baseURL}/v1/bookings`, payload);
      }),
      map(() => bookingId)
    );
  }

  /** Mobilab booking payload; throws with a doctor-readable message when required data is missing. */
  private buildPayload(bookingId: string, patient: any, visit: any, catalog: MobilabLabTest[], testNames: string[]): any {
    const person = patient?.person || {};
    const codeByName = new Map(catalog.map(t => [t.name.toLowerCase(), t.code]));
    const missing = testNames.filter(n => !codeByName.get(n.toLowerCase()));
    if (missing.length) {
      throw new Error(`These tests were not found in the Mobilab catalog: ${missing.join(', ')}.`);
    }
    const phone = this.normalizePhone(person.attributes?.find((a: any) => a?.attributeType?.display === 'Telephone Number')?.value);
    if (!phone) { throw new Error('The patient has no valid phone number, which Mobilab needs for the booking.'); }
    const gender = ({ M: 'male', F: 'female' } as any)[`${person.gender || ''}`.toUpperCase()];
    if (!gender) { throw new Error('Mobilab bookings need the patient\'s gender to be male or female.'); }
    const dob = `${person.birthdate || ''}`.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) { throw new Error('The patient has no date of birth, which Mobilab needs for the booking.'); }

    return {
      booking_id: bookingId,
      patient_name: person.display,
      patient_phone: phone,
      dob,
      gender,
      selected_tests: { test_codes: Array.from(new Set(testNames.map(n => codeByName.get(n.toLowerCase())))) },
      ...this.vitals(visit)
    };
  }

  /** Digits only with country code and no leading +; a bare 10-digit number is taken as Indian (91). */
  private normalizePhone(value: any): string {
    let digits = `${value ?? ''}`.replace(/\D/g, '').replace(/^0+/, '');
    if (digits.length === 10) { digits = `91${digits}`; }
    return /^[1-9]\d{6,14}$/.test(digits) ? digits : '';
  }

  /** Vitals from the Vitals encounter; BP uses the final (highest-numbered) NCD reading when present. */
  private vitals(visit: any): { [key: string]: number } {
    const obs: any[] = (visit?.encounters || [])
      .filter((e: any) => e?.encounterType?.display === 'Vitals')
      .reduce((all: any[], e: any) => all.concat(e?.obs || []), []);
    const num = (o: any) => { const n = parseFloat(o?.value); return Number.isFinite(n) && n > 0 ? n : undefined; };
    const pick = (uuid: string) => {
      const list = obs.filter(o => o?.concept?.uuid === uuid && num(o) !== undefined);
      if (!list.length) { return undefined; }
      return num(list.reduce((best, o) => (Number(o?.comment) || 0) >= (Number(best?.comment) || 0) ? o : best));
    };
    const out: { [key: string]: number | undefined } = {
      sys: pick(conceptIds.conceptBpSystolic),
      dia: pick(conceptIds.conceptBpDiastolic),
      height: pick(VITAL_CONCEPTS.height),
      weight: pick(VITAL_CONCEPTS.weight),
      spo2: pick(VITAL_CONCEPTS.spo2),
    };
    if (out.spo2 !== undefined && out.spo2 > 100) { delete out.spo2; }
    Object.keys(out).forEach(k => out[k] === undefined && delete out[k]);
    return out as { [key: string]: number };
  }
}
