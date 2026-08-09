# System Media Session

Kanade registers the active YouTube player with Chromium's Media Session API.
On macOS this makes the player available to system media keys, Control Center,
headsets/AirPods, and Stream Deck's generic Multimedia actions.

## Supported native actions

- play and pause;
- previous and next track when YouTube exposes those playlist controls;
- seek backward and forward (10 seconds when the caller does not provide an
  offset);
- absolute timeline seeking, including fast seek hints;
- stop, implemented as pause and return to the start because HTML media has no
  distinct stopped state.

The active native Picture-in-Picture video remains the control target while the
page behind it changes. Metadata, artwork, playback state, position, duration,
and playback rate are synchronized from the shared playback services. Live
media omits the finite timeline. Ended or unavailable media clears macOS Now
Playing state.

## Deliberately kept in the local Media Control API

Loop and Discord-presence toggles are Kanade-specific and are not standard
Media Session actions. They remain available through `media-control.sock`.
Per-application volume is also not part of the Media Session action model;
generic volume keys continue to control the macOS output volume.

macOS routes global media commands to the media session it considers active.
Use Kanade's local Media Control API when a client must target Kanade even while
another media application owns the global session.
