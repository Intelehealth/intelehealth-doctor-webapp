import { Component, Input } from '@angular/core';
import { CoreService } from 'src/app/services/core/core.service';
import { CBAC_HIGH_RISK_THRESHOLD, NcdEligibilityStatus, NcdScreening } from './ncd-screening.model';

/**
 * Read-only NCD Screening card (NCD eligibility, CBAC score, screening + CBAC questions), shown on
 * both the old and the new (V2) Visit Summary when the NCD Screening feature is on and the visit
 * has an NCD Screening encounter.
 */
@Component({
  selector: 'app-ncd-screening',
  templateUrl: './ncd-screening.component.html',
  styleUrls: ['./ncd-screening.component.scss']
})
export class NcdScreeningComponent {
  @Input() data: NcdScreening | null = null;

  readonly highRiskThreshold = CBAC_HIGH_RISK_THRESHOLD;

  /** The card opens expanded; the two question panels start collapsed. */
  expanded = true;
  questionsExpanded = false;
  cbacExpanded = false;
  photosExpanded = true;

  constructor(private coreService: CoreService) { }

  previewPhotos(index: number): void {
    const source = (this.data?.medicinePhotos || []).map(p => ({ src: p.src, comment: p.caption }));
    if (!source.length) { return; }
    this.coreService.openImagesPreviewModal({ startIndex: index, source }).subscribe();
  }

  statusLabel(status: NcdEligibilityStatus): string {
    if (status === 'eligible') { return 'Eligible'; }
    if (status === 'not-eligible') { return 'Not Eligible'; }
    return 'Not available';
  }
}
