import { describe, expect, it } from 'vitest';
import { BROWSE_RENDERER_STYLES } from './renderer-browse/styles.js';
import { SESSION_RENDERER_STYLES } from './renderer-session/styles.js';

describe('session renderer styles', () => {
  it('keeps the browse banner and queue affordance styles together', () => {
    expect(BROWSE_RENDERER_STYLES).toContain('.kanade-banner');
    expect(BROWSE_RENDERER_STYLES).toContain('.kanade-add-queue');
  });

  it('keeps the session panel, chat, queue, and light theme rules together', () => {
    expect(SESSION_RENDERER_STYLES).toContain('.kanade-session-panel');
    expect(SESSION_RENDERER_STYLES).toContain('.kanade-chat');
    expect(SESSION_RENDERER_STYLES).toContain('.kanade-queue');
    expect(SESSION_RENDERER_STYLES).toContain('[data-theme="light"]');
  });
});
