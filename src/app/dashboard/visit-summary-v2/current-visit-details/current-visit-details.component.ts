import { Component, EventEmitter, Input, Output } from '@angular/core';
import {
  ComplaintDetail, DetailRow, DocItem, SymptomGroup, VitalCell,
  ImageItem,
} from '../visit-summary-v2.models';
import { CoreService } from 'src/app/services/core/core.service';

@Component({
  selector: 'app-current-visit-details',
  templateUrl: './current-visit-details.component.html',
  styleUrls: ['./current-visit-details.component.scss']
})
export class CurrentVisitDetailsComponent {
  @Input() consultationDetails: DetailRow[] = [];
  @Input() chiefComplaints: string[] = [];
  @Input() complaintDetails: ComplaintDetail[] = [];
  @Input() associatedSymptoms: SymptomGroup[] = [];
  @Input() patientHistory: DetailRow[] = [];
  @Input() familyHistory: DetailRow[] = [];
  @Input() vitals: VitalCell[] = [];
  @Input() bpReadings: VitalCell[] = [];
  @Input() diagnostics: VitalCell[] = [];
  @Input() diagnosticsEnabled = false;
  @Input() generalExams: DetailRow[] = [];
  @Input() eyeImages: ImageItem[] = [];
  @Input() abdomenFindings: string[] = [];
  @Input() additionalNote = '';
  @Input() additionalNotesEnabled = false;
  @Input() documents: DocItem[] = [];
  @Input() chwNote = '';
  @Input() visitNoteStarted = false;
  @Input() specializations: string[] = [];
  @Input() referToSpecialistEnabled = true;

  referToSpecialist = true;
  collapsed: Record<string, boolean> = {};
  selectedSpecialization: string | null = null;

  @Output() startVisit = new EventEmitter<void>();
  @Output() reassign = new EventEmitter<string>();

  constructor(private coreService: CoreService) {}

  toggleSection(key: string): void {
    this.collapsed[key] = !this.collapsed[key];
  }

  /** Open a section (e.g. when it's picked from the sidebar). */
  expandSection(key: string): void {
    this.collapsed[key] = false;
  }

  previewEyeImages(index: number): void {
    this.coreService.openImagesPreviewModal({
      startIndex: index,
      source: this.eyeImages
    }).subscribe();
  }

  previewDocument(doc: DocItem): void {
    const images = this.documents.filter(d => d.type === 'image');
    const startIndex = images.indexOf(doc);
    if (startIndex < 0) { return; }
    this.coreService.openImagesPreviewModal({
      startIndex,
      source: images.map(d => ({ src: d.src, comment: d.comment }))
    }).subscribe();
  }
}
