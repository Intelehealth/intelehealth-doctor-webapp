import { Component, OnDestroy, OnInit } from "@angular/core";
import { MatDialog } from "@angular/material/dialog";
import { PageEvent } from "@angular/material/paginator";
import { ActivatedRoute, Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import { interval, Subject, Subscription } from "rxjs";
import { filter, takeUntil } from "rxjs/operators";
import { PageTitleService } from "src/app/core/page-title/page-title.service";
import { VoicedocGroupedListResponse, VoicedocService, VoicedocTranscriptItem, VoicedocVisitGroup } from "src/app/services/voicedoc.service";
import { getCacheData } from "src/app/utils/utility-functions";
import { formatDuration, VoiceTranscriptSource, VOICE_TRANSCRIPT_SOURCE_LABELS } from "src/app/utils/voice-transcript";
import { languages } from "src/config/constant";
import { VoiceTranscriptDetailComponent } from "./voice-transcript-detail/voice-transcript-detail.component";

export const VOICE_TRANSCRIPT_POLL_MS = 10000;

export type VoiceTranscriptLoadState = "ok" | "forbidden" | "error";

@Component({
  selector: "app-voice-transcripts",
  templateUrl: "./voice-transcripts.component.html",
  styleUrls: ["./voice-transcripts.component.scss"]
})
export class VoiceTranscriptsComponent implements OnInit, OnDestroy {
  displayedColumns: string[] = ["expand", "latestStartedAt", "patient", "visit", "doctor", "attempts"];
  sourceOptions: { value: VoiceTranscriptSource; label: string }[] = [
    { value: "webapp", label: "Web" },
    { value: "mobile", label: "Mobile" }
  ];
  sourceLabels: { [key: string]: string } = VOICE_TRANSCRIPT_SOURCE_LABELS;
  items: VoicedocVisitGroup[] = [];
  expanded = new Set<string>();
  attemptColumns: string[] = ["startedAt", "chw", "duration", "chunks", "status", "actions"];
  total = 0;
  pageIndex = 0;
  pageSize = 10;
  source: VoiceTranscriptSource = "webapp";
  loading = false;
  state: VoiceTranscriptLoadState = "ok";

  private listSub: Subscription;
  private refreshSub: Subscription;
  private pollSub: Subscription;
  private destroy$ = new Subject<void>();

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private voicedocService: VoicedocService,
    private dialog: MatDialog,
    private pageTitleService: PageTitleService,
    private translateService: TranslateService
  ) { }

  ngOnInit(): void {
    this.translateService.use(getCacheData(false, languages.SELECTED_LANGUAGE));
    this.pageTitleService.setTitle({ title: "Admin Actions", imgUrl: "assets/svgs/admin-actions.svg" });
    this.route.queryParamMap.pipe(takeUntil(this.destroy$)).subscribe(params => {
      const source = params.get("source");
      this.source = source === "mobile" ? "mobile" : "webapp";
      this.pageIndex = 0;
      this.loadTranscripts();
    });
  }

  ngOnDestroy(): void {
    this.stopPolling();
    this.listSub?.unsubscribe();
    this.refreshSub?.unsubscribe();
    this.destroy$.next();
    this.destroy$.complete();
  }

  get hasPending(): boolean {
    return this.items.some(group => group.items.some(item => item?.status === "recording" || item?.status === "finalizing"));
  }

  private get fetching(): boolean {
    return this.loading || (!!this.refreshSub && !this.refreshSub.closed);
  }

  private startPolling(): void {
    if (this.pollSub) return;
    this.pollSub = interval(VOICE_TRANSCRIPT_POLL_MS).pipe(
      filter(() => !this.fetching),
      takeUntil(this.destroy$)
    ).subscribe(() => this.refresh());
  }

  private stopPolling(): void {
    this.pollSub?.unsubscribe();
    this.pollSub = undefined;
  }

  private evaluatePolling(): void {
    if (this.hasPending) {
      this.startPolling();
    } else {
      this.stopPolling();
    }
  }

  refresh(): void {
    if (this.loading) return;
    this.refreshSub?.unsubscribe();
    this.refreshSub = this.voicedocService.listVisitGroups(this.pageIndex + 1, this.pageSize, this.source).subscribe({
      next: res => {
        this.items = this.toGroups(res);
        this.total = this.toTotal(res);
        this.state = "ok";
        this.evaluatePolling();
      },
      error: () => { }
    });
  }

  loadTranscripts(): void {
    this.stopPolling();
    this.refreshSub?.unsubscribe();
    this.listSub?.unsubscribe();
    this.loading = true;
    this.state = "ok";
    this.expanded.clear();
    this.listSub = this.voicedocService.listVisitGroups(this.pageIndex + 1, this.pageSize, this.source).subscribe({
      next: res => {
        this.items = this.toGroups(res);
        this.total = this.toTotal(res);
        this.loading = false;
        this.evaluatePolling();
      },
      error: err => {
        this.items = [];
        this.total = 0;
        this.loading = false;
        this.state = err?.status === 403 ? "forbidden" : "error";
      }
    });
  }

  private toTotal(res: VoicedocGroupedListResponse | null | undefined): number {
    const total = Number(res?.data?.total);
    return isNaN(total) ? 0 : total;
  }

  private toGroups(res: VoicedocGroupedListResponse | null | undefined): VoicedocVisitGroup[] {
    const raw = res?.data?.items;
    if (!Array.isArray(raw)) {
      if (raw !== undefined && raw !== null) console.warn("voice transcripts: grouped items not an array");
      return [];
    }
    return raw.filter(group => !!group && typeof group === "object").map((group, index) => {
      const nested = Array.isArray(group.items) ? group.items.filter(item => !!item && typeof item === "object") : [];
      if (!Array.isArray(group.items)) console.warn("voice transcripts: group without items", group.visitUuid);
      const attempts = Number(group.attempts);
      return {
        ...group,
        visitUuid: typeof group.visitUuid === "string" && group.visitUuid ? group.visitUuid : `unknown-${index}`,
        attempts: isNaN(attempts) || group.attempts === null || group.attempts === undefined ? nested.length : attempts,
        items: nested
      };
    });
  }

  isExpanded(group: VoicedocVisitGroup): boolean {
    return this.expanded.has(group.visitUuid);
  }

  toggleGroup(group: VoicedocVisitGroup): void {
    if (this.expanded.has(group.visitUuid)) this.expanded.delete(group.visitUuid);
    else this.expanded.add(group.visitUuid);
  }

  get selectedTabIndex(): number {
    return Math.max(0, this.sourceOptions.findIndex(option => option.value === this.source));
  }

  onTabChange(index: number): void {
    const option = this.sourceOptions[index];
    if (option && option.value !== this.source) this.onSourceChange(option.value);
  }

  onSourceChange(source: VoiceTranscriptSource): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { source },
      queryParamsHandling: "merge"
    });
  }

  onPageChange(event: PageEvent): void {
    this.pageIndex = event.pageIndex;
    this.pageSize = event.pageSize;
    this.loadTranscripts();
  }

  openDetail(item: VoicedocTranscriptItem): void {
    this.dialog.open(VoiceTranscriptDetailComponent, {
      panelClass: "modal-lg",
      data: { id: item.id, item },
      hasBackdrop: true
    });
  }

  validDate(value: unknown): boolean {
    return (typeof value === "string" || typeof value === "number") && !isNaN(new Date(value).getTime());
  }

  shortUuid(uuid: string): string {
    return typeof uuid === "string" && uuid ? uuid.slice(0, 8) : "-";
  }

  duration(seconds: number): string {
    return formatDuration(seconds);
  }
}
