export const KEEP_ON_LOGOUT_PREFIX = 'keep-on-logout-';
const KEEP_ON_LOGOUT_IDS = ['vcOverlayModal'];
let sequence = 0;

export function keepOnLogoutDialogId(name: string): string {
  sequence += 1;
  return `${KEEP_ON_LOGOUT_PREFIX}${name}-${sequence}`;
}

export function isKeptOnLogout(id: unknown): boolean {
  if (typeof id !== 'string' || !id) {
    return false;
  }
  return id.startsWith(KEEP_ON_LOGOUT_PREFIX) || KEEP_ON_LOGOUT_IDS.includes(id);
}
