import { Component, Inject } from '@angular/core';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';

/** What the doctor chose in the appointment reminder popup. */
export type AppointmentDueResult = 'start' | 'cancel';

export interface AppointmentDuePopupData {
  patientName?: string;
  /** e.g. "10:30 AM - 11:00 AM" */
  slotTime?: string;
}

/**
 * "You have video consultation appointment now" popup, opened by AppointmentDueWatcherService.
 */
@Component({
  selector: 'app-appointment-due',
  templateUrl: './appointment-due.component.html',
  styleUrls: ['./appointment-due.component.scss'],
})
export class AppointmentDueComponent {

  constructor(
    @Inject(MAT_DIALOG_DATA) public data: AppointmentDuePopupData,
    private dialogRef: MatDialogRef<AppointmentDueComponent, AppointmentDueResult>
  ) { }

  close(result: AppointmentDueResult): void {
    this.dialogRef.close(result);
  }
}
