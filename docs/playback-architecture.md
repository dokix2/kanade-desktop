# Playback architecture

Kanade has one canonical playback state per application process even though a
browse window and a listening-session window can coexist. No integration
independently searches all windows for a video.

```mermaid
flowchart LR
  B[Browse renderer] -->|observation + publication ID| C[Playback coordinator]
  S[Session renderer] -->|observation + publication ID| C
  C --> A[Local media API]
  C --> D[Discord Rich Presence]
  C --> R[Resolved metadata]
  C --> O[Owner renderer]
  O --> M[macOS Media Session]
  O --> P[Native PiP]
  A -->|command| G[Session command gate]
  M -->|command| G
  O -->|in-app command| G
  G --> C
  C -->|owner command only| B
  C -->|owner command only| S
```

## Core invariants

1. Exactly one registered renderer is the playback owner.
2. A requested owner becomes active only after its first observation. State and
   command routing therefore change together instead of exposing a half-loaded
   session window.
3. Non-owner observations never overwrite canonical playback.
4. Every document has a `publicationId` and a monotonic sequence. Late,
   duplicated, and retired-document packets are rejected.
5. Every external playback command targets the owner through the coordinator.
6. Closing the session window restores the ready browse renderer and its latest
   observation.
7. Discord, the local API, macOS metadata, and queue metadata share the same
   language-aware metadata service and fallback rules.

## Observation and document generations

The shared renderer observer selects the active YouTube video, including a
native PiP element or YouTube miniplayer, and publishes identity, metadata
fallbacks, play/pause/end state, timeline, loop, rate, live status, and
navigation capabilities. Timeline-only updates are limited to one publication
per second; user-visible state changes publish immediately.

YouTube can enter or leave its miniplayer by changing only the
`#movie_player.ytp-player-minimized` class. Kanade watches that player element
directly rather than observing every class mutation across the page.

A `BrowserWindow.loadURL()` keeps the Electron `webContents` ID but replaces
the renderer document and preload listeners. The first packet carrying a new
`publicationId` therefore:

1. retires the previous publication;
2. starts a fresh sequence generation;
3. reaffirms ownership to the new preload;
4. publishes the new observation.

Packets from an older document cannot return later and steal the state. The
ownership replay also restores the native PiP UI and macOS Media Session after
session catch-up or shared-queue navigation.

## Window lifecycle

- The browse window is registered and requested as owner at application start.
- Creating or joining a room registers the session window with its room code
  and requests ownership.
- The old renderer remains canonical until the requested session renderer is
  ready.
- YouTube links clicked inside the session window are routed to the participant's
  browse window; they do not navigate the synchronized player.
- Window closure unregisters the source, resolves its pending commands as
  unavailable, and falls back to the ready browse source.
- Locale and catalog changes invalidate metadata and republish the current
  canonical observation without creating another playback observer.

## Command paths

Direct host/solo YouTube controls mutate the owner video, after which the
observer republishes the result. API, macOS Media Session, and intercepted guest
controls travel through Main:

```text
consumer -> PlaybackCoordinatorService.execute -> session command gate
         -> owner renderer -> video -> canonical observation -> all consumers
```

Renderer commands are correlated and time out after two seconds. Guest-to-host
Realtime requests use their own five-second timeout. A command succeeds only
after the owner renderer reports that it applied the operation.

`executeAuthoritative` bypasses the session gate and is reserved for trusted
host synchronization after policy validation.

## Session authority

| Role / permission | Queue changes | Playback commands |
| --- | --- | --- |
| Solo | Local | Applied locally |
| Host | Full | Applied to the host session owner |
| Guest / `host-only` | None | Rejected |
| Guest / `playlist` | Add; remove own items | Rejected |
| Guest / `all` | Add; remove any item | Requested from the host |

Reorder, clear, set-current, and authoritative queue snapshots remain host-only
in every mode. Host-sync commands may update a guest player locally after
validation. Unauthorized guest divergence is reconciled back to the latest host
state.

Guest request IDs are cached by the host, so a Realtime retry cannot execute a
non-idempotent action such as `toggle-playback` twice. Queue item IDs are also
deduplicated.

## Shared queue navigation

- `next` selects the next non-current shared queue item.
- `previous` seeks to zero after five seconds; near the beginning it restores
  the latest history item.
- Queue snapshots include history so guests and newly joined members converge.
- Queue metadata is resolved through the shared server/language-aware metadata
  provider, with renderer metadata used only as fallback input.
- A track change loads the new URL in both session renderers. Any native PiP on
  the replaced video closes, then the new owner document republishes its PiP
  capability.

## Presentation and integrations

YouTube miniplayer and native macOS PiP are local presentation states. A guest
can use either without changing host authority, another participant's UI, or
the canonical metadata. Native PiP operations are serialized and idempotent;
ownership loss closes an active PiP before its view is removed.

Discord subscribes to the coordinator rather than a renderer. It therefore
continues to show the session video while the browse window plays or navigates
elsewhere, follows pause/end/track changes, and switches to browse playback when
the session closes. The local API uses the same canonical subscription.

## Test map

- Owner handoff and generation rules:
  `src/lib/playback/playback-coordinator.test.ts`
- Main IPC, document reload, and command routing:
  `src/main/playback-coordinator-service.test.ts`
- Renderer observation and command bridge:
  `src/lib/playback/playback-renderer-bridge.test.ts`
- Active video, PiP, and YouTube miniplayer observation:
  `src/lib/playback/active-video.test.ts`,
  `src/lib/playback/playback-state-observer.test.ts`
- Session policy, correlation, and retry behavior:
  `src/plugins/session-room/main/playback-command-broker.test.ts`
- Guest interaction interception:
  `src/plugins/session-room/renderer-session/guest-interaction-guard.test.ts`
- Queue navigation, history, and metadata:
  `playback-navigator.test.ts`, `session-state.test.ts`,
  `queue-manager.test.ts`, and `queue-metadata.test.ts`
- Cross-surface state behavior:
  `src/lib/playback/playback-synchronization.integration.test.ts`
- Media API transport and normal client disconnects:
  `src/plugins/media-control-api/server.test.ts`

Run all release gates before tagging:

```bash
pnpm typecheck
pnpm test
pnpm build
```
