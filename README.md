<p align="center">
  <img src="modules/web/src/assets/favicon.svg" alt="Open Video Sync" width="96" />
</p>

<h1 align="center">Open Video Sync</h1>

<p align="center">
  <strong>A private, self-hosted app for watching videos together</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Go-1.27%2B-00ADD8?logo=go&logoColor=white" alt="Go 1.27+" />
  <img src="https://img.shields.io/badge/Vue-3-4FC08D?logo=vuedotjs&logoColor=white" alt="Vue 3" />
  <img src="https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white" alt="SQLite" />
  <img src="https://img.shields.io/badge/Docker_Compose-2496ED?logo=docker&logoColor=white" alt="Docker Compose" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-GPL--3.0-blue" alt="License: GPL-3.0" /></a>
</p>

<p align="center">
  <a href="#start-ovs">Start OVS</a> ·
  <a href="#watch-together">Watch together</a> ·
  <a href="#configuration-and-data">Configuration</a> ·
  <a href="#project-documentation">Documentation</a>
</p>

---

Open Video Sync (OVS) is a private, self-hosted app for watching videos together. Each participant supplies their own media; OVS synchronizes playback without uploading, storing, or relaying video.

The initial release is in development. OVS supports:

- **Private rooms** with reusable invitation links and codes, without registration.
- **Synchronized play, pause, seeking, and playback speed**, with optional waiting for everyone.
- **Local files, Bilibili and AGE TV** with shared episode selection for online videos and quality controls and danmaku on Bilibili.
- **Host controls** for room settings, invitations, and participants, with separate playback and video selection permissions.
- **English and Simplified Chinese**, light and dark modes, and browser-local preferences.

> [!NOTE]
> Use desktop Chromium or Firefox. Video formats depend on browser and device decoding support. Player shortcuts keep hidden controls hidden; volume keys still show the numeric volume overlay. The header GitHub button shows the repository Star count when GitHub is reachable.

---

## Start OVS

Install Docker with Compose, then run from the repository root:

```bash
export IMAGE=ovs:local
docker compose -f deploy/compose.yaml up -d --build --wait
```

Open <http://127.0.0.1:8080>. Application data stays in the `ovs-data` volume across container replacements.

### LAN access

For LAN access, set the server's address and the exact URL participants will open:

```bash
OVS_BIND_ADDR=192.168.1.10 OVS_PUBLIC_ORIGIN=http://192.168.1.10:8080 \
  docker compose -f deploy/compose.yaml up -d --build --wait
```

Replace the example address with your server's address. Direct HTTP works without certificates. For HTTPS or deployment over SSH, follow the [deployment guide](deploy/README.md).

> [!IMPORTANT]
> Choose a stable public URL before sharing invitations or installing the playback helper.

---

## Watch together

1. Open OVS and optionally set a display name. Your browser remembers your anonymous identity.
2. Choose **Online** for a Bilibili or AGE TV link, or **Local file** for a file on your device. Preview the video, then create a room.
3. Share the invitation link or code. Participants open the link or paste the code on the home page.
4. Each participant prepares the video. For local playback, everyone selects their own copy of the same file.
5. Select **Play**. The host chooses whether everyone can control playback, change videos and episodes, and whether to wait for everyone.

### Watch history

Open **Watch history** in the home video picker, the room's **Change video**
dialog, or Quick actions (`/history`). OVS remembers the latest 100 online videos
actually watched by your anonymous identity, including the exact episode or part.
Search titles or identifiers, select a video for preview, then confirm room
creation or replacement. Room replacement requires video-selection permission.
Browsing history leaves playback unchanged.

You can delete entries, clear history, or pause recording. History excludes local
videos, room details, and playback progress. It survives room closure and server
restart. Forgetting your identity creates a new identity that cannot access the
old history. Each video still uses your own access to the platform when opened again.

### Online playback

Each participant installs the instance-specific **OVS playback helper** in Tampermonkey. If you already installed **OVS Bilibili**, update the same script from your OVS site, review the additional site permissions and reload OVS. One installation handles both platforms. Each participant uses their own platform access. Credentials stay in the browser. Local files work without the helper.

Paste a link in **Online** or Quick actions. OVS recognizes the platform automatically. You can also use the **OVS** menu on Bilibili video and bangumi pages or AGE TV series and episode pages. Select your OVS site to preview the video, then create a room or confirm replacement in a room where you can change videos. Replacements start paused at zero. An existing room tab submits the change through its current connection. If no room tab responds, OVS offers to open the room here and take over your playback connection. An unconfirmed result keeps the original request available for checking.

#### AGE TV

Paste a series link such as `https://www.agedm.io/detail/<series-id>` or an episode link ending in `/play/<series-id>/<source-number>/<episode>`. A series preview suggests the first supported source and its first episode. An episode link keeps your selection. Review the episode and source before confirming. Use **Change video** to change the source for everyone.

OVS currently supports **计算云** (`lzm3u8`) when the site supplies a clear, complete MPEG-TS HLS playlist on a recognized CDN and your browser can decode the video. Other sources are marked unavailable. A different source can have a different cut or duration, so OVS never switches sources automatically. Use **Open on AGE TV** in the player menu to check the original episode.

OVS reads links from `age.tv`, `agefans.com` and `agedm.com` locally and uses the [current AGE site](https://github.com/agefanscom/website) for lookups. A website address change does not change your OVS server address. The AGE site, player and CDN can move independently. If an address becomes unsupported, check for an OVS update and reinstall the bundled helper.

#### Bilibili

Paste a normal video link or BV identifier, or a bangumi link in the form `https://www.bilibili.com/bangumi/play/ss<season-id>`. Bare `ss<season-id>` (season) and `ep<episode-id>` (episode) identifiers also work; replace the placeholders with the video's decimal IDs. Season links select the first main episode; members with video selection permission can switch through Episodes. OVS preserves the selected episode when members join or reload. Each member needs their own access, including any required login, subscription, purchase, and region eligibility. A restricted or trial-only response leaves that member unready. Install the updated helper for bangumi support.

OVS automatically adjusts buffering and tries available CDN alternatives when delivery is too slow or fails. After upgrading OVS, install the updated helper when prompted, then reload the page.

The video menu also offers **Open on Bilibili**, the local danmaku visibility toggle, and **Reload danmaku**. Click the danmaku toggle in the player controls to show or hide comments. Click the separate danmaku settings button, shown as a chat bubble with a gear, to open display preferences. Neither button opens settings on hover or long press.

#### Switching episodes on either platform

For videos with multiple episodes, select **Episodes** in the player controls to open the episode menu. The menu marks the current episode and uses the same style as the quality and playback-speed menus. The player button is visible to members with video selection permission. Everyone can browse the sidebar episode list; members without permission cannot select an episode. Selecting another episode starts it automatically from the beginning and respects **Wait for everyone**. If the browser blocks autoplay, select **Enable playback**.

Use **Quick actions** (Cmd/Ctrl + K) and type `@` to list the current video's episodes. Type `@12` to find item 12 or `@words` to search titles. Numbers match the original episode list, including after filtering. Choose **Switch episode** to enter this mode from the action list. Use Up/Down to select and Enter or a click to switch. Members with video selection permission can switch; everyone can browse. The panel closes after server confirmation and keeps the search and an error if switching fails.

### Rooms and preferences

**Room settings** has three checkboxes: **Allow everyone to control playback**, **Allow everyone to change videos and episodes**, and **Wait for everyone**. The first two are unchecked by default, keeping those actions with the host. Waiting is checked by default. Enable video selection independently of playback control.

Invitations remain reusable until the host replaces them or closes the room. A room closes when everyone leaves, with a short grace for disconnected pages. After a server restart, rooms resume paused at the beginning.

Volume, mute, quality, danmaku, language, and appearance affect only your browser. Use **Settings** in the header to change application preferences.
Danmaku visibility, density, text size, scrolling speed, and display area are remembered across reloads and rooms in the same browser.

Use **Playback speed** in the player to select 0.5×–2× for everyone. The room's controller permission applies. Changing speed preserves the position and playback state. Selecting another video or restarting OVS resets speed to 1×.

### Keyboard shortcuts

| Shortcut                                        | Action                    |
| ----------------------------------------------- | ------------------------- |
| <kbd>Space</kbd> / <kbd>K</kbd>                 | Play or pause             |
| <kbd>Left</kbd> / <kbd>Right</kbd>              | Seek five seconds         |
| <kbd>Up</kbd> / <kbd>Down</kbd>                 | Adjust volume             |
| <kbd>M</kbd>                                    | Mute                      |
| <kbd>D</kbd>                                    | Toggle danmaku            |
| <kbd>S</kbd>                                    | Browser-window fullscreen |
| <kbd>F</kbd>                                    | Fullscreen                |
| <kbd>Cmd</kbd> / <kbd>Ctrl</kbd> + <kbd>K</kbd> | Open Quick actions        |

Shortcuts respect text inputs, menus, and dialogs. If the browser blocks autoplay, select **Enable playback** in the player.

Use **Browser-window fullscreen** in the player controls or press <kbd>S</kbd> to fill the browser content area while keeping the browser toolbar. Press <kbd>S</kbd> again or <kbd>Esc</kbd> to return. <kbd>Esc</kbd> closes an open overlay first. <kbd>F</kbd> uses native fullscreen; leaving native fullscreen restores the previous browser-window mode.

---

## Configuration and data

| Variable              | Default    | Purpose                          |
| --------------------- | ---------- | -------------------------------- |
| `OVS_PUBLIC_ORIGIN`   | _Required_ | Exact public URL of the instance |
| `OVS_LISTEN_ADDR`     | `:8080`    | Application listener             |
| `OVS_DATA_DIR`        | `/data`    | Persistent application data      |
| `OVS_LOG_LEVEL`       | `info`     | `debug`, `info`, `warn`, `error` |
| `OVS_TRUSTED_PROXIES` | Empty      | Trusted reverse-proxy CIDRs      |

Older OVS builds cannot read saved AGE TV selections or history. Keep a pre-upgrade backup if you may need to downgrade.

The Compose example supplies `OVS_PUBLIC_ORIGIN=http://127.0.0.1:8080` by default. See the [deployment guide](deploy/README.md) for proxy settings, HTTPS, logs, and updates.

> [!WARNING]
> Keep `/data` private and preserve it across replacements. To copy it, stop OVS and copy the whole directory, including SQLite sidecars, ownership, and file modes. Run one OVS process per data directory. Playback position is not saved.

---

## Project documentation

- [Deployment](deploy/README.md)
- [Development and validation](CONTRIBUTING.md)
- [Repository automation](scripts/README.md)
- [Product requirements](specs/PRD.md), [technical design](specs/DESIGN.md), and [application protocol](specs/WIRE.md)
- [Changelog](CHANGELOG.md)

---

## License

[GNU General Public License v3.0](LICENSE)
