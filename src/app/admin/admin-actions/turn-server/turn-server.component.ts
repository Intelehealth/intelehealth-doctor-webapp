import { AfterViewInit, Component, OnInit, ViewChild } from '@angular/core';
import { MatPaginator } from '@angular/material/paginator';
import { MatTableDataSource } from '@angular/material/table';
import { TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { PageTitleService } from 'src/app/core/page-title/page-title.service';
import { FeatureModel } from 'src/app/model/model';
import { ConfigService } from 'src/app/services/config.service';
import { getCacheData } from 'src/app/utils/utility-functions';
import { languages } from 'src/config/constant';

/** Admin switch for Turn (WhatsApp) mode; feature key 'turn_server_section'. */
@Component({
  selector: 'app-turn-server',
  templateUrl: './turn-server.component.html',
  styleUrls: ['../mobilab/mobilab.component.scss']
})
export class TurnServerComponent implements OnInit, AfterViewInit {
  readonly featureKey = 'turn_server_section';
  displayedColumns: string[] = ['id', 'name', 'platform', 'updatedAt', 'is_enabled'];
  dataSource = new MatTableDataSource<FeatureModel>();
  @ViewChild(MatPaginator) paginator: MatPaginator;
  turnServerData: FeatureModel[] = [];

  constructor(
    private pageTitleService: PageTitleService,
    private translateService: TranslateService,
    private configService: ConfigService,
    private toastr: ToastrService
  ) { }

  ngOnInit(): void {
    this.translateService.use(getCacheData(false, languages.SELECTED_LANGUAGE));
    this.pageTitleService.setTitle({ title: "Admin Actions", imgUrl: "assets/svgs/admin-actions.svg" });
    this.getTurnServer();
  }

  ngAfterViewInit(): void {
    this.dataSource.paginator = this.paginator;
  }

  getTurnServer(): void {
    this.configService.getFeatures().subscribe(res => {
      this.turnServerData = res.feature?.filter((v: FeatureModel) => v.key === this.featureKey) ?? [];
      this.dataSource = new MatTableDataSource(this.turnServerData);
      this.dataSource.paginator = this.paginator;
    });
  }

  updateStatus(id: number, status: boolean): void {
    this.configService.updateFeatureEnabledStatus(id, status).subscribe(() => {
      const name = this.turnServerData.find((v: FeatureModel) => v.id === id)?.name;
      this.toastr.success(`${name} has been successfully updated`, "Update successful!");
      this.getTurnServer();
    }, () => {
      this.getTurnServer();
    });
  }

  /** Takes effect for each user on their next page load after publishing. */
  onPublish(): void {
    this.configService.publishConfig().subscribe(() => {
      const name = this.turnServerData.find((v: FeatureModel) => v.key === this.featureKey)?.name;
      this.toastr.success(`${name} changes published successfully! Reload the page to apply.`, "Changes published!");
    });
  }
}
