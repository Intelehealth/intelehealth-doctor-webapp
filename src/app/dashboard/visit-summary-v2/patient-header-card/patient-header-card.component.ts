import { Component, Input } from '@angular/core';
import { Patient } from '../visit-summary-v2.models';
import { AppConfigService } from 'src/app/services/app-config.service';
import { TurnLayout } from '../turn-layout';

@Component({
  selector: 'app-patient-header-card',
  templateUrl: './patient-header-card.component.html',
  styleUrls: ['./patient-header-card.component.scss']
})
export class PatientHeaderCardComponent {
  @Input() patient!: Patient;

  showFullDetails = false;
  showAllAllergies = false;
  fullDetailsTabs = ['Address', 'Other'];
  activeFullDetailsTab = 'Address';

  /** Turn: hides Allergies and Date of Birth; the rest of the card as in the v2 design. */
  readonly layout: TurnLayout;

  constructor(appConfigService: AppConfigService) {
    this.layout = new TurnLayout(appConfigService);
  }

  /**
  * Turn: address fields shown in the header, as in the old visit summary header
  * (only the registration fields enabled in the app config; see buildAddress).
  */
  get headerAddress(): { label: string; value: string }[] {
    if (!this.layout.enabled) { return []; }
    const labels = ['Corresponding address 1', 'Village/Town/City'];
    return (this.patient?.address || []).filter(r => labels.includes(r.label));
  }

  /** Address tab rows; Turn: no Household number (not shown in the old visit summary). */
  get addressRows(): { label: string; value: string }[] {
    const rows = this.patient?.address || [];
    return this.layout.enabled ? rows.filter(r => r.label !== 'Household number') : rows;
  }

  toggleFullDetails(): void {
    this.showFullDetails = !this.showFullDetails;
  }

  get visibleAllergies(): string[] {
    return this.showAllAllergies
      ? (this.patient?.allAllergies || []).map(a => a.name)
      : (this.patient?.allergies || []);
  }

  toggleAllAllergies(): void {
    this.showAllAllergies = !this.showAllAllergies;
  }

  setFullDetailsTab(tab: string): void {
    this.activeFullDetailsTab = tab;
  }
}
