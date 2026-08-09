<div align="center">

# 🎵 Kanade Desktop

[![GitHub release](https://img.shields.io/github/v/release/khdkkhdd/kanade-desktop?include_prereleases&style=for-the-badge)](https://github.com/khdkkhdd/kanade-desktop/releases/)
[![GitHub license](https://img.shields.io/github/license/khdkkhdd/kanade-desktop?style=for-the-badge)](./LICENSE)
[![Build status](https://img.shields.io/github/actions/workflow/status/khdkkhdd/kanade-desktop/release.yml?style=for-the-badge)](https://github.com/khdkkhdd/kanade-desktop/actions)

A macOS YouTube client for exploring song relations, listening together, and
controlling one canonical player from Discord, system media controls, native
Picture in Picture, or a local automation API.

</div>

![Screenshot](docs/screenshot.png)

> [!IMPORTANT]
> ### ⚠️ Disclaimer
>
> **No affiliation.** Kanade Desktop is an independent, unofficial project. It is
> not affiliated with, authorized by, endorsed by, or connected to Google LLC,
> YouTube, or any of their subsidiaries.
>
> **Trademarks.** "YouTube" and related marks belong to their respective owners.
> Any reference here is for identification only.
>
> **Liability.** The app is provided "as is". You use it at your own risk.

> [!NOTE]
> ### About this repository
>
> This is the open-source **client** for a personal project I run. The
> **relation overlay** — the feature that makes the app interesting — talks
> to a **private catalog server** that I curate and maintain myself.
>
> The other built-ins (**listening sessions**, **Discord Rich Presence**, the
> plain YouTube viewer) work without the catalog server. If you'd like
> catalog access, see [Request access](#request-access) below.

## Contents

- [Relation overlay](#relation-overlay)
- [Listening sessions](#listening-sessions)
- [Playback and integrations](#playback-and-integrations)
- [Download](#download)
- [Request access](#request-access)
- [Languages](#languages)
- [Development](#development)
- [Documentation](#documentation)
- [Credits](#credits)
- [License](#license)

## Relation overlay

The catalog focuses on **J-pop, Vocaloid, utaite, and V-tuber** music. When the
current video maps to a song in the catalog, a panel appears under the video
with:

- The **original recording** (first release / canonical upload)
- **Alternative uploads** of the same recording — on YouTube and cross-platform
  (niconico, etc.)
- **Covers** and live performances of the same song
- **Artists** involved, each linking to their own catalog page

The overlay only renders when the catalog has data for the current video.
Outside the catalog, it stays hidden and the app behaves like a regular browser
window.

## Listening sessions

Watch together with friends. One person hosts, the rest join with a 6-character
code. Playback, loop state, timeline changes, and shared-queue navigation are
mirrored to every guest in real time, with a side-panel chat.

- **Host or join** from the Session menu — share the code, others paste it in
- **Browse while listening** — the ordinary browse window and the synchronized
  session window stay separate. YouTube links opened inside the session are
  routed to that participant's browse window instead of replacing the shared
  player.
- **Shared queue** — add the current `/watch` video, drop YouTube cards into
  the queue with the floating <kbd>+ Queue</kbd> button, or browse and add
  while the host plays. `previous` and `next` follow the shared queue rather
  than YouTube recommendations.
- **Permission modes** — `host-only` reserves queue and playback changes for
  the host; `playlist` lets guests add items and remove their own while the host
  controls playback; `all` also lets guests request play, pause, seek, loop,
  and track changes. The host validates and executes every shared command.
- **Local presentation** — each participant can independently use YouTube's
  miniplayer or native macOS Picture in Picture without changing session
  authority or another participant's presentation.
- **Auto-handoff** — if the host disconnects, another member is promoted so
  the session keeps going.
- **Chat** lives next to the queue in the session panel.

Sessions run over Supabase Realtime. They do not require the private relation
catalog. Official builds include the session configuration; local development
builds must provide their own Supabase URL and anonymous key.

## Playback and integrations

Kanade treats the browse window and an optional session window as possible
sources for one canonical playback state. When a session is open, integrations
follow the synchronized session player; closing it atomically restores the
latest ready browse player.

- **macOS media controls** — play/pause, previous/next, and supported seeking
  work from Control Center, media keys, headsets, and generic Stream Deck
  Multimedia actions. The local API also provides deterministic relative seek.
- **Native Picture in Picture** — use the Video menu, <kbd>⌥⌘P</kbd>, the
  in-player button, or the local API. Native PiP and YouTube's own miniplayer
  are tracked separately.
- **Discord Rich Presence** — shows the canonical title, public artist credits,
  artwork, play/pause state, timeline, and a link to the current video. It can
  be enabled from Settings or the local API.
- **Local Media Control API** — a private `0600` Unix socket exposes playback,
  PiP, loop, and Discord state for Stream Deck plugins and other local clients.
  Kanade does not depend on Stream Deck and never exposes this API over the
  network.

## Download

> [!NOTE]
> **macOS only for now.** Windows and Linux builds may come later.

Grab the latest DMG from the
[Releases page](https://github.com/khdkkhdd/kanade-desktop/releases):

- `YouTube-<version>-arm64.dmg` — Apple Silicon (M1 and later)
- `YouTube-<version>.dmg` — Intel Macs

Builds are code-signed with a Developer ID and notarized by Apple. Drag to
Applications and open — no Gatekeeper workaround needed.

> [!NOTE]
> The DMG and installed app are named **YouTube** (showing up as `YouTube.app`
> in your Applications folder and Dock), not "Kanade Desktop". This is
> intentional — "Kanade Desktop" is the name of the project; the installed app
> is branded as a native YouTube experience.

## Request access

Two kinds of access, both granted manually.

### Catalog endpoint (for the relation overlay)

If you'd like to use the relation overlay, email [me@dong.kim](mailto:me@dong.kim)
with a short note about what you're interested in. I'll reply with the endpoint
URL and a key.

### Curator role (admin)

The admin UI lets trusted contributors edit the catalog — register videos, link
channels to artists, attach metadata. This is significantly more restricted.
Reach out at [me@dong.kim](mailto:me@dong.kim) if you'd like to help curate.

## Languages

- 한국어 (Korean) — default
- English
- 日本語 (Japanese)

The admin UI is Korean-only.

## Development

Requirements: Node.js 20 or later (22 recommended), pnpm 10 (enable via
`corepack enable`).

```bash
git clone https://github.com/khdkkhdd/kanade-desktop
cd kanade-desktop
pnpm install
pnpm dev            # run with HMR
pnpm typecheck
pnpm test
```

Listening sessions need build-time Supabase credentials. Put them in the
ignored `.env.local` file before `pnpm dev` or `pnpm build`:

```dotenv
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anonymous-key
```

The relation overlay additionally needs a compatible catalog endpoint. Set it
in Settings after launch; admin editing requires a separately issued key.

## Documentation

- [Playback architecture](./docs/playback-architecture.md) — canonical state,
  multi-window ownership, session authority, and test map
- [Media Control API](./docs/media-control-api.md) — Unix socket protocol,
  state schema, commands, and client behavior
- [System Media Session](./docs/system-media-session.md) — macOS Control Center,
  media-key semantics, and limitations

## Credits

The plugin loader, main ↔ renderer IPC bridge, and Discord RPC integration are
adapted from [**pear-desktop**](https://github.com/pear-devs/pear-desktop)
(MIT © th-ch). Full attribution in [`NOTICE`](./NOTICE).

## License

[MIT](./LICENSE) © 2026 Dong Kim
