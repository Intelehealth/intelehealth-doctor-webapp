import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { EMPTY, Observable, defer, forkJoin, of } from 'rxjs';
import { catchError, expand, map, reduce, shareReplay, switchMap, tap } from 'rxjs/operators';
import { conceptIds, MOBILAB_FACILITY, MOBILAB_URINE_PANEL } from 'src/config/constant';
import { environment } from 'src/environments/environment';
import { splitTestValue } from 'src/app/utils/utility-functions';
import { CoreService } from './core/core.service';
import { SKIP_ERROR_INTERCEPTOR } from 'src/app/core/interceptors/error-interceptor.context';
import { encodeVisitId, maskPhoneNumber } from 'src/app/utils/visit-id-codec';

export interface MobilabLabTest {
  name: string;
  code: string;
  sample_type?: string;
  codes?: string[];
}

/** A Mobilab profile: a named group of tests (its own code is null, so it isn't booked by code). */
interface MobilabLabProfile {
  name: string;
  code?: string | null;
  tests?: { name: string; code: string }[];
}

/** One option of the Mobilab Test dropdown. `name` is what is saved in the Test obs. */
export interface MobilabTestOption {
  name: string;
  label: string;
  group?: string;
  allOrNone?: boolean;
}

interface MobilabPage<T> {
  data: T[];
  meta?: { total?: number };
}

/** A saved Test obs ("<Testing Facility>:<Test>"); the comment marks it as booked with Mobilab. */
export interface MobilabTestObs {
  value?: any;
  uuid?: string;
  comment?: string;
}

/** A Mobilab test the doctor picked, with its Test obs. */
interface PendingTest {
  name: string;
  facility: string;
  obs: MobilabTestObs;
}

/** The "Lab Test Booking" box of the Share prescription dialog: Mobilab tests not booked yet. */
export interface MobilabBooking {
  tests: string[];
  facility: string;
}

/** Obs comment on a Test obs that has been booked: "MOBILAB_BOOKING:<booking id>". */
export const MOBILAB_BOOKED_PREFIX = 'MOBILAB_BOOKING:';

/** Mobilab caps a page at 200 results. */
const PAGE_SIZE = 200;


/**
 * Calls the mobilab-microservice (IH integration layer for the Mobilab API). The IH JWT is added
 * by the JwtInterceptor.
 */
@Injectable({ providedIn: 'root' })
export class MobilabService {
  private labTests$?: Observable<MobilabLabTest[]>;
  private labProfiles$?: Observable<MobilabLabProfile[]>;

  constructor(private http: HttpClient, private coreService: CoreService) { }

  /**
  * Mobilab tests picked from the Mobilab Test dropdown that aren't booked yet, for the "Lab Test
  * Booking" box of the Share prescription dialog (one Confirm for the booking and the share, like
  * the NAMCO referral). Tests booked on an earlier share are skipped, so tests added later get
  * their own booking on the next share.
  * @param {MobilabTestObs[]} tests - The visit's saved Test obs
  * @return {MobilabBooking | null} - null when there is nothing to book
  */
  pendingBooking(tests: MobilabTestObs[]): MobilabBooking | null {
    const pending = this.mobilabTests((tests || []).filter(t => !this.isBooked(t)));
    if (!pending.length) { return null; }
    return {
      tests: Array.from(new Set(pending.map(t => t.name))),
      facility: Array.from(new Set(pending.map(t => t.facility))).join(', ')
    };
  }

  /**
  * Book the pending Mobilab tests, after the doctor confirmed the Share prescription dialog. A
  * failed booking never blocks the share: the doctor sees why and can try again or carry on.
  * @param {any} visit - The visit (uuid, patient.uuid)
  * @param {T[]} tests - The visit's saved Test obs
  * @return {Observable<T[]>} - The Test obs, booked ones marked (their uuid can change: OpenMRS re-saves an edited obs)
  */
  book<T extends MobilabTestObs>(visit: any, tests: T[]): Observable<T[]> {
    const all = tests || [];
    const pending = this.mobilabTests(all.filter(t => !this.isBooked(t)));
    if (!pending.length) { return of(all); }
    const names = Array.from(new Set(pending.map(t => t.name)));
    return this.bookWithRetry(visit?.uuid, visit?.patient?.uuid, all, pending, names);
  }

  /** The Test obs was already booked with Mobilab. */
  private isBooked(test: MobilabTestObs): boolean {
    return `${test?.comment || ''}`.startsWith(MOBILAB_BOOKED_PREFIX);
  }

  private bookWithRetry<T extends MobilabTestObs>(visitUuid: string, patientUuid: string, all: T[],
    pending: PendingTest[], names: string[]): Observable<T[]> {
    return this.createBooking(visitUuid, patientUuid, names, all).pipe(
      switchMap(bookingId => this.markBooked(all, pending.map(p => p.obs), bookingId)),
      map(updated => {
        this.coreService.showToast('success', 'Mobilab lab test booking created', 'Lab tests booked', 'success-mobilab-booking-toast');
        return updated;
      }),
      catchError(err => this.coreService.openSharePrescriptionErrorModal({
        msg: `Lab test booking failed: ${this.bookingErrorMessage(err)} You can try again, or close this to continue without the booking.`,
        confirmBtnText: 'Try again'
      }).pipe(switchMap((retry: boolean) => retry
        ? this.bookWithRetry(visitUuid, patientUuid, all, pending, names)
        : of(all))))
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

  /** Share one fetch between callers; on failure emit [] and drop the cache so the next call retries. */
  private cached<T>(source: Observable<T[]>, clear: () => void): Observable<T[]> {
    return source.pipe(
      catchError(() => {
        clear();
        return of([] as T[]);
      }),
      shareReplay(1)
    );
  }

  /**
  * The full Mobilab lab test catalog (all pages), sorted by name, with the urine tests offered as
  * one "Urine Routine Examination" option (see MOBILAB_URINE_PANEL). Fetched once and cached.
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
      this.labTests$ = this.cached(page(0).pipe(
        expand(({ offset, res }) => {
          const next = offset + PAGE_SIZE;
          return (res?.data?.length === PAGE_SIZE && next < (res?.meta?.total ?? Infinity)) ? page(next) : EMPTY;
        }),
        reduce((all: MobilabLabTest[], { res }) => all.concat(res?.data || []), []),
        map(tests => this.withUrinePanel(tests.filter(t => !!t?.name && !!t?.code)).sort((a, b) => a.name.localeCompare(b.name)))
      ), () => this.labTests$ = undefined);
    }
    return this.labTests$;
  }

  /**
  * Mobilab profiles (groups of tests), used only to group the Test dropdown. Empty on failure, in
  * which case the dropdown just shows the tests without headings.
  * @return {Observable<MobilabLabProfile[]>}
  */
  private getLabProfiles(): Observable<MobilabLabProfile[]> {
    if (!this.baseURL) { return of([]); }
    if (!this.labProfiles$) {
      this.labProfiles$ = this.cached(
        this.http.get<MobilabPage<MobilabLabProfile>>(`${this.baseURL}/v1/lab-profiles`, { params: { limit: PAGE_SIZE, offset: 0 } })
          .pipe(map(res => (res?.data || []).filter(p => !!p?.name))),
        () => this.labProfiles$ = undefined);
    }
    return this.labProfiles$;
  }

  /** Booking's assigned_to: the (only) Mobilab user; null (= whole clinic) if none or the call fails. */
  private getAssignee(): Observable<number | null> {
    return this.http.get<MobilabPage<{ id: number }>>(`${this.baseURL}/v1/users`, { context: new HttpContext().set(SKIP_ERROR_INTERCEPTOR, true) })
      .pipe(map(res => res?.data?.[0]?.id ?? null), catchError(() => of(null)));
  }

  /**
  * Test dropdown options: each test listed under its profile heading ("Lipid Profile", ...), in the
  * profiles' order; tests in no profile and the urine panel come last without a heading.
  * @return {Observable<MobilabTestOption[]>}
  */
  getTestOptions(): Observable<MobilabTestOption[]> {
    return forkJoin({ tests: this.getLabTests(), profiles: this.getLabProfiles() }).pipe(
      map(({ tests, profiles }) => {
        const groupOf = new Map<string, number>();
        profiles.forEach((p, i) => (p.tests || []).forEach(t => { if (!groupOf.has(t.code)) { groupOf.set(t.code, i); } }));
        // The whole-panel entry is only for booking older saved obs; the dropdown lists the urine tests
        const options = tests.filter(t => !t.codes?.length).map(t => {
          const code = t.code.trim();
          const g = groupOf.get(t.code);
          return {
            option: {
              name: t.name,
              label: code.toLowerCase() !== t.name.toLowerCase() ? `${t.name} (${code})` : t.name,
              group: g === undefined ? undefined : profiles[g].name,
              ...(this.isUrine(t) ? { allOrNone: true } : {})
            } as MobilabTestOption,
            order: g === undefined ? profiles.length : g
          };
        });
        return options.sort((a, b) => a.order - b.order).map(o => o.option);
      })
    );
  }

  private isUrine(t: MobilabLabTest): boolean {
    return `${t.sample_type || ''}`.toLowerCase() === 'urine';
  }

  /** Add a whole-urine-panel entry (all urine codes), so a Test obs saved as the panel still books. */
  private withUrinePanel(tests: MobilabLabTest[]): MobilabLabTest[] {
    const urineCodes = tests.filter(t => this.isUrine(t)).map(t => t.code);
    return urineCodes.length
      ? [...tests, { name: MOBILAB_URINE_PANEL, code: 'URINE', sample_type: 'urine', codes: urineCodes }]
      : tests;
  }

  /**
  * Tests the doctor picked from the Mobilab catalog: saved Test obs of the form
  * "Mobilab Device:<Test>". Tests for the other facilities come from the standard test list and
  * are not booked with Mobilab.
  * @param {MobilabTestObs[]} tests - Saved Test obs
  * @return {{ facility: string; name: string; obs: MobilabTestObs }[]}
  */
  private mobilabTests(tests: MobilabTestObs[]): PendingTest[] {
    return tests
      .map(obs => ({ ...splitTestValue(obs?.value), obs }))
      .filter((t): t is PendingTest => t.facility === MOBILAB_FACILITY && !!t.name);
  }

  /**
  * Create a Mobilab booking for the given tests: Mobilab "Create Booking" (POST /v1/bookings), the
  * only Mobilab call made. Booking ids are "IH-" + the masked visit uuid (see visit-id-codec; decode with
  * decodeVisitId) for the first booking, then "<masked id>-2", "-3", ... for tests added later,
  * counted from the bookings already recorded on the visit's Test obs (no lookup call to Mobilab).
  * @param {string} visitUuid
  * @param {string} patientUuid
  * @param {string[]} testNames - Mobilab test names
  * @param {MobilabTestObs[]} tests - The visit's saved Test obs (to count earlier bookings)
  * @return {Observable<string>} - The booking id; errors carry a doctor-readable message
  */
  private createBooking(visitUuid: string, patientUuid: string, testNames: string[], tests: MobilabTestObs[]): Observable<string> {
    return defer(() => {
      if (!this.baseURL) { throw new Error('Mobilab is not configured (MOBILAB_URL).'); }
      const bookingId = this.nextBookingId(visitUuid, tests);
      const openmrs = environment.baseURL;
      const patient$ = this.http.get<any>(`${openmrs}/patient/${patientUuid}?v=custom:(uuid,person:(display,gender,birthdate,attributes:(value,attributeType:(display))))`);
      const visit$ = this.http.get<any>(`${openmrs}/visit/${visitUuid}?v=custom:(encounters:(encounterType:(display),obs:(value,comment,concept:(uuid))))`);
      return forkJoin({ patient: patient$, visit: visit$, catalog: this.getLabTests(), assignedTo: this.getAssignee() }).pipe(
        switchMap(({ patient, visit, catalog, assignedTo }) => {
          const payload = this.buildPayload(bookingId, patient, visit, catalog, testNames, assignedTo);
          return this.http.post(`${this.baseURL}/v1/bookings`, payload, { context: new HttpContext().set(SKIP_ERROR_INTERCEPTOR, true) });
        }),
        tap(res => console.log('[Mobilab] booking created:', bookingId, res)),
        map(() => bookingId)
      );
    });
  }

  /** Next booking id of the visit: the masked visit uuid, with "-<n>" from the 2nd booking on. */
  private nextBookingId(visitUuid: string, tests: MobilabTestObs[]): string {
    const base = encodeVisitId(visitUuid);
    const earlier = new Set(tests
      .filter(t => this.isBooked(t))
      .map(t => `${t.comment}`.slice(MOBILAB_BOOKED_PREFIX.length).trim())
      .filter(Boolean));
    let n = earlier.size + 1;
    let id = n === 1 ? base : `${base}-${n}`;
    while (earlier.has(id)) { n++; id = `${base}-${n}`; }
    return id;
  }

  /**
  * Masked name: first letter of each word, then "XXX" ("Ramesh Kumar" -> "RXXX KXXX").
  * Mobilab requires a name, so it can't be left out.
  */
  private maskName(name: any): string {
    const words = `${name ?? ''}`.trim().split(/\s+/).filter(Boolean);
    return words.length ? words.map(w => `${w.charAt(0).toUpperCase()}XXX`).join(' ') : 'XXX';
  }

  /** Doctor-readable message for a failed booking. */
  private bookingErrorMessage(err: any): string {
    if (typeof err === 'string' && err.trim()) { return err; }
    return err?.error?.error?.message || err?.error?.message || err?.message || 'Mobilab could not be reached.';
  }

  /** Mobilab booking payload; throws with a doctor-readable message when required data is missing. */
  private buildPayload(bookingId: string, patient: any, visit: any, catalog: MobilabLabTest[], testNames: string[], assignedTo: number): any {
    const person = patient?.person || {};
    const byName = new Map(catalog.map(t => [t.name.toLowerCase(), t]));
    const missing = testNames.filter(n => !byName.get(n.toLowerCase()));
    if (missing.length) {
      throw new Error(`These tests were not found in the Mobilab catalog: ${missing.join(', ')}.`);
    }
    // The urine panel option books all its urine test codes
    const testCodes = Array.from(new Set(testNames.reduce((all: string[], n) => {
      const t = byName.get(n.toLowerCase())!;
      return all.concat(t.codes || [t.code]);
    }, [])));
    if (!patient?.uuid) { throw new Error('The patient could not be loaded for the booking.'); }
    const telephone = (person.attributes || []).find((a: any) => a?.attributeType?.display === 'Telephone Number')?.value;
    const phone = maskPhoneNumber(telephone);
    if (!phone) { throw new Error('The patient has no phone number, which Mobilab needs for the booking.'); }
    const gender = ({ M: 'male', F: 'female' } as any)[`${person.gender || ''}`.toUpperCase()];
    if (!gender) { throw new Error('Mobilab bookings need the patient\'s gender to be male or female.'); }
    const dob = `${person.birthdate || ''}`.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) { throw new Error('The patient has no date of birth, which Mobilab needs for the booking.'); }

    return {
      booking_id: bookingId,
      patient_name: this.maskName(person.display),
      patient_phone: phone,
      dob,
      gender,
      selected_tests: { test_codes: testCodes },
      assigned_to: assignedTo,
      ...this.vitals(visit)
    };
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
      height: pick(conceptIds.conceptHeight),
      weight: pick(conceptIds.conceptWeight),
      spo2: pick(conceptIds.conceptSpo2),
    };
    if (out.spo2 !== undefined && out.spo2 > 100) { delete out.spo2; }
    Object.keys(out).forEach(k => out[k] === undefined && delete out[k]);
    return out as { [key: string]: number };
  }
}
