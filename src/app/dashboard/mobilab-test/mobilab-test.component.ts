import { Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, ViewEncapsulation } from '@angular/core';
import { forkJoin, Observable, of } from 'rxjs';
import { tap } from 'rxjs/operators';
import { ToastrService } from 'ngx-toastr';
import { conceptIds, MOBILAB_FACILITY, TESTING_FACILITIES } from 'src/config/constant';
import { EncounterService } from 'src/app/services/encounter.service';
import { DiagnosisService } from 'src/app/services/diagnosis.service';
import { MobilabService } from 'src/app/services/mobilab.service';

/** A saved test obs: value is "<Facility>:<Test>". */
export interface MobilabTestObs {
  value: string;
  uuid?: string;
  comment?: string;
}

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

  readonly facilities = TESTING_FACILITIES;
  testNames: string[] = [];
  /** Dropdown label per Mobilab test name: "Full name (SHORT)". */
  testLabels: { [name: string]: string } = {};
  loadingTests = false;

  private mobilabTestNames: string[] = [];
  private standardTestNames: string[] = [];
  private mobilabLoading = true;
  private standardLoading = true;

  /** Lets the doctor search the dropdown by full name or short name. */
  searchTest = (term: string, name: string): boolean =>
    (this.testLabels[name] || name).toLowerCase().includes(term.toLowerCase());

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
    this.mobilabService.getLabTests().subscribe(tests => {
      this.mobilabTestNames = tests.map(t => t.name);
      tests.forEach(t => {
        const code = (t.code || '').trim();
        this.testLabels[t.name] = code && code.toLowerCase() !== t.name.toLowerCase() ? `${t.name} (${code})` : t.name;
      });
      this.mobilabLoading = false;
      this.syncTestNames();
    });
    this.diagnosisService.concept(conceptIds.conceptInvestigationsTest).subscribe({
      next: (res: any) => {
        this.standardTestNames = Array.from(new Set<string>((res?.answers || []).map((a: any) => a?.display).filter(Boolean)));
        this.standardLoading = false;
        this.syncTestNames();
      },
      error: () => {
        this.standardLoading = false;
        this.syncTestNames();
      }
    });
  }

  /** Point the Test dropdown at the selected facility's list: Mobilab catalog or the standard tests. */
  private syncTestNames(): void {
    if (!this.selectedFacility) {
      this.testNames = [];
      this.loadingTests = false;
      return;
    }
    const isMobilab = this.selectedFacility === MOBILAB_FACILITY;
    this.testNames = isMobilab ? this.mobilabTestNames : this.standardTestNames;
    this.loadingTests = isMobilab ? this.mobilabLoading : this.standardLoading;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes.tests && !this.dirty && !this.saving) {
      this.savedRows = this.toRows(this.tests || []);
      this.rows = this.clone(this.savedRows);
      this.syncSelectedTests();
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
  }

  private syncSelectedTests(): void {
    this.selectedTests = this.rows.find(r => r.facility === this.selectedFacility)?.tests.map(t => t.name) || [];
  }

  /** Test dropdown changed: add / remove tests in the selected facility's row. */
  onTestsChange(names: string[]): void {
    if (!this.selectedFacility) { return; }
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
      const value = `${o?.value ?? ''}`;
      const facility = this.facilities.find(f => value.startsWith(`${f}:`));
      const rowFacility = facility || OTHER_FACILITY;
      const name = facility ? value.slice(facility.length + 1) : value;
      if (!name) { return; }
      let row = rows.find(r => r.facility === rowFacility);
      if (!row) { row = { facility: rowFacility, tests: [] }; rows.push(row); }
      row.tests.push({ name, uuid: o.uuid, comment: o.comment });
    });
    const order = (f: string) => { const i = this.facilities.indexOf(f); return i < 0 ? this.facilities.length : i; };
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
