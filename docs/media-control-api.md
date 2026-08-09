# Media Control API

Kanade exposes a client-independent local media API for Stream Deck plugins and
other same-user automation. The API is not Stream Deck-specific and is never
opened on a TCP port.

## Transport and discovery

The server uses newline-delimited JSON over a Unix domain socket:

```text
<Electron app.getPath('userData')>/media-control.sock
```

For the packaged macOS application this is normally under
`~/Library/Application Support/YouTube/`. Development builds, isolated test
profiles, and launches with `--user-data-dir` use a different directory, so
clients should allow the socket path to be configured rather than hard-coding
it.

The socket is created with mode `0600`. It is available only to processes
running as the same macOS user, but those processes can control playback; do
not relay it to an untrusted network service.

Every message is one UTF-8 JSON object followed by `\n`. The server sends its
current `state` immediately after accepting a connection and broadcasts later
state revisions to every connected client.

## Protocol lifecycle

- `protocolVersion` is `1`.
- `revision` increases whenever Kanade publishes playback, presentation, or
  integration changes. It is scoped to the running app process.
- `observedAt` is the time the owner renderer observed the player, not the time
  a client requested serialization.
- Each command needs a non-empty `requestId` of at most 128 characters.
- Command replies are correlated by `requestId`. A state broadcast may arrive
  before or after the command's `ack`, so clients must process state and replies
  independently instead of assuming a fixed line order.
- Invalid input returns `invalid-message`; a valid command that cannot be
  applied returns `command-failed`.

Example command:

```json
{"protocolVersion":1,"type":"command","requestId":"deck-42","command":"seek-relative","offsetSeconds":10}
```

Successful reply:

```json
{"protocolVersion":1,"type":"ack","requestId":"deck-42"}
```

## Commands

| Command | Additional fields | Behavior |
| --- | --- | --- |
| `get-state` | — | Replies with `ack` and the current `state`. |
| `toggle-playback` | — | Toggles the canonical player. |
| `previous` | — | Uses YouTube navigation when solo, or session history when in a listening session. |
| `next` | — | Uses YouTube navigation when solo, or the next shared-queue item in a session. |
| `seek-relative` | `offsetSeconds` | Seeks by a finite non-zero value from -3600 to 3600 seconds. The player clamps at media boundaries. |
| `set-loop` | `enabled` | Enables or disables loop on the canonical player. |
| `set-native-picture-in-picture` | `enabled` | Enters or exits native video PiP and acknowledges only after Chromium confirms it. |
| `set-discord-enabled` | `enabled` | Persists and applies the Discord Rich Presence setting. |

Playback commands use the same session command gate as in-app, macOS, and
Stream Deck controls:

- solo and host commands execute on the local canonical owner;
- a guest in `host-only` or `playlist` receives `command-failed`;
- a guest in `all` sends a correlated request to the host, which validates and
  executes it once.

## State schema

The top-level state contains `playback`, `presentation`, and `integrations`.

### Playback

`playback.status` is `unavailable`, `playing`, `paused`, or `ended`.
`available` indicates whether Kanade currently has a canonical video. Timeline
fields are seconds; `durationSeconds` is `null` for live or unknown-duration
media. `canPrevious` and `canNext` are capability hints from the observed
player, while session queue navigation is resolved by the host.

`playback.metadata.source` is `server` when exactly one public Kanade recording
can be resolved; otherwise it is `youtube`. Server results apply the configured
title language, public artist credits, channel information, and canonical title
rules also used by Discord and macOS Now Playing.

Structured metadata includes:

- canonical title;
- public artist credits with public ID, localized/original names, and role;
- YouTube channel ID, label, and URL;
- current video URL and optional origin-recording URL.

The scalar `title`, `artist`, and `artworkUrl` fields remain the easiest display
surface and contain the same resolved presentation values.

### Presentation

`presentation.youtubeMiniplayer` reports YouTube's in-site miniplayer.
`presentation.nativePictureInPicture` reports native PiP independently:

- `active`: the video is currently in native PiP;
- `available`: the current owner can enter PiP;
- `reason`: `unsupported`, `no-active-video`, `video-not-ready`,
  `disabled-by-video`, `request-failed`, or `null`.

Entering native PiP from a YouTube miniplayer does not erase the underlying
`youtubeMiniplayer` state. A track or owner change closes PiP safely, and the
new owner publishes its own capability.

### Integrations

`integrations.discordEnabled` is the persisted runtime state used by Discord
Rich Presence. Changing it through the API is equivalent to changing the
setting in Kanade.

## Compatibility

`playback.status`, `playback.metadata`, and `presentation` were added without
changing protocol v1. Older clients can continue reading the original scalar
playback fields. Updated clients should normalize missing additive fields when
connecting to an older Kanade build.

The API never reads a browse renderer while a session renderer owns playback.
When the session closes, ownership and the next state revision fall back to the
latest ready browse renderer atomically.
