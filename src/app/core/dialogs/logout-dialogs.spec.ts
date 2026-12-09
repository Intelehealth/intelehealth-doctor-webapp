import { isKeptOnLogout, keepOnLogoutDialogId } from './logout-dialogs';

describe('logout-dialogs', () => {
  it('generates unique ids that are kept on logout', () => {
    const a = keepOnLogoutDialogId('chat');
    const b = keepOnLogoutDialogId('chat');
    expect(a).not.toBe(b);
    expect(isKeptOnLogout(a)).toBeTrue();
    expect(isKeptOnLogout(b)).toBeTrue();
  });

  it('keeps the existing video call overlay id', () => {
    expect(isKeptOnLogout('vcOverlayModal')).toBeTrue();
  });

  ['mat-dialog-0', 'keep-on-logout', 'vcOverlayModal-2', undefined, null, '', 0, {}, []].forEach(id => {
    it(`does not keep ${JSON.stringify(id)}`, () => {
      expect(isKeptOnLogout(id)).toBeFalse();
    });
  });
});
