import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatDialog } from '@angular/material/dialog';
import { MatPaginator, MatPaginatorModule } from '@angular/material/paginator';
import { MatTableModule } from '@angular/material/table';
import { ActivatedRoute, convertToParamMap, ParamMap, Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, NEVER, of, Subject, throwError } from 'rxjs';
import { PageTitleService } from 'src/app/core/page-title/page-title.service';
import { VoicedocService, VoicedocTranscriptItem } from 'src/app/services/voicedoc.service';
import { VoiceTranscriptsComponent } from './voice-transcripts.component';
import { VoiceTranscriptDetailComponent } from './voice-transcript-detail/voice-transcript-detail.component';

function makeItem(i: number): VoicedocTranscriptItem {
  return {
    id: `t${i}`,
    visitUuid: `visit-uuid-${i}-0000-0000`,
    patientUuid: `p${i}`,
    patientName: `Patient ${i}`,
    patientIdentifier: `ID-${i}`,
    doctorUuid: 'd1',
    doctorName: 'Dr Who',
    chwUuid: 'c1',
    chwName: 'Nurse Joy',
    source: 'webapp',
    status: 'done',
    language: 'en',
    recordingName: `rec-${i}`,
    chunksReceived: 6,
    chunksUploaded: 6,
    chunksFailed: i === 0 ? 1 : 0,
    startedAt: '2026-10-30T10:00:00.000Z',
    endedAt: '2026-10-30T10:01:05.000Z',
    durationSec: 65,
    transcriptPreview: 'hello',
    hasSummary: true,
    error: null
  };
}

describe('VoiceTranscriptsComponent', () => {
  let fixture: ComponentFixture<VoiceTranscriptsComponent>;
  let component: VoiceTranscriptsComponent;
  let voicedoc: jasmine.SpyObj<VoicedocService>;
  let router: jasmine.SpyObj<Router>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let queryParamMap: BehaviorSubject<ParamMap>;

  const toGroup = (item: VoicedocTranscriptItem): any => ({
    visitUuid: item.visitUuid,
    patientUuid: item.patientUuid,
    patientName: item.patientName,
    patientIdentifier: item.patientIdentifier,
    doctorName: item.doctorName,
    attempts: 1,
    latestStartedAt: item.startedAt,
    items: [item]
  });
  const listResponse = (items: VoicedocTranscriptItem[], total: number, page = 1) =>
    of({ success: true, data: { items: items.map(toGroup), total, page, limit: 10 } });
  const rawResponse = (items: any, total: any = 0) => of({ success: true, data: { items, total, page: 1, limit: 10 } } as any);

  function setup(source?: string) {
    queryParamMap = new BehaviorSubject(convertToParamMap(source ? { source } : {}));
    voicedoc = jasmine.createSpyObj<VoicedocService>('VoicedocService', ['listVisitGroups', 'getTranscript']);
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);
    TestBed.configureTestingModule({
      declarations: [VoiceTranscriptsComponent],
      imports: [MatTableModule, MatPaginatorModule, NoopAnimationsModule, TranslateModule.forRoot()],
      providers: [
        { provide: VoicedocService, useValue: voicedoc },
        { provide: Router, useValue: router },
        { provide: MatDialog, useValue: dialog },
        { provide: ActivatedRoute, useValue: { queryParamMap } },
        { provide: PageTitleService, useValue: { setTitle: () => {} } }
      ],
      schemas: [NO_ERRORS_SCHEMA]
    });
    spyOn(TestBed.inject(TranslateService), 'use').and.returnValue(of({}));
  }

  function create() {
    fixture = TestBed.createComponent(VoiceTranscriptsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('requests page 1, limit 10 and the source from the query param, and renders rows', () => {
    setup('webapp');
    voicedoc.listVisitGroups.and.returnValue(listResponse([makeItem(0), makeItem(1)], 2));
    create();

    expect(voicedoc.listVisitGroups).toHaveBeenCalledWith(1, 10, 'webapp');
    const rows = fixture.debugElement.queryAll(By.css('[data-test-id="rowVoiceTranscript"]'));
    expect(rows.length).toBe(2);
    const first = rows[0].nativeElement.textContent;
    expect(first).toContain('Patient 0');
    expect(first).toContain('ID-0');
    expect(first).toContain('visit-uu');
    expect(first).toContain('Dr Who');
    expect(rows[0].query(By.css('[data-test-id="txtVisitAttempts"]')).nativeElement.textContent.trim()).toBe('1');
    expect(rows[0].query(By.css('[title="visit-uuid-0-0000-0000"]'))).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-test-id="tableVisitAttempts"]')).toBeNull();
  });

  it('expands a visit to show its attempts and opens the detail dialog from an attempt', () => {
    setup();
    const item = makeItem(0);
    voicedoc.listVisitGroups.and.returnValue(listResponse([item], 1));
    create();
    fixture.nativeElement.querySelector('[data-test-id="btnToggleVisitGroup"]').click();
    fixture.detectChanges();
    const attempts = fixture.debugElement.queryAll(By.css('[data-test-id="rowVoiceTranscriptAttempt"]'));
    expect(attempts.length).toBe(1);
    const text = attempts[0].nativeElement.textContent;
    expect(text).toContain('Nurse Joy');
    expect(text).toContain('01:05');
    expect(text).toContain('6/6');
    expect(text).toContain('(1 failed)');
    const headerText = fixture.nativeElement.querySelector('[data-test-id="rowVoiceTranscriptAttemptHeader"]').textContent;
    ['Attempt time', 'Health worker', 'Duration', 'Chunks', 'Status'].forEach(label => expect(headerText).toContain(label));
    const toggle = fixture.nativeElement.querySelector('[data-test-id="btnToggleVisitGroup"]');
    expect(toggle.getAttribute('aria-label')).toBe('Collapse attempts');
    fixture.nativeElement.querySelector('[data-test-id="linkViewVoiceTranscript"]').click();
    expect(dialog.open).toHaveBeenCalledWith(VoiceTranscriptDetailComponent, jasmine.objectContaining({ data: { id: 't0', item } }));
  });

  it('shows "-" placeholders for missing attempt values and an expand label when collapsed', () => {
    setup();
    const item = { ...makeItem(0), chwName: null, durationSec: null, startedAt: null } as any;
    voicedoc.listVisitGroups.and.returnValue(listResponse([item], 1));
    create();
    const toggle = fixture.nativeElement.querySelector('[data-test-id="btnToggleVisitGroup"]');
    expect(toggle.getAttribute('aria-label')).toBe('Expand attempts');
    toggle.click();
    fixture.detectChanges();
    const cells = Array.from(fixture.nativeElement.querySelectorAll('[data-test-id="rowVoiceTranscriptAttempt"] td')).map((c: HTMLElement) => c.textContent.trim());
    expect(cells.slice(0, 3)).toEqual(['-', '-', '-']);
  });

  it('requests groupBy visit data and tolerates empty, missing and malformed groups', () => {
    setup();
    voicedoc.listVisitGroups.and.returnValue(rawResponse([
      { visitUuid: 'v-empty', patientName: null, doctorName: null, attempts: 0, latestStartedAt: null, items: [] },
      { visitUuid: 'v-missing', patientName: null, attempts: null },
      null,
      'junk',
      { visitUuid: 'v-bad', attempts: 'x', latestStartedAt: 'not-a-date', items: [null, makeItem(1)] }
    ], 'abc'));
    create();
    expect(component.items.length).toBe(3);
    expect(component.items[0].attempts).toBe(0);
    expect(component.items[1].items).toEqual([]);
    expect(component.items[1].attempts).toBe(0);
    expect(component.items[2].items.length).toBe(1);
    expect(component.items[2].attempts).toBe(1);
    expect(component.total).toBe(0);
    expect(() => fixture.detectChanges()).not.toThrow();
    expect(fixture.nativeElement.textContent).toContain('-');
  });

  it('falls back to an empty list when items is not an array', () => {
    setup();
    voicedoc.listVisitGroups.and.returnValue(rawResponse({ not: 'array' }, 5));
    create();
    expect(component.items).toEqual([]);
    expect(component.total).toBe(5);
  });

  it('falls back to an empty list when the response has no data', () => {
    setup();
    voicedoc.listVisitGroups.and.returnValue(of(null as any));
    create();
    expect(component.items).toEqual([]);
    expect(component.total).toBe(0);
  });

  it('loads mobile records and selects the Mobile tab for ?source=mobile', () => {
    setup('mobile');
    voicedoc.listVisitGroups.and.returnValue(listResponse([], 0));
    create();
    expect(voicedoc.listVisitGroups).toHaveBeenCalledWith(1, 10, 'mobile');
    expect(component.selectedTabIndex).toBe(1);
    expect(fixture.nativeElement.querySelector('[data-test-id="voiceTranscriptsEmptyState"]').textContent).toContain('No recordings found.');
  });

  it('falls back to webapp for an invalid source', () => {
    setup('bogus');
    voicedoc.listVisitGroups.and.returnValue(listResponse([], 0));
    create();
    expect(voicedoc.listVisitGroups).toHaveBeenCalledWith(1, 10, 'webapp');
    expect(component.selectedTabIndex).toBe(0);
  });

  it('navigates with the source query param when the tab changes', () => {
    setup();
    voicedoc.listVisitGroups.and.returnValue(listResponse([], 0));
    create();
    component.onTabChange(1);
    expect(router.navigate).toHaveBeenCalledWith([], jasmine.objectContaining({ queryParams: { source: 'mobile' }, queryParamsHandling: 'merge' }));
    router.navigate.calls.reset();
    component.onTabChange(0);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('requests the next page when the paginator changes', () => {
    setup();
    voicedoc.listVisitGroups.and.returnValue(listResponse(Array.from({ length: 10 }, (_, i) => makeItem(i)), 25));
    create();
    voicedoc.listVisitGroups.calls.reset();

    fixture.debugElement.query(By.directive(MatPaginator)).componentInstance.nextPage();

    expect(voicedoc.listVisitGroups).toHaveBeenCalledOnceWith(2, 10, 'webapp');
    expect(component.pageIndex).toBe(1);
  });

  it('reloads from page 1 when the query params change', () => {
    setup();
    voicedoc.listVisitGroups.and.returnValue(listResponse([], 0));
    create();
    component.pageIndex = 3;
    voicedoc.listVisitGroups.calls.reset();
    queryParamMap.next(convertToParamMap({ source: 'webapp' }));
    expect(voicedoc.listVisitGroups).toHaveBeenCalledOnceWith(1, 10, 'webapp');
    expect(component.pageIndex).toBe(0);
  });

  it('shows the Web and Mobile tabs', () => {
    setup();
    voicedoc.listVisitGroups.and.returnValue(listResponse([], 0));
    create();
    expect(component.sourceOptions.map(o => o.label)).toEqual(['Web', 'Mobile']);
  });

  it('shows "Admin access required" on 403', () => {
    setup();
    voicedoc.listVisitGroups.and.returnValue(throwError({ status: 403 }));
    create();
    expect(component.state).toBe('forbidden');
    expect(fixture.nativeElement.querySelector('[data-test-id="voiceTranscriptsEmptyState"]').textContent).toContain('Admin access required');
  });

  it('shows an error state with retry on other failures', () => {
    setup();
    voicedoc.listVisitGroups.and.returnValue(throwError({ status: 500 }));
    create();
    expect(component.state).toBe('error');
    expect(fixture.nativeElement.querySelector('[data-test-id="voiceTranscriptsEmptyState"]').textContent).toContain('Could not load transcripts.');
  });

  describe('auto refresh', () => {
    const withStatus = (i: number, status: any) => ({ ...makeItem(i), status });

    it('polls every 10s while a row is pending and stops once all rows are terminal', fakeAsync(() => {
      setup();
      voicedoc.listVisitGroups.and.returnValues(
        listResponse([withStatus(0, 'recording')], 1),
        listResponse([withStatus(0, 'finalizing')], 1),
        listResponse([withStatus(0, 'done')], 1)
      );
      create();
      expect(voicedoc.listVisitGroups).toHaveBeenCalledTimes(1);

      tick(9999);
      expect(voicedoc.listVisitGroups).toHaveBeenCalledTimes(1);
      tick(1);
      expect(voicedoc.listVisitGroups).toHaveBeenCalledTimes(2);
      expect(voicedoc.listVisitGroups.calls.mostRecent().args).toEqual([1, 10, 'webapp']);
      tick(10000);
      expect(voicedoc.listVisitGroups).toHaveBeenCalledTimes(3);
      expect(component.items[0].items[0].status).toBe('done');

      tick(60000);
      expect(voicedoc.listVisitGroups).toHaveBeenCalledTimes(3);
      fixture.destroy();
    }));

    it('does not poll when all rows are terminal', fakeAsync(() => {
      setup();
      voicedoc.listVisitGroups.and.returnValue(listResponse([withStatus(0, 'done'), withStatus(1, 'error')], 2));
      create();
      tick(60000);
      expect(voicedoc.listVisitGroups).toHaveBeenCalledTimes(1);
    }));

    it('keeps the last data and keeps polling after a transient error', fakeAsync(() => {
      setup();
      voicedoc.listVisitGroups.and.returnValues(
        listResponse([withStatus(0, 'recording')], 1),
        throwError({ status: 500 }),
        listResponse([withStatus(0, 'done')], 1)
      );
      create();
      tick(10000);
      expect(component.items.length).toBe(1);
      expect(component.state).toBe('ok');
      expect(component.loading).toBeFalse();
      tick(10000);
      expect(component.items[0].items[0].status).toBe('done');
      fixture.destroy();
    }));

    it('skips a tick while a request is still in flight', fakeAsync(() => {
      setup();
      const pending = new Subject<any>();
      voicedoc.listVisitGroups.and.returnValues(
        listResponse([withStatus(0, 'recording')], 1),
        pending.asObservable() as any
      );
      create();
      tick(10000);
      tick(10000);
      tick(10000);
      expect(voicedoc.listVisitGroups).toHaveBeenCalledTimes(2);
      pending.next({ success: true, data: { items: [withStatus(0, 'done')], total: 1, page: 1, limit: 10 } });
      pending.complete();
      tick(30000);
      expect(voicedoc.listVisitGroups).toHaveBeenCalledTimes(2);
    }));

    it('does not show the loading bar during a silent refresh', fakeAsync(() => {
      setup();
      voicedoc.listVisitGroups.and.returnValue(listResponse([withStatus(0, 'recording')], 1));
      create();
      voicedoc.listVisitGroups.and.returnValue(NEVER);
      tick(10000);
      expect(component.loading).toBeFalse();
      fixture.destroy();
    }));

    it('refreshes immediately from the Refresh button using the current page', fakeAsync(() => {
      setup();
      voicedoc.listVisitGroups.and.returnValue(listResponse([withStatus(0, 'done')], 25));
      create();
      component.pageIndex = 2;
      voicedoc.listVisitGroups.calls.reset();
      fixture.nativeElement.querySelector('[data-test-id="btnRefreshVoiceTranscripts"]').click();
      expect(voicedoc.listVisitGroups).toHaveBeenCalledOnceWith(3, 10, 'webapp');
      expect(component.pageIndex).toBe(2);
    }));

    it('stops polling on destroy', fakeAsync(() => {
      setup();
      voicedoc.listVisitGroups.and.returnValue(listResponse([withStatus(0, 'recording')], 1));
      create();
      tick(10000);
      expect(voicedoc.listVisitGroups).toHaveBeenCalledTimes(2);
      fixture.destroy();
      tick(60000);
      expect(voicedoc.listVisitGroups).toHaveBeenCalledTimes(2);
    }));

    it('restarts evaluation after a page change', fakeAsync(() => {
      setup();
      voicedoc.listVisitGroups.and.returnValue(listResponse([withStatus(0, 'recording')], 25));
      create();
      voicedoc.listVisitGroups.and.returnValue(listResponse([withStatus(0, 'done')], 25));
      fixture.debugElement.query(By.directive(MatPaginator)).componentInstance.nextPage();
      voicedoc.listVisitGroups.calls.reset();
      tick(60000);
      expect(voicedoc.listVisitGroups).not.toHaveBeenCalled();
    }));
  });
});
