import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Routes, RouterModule } from '@angular/router';
import { AdminComponent } from './admin.component';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { AyuComponent } from './ayu/ayu.component';
import { NgSelectModule } from "@ng-select/ng-select";
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatPaginatorIntl, MatPaginatorModule } from '@angular/material/paginator';
import { MatCardModule } from '@angular/material/card';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatGridListModule } from '@angular/material/grid-list';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { NgxPermissionsModule } from 'ngx-permissions';
import { SupportComponent } from './support/support.component';
import { MomentModule } from 'ngx-moment';
import { TranslateLoader, TranslateModule } from '@ngx-translate/core';
import { HttpClient } from '@angular/common/http';
import { TranslateHttpLoader } from '@ngx-translate/http-loader';
import { MatPaginationIntlService } from '../services/mat-pagination.service';
import { SharedModule } from '../shared.module';
import { AdminActionsComponent } from './admin-actions/admin-actions.component';
import { DoctorSpecialityComponent } from './admin-actions/doctor-speciality/doctor-speciality.component';
import { MobileAppLanguagesComponent } from './admin-actions/mobile-app-languages/mobile-app-languages.component';
import { PatientRegistrationComponent } from './admin-actions/patient-registration/patient-registration.component';
import { MatSortModule } from '@angular/material/sort';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { PartnerLabelComponent } from './admin-actions/partner-label/partner-label.component';
import { FileUploadComponent } from '../core/components/file-upload/file-upload.component';
import { NgbNavModule, NgbTypeaheadModule } from '@ng-bootstrap/ng-bootstrap';
import { ReportListComponent } from './reports/report-list/report-list.component';
import { ReportsComponent } from './reports/reports.component';
import { PatientVitalsComponent } from './admin-actions/patient-vitals/patient-vitals.component';
import { WebrtcComponent } from './admin-actions/webrtc/webrtc.component';
import { PatientVisitSummaryComponent } from './admin-actions/patient-visit-summary/patient-visit-summary.component';
import { AbhaComponent } from './admin-actions/abha/abha.component';
import { UserCreationComponent } from './admin-actions/user-creation/user-creation.component';
import { AddUserComponent } from './admin-actions/user-creation/add-user/add-user.component';
import { Ng2TelInputModule } from 'ng2-tel-input';
import { NgxDropzoneModule } from 'ngx-dropzone';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { PatientDiagnosticsComponent } from './admin-actions/patient-diagnostics/patient-diagnostics.component';
import { MenuConfigComponent } from './admin-actions/menu-config/menu-config.component';
import { PatientVisitSectionsComponent } from './admin-actions/patient-visit-sections/patient-visit-sections.component';
import { DragDropModule } from '@angular/cdk/drag-drop';
import { PatientDetailsComponent } from './admin-actions/patient-details/patient-details.component';
import { PatientVisitDropdownComponent } from './admin-actions/patient-visit-dropdown/patient-visit-dropdown.component';
import { HomeScreenComponent } from './admin-actions/home-screen/home-screen.component';
import { WebrtcLogComponent } from './reports/webrtc-log/webrtc-log.component';
import { AiLlmComponent } from './admin-actions/ai-llm/ai-llm.component';
import { VoiceTranscriptsComponent } from './admin-actions/ai-llm/voice-transcripts/voice-transcripts.component';
import { VoiceTranscriptDetailComponent } from './admin-actions/ai-llm/voice-transcripts/voice-transcript-detail/voice-transcript-detail.component';
import { QmsComponent } from './admin-actions/qms/qms.component';
import { InsightsComponent } from './insights/insights.component';
import { PrescriptionNotesComponent } from './admin-actions/prescription-notes/prescription-notes.component';
import { NamcoReferralComponent } from './admin-actions/namco-referral/namco-referral.component';
import { VisitSummaryV2ConfigComponent } from './admin-actions/visit-summary-v2/visit-summary-v2.component';
import { NcdComponent } from './admin-actions/ncd/ncd.component';
import { MobilabComponent } from './admin-actions/mobilab/mobilab.component';
import { TurnServerComponent } from './admin-actions/turn-server/turn-server.component';
import { DoctorAvailabilityComponent } from './doctor-availability/doctor-availability.component';


// AoT requires an exported function for factories
export function HttpLoaderFactory(httpClient: HttpClient) {
  return new TranslateHttpLoader(httpClient, './assets/i18n/', '.json');
}

const routes: Routes = [
  {
    path: '',
    redirectTo: "actions",
    pathMatch: "full"
  },
  {
    path: '',
    component: AdminComponent,
    children: [
      {
        path: 'support',
        component: SupportComponent
      },
      {
        path: 'actions',
        children:[
          {
            path: 'ayu',
            component: AyuComponent
          },
          {
            path: 'doctor-specialties',
            component: DoctorSpecialityComponent
          },
          {
            path: 'mobile-app-languages',
            component: MobileAppLanguagesComponent
          },
          {
            path: 'patient-registration',
            component: PatientRegistrationComponent
          },
          {
            path: 'patient-details',
            component: PatientDetailsComponent
          },
          {
            path: 'partner-label',
            component: PartnerLabelComponent
          },
          {
            path: 'patient-vitals',
            component: PatientVitalsComponent
          },
          {
            path: 'patient-diagnostics',
            component: PatientDiagnosticsComponent
          },
          {
            path: 'webrtc',
            component: WebrtcComponent
          },
          {
            path: 'patient-visit-summary',
            component: PatientVisitSummaryComponent
          },
          {
            path: 'abha',
            component: AbhaComponent
          },
          {
            path: 'menu-config',
            component: MenuConfigComponent
          },
          {
            path: 'user-creation',
            children: [
              {
                path: '',
                component: UserCreationComponent
              },
              {
                path: 'add',
                component: AddUserComponent
              },
              {
                path: 'edit/:uuid',
                component: AddUserComponent
              }
            ]
          },
          {
            path: 'patient-visit-section',
            component: PatientVisitSectionsComponent
          },
          {
            path: 'patient-visit-dropdown',
            component: PatientVisitDropdownComponent
          },
          {
            path: 'home-screen',
            component: HomeScreenComponent
          },
          {
            path: 'ai-llm',
            component: AiLlmComponent
          },
          {
            path: 'ai-llm/voice-transcripts',
            component: VoiceTranscriptsComponent
          },
          {
            path: 'qms',
            component: QmsComponent
          },
          {
            path: 'insights',
            component: InsightsComponent
          },
          {
            path: 'prescription-notes',
            component: PrescriptionNotesComponent
          },
          {
            path: 'namco-referral',
            component: NamcoReferralComponent
          },
          {
            path: 'visit-summary-v2',
            component: VisitSummaryV2ConfigComponent
          },
          {
            path: 'ncd',
            component: NcdComponent
          },
          {
            path: 'mobilab',
            component: MobilabComponent
          },
          {
            path: 'turn-server',
            component: TurnServerComponent
          },
          {
            path: '',
            component: AdminActionsComponent
          }
        ]
      },
      {
        path: 'report',
        component: ReportsComponent
      },
      {
        // Turn only: the component sends other servers back to Admin.
        path: 'doctor-availability',
        component: DoctorAvailabilityComponent
      },
    ]
  }
];

@NgModule({
  declarations: [
    AdminComponent,
    AyuComponent,
    SupportComponent,
    AdminActionsComponent,
    DoctorSpecialityComponent,
    MobileAppLanguagesComponent,
    PatientRegistrationComponent,
    PartnerLabelComponent,
    FileUploadComponent,
    ReportsComponent,
    ReportListComponent,
    PatientVitalsComponent,
    WebrtcComponent,
    PatientVisitSummaryComponent,
    AbhaComponent,
    UserCreationComponent,
    AddUserComponent,
    PatientDiagnosticsComponent,
    MenuConfigComponent,
    PatientVisitSectionsComponent,
    PatientDetailsComponent,
    PatientVisitDropdownComponent,
    HomeScreenComponent,
    WebrtcLogComponent,
    AiLlmComponent,
    VoiceTranscriptsComponent,
    VoiceTranscriptDetailComponent,
    InsightsComponent,
    PrescriptionNotesComponent,
    NamcoReferralComponent,
    VisitSummaryV2ConfigComponent,
    NcdComponent,
    MobilabComponent,
    TurnServerComponent,
    QmsComponent,
    DoctorAvailabilityComponent
  ],
  imports: [
    CommonModule,
    RouterModule.forChild(routes),
    MatSidenavModule,
    MatDividerModule,
    MatIconModule,
    MatButtonModule,
    NgSelectModule,
    FormsModule,
    ReactiveFormsModule,
    MatPaginatorModule,
    MatCardModule,
    MatTableModule,
    MatCheckboxModule,
    MatSlideToggleModule,
    MatGridListModule,
    MatMenuModule,
    MatTooltipModule,
    MatTabsModule,
    MatSortModule,
    MatSelectModule,
    MatIconModule,
    MatFormFieldModule,
    Ng2TelInputModule,
    NgxDropzoneModule,
    NgbTypeaheadModule,
    MatProgressBarModule,
    NgxPermissionsModule.forChild({
      permissionsIsolate: false,
      rolesIsolate: false,
      configurationIsolate: false
    }),
    TranslateModule.forRoot({
      loader: {
        provide: TranslateLoader,
        useFactory: HttpLoaderFactory,
        deps: [HttpClient]
      }
    }),
    MomentModule,
    NgbNavModule,
    SharedModule,
    MatProgressSpinnerModule,
    DragDropModule
  ],
  providers: [
    { provide: MatPaginatorIntl, useClass: MatPaginationIntlService },
  ]
})
export class AdminModule { }
