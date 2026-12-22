import { Component, EventEmitter, Input, Output } from '@angular/core';
import { AppConfigService } from 'src/app/services/app-config.service';

/** Shown when Doctor Availability is opened with the Turn Server switch off. */
export const TURN_SERVER_REQUIRED_MSG = 'Please enable Turn Server from Admin Actions to view Doctor Availability.';

@Component({
  selector: 'app-sidebar-menu-list',
  templateUrl: './sidebar-menu-list.component.html',
  styleUrls: ['./sidebar-menu-list.component.scss']
})
export class SidebarMenuListComponent {

  @Input('drUnread') drUnread: number;
  @Input('adminUnread') adminUnread: number;
  @Input('pvs') pvs: any;
  @Input('menus') menus: any;
  @Input('qmsSection') qmsSection: boolean;
  @Output('toggleSidebar') onToggleSidebar = new EventEmitter();

  constructor(private appConfigService: AppConfigService) { }

  /** Admin Actions → Turn Server switch (published config). */
  get isTurnServer(): boolean {
    return this.appConfigService.isTurnServerEnabled;
  }

  toggleSidebar() {
    this.onToggleSidebar.emit()
  }
}
