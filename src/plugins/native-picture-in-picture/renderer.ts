import {
  NativePictureInPictureController,
  type NativePictureInPictureState,
} from '../../lib/playback/native-picture-in-picture.js';
import { getPlaybackStateObserver } from '../../lib/playback/playback-state-observer.js';
import type { RendererContext } from '../../types/plugins.js';
import { ipcRenderer } from 'electron';
import { t } from '../../i18n/index.js';
import { APP_EVENTS } from '../../shared/app-events.js';
import { installNativePictureInPictureBridge } from './bridge.js';
import { NativePictureInPictureView } from './view.js';

export function setupNativePictureInPictureRenderer(ctx: RendererContext): () => void {
  const observer = getPlaybackStateObserver();
  const controller = new NativePictureInPictureController();
  const view = new NativePictureInPictureView(
    document,
    (enabled) => controller.setEnabled(enabled),
    currentStrings(),
  );
  const publish = (state: NativePictureInPictureState): void => {
    view.render(state);
    ctx.ipc.send('state', state);
  };
  const removeBridge = installNativePictureInPictureBridge(
    globalThis as unknown as Record<string, unknown>,
    controller,
    (state) => {
      observer.refresh();
      publish(state);
    },
  );
  view.start();
  const unsubscribe = observer.subscribe(() => publish(controller.state));
  const onLocaleChanged = (): void => view.setStrings(currentStrings());
  ipcRenderer.on(APP_EVENTS.localeChanged, onLocaleChanged);

  return () => {
    ipcRenderer.removeListener(APP_EVENTS.localeChanged, onLocaleChanged);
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
