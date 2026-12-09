import { Injector } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { AuthService } from './auth.service';
import { keepOnLogoutDialogId } from '../core/dialogs/logout-dialogs';

describe('AuthService.logOut', () => {
  function ref(id: any) {
    return { id, close: jasmine.createSpy(`close-${id}`) };
  }

  function build(dialog: any) {
    const http = jasmine.createSpyObj('HttpClient', ['delete']);
    http.delete.and.returnValue(of({}));
    const router = jasmine.createSpyObj('Router', ['navigate']);
    const injector = { get: (token: any, fallback?: any) => token === MatDialog ? (dialog === undefined ? fallback : dialog) : { clear: () => {} } } as Injector;
    const service = new AuthService(
      jasmine.createSpyObj('CookieService', ['deleteAll']),
      http,
      router,
      jasmine.createSpyObj('NgxRolesService', ['flushRoles', 'addRoles']),
      jasmine.createSpyObj('NgxPermissionsService', ['flushPermissions', 'loadPermissions']),
      injector
    );
    return { service, router };
  }

  it('closes ordinary dialogs and keeps the excluded ones open', () => {
    const report = ref('mat-dialog-3');
    const feedback = ref(keepOnLogoutDialogId('doctor-intake-feedback'));
    const download = ref(keepOnLogoutDialogId('file-download'));
    const call = ref(keepOnLogoutDialogId('video-call'));
    const chat = ref(keepOnLogoutDialogId('chat'));
    const overlay = ref('vcOverlayModal');
    const { service, router } = build({ openDialogs: [report, feedback, download, call, chat, overlay] });
    service.logOut();
    expect(report.close).toHaveBeenCalledTimes(1);
    [feedback, download, call, chat, overlay].forEach(r => expect(r.close).not.toHaveBeenCalled());
    expect(router.navigate).toHaveBeenCalledWith(['/session/login']);
  });

  it('closes every non-excluded dialog even though close() mutates the list', () => {
    const list: any[] = [];
    const a: any = { id: 'mat-dialog-1' };
    const b: any = { id: 'mat-dialog-2' };
    a.close = jasmine.createSpy('a').and.callFake(() => list.splice(list.indexOf(a), 1));
    b.close = jasmine.createSpy('b').and.callFake(() => list.splice(list.indexOf(b), 1));
    list.push(a, b);
    build({ openDialogs: list }).service.logOut();
    expect(a.close).toHaveBeenCalled();
    expect(b.close).toHaveBeenCalled();
  });

  it('keeps closing the rest when one dialog throws', () => {
    spyOn(console, 'warn');
    const broken = { id: 'mat-dialog-1', close: () => { throw new Error('boom'); } };
    const next = ref('mat-dialog-2');
    build({ openDialogs: [broken, null, next] }).service.logOut();
    expect(next.close).toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalled();
  });

  [undefined, null, '', 42].forEach(id => {
    it(`closes a dialog whose id is ${JSON.stringify(id)}`, () => {
      const r = ref(id);
      build({ openDialogs: [r] }).service.logOut();
      expect(r.close).toHaveBeenCalled();
    });
  });

  [undefined, { openDialogs: undefined }, { openDialogs: null }, { openDialogs: 'x' }].forEach(dialog => {
    it(`still logs out when MatDialog is ${JSON.stringify(dialog)}`, () => {
      const { service, router } = build(dialog);
      expect(() => service.logOut()).not.toThrow();
      expect(router.navigate).toHaveBeenCalledWith(['/session/login']);
    });
  });

  it('still logs out and warns when a dialog fails to close', () => {
    spyOn(console, 'warn');
    const broken = { id: 'mat-dialog-9', close: () => { throw new Error('boom'); } };
    const { service, router } = build({ openDialogs: [broken] });
    expect(() => service.logOut()).not.toThrow();
    expect(console.warn).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/session/login']);
  });
});
