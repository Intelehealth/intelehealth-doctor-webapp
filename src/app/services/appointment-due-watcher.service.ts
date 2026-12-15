import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { ActiveToast, ToastrService } from 'ngx-toastr';
import { TranslateService } from '@ngx-translate/core';
import * as moment from 'moment';
import { environment } from 'src/environments/environment';
import { doctorDetails } from 'src/config/constant';
import { getCacheData } from '../utils/utility-functions';
import { AppointmentModel } from '../model/model';
import { AppointmentService } from './appointment.service';

/** An appointment to remind the doctor about (also the portal's `appointment_due` payload). */
export interface AppointmentDueData {
  appointmentId: number;
  visitUuid: string;
  patientName?: string;
}

const CHECK_EVERY_MS = 30 * 1000;
const DEFAULT_BEFORE_MINUTES = 5;
// Closed with x but not joined: show the reminder again after this long.
const REPEAT_AFTER_CLOSE_MS = 2 * 1000;
// Used when an appointment has no slot duration.
const DEFAULT_SLOT_MINUTES = 30;
// Appointments the doctor joined from the reminder, kept across page reloads.
const JOINED_KEY = 'appointmentPopupJoined';
const KEEP_JOINED_MS = 24 * 60 * 60 * 1000;

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * "You have video consultation appointment now" reminder for doctors, as a toast at the top
 * of the page with a JOIN CONSULTATION action that opens the patient's visit summary. It does
 * not block the page, and an ongoing call is left as it is.
 *
 * While a doctor is logged in (any page), every 30 seconds it loads the doctor's appointments
 * and reminds about each booked one from APPOINTMENT_POPUP_BEFORE_MINUTES (default 5) before
 * its slot until the slot ends. The reminder keeps coming back (2 seconds after it is closed)
 * until the doctor clicks it or starts the visit note (the visit leaves "Awaiting Consult").
 * Only on a Turn server (IS_TURN_SERVER=true), and off unless APPOINTMENT_POPUP_ENABLED=true.
 */
@Injectable({ providedIn: 'root' })
export class AppointmentDueWatcherService {
  private timer: any;
  private busy = false;
  /** Appointments to remind about now, from the last check. */
  private due = new Map<number, AppointmentDueData>();
  /** Reminder toasts on screen, by appointment id. */
  private toasts = new Map<number, ActiveToast<any>>();
  private repeatTimers = new Map<number, any>();

  constructor(
    private appointmentService: AppointmentService,
    private toastr: ToastrService,
    private translate: TranslateService,
    private router: Router
  ) { }

  private get enabled(): boolean {
    return !!environment.isTurnServer && !!environment.appointmentPopupEnabled;
  }

  start(): void {
    if (!this.enabled || this.timer) return;
    if (getCacheData(false, doctorDetails.ROLE) !== 'doctor') return;
    this.check();
    this.timer = setInterval(() => this.check(), CHECK_EVERY_MS);
  }

  stop(): void {
    clearInterval(this.timer);
    this.timer = null;
    this.repeatTimers.forEach((t) => clearTimeout(t));
    this.repeatTimers.clear();
    this.toasts.forEach((toast) => this.toastr.remove(toast.toastId));
    this.toasts.clear();
    this.due.clear();
  }

  /** The portal's `appointment_due` event: remind unless already joined or on screen. */
  remind(data: AppointmentDueData): void {
    if (!this.enabled || !data?.visitUuid || !data.appointmentId) return;
    if (this.readJoined()[data.appointmentId]) return;
    this.showToast(data);
  }

  private check(): void {
    const userUuid = getCacheData(true, doctorDetails.USER)?.uuid;
    if (!userUuid || this.busy) return;
    this.busy = true;
    this.appointmentService.getUserSlots(
      userUuid,
      moment().format('DD/MM/YYYY'),
      moment().add(1, 'day').format('DD/MM/YYYY'),
      null,
      false
    ).subscribe({
      next: (res) => {
        this.busy = false;
        this.updateDue(res?.data || []);
      },
      error: () => { this.busy = false; },
    });
  }

  private updateDue(appointments: AppointmentModel[]): void {
    const now = Date.now();
    const beforeMs = this.beforeMs;
    const joined = this.readJoined();
    this.due.clear();
    appointments.forEach((a) => {
      // "Visit In Progress" means the visit note was started: no more reminders.
      if (a.status !== 'booked' || !a.visitUuid || a.visitStatus !== 'Awaiting Consult') return;
      if (joined[a.id]) return;
      const start = moment(a.slotJsDate);
      const minutes = Number(a.slotDuration) > 0 && a.slotDurationUnit ? null : DEFAULT_SLOT_MINUTES;
      const end = minutes
        ? start.clone().add(minutes, 'minutes')
        : start.clone().add(Number(a.slotDuration), a.slotDurationUnit as moment.unitOfTime.DurationConstructor);
      if (now >= start.valueOf() - beforeMs && now <= end.valueOf()) {
        this.due.set(a.id, { appointmentId: a.id, visitUuid: a.visitUuid, patientName: a.patientName });
      }
    });

    // Visit note started, slot over or joined: take the reminder off the screen.
    this.toasts.forEach((toast, id) => {
      if (!this.due.has(id)) this.dismiss(id);
    });
    this.repeatTimers.forEach((t, id) => {
      if (!this.due.has(id)) {
        clearTimeout(t);
        this.repeatTimers.delete(id);
      }
    });
    this.due.forEach((data) => this.showToast(data));
  }

  private showToast(data: AppointmentDueData): void {
    const id = data.appointmentId;
    if (this.toasts.has(id) || this.repeatTimers.has(id)) return;

    const t = (key: string) => escapeHtml(this.translate.instant(key));
    const patient = data.patientName ? `<div class="appt-due-toast__patient">${escapeHtml(data.patientName)}</div>` : '';
    const message = `${patient}<span class="appt-due-toast__join">${t('Join consultation').toUpperCase()}</span>`;
    const toast = this.toastr.info(message, this.translate.instant('You have video consultation appointment now'), {
      positionClass: 'toast-top-center',
      toastClass: 'ngx-toastr appt-due-toast',
      disableTimeOut: true,
      closeButton: true,
      tapToDismiss: true,
      enableHtml: true,
    });
    // preventDuplicates can refuse an identical toast already on screen.
    if (!toast) return;
    this.toasts.set(id, toast);

    let joined = false;
    toast.onTap.subscribe(() => {
      joined = true;
      this.markJoined(id);
      this.due.delete(id);
      this.openVisitSummary(data.visitUuid);
    });
    toast.onHidden.subscribe(() => {
      if (this.toasts.get(id) === toast) this.toasts.delete(id);
      // Closed with x without joining: remind again shortly, while it is still due.
      if (!joined && this.due.has(id) && this.timer) {
        this.repeatTimers.set(id, setTimeout(() => {
          this.repeatTimers.delete(id);
          const stillDue = this.due.get(id);
          if (stillDue) this.showToast(stillDue);
        }, REPEAT_AFTER_CLOSE_MS));
      }
    });
  }

  private dismiss(id: number): void {
    const toast = this.toasts.get(id);
    this.toasts.delete(id);
    if (toast) this.toastr.remove(toast.toastId);
  }

  private openVisitSummary(visitUuid: string): void {
    const target = ['/dashboard/visit-summary', visitUuid];
    // The visit summary page reads the visit id once, so going from one visit summary to
    // another needs a fresh load of the route.
    if (this.router.url.includes('/visit-summary')) {
      this.router.navigateByUrl('/dashboard', { skipLocationChange: true })
        .then(() => this.router.navigate(target));
    } else {
      this.router.navigate(target);
    }
  }

  private get beforeMs(): number {
    const n = Number(environment.appointmentPopupBeforeMinutes ?? DEFAULT_BEFORE_MINUTES);
    return Number.isFinite(n) && n > 0 ? n * 60 * 1000 : 0;
  }

  private readJoined(): Record<string, number> {
    let joined: Record<string, number> = {};
    try {
      joined = JSON.parse(localStorage.getItem(JOINED_KEY) || '{}') || {};
    } catch {
      joined = {};
    }
    const cutoff = Date.now() - KEEP_JOINED_MS;
    Object.keys(joined).forEach((id) => {
      if (joined[id] < cutoff) delete joined[id];
    });
    return joined;
  }

  private markJoined(id: number): void {
    const joined = this.readJoined();
    joined[id] = Date.now();
    localStorage.setItem(JOINED_KEY, JSON.stringify(joined));
  }
}
