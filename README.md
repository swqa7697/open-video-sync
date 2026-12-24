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

Open Video Sync (OVS) is a private, self-hosted app for watching videos together. Each browser loads the video directly. OVS synchronizes playback without uploading, storing, or relaying video.

The initial release is in development. OVS supports:

- **Private rooms** with reusable invitation links and codes, without registration.
- **Synchronized play, pause, seeking, and playback speed**, with optional waiting for everyone.
- **Local files and online video sources** with shared episode selection for online videos when available. Quality controls and danmaku depend on the source.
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
2. Choose **Online** to paste a video link or identifier, or **Local file** for a file on your device. Preview the video, then create a room.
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
videos, direct links, room details, and playback progress. It survives room closure and server
restart. Forgetting your identity creates a new identity that cannot access the
old history. Each video still uses your own access to the platform when opened again.

### Online playback

#### Direct video links

Paste an HTTP or HTTPS video URL into **Online** on the home page or in **Change video**. You can also paste it into **Quick actions** to fill the same field. Select **Preview video** to check playback and duration. Choose **Create room** or **Use this video** to share it.

Any host can serve the video, including a file server, an S3 bucket or a CDN. The link can be public, private or pre-signed. It needs no file extension or OVS helper. Use the URL that delivers the video itself. A storage provider’s sharing page may only display a web page.

> **Sharing a link grants every room member the full URL, including any signature.** OVS stores it with the selected room video in SQLite. Only share links you trust with everyone who can join. Use HTTPS for private links. Replacing the video does not revoke a link someone already received.

Each browser must be able to reach, decode and seek the video with a finite duration. Browser security rules still apply. The media host sees each viewer’s requests. If a link expires, use **Change video** to share a fresh one.

#### Online videos that use the playback helper

Each participant installs the **OVS playback helper** in Tampermonkey from the OVS site they use. If you already have the helper, update the existing script. Review the site permissions and reload OVS. One installation covers all online video sources that require the helper. Each participant uses their own account where required. Credentials stay in the browser. Local files work without the helper.

Paste a full video link or identifier in **Online** or **Quick actions**. OVS recognizes the source automatically. Preview the video and confirm the part or episode. A season link starts at the first main episode. If a series offers multiple playback sources, review the suggested source before confirming. An episode link keeps your source and episode selection.

For AGE TV, a series link selects 计算云 when available. You can also try 非凡, 暴风, 无尽, and 红牛 if the series lists them. OVS supports unencrypted MPEG-TS HLS. If a preview reports encryption or an unavailable address, try another source and check the episode before confirming. VIP 西瓜 uses a separate player and remains unavailable.

Choose **Change video** to switch the playback source for everyone. OVS never switches sources automatically because different sources can have different cuts or durations. Each participant needs access to the full video. If access fails, check sign-in, membership, purchase, and region requirements on the video site.

You can also open the **OVS** menu on a supported video, series, or episode page. Select your OVS site to preview the video, then create a room or confirm replacement in a room where you can change videos. Use **Open original page** in the player menu to return to the video site.

When available, use **Quality** to select a playable quality for your browser. Use the danmaku toggle to show or hide comments and the chat bubble with a gear to change display preferences. The player menu also offers **Reload danmaku** for videos with comments.

Replacements start paused at zero. An existing room tab submits the change through its current connection. If no room tab responds, OVS offers to open the room here and take over your playback connection. An unconfirmed result keeps the original request available for checking.

#### Switching episodes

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

Older OVS builds cannot read saved selections or history entries that include a playback source key. Keep a pre-upgrade backup if you may need to downgrade.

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
