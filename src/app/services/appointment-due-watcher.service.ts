import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import * as moment from 'moment';
import { environment } from 'src/environments/environment';
import { doctorDetails } from 'src/config/constant';
import { getCacheData } from '../utils/utility-functions';
import { AppointmentModel } from '../model/model';
import { AppointmentService } from './appointment.service';
import {
  AppointmentDueComponent,
  AppointmentDuePopupData,
  AppointmentDueResult,
} from '../modal-components/appointment-due/appointment-due.component';

/** An appointment to remind the doctor about (also the portal's `appointment_due` payload). */
export interface AppointmentDueData {
  appointmentId: number;
  visitUuid: string;
  patientName?: string;
  /** Appointment time shown in the popup, e.g. "10:30 AM - 11:00 AM". */
  slotTime?: string;
}

const CHECK_EVERY_MS = 30 * 1000;
// Used when an appointment has no slot duration.
const DEFAULT_SLOT_MINUTES = 30;
// Appointments the doctor started or cancelled from the popup, kept across page reloads.
const HANDLED_KEY = 'appointmentPopupHandled';
const KEEP_HANDLED_MS = 24 * 60 * 60 * 1000;

/**
 * "You have video consultation appointment now" popup for doctors, in the middle of the
 * screen, with Start Consultation (opens the patient's visit summary) and Cancel. The page
 * behind it stays usable, and an ongoing call is left as it is.
 *
 * While a doctor is logged in (any page), every 30 seconds it loads the doctor's appointments
 * and reminds about each booked one from the start of its slot until the slot ends, showing the
 * appointment time. One popup at a time: the next due appointment is shown after
 * it closes. An appointment is not shown again once the doctor clicks Start Consultation or
 * Cancel, or starts the visit note (the visit leaves "Awaiting Consult").
 * Only on a Turn server (IS_TURN_SERVER=true), and off unless APPOINTMENT_POPUP_ENABLED=true.
 */
@Injectable({ providedIn: 'root' })
export class AppointmentDueWatcherService {
  private timer: any;
  private busy = false;
  /** Appointments to remind about now, from the last check. */
  private due = new Map<number, AppointmentDueData>();
  /** The popup on screen and the appointment it is for. */
  private dialogRef: MatDialogRef<AppointmentDueComponent, AppointmentDueResult> | null = null;
  private dialogFor: number | null = null;

  constructor(
    private appointmentService: AppointmentService,
    private dialog: MatDialog,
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
    this.due.clear();
    this.closePopup();
  }

  /** The portal's `appointment_due` event: remind unless already handled. */
  remind(data: AppointmentDueData): void {
    if (!this.enabled || !data?.visitUuid || !data.appointmentId) return;
    if (this.readHandled()[data.appointmentId]) return;
    this.due.set(data.appointmentId, data);
    this.showNext();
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
    const handled = this.readHandled();
    this.due.clear();
    appointments.forEach((a) => {
      // "Visit In Progress" means the visit note was started: no more reminders.
      if (a.status !== 'booked' || !a.visitUuid || a.visitStatus !== 'Awaiting Consult') return;
      if (handled[a.id]) return;
      const start = moment(a.slotJsDate);
      const minutes = Number(a.slotDuration) > 0 && a.slotDurationUnit ? null : DEFAULT_SLOT_MINUTES;
      const end = minutes
        ? start.clone().add(minutes, 'minutes')
        : start.clone().add(Number(a.slotDuration), a.slotDurationUnit as moment.unitOfTime.DurationConstructor);
      // From the slot start until the slot ends.
      if (now >= start.valueOf() && now <= end.valueOf()) {
        this.due.set(a.id, {
          appointmentId: a.id,
          visitUuid: a.visitUuid,
          patientName: a.patientName,
          slotTime: `${start.format('hh:mm A')} - ${end.format('hh:mm A')}`,
        });
      }
    });

    // Visit note started or slot over: take the popup off the screen.
    if (this.dialogFor !== null && !this.due.has(this.dialogFor)) this.closePopup();
    this.showNext();
  }

  /** Show the popup for the next due appointment, unless one is already on screen. */
  private showNext(): void {
    if (this.dialogRef) return;
    const data = this.due.values().next().value as AppointmentDueData | undefined;
    if (!data) return;

    const id = data.appointmentId;
    const ref = this.dialog.open<AppointmentDueComponent, AppointmentDuePopupData, AppointmentDueResult>(
      AppointmentDueComponent,
      {
        panelClass: 'modal-md',
        data: { patientName: data.patientName, slotTime: data.slotTime },
        // Leave the page behind usable, and close only with the buttons.
        hasBackdrop: false,
        disableClose: true,
        autoFocus: false,
      }
    );
    this.dialogRef = ref;
    this.dialogFor = id;

    ref.afterClosed().subscribe((result) => {
      if (this.dialogRef === ref) {
        this.dialogRef = null;
        this.dialogFor = null;
      }
      if (result === 'start' || result === 'cancel') {
        this.markHandled(id);
        this.due.delete(id);
      }
      if (result === 'start') this.openVisitSummary(data.visitUuid);
      if (this.timer) this.showNext();
    });
  }

  private closePopup(): void {
    const ref = this.dialogRef;
    this.dialogRef = null;
    this.dialogFor = null;
    ref?.close();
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

  private readHandled(): Record<string, number> {
    let handled: Record<string, number> = {};
    try {
      handled = JSON.parse(localStorage.getItem(HANDLED_KEY) || '{}') || {};
    } catch {
      handled = {};
    }
    const cutoff = Date.now() - KEEP_HANDLED_MS;
    Object.keys(handled).forEach((id) => {
      if (handled[id] < cutoff) delete handled[id];
    });
    return handled;
  }

  private markHandled(id: number): void {
    const handled = this.readHandled();
    handled[id] = Date.now();
    localStorage.setItem(HANDLED_KEY, JSON.stringify(handled));
  }
}
