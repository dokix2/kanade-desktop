# System Media Session

Kanade registers the canonical YouTube player with Chromium's Media Session
API. On macOS this makes playback available to Control Center, keyboard media
keys, headsets/AirPods, and Stream Deck's generic Multimedia actions.

Only the current playback-owner renderer installs active handlers. Opening a
listening session moves ownership from the browse window after the session
player publishes its first valid observation; closing the session restores the
ready browse player. This prevents two windows from competing for macOS Now
Playing.

## Supported native actions

- play and pause;
- previous and next;
- seek backward and forward, using the caller's offset or 10 seconds by
  default;
- absolute timeline seeking, including Chromium fast-seek hints;
- stop, implemented as pause and return to the start because HTML media has no
  distinct stopped state.

In solo mode, previous and next use YouTube's available player controls. In a
listening session they use the shared queue and history: next selects the next
queued item; previous seeks to zero after five seconds and otherwise restores
the latest history item.

All native actions travel through the same main-process playback coordinator as
the local Media Control API. For guests, `host-only` and `playlist` reject
shared playback changes; `all` sends the command to the host for validated,
single execution.

## Published state

Kanade synchronizes the following values to macOS:

- resolved title, artist credits, channel/album label, and artwork;
- playing or paused state;
- finite position, duration, and playback rate.

Server-backed metadata follows the configured title language and public artist
rules used by Discord and the local API. YouTube DOM metadata is the fallback.
Live media omits the finite position state. Ended or unavailable media clears
metadata and changes the native playback state to `none`, preventing a completed
timeline from remaining in Control Center.

The active native Picture-in-Picture video remains the command target while the
underlying YouTube presentation changes. YouTube's own miniplayer and native
PiP are presentation modes; neither creates a second media session.

## Deliberate limitations

Loop and Discord-presence toggles are Kanade-specific rather than Media Session
actions. They remain available through `media-control.sock` and Settings.
Per-application volume is also outside the Media Session action model; generic
volume keys control macOS output volume.

macOS ultimately decides which application's global media session is active.
Use Kanade's local Media Control API when a client must target Kanade even while
another media application owns the global keys.
