import { Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, ViewEncapsulation } from '@angular/core';
import { forkJoin, Observable, of } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { ToastrService } from 'ngx-toastr';
import { conceptIds, MOBILAB_FACILITY, TESTING_FACILITIES } from 'src/config/constant';
import { EncounterService } from 'src/app/services/encounter.service';
import { DiagnosisService } from 'src/app/services/diagnosis.service';
import { MobilabService, MobilabTestObs, MobilabTestOption } from 'src/app/services/mobilab.service';
import { splitTestValue } from 'src/app/utils/utility-functions';

interface TestRow {
  facility: string;
  tests: { name: string; uuid?: string; comment?: string }[];
}

/** Rows whose obs value has no known facility prefix (tests saved before Mobilab). */
const OTHER_FACILITY = 'Other';

/**
 * Mobilab "Test" section (replaces Investigations when the Mobilab feature is on): pick a testing
 * facility and its tests, review them per facility, then Save. "Mobilab Device" lists the Mobilab
 * catalog; every other facility lists the standard test list (Investigations concept answers).
 * Each test is one Test obs "<Facility>:<Test>" on the visit note encounter.
 */
@Component({
  selector: 'app-mobilab-test',
  templateUrl: './mobilab-test.component.html',
  styleUrls: ['./mobilab-test.component.scss'],
  encapsulation: ViewEncapsulation.None
})
export class MobilabTestComponent implements OnInit, OnChanges {
  @Input() patientUuid = '';
  /** Visit note encounter the Test obs are saved to. */
  @Input() encounterUuid = '';
  /** Saved Test obs of this visit. */
  @Input() tests: MobilabTestObs[] = [];
  @Input() readonly = false;
  /** Saved Test obs after a save / delete, so the parent stays in sync. */
  @Output() testsChange = new EventEmitter<MobilabTestObs[]>();

  /**
  * Testing Facility dropdown items: the listed facilities plus any the doctor typed in (in use on
  * this visit). Objects, not strings, so ng-select's addTag adds a proper item.
  */
  facilityOptions: { name: string }[] = TESTING_FACILITIES.map(name => ({ name }));

  /** ng-select addTag for Testing Facility. ":" is dropped: it separates facility and test in the obs value. */
  addCustomFacility = (term: string): { name: string } | null => {
    const name = `${term ?? ''}`.replace(/:/g, ' ').replace(/\s+/g, ' ').trim();
    return name ? { name } : null;
  };

  private syncFacilityOptions(): void {
    const names = [...TESTING_FACILITIES];
    [...this.savedRows, ...this.rows].forEach(r => {
      if (r.facility !== OTHER_FACILITY && !names.includes(r.facility)) { names.push(r.facility); }
    });
    if (this.selectedFacility && !names.includes(this.selectedFacility)) { names.push(this.selectedFacility); }
    this.facilityOptions = names.map(name => ({ name }));
  }
  /**
  * Test dropdown items for the selected facility. Mobilab tests come grouped under their profile
  * heading (click a heading to tick the whole group). A plain field so ng-select gets a stable array.
  */
  testOptions: MobilabTestOption[] = [];
  loadingTests = false;

  private mobilabOptions: MobilabTestOption[] = [];
  private standardOptions: MobilabTestOption[] = [];
  private mobilabLoading = true;
  private standardLoading = true;

  /** Search by test name, code or group name. */
  searchTest = (term: string, item: MobilabTestOption): boolean => {
    const q = term.toLowerCase();
    return item.label.toLowerCase().includes(q) || `${item.group || ''}`.toLowerCase().includes(q);
  };

  selectedFacility: string | null = null;
  rows: TestRow[] = [];
  dirty = false;
  saving = false;
  deleting = false;
  private savedRows: TestRow[] = [];
  private deleteQueue: string[] = [];

  constructor(
    private mobilabService: MobilabService,
    private encounterService: EncounterService,
    private diagnosisService: DiagnosisService,
    private toastr: ToastrService
  ) { }

  ngOnInit(): void {
    this.mobilabService.getTestOptions().subscribe(options => {
      this.mobilabOptions = options;
      this.mobilabLoading = false;
      this.syncTestNames();
    });
    this.diagnosisService.concept(conceptIds.conceptInvestigationsTest).pipe(
      map((res: any) => Array.from(new Set<string>((res?.answers || []).map((a: any) => a?.display).filter(Boolean)))
        .map(name => ({ name, label: name }))),
      catchError(() => of([] as MobilabTestOption[]))
    ).subscribe(options => {
      this.standardOptions = options;
      this.standardLoading = false;
      this.syncTestNames();
    });
  }

  /** Point the Test dropdown at the selected facility's list: Mobilab catalog or the standard tests. */
  private syncTestNames(): void {
    if (!this.selectedFacility) {
      this.testOptions = [];
      this.loadingTests = false;
      return;
    }
    const isMobilab = this.selectedFacility === MOBILAB_FACILITY;
    this.testOptions = isMobilab ? this.mobilabOptions : this.withCustomTests(this.standardOptions);
    this.loadingTests = isMobilab ? this.mobilabLoading : this.standardLoading;
  }

  /** Free-text tests are allowed for every facility except Mobilab Device (Mobilab books only its own catalog). */
  get allowCustomTest(): boolean {
    return !!this.selectedFacility && this.selectedFacility !== MOBILAB_FACILITY;
  }

  /** ng-select addTag: turns the typed text into a test option. */
  addCustomTest = (term: string): MobilabTestOption | null => {
    const name = `${term ?? ''}`.trim();
    return name ? { name, label: name } : null;
  };

  /**
  * Standard list plus the free-text tests already picked for the selected facility, so they stay
  * listed (and can be unticked) when the facility is opened again.
  */
  private withCustomTests(base: MobilabTestOption[]): MobilabTestOption[] {
    const row = this.rows.find(r => r.facility === this.selectedFacility);
    const extras = (row?.tests || [])
      .filter(t => !base.some(o => o.name === t.name))
      .map(t => ({ name: t.name, label: t.name }));
    return extras.length ? [...base, ...extras] : base;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes.tests && !this.dirty && !this.saving) {
      this.savedRows = this.toRows(this.tests || []);
      this.rows = this.clone(this.savedRows);
      this.syncSelectedTests();
      this.syncFacilityOptions();
    }
  }

  /**
  * Tests ticked for the selected facility. A plain field (not a getter): ngModel needs a stable
  * array, or every change-detection pass would rewrite the dropdown and never settle.
  */
  selectedTests: string[] = [];

  onFacilityChange(facility: string | null): void {
    this.selectedFacility = facility;
    this.syncTestNames();
    this.syncSelectedTests();
    this.syncFacilityOptions();
  }

  private syncSelectedTests(): void {
    this.selectedTests = this.rows.find(r => r.facility === this.selectedFacility)?.tests.map(t => t.name) || [];
  }

  /** The heading's tests are booked all-or-none (urine panel). */
  isAllOrNoneGroup(group: string): boolean {
    return this.testOptions.some(o => o.group === group && o.allOrNone);
  }

  /**
  * Urine tests are booked by Mobilab only as a full panel: ticking any of them ticks all of them,
  * unticking any of them unticks all of them.
  */
  private applyAllOrNone(names: string[]): string[] {
    const linked = this.testOptions.filter(o => o.allOrNone).map(o => o.name);
    if (!linked.length) { return names; }
    const before = new Set(this.selectedTests);
    const after = new Set(names);
    const added = linked.some(n => after.has(n) && !before.has(n));
    const removed = linked.some(n => before.has(n) && !after.has(n));
    if (removed) { return names.filter(n => !linked.includes(n)); }
    if (added) { return [...names.filter(n => !linked.includes(n)), ...linked]; }
    return names;
  }

  /** Test dropdown changed: add / remove tests in the selected facility's row. */
  onTestsChange(names: string[]): void {
    if (!this.selectedFacility) { return; }
    names = this.applyAllOrNone(names || []);
    let row = this.rows.find(r => r.facility === this.selectedFacility);
    if (!row) {
      row = { facility: this.selectedFacility, tests: [] };
      this.rows.push(row);
    }
    row.tests.filter(t => !names.includes(t.name)).forEach(t => { if (t.uuid) { this.deleteQueue.push(t.uuid); } });
    row.tests = row.tests.filter(t => names.includes(t.name));
    names.filter(n => !row!.tests.some(t => t.name === n)).forEach(name => row!.tests.push({ name }));
    this.rows = this.rows.filter(r => r.tests.length);
    this.selectedTests = names;
    this.dirty = true;
  }

  /**
  * Delete button: removes the facility row right away. Saved tests are deleted on the server
  * immediately (like Investigations); tests not saved yet are just dropped.
  */
  removeRow(index: number): void {
    const row = this.rows[index];
    if (!row || this.saving || this.deleting) { return; }
    const uuids = row.tests.map(t => t.uuid).filter((u): u is string => !!u);
    const drop = () => {
      this.rows = this.rows.filter(r => r !== row);
      this.syncSelectedTests();
      this.syncFacilityOptions();
    };
    if (!uuids.length) {
      drop();
      return;
    }
    this.deleting = true;
    forkJoin(uuids.map(uuid => this.diagnosisService.deleteObs(uuid))).subscribe({
      next: () => {
        this.deleting = false;
        drop();
        this.deleteQueue = this.deleteQueue.filter(u => !uuids.includes(u));
        this.savedRows = this.savedRows
          .map(r => ({ ...r, tests: r.tests.filter(t => !t.uuid || !uuids.includes(t.uuid)) }))
          .filter(r => r.tests.length);
        this.testsChange.emit(this.toObs(this.savedRows));
        this.toastr.success('Test removed successfully', 'Removed');
      },
      error: () => {
        this.deleting = false;
        this.toastr.error('Could not remove the test, please try again', 'Remove failed');
      }
    });
  }

  cancel(): void {
    this.rows = this.clone(this.savedRows);
    this.deleteQueue = [];
    this.selectedFacility = null;
    this.syncTestNames();
    this.syncSelectedTests();
    this.syncFacilityOptions();
    this.dirty = false;
  }

  save(): void {
    if (!this.dirty || this.saving || this.readonly || !this.encounterUuid) { return; }
    this.saving = true;
    const deletes: Observable<any>[] = this.deleteQueue.map(uuid => this.diagnosisService.deleteObs(uuid));
    const posts: Observable<any>[] = [];
    this.rows.forEach(row => row.tests.filter(t => !t.uuid).forEach(test => {
      posts.push(this.encounterService.postObs({
        concept: conceptIds.conceptTest,
        person: this.patientUuid,
        obsDatetime: new Date(),
        value: `${row.facility}:${test.name}`,
        encounter: this.encounterUuid
      }).pipe(tap((res: any) => { test.uuid = res?.uuid; })));
    }));
    const requests = [...deletes, ...posts];
    forkJoin(requests.length ? requests : [of(null)]).subscribe({
      next: () => {
        this.deleteQueue = [];
        this.rows = this.rows.map(r => ({ ...r, tests: r.tests.filter(t => !!t.uuid) })).filter(r => r.tests.length);
        this.savedRows = this.clone(this.rows);
        this.dirty = false;
        this.saving = false;
        this.selectedFacility = null;
        this.syncTestNames();
        this.syncSelectedTests();
        this.syncFacilityOptions();
        this.testsChange.emit(this.toObs(this.rows));
        this.toastr.success('Tests saved successfully', 'Saved');
      },
      error: () => {
        this.saving = false;
        this.toastr.error('Could not save the tests, please try again', 'Save failed');
      }
    });
  }

  /** "<Facility>:<Test>" obs → one row per facility, in facility-list order. */
  private toRows(obs: MobilabTestObs[]): TestRow[] {
    const rows: TestRow[] = [];
    obs.forEach(o => {
      const { facility, name } = splitTestValue(o?.value);
      const rowFacility = facility || OTHER_FACILITY;
      if (!name) { return; }
      let row = rows.find(r => r.facility === rowFacility);
      if (!row) { row = { facility: rowFacility, tests: [] }; rows.push(row); }
      row.tests.push({ name, uuid: o.uuid, comment: o.comment });
    });
    const order = (f: string) => { const i = TESTING_FACILITIES.indexOf(f); return i < 0 ? TESTING_FACILITIES.length : i; };
    return rows.sort((a, b) => order(a.facility) - order(b.facility));
  }

  private toObs(rows: TestRow[]): MobilabTestObs[] {
    return rows.reduce((all: MobilabTestObs[], r) => all.concat(r.tests.map(t => ({
      value: r.facility === OTHER_FACILITY ? t.name : `${r.facility}:${t.name}`,
      uuid: t.uuid || '',
      ...(t.comment ? { comment: t.comment } : {})
    }))), []);
  }

  private clone(rows: TestRow[]): TestRow[] {
    return rows.map(r => ({ facility: r.facility, tests: r.tests.map(t => ({ ...t })) }));
  }
}
