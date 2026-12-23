import { Component, Input, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { finalize } from 'rxjs/operators';
import { isSakshamaStudyOn } from 'src/app/utils/sakshama-flags';
import { PRESCRIPTION_IMAGE } from './prescription-image.constants';
import { PrescriptionImage, PrescriptionImageService } from './prescription-image.service';

export interface PrescriptionImageView extends PrescriptionImage {
  url: SafeUrl | null;
  failed: boolean;
}

@Component({
  selector: 'app-prescription-image',
  templateUrl: './prescription-image.component.html',
  styleUrls: ['./prescription-image.component.scss']
})
export class PrescriptionImageComponent implements OnChanges, OnDestroy {
  @Input() layout: 'panel' | 'section' | 'plain' = 'section';
  @Input() patientUuid: string;
  @Input() visitUuid: string;
  @Input() encounterUuid: string;
  @Input() readonly = false;

  images: PrescriptionImageView[] = [];
  selectedFile: File | null = null;
  isUploading = false;
  collapsed = false;
  readonly accept = PRESCRIPTION_IMAGE.ACCEPT;
  readonly enabled = isSakshamaStudyOn();
  private objectUrls = new Map<string, string>();

  constructor(
    private service: PrescriptionImageService,
    private sanitizer: DomSanitizer,
    private toastr: ToastrService,
    private translateService: TranslateService
  ) { }

  get canEdit(): boolean {
    return this.enabled && !this.readonly && !!this.encounterUuid && !!this.patientUuid;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (this.enabled && (changes.patientUuid || changes.visitUuid)) {
      this.load();
    }
  }

  ngOnDestroy(): void {
    this.objectUrls.forEach((url) => URL.revokeObjectURL(url));
    this.objectUrls.clear();
  }

  load(): void {
    this.service.list(this.patientUuid, this.visitUuid).subscribe({
      next: (images) => {
        this.images = (Array.isArray(images) ? images : []).map((i) => ({ ...i, url: null, failed: false }));
        this.images.forEach((i) => this.loadPreview(i));
      },
      error: () => console.warn('prescription image: list failed', this.visitUuid)
    });
  }

  onFileSelected(event: Event): void {
    const input = event?.target as HTMLInputElement;
    const file = input?.files?.[0];
    if (input) input.value = '';
    if (!file) return;
    const error = this.service.validate(file);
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
    const error = this.service.validate(this.selectedFile);
    if (error) {
      this.toastr.error(this.translateService.instant(error));
      this.selectedFile = null;
      return;
    }
    this.isUploading = true;
    this.service.upload(this.selectedFile, this.patientUuid, this.encounterUuid)
      .pipe(finalize(() => this.isUploading = false))
      .subscribe({
        next: (image) => {
          if (!image) {
            this.toastr.error(this.translateService.instant('Error uploading file'));
            return;
          }
          const view: PrescriptionImageView = { ...image, url: null, failed: false };
          this.images = [...this.images, view];
          this.loadPreview(view);
          this.selectedFile = null;
          this.toastr.success(this.translateService.instant('File uploaded successfully'));
        },
        error: () => {
          console.warn('prescription image: upload failed', this.visitUuid);
          this.toastr.error(this.translateService.instant('Error uploading file'));
        }
      });
  }

  delete(image: PrescriptionImageView): void {
    if (!this.canEdit || !image?.uuid) return;
    this.service.delete(image.uuid).subscribe({
      next: () => {
        const url = this.objectUrls.get(image.uuid);
        if (url) {
          URL.revokeObjectURL(url);
          this.objectUrls.delete(image.uuid);
        }
        this.images = this.images.filter((i) => i.uuid !== image.uuid);
      },
      error: () => {
        console.warn('prescription image: delete failed', image.uuid);
        this.toastr.error(this.translateService.instant('Error deleting file'));
      }
    });
  }

  private loadPreview(image: PrescriptionImageView): void {
    this.service.fetchBlob(image.src).subscribe({
      next: (blob) => {
        if (!blob || !blob.size) {
          image.failed = true;
          console.warn('prescription image: empty image body', image.uuid);
          return;
        }
        const objectUrl = URL.createObjectURL(blob);
        this.objectUrls.set(image.uuid, objectUrl);
        image.url = this.sanitizer.bypassSecurityTrustUrl(objectUrl);
      },
      error: () => {
        image.failed = true;
        console.warn('prescription image: could not load image', image.uuid);
      }
    });
  }
}
