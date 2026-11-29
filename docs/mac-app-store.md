# DeskAssist for Mac on the Mac App Store

Status (28 Nov 2026): **not started — plan only.** The Mac app ships today as a
signed, notarized download (`npm run dist:mac:release`), which needs none of this.

## The one rule that decides everything: the App Sandbox

Every Mac App Store app must be sandboxed (App Review Guideline 2.4.5). Much of
what the desktop host does is exactly what the sandbox forbids, so a store
build is a **reduced edition**, not the same app.

| Feature (where) | Works sandboxed? | Why |
|---|---|---|
| Phone pairing, encrypted link, host server (`src/host.mjs`) | Yes | `network.server` + `network.client` entitlements |
| Panel widgets fed by the computer: CPU, memory, disks, network (`providers/system.mjs`) | Mostly | read-only system info; check each `systeminformation` call under the sandbox |
| Launch an app / open a URL | Yes | through `shell.openPath` / NSWorkspace, not `open -a` in a shell |
| **Send keyboard shortcuts, trackpad, creative tool keys** (`executor.mjs`, `control/pointer.mjs`, `creative/`) | **No** | needs Accessibility to post events to other apps; not available to sandboxed apps |
| **AppleScript / System Events** (media, meeting controls, appearance, mute — `providers/media.mjs`, `control/meeting.mjs`, `control/audio.mjs`, `edges/controls.mjs`) | **Mostly no** | needs `temporary-exception.apple-events`; Apple rejects broad System Events access. Apps that publish scripting access groups (e.g. Music) may be allowed via `scripting-targets` |
| **`shell` action, dev services, Docker/Podman, ffmpeg camera, adb, gh, ioreg** (`executor.mjs`, `control/*`, `games/`) | **No** | running other programs / arbitrary commands (2.4.5(iii)) |
| **Claude Code / Codex sessions, Steam library** (reads `~/.claude`, `~/.codex`, Steam folders; "Link Claude Code" writes `~/.claude/settings.json`) | Only with a folder picker | sandbox can't read the home folder; user must pick the folder once (security-scoped bookmark) |
| Desk edges overlay (`src/edges/`) | Yes for the windows; the controls inside inherit the rows above | |
| Start at login (`setLoginItemSettings`) | Yes | must stay off until the user turns it on (it is) |
| Auto-update | n/a | the store updates the app; never add a self-updater to the store build |

## Recommendation

1. **Keep the full app as the direct download** (Developer ID + notarization — already set up). That's where shortcuts, AppleScript, shell actions and AI-session widgets live.
2. **If you want store presence, ship a "store edition"** built from the same code with a `DECK_EDITION=mas` switch that hides what can't work and explains it ("Shortcuts need the download version of DeskAssist"). The phone app works with either edition.

## Checklist to prepare (store edition)

Apple account side (owner):
- [ ] Certificates in the Apple Developer account: **Apple Distribution** and **Mac Installer Distribution** (the current one is Developer ID, which is for outside the store).
- [ ] An App ID for the Mac app. Either reuse `com.dekisuki05.deskassist` (the iPhone app's ID) to get **universal purchase** and one store listing, or keep `com.deskassist.host` as a separate listing. Decide before the first upload; it can't change later.
- [ ] A **Mac App Store provisioning profile** for that App ID, saved as `desktop/build/embedded.provisionprofile` (do not commit it; the repo is public).
- [ ] In App Store Connect: add the macOS platform to the existing app (universal purchase) or create a new macOS app record.

Code side (Claude can do):
- [ ] electron-builder `mas` target next to `dmg`, with `build/entitlements.mas.plist` (`app-sandbox`, `application-groups` = `<TeamID>.<bundle id>`, `network.server`, `network.client`, `files.user-selected.read-write`) and `build/entitlements.mas.inherit.plist` (`app-sandbox`, `inherit`).
- [ ] `DECK_EDITION=mas` build switch: hide/disable the "No" rows above; replace `open -a`/shell launches with `shell.openPath`; folder picker for Claude Code / Codex / Steam data with security-scoped bookmarks.
- [ ] Run the whole host under the sandbox locally (`npm run dist:mas-dev`) and walk every widget; note what breaks.
- [ ] Privacy: the store build still collects nothing; the App Privacy answers match the iPhone app's.

Listing (owner + Claude):
- [ ] Screenshots: 1280×800 or 1440×900 (up to 2880×1800), showing the editor window, the pair window and the desk edges.
- [ ] Description, keywords, support URL (site/), privacy policy URL (site/privacy.html).
- [ ] App Review notes: how to pair without a phone (the demo / browser panel at 127.0.0.1), and why the app listens on a local port.

Upload:
- [ ] `electron-builder --mac mas` produces a signed `.pkg`; upload it with Apple's **Transporter** app.
- [ ] TestFlight for Mac first, then submit.
