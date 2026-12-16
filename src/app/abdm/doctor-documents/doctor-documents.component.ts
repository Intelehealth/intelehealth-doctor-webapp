import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { finalize } from 'rxjs/operators';
import { AbdmService } from '../abdm.service';
import { ABDM_DOCTOR_DOCUMENT } from '../abdm.constants';
import { AbdmDoctorDocument } from '../abdm.models';
import { environment } from 'src/environments/environment';

/**
 * Doctor's additional documents (PDFs) for a visit, shared with ABDM as the "Health Document" HI type.
 * Self-contained: loads, uploads and deletes on its own. Renders only when ABDM M2 is enabled (abha_section + 'abdmM2' in FEATURES_LIST).
 *
 * v1: <app-abdm-doctor-documents layout="panel" ...> inside the doctor-note <mat-accordion>
 * v2: <app-abdm-doctor-documents layout="section" ...> as a vs2 section card
 */
@Component({
  selector: 'app-abdm-doctor-documents',
  templateUrl: './doctor-documents.component.html',
  styleUrls: ['./doctor-documents.component.scss']
})
export class AbdmDoctorDocumentsComponent implements OnChanges {
  @Input() layout: 'panel' | 'section' = 'panel';
  @Input() patientUuid: string;
  @Input() visitUuid: string;
  /** Visit-note encounter the documents are attached to */
  @Input() encounterUuid: string;
  /** When true only the list is shown (no upload / delete) */
  @Input() readonly = false;

  documents: AbdmDoctorDocument[] = [];
  selectedFile: File | null = null;
  isUploading = false;
  collapsed = false;
  readonly accept = ABDM_DOCTOR_DOCUMENT.ACCEPT;

  constructor(
    public abdmService: AbdmService,
    private toastr: ToastrService,
    private translateService: TranslateService
  ) { }

  /** Shown when ABDM M2 is on (abha_section + 'abdmM2' feature), except on Turn (IS_TURN_SERVER), where it is hidden. */
  get isVisible(): boolean {
    return this.abdmService.isM2Enabled && !environment.isTurnServer;
  }

  get canEdit(): boolean {
    return !this.readonly && !!this.encounterUuid && !!this.patientUuid;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes.patientUuid || changes.visitUuid) && this.isVisible) {
      this.loadDocuments();
    }
  }

  loadDocuments(): void {
    this.abdmService.getDoctorDocuments(this.patientUuid, this.visitUuid).subscribe({
      next: (docs) => this.documents = docs,
      error: (err) => console.error('ABDM: failed to load doctor documents', err)
    });
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // allow re-selecting the same file
    if (!file) return;
    const error = this.abdmService.validateDoctorDocument(file);
    if (error) {
      this.toastr.error(this.translateService.instant(error));
      return;
    }
    this.selectedFile = file;
  }

  clearSelection(): void {
    this.selectedFile = null;
  }

  upload(): void {
    if (!this.selectedFile || !this.canEdit || this.isUploading) return;
    this.isUploading = true;
    this.abdmService.uploadDoctorDocument(this.selectedFile, this.patientUuid, this.encounterUuid)
      .pipe(finalize(() => this.isUploading = false))
      .subscribe({
        next: (doc) => {
          this.documents = [...this.documents, doc];
          this.selectedFile = null;
          this.toastr.success(this.translateService.instant('File uploaded successfully'));
        },
        error: (err) => {
          console.error('ABDM: error uploading doctor document', err);
          this.toastr.error(this.translateService.instant('Error uploading file'));
        }
      });
  }

  delete(doc: AbdmDoctorDocument): void {
    if (!this.canEdit) return;
    this.abdmService.deleteDoctorDocument(doc.uuid).subscribe({
      next: () => this.documents = this.documents.filter((d) => d.uuid !== doc.uuid),
      error: (err) => {
        console.error('ABDM: error deleting doctor document', err);
        this.toastr.error(this.translateService.instant('Error deleting file'));
      }
    });
  }
}
