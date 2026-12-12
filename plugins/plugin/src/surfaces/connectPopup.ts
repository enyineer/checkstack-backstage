/**
 * Open the Checkstack consent pop-up and refresh the opener once the viewer is
 * connected.
 *
 * The pop-up lands on the Backstage BACKEND origin (`/api/checkstack/oauth/
 * callback`), which differs from the app origin in a split-origin deployment
 * and in `backstage-cli` dev. There, the opener cannot observe the pop-up's
 * outcome: `window.opener` is unreliable across origins (and is severed
 * outright by `Cross-Origin-Opener-Policy`), and a cross-origin `WindowProxy`
 * does not report `closed` reliably. So instead of waiting on the pop-up, POLL
 * the connection state while it is open: as soon as Checkstack reports the
 * viewer connected, reload the surface. Polling also stops when the pop-up is
 * closed or after a generous timeout, so a cancelled consent does not spin
 * forever.
 */
export function openConnectPopup({
  authorizationUrl,
  onConnected,
  checkConnected,
}: {
  authorizationUrl: string;
  onConnected: () => void;
  checkConnected: () => Promise<boolean>;
}): void {
  const popup = window.open(
    authorizationUrl,
    'checkstack-connect',
    'popup,width=520,height=640',
  );

  const startedAt = Date.now();
  const TIMEOUT_MS = 180_000;
  const state = { done: false, busy: false, timer: 0 };

  const stop = () => {
    state.done = true;
    window.clearInterval(state.timer);
  };

  const tick = async () => {
    if (state.done || state.busy) return;
    state.busy = true;
    try {
      if (await checkConnected()) {
        stop();
        onConnected();
        return;
      }
    } catch {
      // Transient failure (e.g. the backend is mid-restart); keep polling.
    } finally {
      state.busy = false;
    }
    if (state.done) return;
    if (popup && popup.closed) {
      stop();
      return;
    }
    if (Date.now() - startedAt > TIMEOUT_MS) stop();
  };

  state.timer = window.setInterval(() => {
    void tick();
  }, 1_500);
}
