import {
  NativePictureInPictureController,
  type NativePictureInPictureState,
} from '../../lib/playback/native-picture-in-picture.js';
import { getPlaybackStateObserver } from '../../lib/playback/playback-state-observer.js';
import type { RendererContext } from '../../types/plugins.js';
import { ipcRenderer } from 'electron';
import { t } from '../../i18n/index.js';
import { APP_EVENTS } from '../../shared/app-events.js';
import { PLAYBACK_IPC } from '../../shared/playback-ipc.js';
import { installNativePictureInPictureBridge } from './bridge.js';
import { nativePipOwnershipTransition } from './ownership.js';
import { NativePictureInPictureView } from './view.js';

export function setupNativePictureInPictureRenderer(ctx: RendererContext): () => void {
  const observer = getPlaybackStateObserver();
  const controller = new NativePictureInPictureController();
  const view = new NativePictureInPictureView(
    document,
    (enabled) => controller.setEnabled(enabled),
    currentStrings(),
  );
  let activeOwner = (globalThis as { kanadeMode?: string }).kanadeMode !== 'session';
  const publish = (state: NativePictureInPictureState): void => {
    if (!activeOwner) return;
    view.render(state);
    ctx.ipc.send('state', state);
  };
  const removeBridge = installNativePictureInPictureBridge(
    globalThis as unknown as Record<string, unknown>,
    controller,
    (state) => {
      if (!activeOwner) return;
      observer.refresh();
      publish(state);
    },
  );
  if (activeOwner) view.start();
  const unsubscribe = observer.subscribe(() => publish(controller.state));
  const onLocaleChanged = (): void => {
    if (activeOwner) view.setStrings(currentStrings());
  };
  const onOwnership = (
    _event: Electron.IpcRendererEvent,
    payload: { active?: boolean },
  ): void => {
    const nextOwner = payload?.active === true;
    const action = nativePipOwnershipTransition(
      activeOwner,
      nextOwner,
      controller.state.active,
    );
    if (!action.changed) return;
    activeOwner = nextOwner;
    if (action.stop) view.stop();
    if (action.exitPictureInPicture) {
      void controller.setEnabled(false).catch((error) => {
        console.warn('[native-picture-in-picture] ownership exit failed', error);
      });
    }
    if (action.start) {
      view.start();
      view.setStrings(currentStrings());
    }
    if (action.publish) publish(controller.state);
  };
  ipcRenderer.on(APP_EVENTS.localeChanged, onLocaleChanged);
  ipcRenderer.on(PLAYBACK_IPC.ownership, onOwnership);

  return () => {
    ipcRenderer.removeListener(APP_EVENTS.localeChanged, onLocaleChanged);
    ipcRenderer.removeListener(PLAYBACK_IPC.ownership, onOwnership);
    unsubscribe();
    removeBridge();
    view.stop();
  };
}

function currentStrings() {
  return {
    enter: t('nativePip.enter'),
    exit: t('nativePip.exit'),
    activeOverlay: t('nativePip.activeOverlay'),
    shortcut: '⌥⌘P',
  };
}
