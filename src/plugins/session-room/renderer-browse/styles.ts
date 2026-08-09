export const BROWSE_RENDERER_STYLES = `
.kanade-banner {
  position: fixed;
  top: 56px;
  left: 0;
  right: 0;
  background: #5a3fff;
  color: #fff;
  padding: 8px 16px;
  z-index: 9998;
  display: flex;
  align-items: center;
  gap: 12px;
  font-family: 'Roboto', system-ui, sans-serif;
  font-size: 13px;
}
.kanade-banner-title {
  font-weight: 500;
}
.kanade-banner-spacer {
  flex: 1;
}
.kanade-banner-btn {
  background: rgba(255,255,255,0.15);
  border: 1px solid rgba(255,255,255,0.25);
  color: #fff;
  padding: 4px 12px;
  border-radius: 999px;
  font-size: 12px;
  cursor: pointer;
  font-family: inherit;
}
.kanade-banner-btn:hover {
  background: rgba(255,255,255,0.22);
}
.kanade-banner-add-btn {
  background: rgba(255,255,255,0.95);
  color: #5a3fff;
  border: none;
  padding: 4px 12px 4px 8px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  font-family: inherit;
}
.kanade-banner-add-btn:hover:not(:disabled) {
  background: #fff;
}
.kanade-banner-add-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.kanade-banner-add-ico {
  display: inline-flex;
  width: 16px;
  height: 16px;
  background: #5a3fff;
  color: #fff;
  border-radius: 50%;
  align-items: center;
  justify-content: center;
  font-size: 13px;
  line-height: 1;
}
/* Single FAB at body level. Position is set inline by JS each tick, and
 * visibility flips via .kanade-visible. Body-level placement escapes any
 * per-card stacking contexts (search ytd-thumbnail's hover preview portals
 * a <video> element above the card's local stacking; we need to compete at
 * body level to win). */
.kanade-add-queue {
  position: fixed;
  z-index: 2147483647;
  padding: 4px 10px 4px 6px;
  background: rgba(0,0,0,0.85);
  color: #fff;
  border: 1px solid rgba(255,255,255,0.2);
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  align-items: center;
  gap: 4px;
  backdrop-filter: blur(8px);
  line-height: 1;
  cursor: pointer;
  font-family: 'Roboto', system-ui, sans-serif;
  display: none;
  pointer-events: none;
}
body[data-kanade-session="active"] .kanade-add-queue.kanade-visible {
  display: inline-flex;
  opacity: 1;
  pointer-events: auto;
}
.kanade-add-queue:hover {
  background: rgba(0,0,0,0.95);
  border-color: rgba(255,255,255,0.3);
}
.kanade-add-queue-ico {
  display: inline-flex;
  width: 14px;
  height: 14px;
  background: #ff0033;
  color: #fff;
  border-radius: 50%;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  line-height: 1;
}
`;
