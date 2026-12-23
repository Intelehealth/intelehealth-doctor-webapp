import { BrowserModule } from "@angular/platform-browser";
import { APP_INITIALIZER, CUSTOM_ELEMENTS_SCHEMA, NgModule, NO_ERRORS_SCHEMA } from "@angular/core";
import {
  CommonModule,
  APP_BASE_HREF,
  LocationStrategy,
  HashLocationStrategy,
  registerLocaleData,
  DecimalPipe,
} from "@angular/common";

import localeRu from '@angular/common/locales/ru';
import localeEn from '@angular/common/locales/en';

// Component Import
import { AppComponent } from "./app.component";
import { TestComponent } from "./test/test.component";
import { MainContainerComponent } from './main-container/main-container.component';

// Package Import
import { HttpClientModule, HTTP_INTERCEPTORS, HttpClient } from "@angular/common/http";
import { CookieService } from 'ngx-cookie-service';
import { BrowserAnimationsModule } from "@angular/platform-browser/animations";
import { ServiceWorkerModule } from "@angular/service-worker";
import { ToastrModule } from "ngx-toastr";
import {
  NgxUiLoaderModule,
  NgxUiLoaderConfig,
  SPINNER,
  POSITION,
  PB_DIRECTION,
  NgxUiLoaderHttpModule,
} from "ngx-ui-loader";
import { NgxPermissionsModule } from "ngx-permissions";

// Material Design Imports
import {
  MatDialogModule,
  MatDialogRef,
  MAT_DIALOG_DATA,
} from "@angular/material/dialog";
import { CdkAccordionModule } from "@angular/cdk/accordion";
import { MatButtonModule } from "@angular/material/button";
import { MatIconModule } from "@angular/material/icon";
import { MatTabsModule } from "@angular/material/tabs";
import { MatSidenavModule } from "@angular/material/sidenav";
import { MatMenuModule } from "@angular/material/menu";
import { MatSnackBarModule } from "@angular/material/snack-bar";
import { MatBottomSheetModule } from '@angular/material/bottom-sheet';

//Regular Imports
import { environment } from "../environments/environment";
import { CONFIG_SERVICE, ENVIRONMENT, SOCKET_SERVICE } from "aiddx-library";
import { SocketService } from "./services/socket.service";
import { AppRoutingModule } from './app-routing.module';
import { NetworkInterceptor } from "./core/interceptors/network.interceptor";
import { ErrorInterceptor } from "./core/interceptors/error.interceptor";
import { ModalComponentsModule } from "./modal-components/modal-components.module";
import { SharedModule } from "./shared.module";
import { FormsModule, ReactiveFormsModule } from "@angular/forms";
import { PwaService } from "./services/pwa.service";
import { TranslateLoader, TranslateModule } from "@ngx-translate/core";
import { TranslateHttpLoader } from "@ngx-translate/http-loader";
import { JwtInterceptor } from "./core/interceptors/jwt.interceptor";
import { getCacheData } from "./utils/utility-functions";
import { languages } from "src/config/constant";
import { AppConfigService } from "./services/app-config.service";
import { SidebarMenuListComponent } from "./main-container/sidebar-menu-list/sidebar-menu-list.component";
import { LibPresciptionModule } from 'lib-presciption'

const ngxUiLoaderConfig: NgxUiLoaderConfig = {
  bgsColor: "#2E1E91",
  bgsPosition: POSITION.bottomCenter,
  bgsSize: 40,
  bgsType: SPINNER.fadingCircle, // background spinner type
  fgsColor: "#FFFFFF", //#2E1E91
  fgsType: SPINNER.ballSpinClockwise, // foreground spinner type
  pbDirection: PB_DIRECTION.leftToRight, // progress bar direction
  pbThickness: 3, // progress bar thickness
  text: getCacheData(false, languages.SELECTED_LANGUAGE) === 'ru' ? "Пожалуйста, подождите..." : "Please Wait..."
};

const initializer = (pwaService: PwaService) => () => pwaService.initPwaPrompt();

// AoT requires an exported function for factories
export function HttpLoaderFactory(httpClient: HttpClient) {
  return new TranslateHttpLoader(httpClient, './assets/i18n/', '.json');
}

export function appConfigInit(appConfigService: AppConfigService) {
  return () => {
    return appConfigService.load()
  };
}

registerLocaleData(localeRu);
registerLocaleData(localeEn);

@NgModule({
  declarations: [
    AppComponent,
    TestComponent,
    MainContainerComponent,
    SidebarMenuListComponent
  ],

  imports: [
    MatSidenavModule,
    ToastrModule.forRoot({
      positionClass: 'toast-bottom-right',
      preventDuplicates: true,
      closeButton: true,
      tapToDismiss: false
    }),
    ModalComponentsModule,
    CdkAccordionModule,
    MatTabsModule,
    BrowserModule,
    CommonModule,
    BrowserAnimationsModule,
    MatButtonModule,
    MatIconModule,
    MatDialogModule,
    MatSnackBarModule,
    HttpClientModule,
    MatMenuModule,
    ServiceWorkerModule.register("/intelehealth/custom-service-worker.js", {
      enabled: environment.production,
      registrationStrategy: "registerImmediately",
    }),
    AppRoutingModule,
    NgxUiLoaderModule.forRoot(ngxUiLoaderConfig),
    NgxUiLoaderHttpModule.forRoot({
      showForeground: true,
      exclude: [
        `${environment.mindmapURL}/voicedoc/`,
        `${environment.mindmapURL}/messages/`,
        `${environment.mindmapURL}/support/`,
        `${environment.mindmapURL}/auth/validateProviderAttribute`,
        `${environment.baseURL}/pl/`,
        `${environment.webrtcTokenServerUrl}api/getToken`,
        `${environment.mindmapURL}/pl/`,
        `${environment.mindmapURL}/ddx`,
        `${environment.mindmapURL}/ddxfinal`,
        `${environment.mindmapURL}/ttxv1`,
        `${environment.mindmapURL}/ttxfinal`,
        `${environment.mindmapURL}/appointment/getScheduledMonths`,
        `${environment.mindmapURL}/mindmap/getNotificationStatus`,
        `${environment.mindmapURL}/appointment/getUserSlots`,
        `${environment.mindmapURL}/turn-appointment/getDoctorAvailability`,
        `${environment.mindmapURL}/openmrs/getPriorityVisits`,
        `${environment.mindmapURL}/openmrs/getAwaitingVisits`,
        `${environment.mindmapURL}/openmrs/getInProgressVisits`,
        `${environment.mindmapURL}/openmrs/getEndedVisits`,
        `${environment.mindmapURL}/openmrs/getFollowUpVisits`,
        `${environment.base}/openmrs/ws/rest/v1/personimage`,
        `${environment.socketURL}/socket.io`,
        `${environment.base}/intelehealth/ngsw.json`,
        `${environment.base}/intelehealth/assets/phone.mp3`,
        `${environment.configURL}/config/getPublishedConfig?ngsw-bypass=true`,
        `${environment.configURL}/config/getPublishedConfig`,
        `${environment.notificationURL}/subscribe`,
        "\\/api\\/config\\/getPublishedConfig(\\?.*)?$",
        "/\/api\/appointment\/getScheduledMonths\/.*/",
        "/\/api\/appointment\/getUserSlots\/.*/",
        "/\/api\/mindmap\/getNotificationStatus\/.*/",
        "/\/api\/openmrs\/get(Priority|Awaiting|InProgress|Ended|FollowUp)Visits(\?.*)?$/",
        "/\/openmrs\/ws\/rest\/v1\/personimage\/.*/",
        "/\/socket\.io$/",
        "/\/ngsw\.json(\?.*)?$/",
        "/\/assets\/phone\.mp3$/",
        `${environment.webrtcTokenServerUrl}api/startRecording`,
        `${environment.webrtcTokenServerUrl}api/stopRecording`,
      ]
    }),
    NgxPermissionsModule.forRoot({
      permissionsIsolate: false,
      rolesIsolate: false,
      configurationIsolate: false
    }),
    SharedModule,
    FormsModule,
    ReactiveFormsModule,
    MatBottomSheetModule,
    LibPresciptionModule.forRoot(environment),
    TranslateModule.forRoot({
      loader: {
        provide: TranslateLoader,
        useFactory: HttpLoaderFactory,
        deps: [HttpClient]
      }
    })
  ],
  providers: [
    {
      provide: APP_INITIALIZER,
      useFactory: appConfigInit,
      multi: true,
      deps: [AppConfigService]
    },
    CookieService,
    SocketService,
    { provide: ENVIRONMENT, useValue: environment },
    { provide: CONFIG_SERVICE, useExisting: AppConfigService },
    { provide: SOCKET_SERVICE, useExisting: SocketService },
    { provide: APP_BASE_HREF, useValue: "/" },
    { provide: LocationStrategy, useClass: HashLocationStrategy },
    { provide: MAT_DIALOG_DATA, useValue: {} },
    { provide: MatDialogRef, useValue: {} },
    {
      provide: HTTP_INTERCEPTORS,
      useClass: NetworkInterceptor,
      multi: true,
    },
    {
      provide: HTTP_INTERCEPTORS,
      useClass: JwtInterceptor,
      multi: true,
    },
    {
      provide: HTTP_INTERCEPTORS,
      useClass: ErrorInterceptor,
      multi: true,
    },
    {
      provide: APP_INITIALIZER,
      useFactory: initializer,
      deps: [PwaService],
      multi: true
    },
    DecimalPipe,
    { 
      provide: 'environment', 
      useValue: environment
    }
  ],
  schemas: [CUSTOM_ELEMENTS_SCHEMA, NO_ERRORS_SCHEMA],
  bootstrap: [AppComponent],
})
export class AppModule {}
