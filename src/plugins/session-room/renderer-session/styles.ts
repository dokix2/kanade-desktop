export const SESSION_RENDERER_STYLES = `
.kanade-session-panel {
  position: fixed;
  top: 56px;
  right: 0;
  bottom: 0;
  width: 340px;
  background: #181818;
  color: #fff;
  z-index: 9999;
  display: flex;
  flex-direction: column;
  font-family: 'Roboto', system-ui, sans-serif;
  font-size: 13px;
  transition: transform 0.2s ease;
  border-radius: 12px 0 0 12px;
  overflow: hidden;
  box-shadow: 0 0 24px rgba(0,0,0,0.4);
}
[data-theme="light"] .kanade-session-panel {
  background: #ffffff;
  color: #0f0f0f;
  box-shadow: 0 0 24px rgba(0,0,0,0.15);
}
.kanade-session-panel.closed { transform: translateX(310px); }
.kanade-toggle {
  position: fixed;
  right: 340px;
  top: 50%;
  transform: translateY(-50%);
  width: 30px;
  height: 60px;
  background: #181818;
  color: #fff;
  border: none;
  border-radius: 6px 0 0 6px;
  cursor: pointer;
  z-index: 9999;
  transition: transform 0.2s ease;
}
.kanade-toggle.closed { transform: translateY(-50%) translateX(310px); }
[data-theme="light"] .kanade-toggle {
  background: #ffffff;
  color: #0f0f0f;
  border: 1px solid rgba(0,0,0,0.08);
  border-right: none;
}
.kanade-toggle-dot {
  position: absolute;
  top: 8px;
  right: 4px;
  width: 6px;
  height: 6px;
  background: #ff0033;
  border-radius: 50%;
}

.kanade-panel-header { padding: 14px 16px 8px; }
.kanade-panel-title { font-size: 14px; font-weight: 600; }
.kanade-panel-code-row {
  font-size: 11px;
  color: rgba(255,255,255,0.6);
  margin-top: 4px;
  display: flex;
  align-items: center;
  gap: 6px;
}
[data-theme="light"] .kanade-panel-code-row { color: rgba(0,0,0,0.6); }
.kanade-panel-code-row code {
  background: rgba(255,255,255,0.06);
  padding: 2px 6px;
  border-radius: 4px;
  color: #ddd;
  font-family: 'SF Mono', Menlo, monospace;
  font-size: 10px;
}
[data-theme="light"] .kanade-panel-code-row code {
  background: rgba(0,0,0,0.06);
  color: #0f0f0f;
}
.kanade-copy-btn {
  background: transparent;
  border: none;
  color: inherit;
  opacity: 0.6;
  cursor: pointer;
  font-size: 11px;
  font-family: inherit;
}
.kanade-copy-btn:hover { opacity: 1; }

.kanade-panel-tabs {
  display: flex;
  padding: 0 12px;
  border-bottom: 1px solid rgba(255,255,255,0.08);
}
[data-theme="light"] .kanade-panel-tabs { border-bottom-color: rgba(0,0,0,0.08); }
.kanade-tab {
  background: transparent;
  border: none;
  color: rgba(255,255,255,0.6);
  padding: 8px 12px;
  font-size: 12px;
  cursor: pointer;
  position: relative;
  font-family: inherit;
}
[data-theme="light"] .kanade-tab { color: rgba(0,0,0,0.6); }
.kanade-tab.active { color: #fff; }
[data-theme="light"] .kanade-tab.active { color: #0f0f0f; }
.kanade-tab.active::after {
  content: '';
  position: absolute;
  bottom: -1px;
  left: 12px;
  right: 12px;
  height: 2px;
  background: #ff0033;
  border-radius: 2px;
}
.kanade-tab-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  background: #ff0033;
  border-radius: 50%;
  margin-left: 4px;
  vertical-align: middle;
}

.kanade-presence {
  padding: 12px;
  border-top: 1px solid rgba(255,255,255,0.08);
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
[data-theme="light"] .kanade-presence { border-top-color: rgba(0,0,0,0.08); }
.kanade-chip {
  padding: 4px 8px;
  background: rgba(255,255,255,0.06);
  border-radius: 999px;
  font-size: 11px;
}
[data-theme="light"] .kanade-chip { background: rgba(0,0,0,0.06); }
.kanade-chip.host {
  background: rgba(255,193,7,0.12);
  color: #ffc107;
}
[data-theme="light"] .kanade-chip.host {
  background: rgba(245,158,11,0.15);
  color: #b45309;
}
.kanade-handoff-warn {
  width: 100%;
  padding: 6px 0;
  font-size: 11px;
  color: #ff9800;
}
[data-theme="light"] .kanade-handoff-warn { color: #d97706; }
.kanade-ad-banner {
  position: fixed;
  top: 56px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(0,0,0,0.85);
  color: #fff;
  padding: 6px 12px;
  border-radius: 4px;
  z-index: 10000;
}
.kanade-chat {
  display: flex;
  flex-direction: column;
  height: 100%;
  flex: 1;
  min-height: 0;
  position: relative;
}
.kanade-chat-list {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.kanade-chat-msg {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-width: 85%;
  align-items: flex-start;
}
.kanade-chat-msg.mine {
  align-self: flex-end;
  align-items: flex-end;
}
.kanade-chat-from {
  font-size: 10px;
  opacity: 0.6;
  padding: 0 6px;
}
.kanade-chat-bubble {
  padding: 8px 12px;
  border-radius: 14px;
  font-size: 12px;
  line-height: 1.4;
  background: #2a2a2a;
  color: #fff;
  white-space: pre-wrap;
  word-break: break-word;
}
[data-theme="light"] .kanade-chat-bubble {
  background: #f1f1f1;
  color: #0f0f0f;
}
.kanade-chat-msg.mine .kanade-chat-bubble {
  background: #ff0033;
  color: #ffffff;
}
.kanade-chat-newbadge {
  position: absolute;
  bottom: 56px;
  left: 50%;
  transform: translateX(-50%);
  background: #ff0033;
  color: #fff;
  border: none;
  border-radius: 12px;
  padding: 4px 12px;
  font-size: 11px;
  cursor: pointer;
  z-index: 1;
  font-family: inherit;
}
.kanade-chat-input {
  padding: 12px;
  border-top: 1px solid rgba(255,255,255,0.08);
}
[data-theme="light"] .kanade-chat-input { border-top-color: rgba(0,0,0,0.08); }
.kanade-chat-input textarea {
  width: 100%;
  padding: 8px 12px;
  border-radius: 8px;
  font-size: 12px;
  border: 1px solid #2e2e2e;
  background: #232323;
  color: #fff;
  box-sizing: border-box;
  resize: none;
  font-family: inherit;
  min-height: 32px;
}
[data-theme="light"] .kanade-chat-input textarea {
  background: #ffffff;
  border-color: rgba(0,0,0,0.15);
  color: #0f0f0f;
}

.kanade-queue-tab {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.kanade-current-card {
  margin: 12px;
  padding: 12px;
  background: rgba(255,255,255,0.03);
  border: 1px solid rgba(255,255,255,0.06);
  border-radius: 10px;
  display: flex;
  gap: 10px;
}
[data-theme="light"] .kanade-current-card {
  background: #f7f7f7;
  border-color: rgba(0,0,0,0.06);
}
.kanade-thumb-lg {
  width: 60px;
  height: 34px;
  border-radius: 4px;
  flex-shrink: 0;
  position: relative;
  overflow: hidden;
  background-color: #2a2a2a;
  background-size: cover;
  background-position: center;
}
[data-theme="light"] .kanade-thumb-lg { background-color: #e0e0e0; }
.kanade-play-arrow {
  position: absolute;
  left: 4px;
  bottom: 4px;
  width: 0;
  height: 0;
  border-left: 8px solid #ff0033;
  border-top: 5px solid transparent;
  border-bottom: 5px solid transparent;
}
.kanade-current-info {
  flex: 1;
  min-width: 0;
}
.kanade-current-label {
  font-size: 10px;
  color: #ff0033;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  font-weight: 600;
}
.kanade-current-title {
  font-size: 12px;
  line-height: 1.3;
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.kanade-current-meta {
  font-size: 11px;
  margin-top: 2px;
  opacity: 0.6;
}

.kanade-queue-list {
  flex: 1;
  padding: 0 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow-y: auto;
  min-height: 0;
}
.kanade-queue-item {
  display: flex;
  gap: 10px;
  padding: 6px;
  border-radius: 8px;
  align-items: center;
  cursor: default;
}
.kanade-queue-item:hover { background: rgba(255,255,255,0.04); }
[data-theme="light"] .kanade-queue-item:hover { background: rgba(0,0,0,0.04); }
.kanade-thumb-sm {
  width: 48px;
  height: 27px;
  background-color: #2a2a2a;
  background-size: cover;
  background-position: center;
  border-radius: 4px;
  flex-shrink: 0;
}
[data-theme="light"] .kanade-thumb-sm { background-color: #e0e0e0; }
.kanade-queue-info {
  flex: 1;
  min-width: 0;
}
.kanade-queue-title {
  font-size: 12px;
  line-height: 1.3;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.kanade-queue-meta {
  font-size: 10px;
  margin-top: 2px;
  opacity: 0.6;
}
.kanade-icon-btn {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  border: none;
  cursor: pointer;
  font-size: 13px;
  opacity: 0;
  transition: opacity 0.1s;
  flex-shrink: 0;
}
.kanade-queue-item:hover .kanade-icon-btn { opacity: 1; }
.kanade-icon-btn:hover { background: rgba(255,255,255,0.08); }
[data-theme="light"] .kanade-icon-btn:hover { background: rgba(0,0,0,0.08); }

.kanade-host-controls {
  padding: 12px;
  border-top: 1px solid rgba(255,255,255,0.08);
  display: flex;
  gap: 8px;
}
[data-theme="light"] .kanade-host-controls { border-top-color: rgba(0,0,0,0.08); }
.kanade-pill-btn, .kanade-pill-select {
  background: transparent;
  border: 1px solid rgba(255,255,255,0.2);
  color: inherit;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11px;
  cursor: pointer;
  font-family: inherit;
}
[data-theme="light"] .kanade-pill-btn,
[data-theme="light"] .kanade-pill-select {
  border-color: rgba(0,0,0,0.2);
}
.kanade-pill-btn:hover, .kanade-pill-select:hover {
  background: rgba(255,255,255,0.04);
}
[data-theme="light"] .kanade-pill-btn:hover,
[data-theme="light"] .kanade-pill-select:hover {
  background: rgba(0,0,0,0.04);
}
`;
