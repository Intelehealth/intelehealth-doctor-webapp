import { Component, EventEmitter, Inject, OnInit, Output } from '@angular/core';
import { FormArray, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

export interface IPrescriptionNotesEditData {
  id?: number;
  specialty?: string;
  notes: string[];
  specialtyOptions?: string[];
}

/** Emitted in add mode. */
export interface IPrescriptionNotesCreate {
  specialty: string;
  platform: string;
  notes: string[];
}

export const PRESCRIPTION_NOTES_PLATFORMS = ['Both', 'Webapp', 'Mobile'];

@Component({
  selector: 'app-prescription-notes-edit',
  templateUrl: './prescription-notes-edit.component.html',
  styleUrls: ['./prescription-notes-edit.component.scss'],
})
export class PrescriptionNotesEditComponent implements OnInit {
  @Output() onSubmit = new EventEmitter<string[]>();
  @Output() onCreate = new EventEmitter<IPrescriptionNotesCreate>();

  specialty: string;
  form: FormGroup;
  /** Add mode: no existing row, the admin picks the specialty. */
  readonly isAdd: boolean;
  readonly specialtyOptions: string[];
  readonly platforms = PRESCRIPTION_NOTES_PLATFORMS;

  constructor(
    @Inject(MAT_DIALOG_DATA) public data: IPrescriptionNotesEditData,
    private dialogRef: MatDialogRef<PrescriptionNotesEditComponent>,
    private fb: FormBuilder,
  ) {
    this.specialty = this.data?.specialty;
    this.isAdd = !this.data?.id;
    this.specialtyOptions = this.data?.specialtyOptions || [];
    this.form = this.fb.group({
      notes: this.fb.array([]),
      ...(this.isAdd ? {
        specialty: [null, Validators.required],
        platform: [PRESCRIPTION_NOTES_PLATFORMS[0], Validators.required],
      } : {}),
    });
  }

  ngOnInit(): void {
    const initial = Array.isArray(this.data?.notes) && this.data.notes.length
      ? this.data.notes
      : [''];
    initial.forEach((value) => this.notes.push(this.makeNoteControl(value)));
  }

  get notes(): FormArray {
    return this.form.get('notes') as FormArray;
  }

  private makeNoteControl(value: string = '') {
    return this.fb.group({
      value: [value, [Validators.required, Validators.maxLength(500)]],
    });
  }

  addNote(): void {
    this.notes.push(this.makeNoteControl(''));
  }

  removeNote(index: number): void {
    if (this.notes.length <= 1) {
      return;
    }
    this.notes.removeAt(index);
  }

  trackByIndex(index: number): number {
    return index;
  }

  handleSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const cleaned: string[] = this.notes.value
      .map((row: { value: string }) => (row?.value ?? '').trim())
      .filter((v: string) => v.length > 0);

    if (!cleaned.length) {
      return;
    }
    if (this.isAdd) {
      this.onCreate.emit({ specialty: this.form.value.specialty, platform: this.form.value.platform, notes: cleaned });
      return;
    }
    this.onSubmit.emit(cleaned);
  }

  handleCancel(): void {
    this.dialogRef.close();
  }
}
