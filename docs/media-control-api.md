# Media Control API

Kanade exposes a client-independent local media API over the private Unix socket
`~/Library/Application Support/kanade-desktop/media-control.sock` (`0600`). The
transport is newline-delimited JSON and remains independent from Stream Deck.

## Protocol compatibility

- `protocolVersion` remains `1`.
- `playback.status` and `playback.metadata` are additive v1 fields.
- `presentation` is an additive v1 field. It reports native macOS PiP and the
  independent YouTube miniplayer state.
- Existing scalar fields (`title`, `artist`, `artworkUrl`) remain available and
  now contain the resolved presentation values.
- Clients that predate the additive fields can keep reading the scalar fields.
- Updated clients must normalize a missing `status`/`metadata` so they can still
  connect to an older Kanade build.

## Playback metadata

`playback.metadata.source` is `server` when exactly one public Kanade recording
can be resolved, otherwise `youtube`. Server results apply the configured title
language, public artist credits, and canonical title rules used by Discord.
YouTube fallback metadata includes the live DOM title and channel.

Structured metadata includes:

- canonical title;
- public artist credits with public ID, localized/original names, and role;
- YouTube channel ID, label, and URL;
- current video URL and optional origin recording URL.

`playback.status` is one of `unavailable`, `playing`, `paused`, or `ended`.
`observedAt` is the time the renderer observed the player state, not the time a
client requested serialization.

## Command completion

An `ack` for a renderer media command is emitted only after the active player
has applied it. Missing players, unavailable previous/next navigation, playback
errors, and renderer timeouts return `command-failed`. Discord settings commands
are acknowledged after persistence and runtime application complete.

`set-native-picture-in-picture` accepts an `enabled` boolean. It is acknowledged
only after Chromium confirms native video PiP entry or exit. Its current state is
available at `presentation.nativePictureInPicture`; `presentation.youtubeMiniplayer`
remains separate so a YouTube miniplayer can enter and leave native PiP without
losing its underlying presentation mode.
