import { Component, Inject } from '@angular/core';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';

export interface MobilabBookingConfirmData {
  /** Mobilab Device tests that will be booked. */
  tests: string[];
  facility: string;
}

/**
 * Shown before the Share prescription dialog when an NCD-screened patient has Mobilab Device tests:
 * Confirm books the tests with Mobilab, Go back stops the share.
 */
@Component({
  selector: 'app-mobilab-booking-confirm',
  templateUrl: './mobilab-booking-confirm.component.html',
  styleUrls: ['./mobilab-booking-confirm.component.scss'],
})
export class MobilabBookingConfirmComponent {
  constructor(@Inject(MAT_DIALOG_DATA) public data: MobilabBookingConfirmData,
    private dialogRef: MatDialogRef<MobilabBookingConfirmComponent>) { }

  /**
  * Close modal
  * @param {boolean} val - true = book the tests
  * @return {void}
  */
  close(val: boolean): void {
    this.dialogRef.close(val);
  }
}
