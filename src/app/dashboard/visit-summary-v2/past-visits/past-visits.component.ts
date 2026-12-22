import { Component, Input } from '@angular/core';
import { DocItem, PastVisit } from '../visit-summary-v2.models';
import { CoreService } from 'src/app/services/core/core.service';
import { AppConfigService } from 'src/app/services/app-config.service';
import { isFeaturePresent } from 'src/app/utils/utility-functions';
import { TurnLayout } from '../turn-layout';

@Component({
  selector: 'app-past-visits',
  templateUrl: './past-visits.component.html',
  styleUrls: ['./past-visits.component.scss']
})
export class PastVisitsComponent {
  @Input() visit!: PastVisit;

  pastTopTabs = ['Past visits', 'Prescription'];
  activePastTab = 'Past visits';

  /** Turn Server on: same sections and columns as the old Visit Summary (see TurnLayout). */
  readonly layout: TurnLayout;
  /** Old page: Referral facility / priority hidden when listed in FEATURES_LIST. */
  /** Turn only: hidden when listed in FEATURES_LIST (as the old page). Other servers: always shown. */
  get referralFacilityEnabled(): boolean { return !this.layout.enabled || isFeaturePresent('referralFacility', true); }
  get referralPriorityEnabled(): boolean { return !this.layout.enabled || isFeaturePresent('priorityOfReferral', true); }
  readonly showVitals: boolean;
  /** Old page's wording: "Investigations" unless Mobilab is on. */
  readonly testTitle: string;

  constructor(private coreService: CoreService, appConfigService: AppConfigService) {
    this.layout = new TurnLayout(appConfigService);
    this.showVitals = this.layout.showSection('vitals');
    this.testTitle = this.layout.enabled && !appConfigService?.mobilab_section ? 'Investigations' : 'Test';
  }

  /** Grid columns for the Referral / Follow-up tables, matching the columns shown. */
  get referralColumns(): string {
    const count = 2 + (this.referralFacilityEnabled ? 1 : 0) + (this.referralPriorityEnabled ? 1 : 0);
    return `repeat(${count}, 1fr)`;
  }

  get followUpColumns(): string {
    return `repeat(${this.layout.showFollowUpTime ? 4 : 3}, 1fr)`;
  }

  previewEyeImages(index: number): void {
    this.coreService.openImagesPreviewModal({
      startIndex: index,
      source: this.visit?.eyeImages || []
    }).subscribe();
  }

  previewDocument(doc: DocItem): void {
    const images = (this.visit?.documents || []).filter(d => d.type === 'image');
    const startIndex = images.indexOf(doc);
    if (startIndex < 0) { return; }
    this.coreService.openImagesPreviewModal({
      startIndex,
      source: images.map(d => ({ src: d.src, comment: d.comment }))
    }).subscribe();
  }

  setPastTab(tab: string): void {
    this.activePastTab = tab;
    const id = tab === 'Prescription' ? 'section-prescription' : 'section-past-visit';
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
}
