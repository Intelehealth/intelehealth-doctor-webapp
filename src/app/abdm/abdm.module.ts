import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialogModule } from '@angular/material/dialog';
import { MatTabsModule } from '@angular/material/tabs';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { MatExpansionModule } from '@angular/material/expansion';
import { SharedModule } from '../shared.module';
import { VisitCareContextComponent } from './visit-care-context/visit-care-context.component';
import { AbdmDoctorDocumentsComponent } from './doctor-documents/doctor-documents.component';

/**
 * ABDM M2 feature module (care-context / HI type sharing, doctor uploaded documents).
 * Import it in any feature module whose pages use ABDM (currently DashboardModule).
 */
@NgModule({
  declarations: [VisitCareContextComponent, AbdmDoctorDocumentsComponent],
  imports: [
    CommonModule,
    FormsModule,
    MatDialogModule,
    MatTabsModule,
    MatCheckboxModule,
    MatIconModule,
    MatExpansionModule,
    SharedModule,
  ],
  exports: [AbdmDoctorDocumentsComponent],
})
export class AbdmModule { }
