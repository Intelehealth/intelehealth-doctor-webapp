import { Component, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import * as moment from 'moment';
import { Subscription } from 'rxjs';
import { PageTitleService } from 'src/app/core/page-title/page-title.service';
import { AppointmentService } from 'src/app/services/appointment.service';
import { AppConfigService } from 'src/app/services/app-config.service';
import { ToastrService } from 'ngx-toastr';
import { TURN_SERVER_REQUIRED_MSG } from 'src/app/main-container/sidebar-menu-list/sidebar-menu-list.component';
import {
  DoctorAvailability,
  DoctorAvailabilityResponse,
  DoctorAvailabilitySummary,
  DoctorBookedAppointment,
} from './doctor-availability.model';

export type AvailabilityDay = 'today' | 'tomorrow';

/** A bar or booking marker placed on the timeline, in % of the timeline width. */
interface TimelineBlock {
  left: number;
  width: number;
  label: string;
}

interface BookingBlock extends TimelineBlock {
  appointment: DoctorBookedAppointment;
}

interface DoctorRow {
  doctor: DoctorAvailability;
  initials: string;
  rangeText: string;
  bars: TimelineBlock[];
  bookings: BookingBlock[];
}

const DATE_FORMAT = 'DD/MM/YYYY';
const DEFAULT_START_HOUR = 9;
const DEFAULT_END_HOUR = 18;

@Component({
  selector: 'app-doctor-availability',
  templateUrl: './doctor-availability.component.html',
  styleUrls: ['./doctor-availability.component.scss'],
})
export class DoctorAvailabilityComponent implements OnInit, OnDestroy {
  selectedDay: AvailabilityDay = 'today';
  loading = false;
  error: string | null = null;

  summary: DoctorAvailabilitySummary | null = null;
  rows: DoctorRow[] = [];
  hours: number[] = [];
  startHour = DEFAULT_START_HOUR;
  endHour = DEFAULT_END_HOUR;
  expanded = new Set<string>();

  private sub: Subscription | null = null;

  constructor(
    private appointmentService: AppointmentService,
    private pageTitleService: PageTitleService,
    private translateService: TranslateService,
    private router: Router,
    private toastr: ToastrService,
    private appConfigService: AppConfigService,
  ) {}

  ngOnInit(): void {
    // Opened by URL with the Turn Server switch off: same toast as the sidebar, then back to admin.
    if (!this.appConfigService.isTurnServerEnabled) {
      this.toastr.warning(TURN_SERVER_REQUIRED_MSG, 'Turn Server is off');
      this.router.navigate(['/admin']);
      return;
    }
    this.pageTitleService.setTitle({ title: 'Doctor Availability', imgUrl: 'assets/svgs/menu-calendar-circle.svg' });
    this.load();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  get selectedDate(): moment.Moment {
    const day = moment().startOf('day');
    return this.selectedDay === 'tomorrow' ? day.add(1, 'day') : day;
  }

  get scheduleTitle(): string {
    return this.selectedDay === 'tomorrow' ? "Tomorrow's schedule" : "Today's schedule";
  }

  get subtitle(): string {
    const parts = [this.selectedDate.format('dddd, D MMMM YYYY')];
    if (this.rows.length) {
      parts.push(`${this.rows.length} ${this.translateService.instant(this.rows.length === 1 ? 'doctor' : 'doctors')}`);
      parts.push(`${this.hourLabel(this.startHour)} ${this.translateService.instant('to')} ${this.hourLabel(this.endHour)}`);
    }
    return parts.join(' · ');
  }

  selectDay(day: AvailabilityDay): void {
    if (day === this.selectedDay && !this.error) return;
    this.selectedDay = day;
    this.load();
  }

  load(): void {
    this.sub?.unsubscribe();
    this.loading = true;
    this.error = null;
    this.expanded.clear();

    this.sub = this.appointmentService.getDoctorAvailability(this.selectedDate.format(DATE_FORMAT)).subscribe({
      next: (res: { status: boolean; data: DoctorAvailabilityResponse; message?: string }) => {
        this.loading = false;
        if (!res?.status || !res.data) {
          this.setError(res?.message);
          return;
        }
        this.build(res.data);
      },
      error: (err) => {
        this.loading = false;
        this.setError(err?.error?.message);
      },
    });
  }

  toggleExpanded(row: DoctorRow): void {
    const id = row.doctor.userUuid;
    this.expanded.has(id) ? this.expanded.delete(id) : this.expanded.add(id);
  }

  hourPosition(hour: number): number {
    return ((hour - this.startHour) / (this.endHour - this.startHour)) * 100;
  }

  hourLabel(hour: number): string {
    return `${String(hour).padStart(2, '0')}:00`;
  }

  trackByDoctor(_: number, row: DoctorRow): string {
    return row.doctor.userUuid;
  }

  private setError(message?: string): void {
    this.rows = [];
    this.summary = null;
    this.error = message || 'Could not load doctor availability. Please try again.';
  }

  private build(data: DoctorAvailabilityResponse): void {
    const doctors = Array.isArray(data.doctors) ? data.doctors : [];
    const defaultDuration = Number(data.slotDuration) || 30;

    // Fit the timeline to the day's earliest start and latest end, in whole hours.
    let min = Infinity;
    let max = -Infinity;
    doctors.forEach((d) => {
      d.ranges.forEach((r) => {
        min = Math.min(min, r.startMinutes);
        max = Math.max(max, r.endMinutes);
      });
      d.appointments.forEach((a) => {
        const start = this.toMinutes(a.slotTime);
        if (start === null) return;
        min = Math.min(min, start);
        max = Math.max(max, start + this.durationMinutes(a, defaultDuration));
      });
    });
    this.startHour = Number.isFinite(min) ? Math.floor(min / 60) : DEFAULT_START_HOUR;
    this.endHour = Number.isFinite(max) ? Math.ceil(max / 60) : DEFAULT_END_HOUR;
    if (this.endHour <= this.startHour) this.endHour = this.startHour + 1;
    this.hours = Array.from({ length: this.endHour - this.startHour + 1 }, (_, i) => this.startHour + i);

    this.summary = data.summary;
    this.rows = doctors.map((doctor) => ({
      doctor,
      initials: this.initials(doctor.drName),
      rangeText: doctor.ranges.length
        ? doctor.ranges.map((r) => `${r.startTime} – ${r.endTime}`).join(', ')
        : this.translateService.instant('No schedule'),
      bars: doctor.ranges.map((r) => ({
        ...this.place(r.startMinutes, r.endMinutes),
        label: `${r.startTime} – ${r.endTime}`,
      })),
      bookings: doctor.appointments
        .map((a) => {
          const start = this.toMinutes(a.slotTime);
          if (start === null) return null;
          return {
            ...this.place(start, start + this.durationMinutes(a, defaultDuration)),
            label: `${a.slotTime} · ${a.patientName}${a.openMrsId ? ' (' + a.openMrsId + ')' : ''}`,
            appointment: a,
          };
        })
        .filter((b): b is BookingBlock => !!b),
    }));
  }

  private place(startMinutes: number, endMinutes: number): { left: number; width: number } {
    const total = (this.endHour - this.startHour) * 60;
    const from = startMinutes - this.startHour * 60;
    return {
      left: (from / total) * 100,
      width: Math.max(((endMinutes - startMinutes) / total) * 100, 0.5),
    };
  }

  private durationMinutes(a: DoctorBookedAppointment, fallback: number): number {
    const minutes = moment.duration(Number(a.slotDuration) || fallback, (a.slotDurationUnit || 'minutes') as moment.unitOfTime.DurationConstructor).asMinutes();
    return minutes > 0 ? minutes : fallback;
  }

  private toMinutes(time: string): number | null {
    const m = moment(time, ['h:mm A', 'hh:mm A', 'H:mm'], true);
    return m.isValid() ? m.hours() * 60 + m.minutes() : null;
  }

  private initials(name: string): string {
    const words = String(name || '')
      .replace(/^dr\.?\s*/i, '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!words.length) return 'D';
    return (words[0][0] + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
  }
}
