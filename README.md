<div align="center">

<img src="media/brand-mark.svg" alt="" width="88" height="88" />

# One Frame

**The whole page. One click. Yours to keep.**

Open-source full-page screenshot and tab recording extension for Chrome and Firefox.
Capture, annotate, blur, and export as PNG, JPEG, WebP, or PDF. Everything runs on your
device — no account, no uploads, no telemetry.

[![CI](https://github.com/PGHQdev/OpenScreenShot/actions/workflows/ci.yml/badge.svg)](https://github.com/PGHQdev/OpenScreenShot/actions/workflows/ci.yml) [![Chrome Web Store](https://img.shields.io/chrome-web-store/v/hdabbojjccojlapnfjpdppcpfcnhgmdp?label=Chrome&color=4285F4)](https://chromewebstore.google.com/detail/hdabbojjccojlapnfjpdppcpfcnhgmdp) [![Firefox Add-ons](https://img.shields.io/amo/v/openscreenshot?label=Firefox&color=FF7139)](https://addons.mozilla.org/firefox/addon/openscreenshot/) [![License](https://img.shields.io/badge/license-MIT-1B1A17)](./LICENSE)

<br />

<table>
<tr>
<td align="center" width="280">
<a href="https://chromewebstore.google.com/detail/hdabbojjccojlapnfjpdppcpfcnhgmdp">
<img src="site/public/assets/brands/chrome.svg" alt="Chrome" width="24" height="24" />
<img src="site/public/assets/brands/edge.svg" alt="Edge" width="24" height="24" />
<img src="site/public/assets/brands/brave.svg" alt="Brave" width="24" height="24" />
<img src="site/public/assets/brands/arc.png" alt="Arc" width="24" height="24" />
<img src="site/public/assets/brands/chromium.svg" alt="Chromium" width="24" height="24" /><br />
<strong>Add to Chrome</strong>
</a><br />
<sub>Chrome 116+ · Edge · Brave · Arc · Chromium</sub>
</td>
<td align="center" width="280">
<a href="https://addons.mozilla.org/firefox/addon/openscreenshot/">
<img src="site/public/assets/brands/firefox.svg" alt="Firefox" width="24" height="24" /><br />
<strong>Add to Firefox</strong>
</a><br />
<sub>Firefox for desktop 140+</sub>
</td>
</tr>
<tr>
<td align="center" width="280">
<a href="#cli--mcp">
<img src="site/public/assets/brands/claude.svg" alt="Claude" width="24" height="24" />
<img src="site/public/assets/brands/chatgpt.svg" alt="ChatGPT" width="24" height="24" />
<picture>
<source media="(prefers-color-scheme: dark)" srcset="site/public/assets/brands/grok-dark.svg" />
<img src="site/public/assets/brands/grok.svg" alt="Grok" width="24" height="24" />
</picture>
<img src="site/public/assets/brands/muse.svg" alt="Muse" width="24" height="24" /><br />
<strong>MCP</strong>
</a><br />
<sub>Local server · client setup required</sub>
</td>
<td align="center" width="280">
<a href="#cli--mcp">
<img src="site/public/assets/brands/terminal.svg" alt="Terminal" width="24" height="24" /><br />
<strong>CLI</strong>
</a><br />
<sub>Terminal · scripts · CI/CD</sub>
</td>
</tr>
</table>

[Website](https://openscreenshot.app) · [Docs](https://openscreenshot.app/docs/) ·
[Roadmap](./ROADMAP.md) · [Report a bug](https://github.com/PGHQdev/OpenScreenShot/issues)

<br />

<img src="media/hero.jpg" alt="The One Frame popup open over a web page in Chrome, and beside it the full-page PNG of that page, from the header to the footer" width="860" />

<sub>Chrome preview. Screenshot capture and editing are also available in Firefox.</sub>

</div>

## What it does

- **Whole page in one click** — the toolbar icon scrolls and stitches the entire page,
  including sticky headers and nested scrollers. Turn off Express mode in settings to see
  the mode picker on every click.
- **Four capture modes** — full page, visible area, selected region, and a single element
  (card, image, chart, table), from the popup, the right-click menu, or keyboard shortcuts.
  Optional 3, 5, or 10 second delay.
- **Built-in editor** — arrows, shapes, text, numbered steps, spotlight, highlighter, and
  crop, with full undo.
- **Redaction** — soft blur, mosaic, or opaque fill before you share a capture.
- **Tab recording (Chrome)** — auto-zoom at your clicks, optional mic and webcam, area
  selection, trim, and WebM export. Recording controls stay out of the video.
- **Local exports** — PNG, JPEG, WebP, multi-page PDF, or copy straight to the clipboard.
  Up to 12 recent captures can be kept in local history.
- **Automation** — a separate optional CLI and local MCP server for terminals, CI, and AI
  agents ([details](#cli--mcp)).

|                                              | Chrome & Chromium (116+) | Firefox desktop (140+) |
| -------------------------------------------- | ------------------------ | ---------------------- |
| Full-page, visible, region & element capture | ✓                        | ✓                      |
| Annotations, redaction & local history       | ✓                        | ✓                      |
| Image, PDF & clipboard export                | ✓                        | ✓                      |
| Tab recording, auto-zoom, trim               | ✓                        | Not available          |

Edge, Brave, Arc, and other Chromium browsers can install the Chrome build. Screen-wide
color picking and floating capture windows appear only when the browser supports them.

The full tour, every setting, and browser guides live in the
[documentation](https://openscreenshot.app/docs/).

## Quick start

1. **Install** from the [Chrome Web Store](https://chromewebstore.google.com/detail/hdabbojjccojlapnfjpdppcpfcnhgmdp)
   or [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/openscreenshot/) and pin
   the extension to the toolbar.
2. **Click the icon** to capture the whole page. Right-click the page for visible-area and
   region capture, or use a shortcut.
3. **Edit and share** — annotate, redact, copy to the clipboard, or save an image or PDF.

With **Express mode** on (the default), one click captures the whole page and opens the
editor. Turn it off in settings to choose the capture mode each time.

| Shortcut (macOS / Windows & Linux) | Action                              |
| ---------------------------------- | ----------------------------------- |
| `⌘⇧S` / `Ctrl+Shift+S`             | Capture full page                   |
| `Alt+Shift+V`                      | Capture visible area                |
| `⌘⇧E` / `Ctrl+Shift+E`             | Capture selected region             |
| `Alt+Shift+X`                      | Stop the current recording (Chrome) |

Element capture: hover over an element to highlight it, use `↑` / `↓` for a larger or
smaller area and `←` / `→` to move between elements, then click or press `Enter` to
capture (`Esc` cancels). Clipped elements offer a full-page fallback. For a sourced
feature comparison, see [How it compares](https://openscreenshot.app/compare/).

## Privacy & permissions

Everything is local by default. One Frame has no account, no analytics, and no automatic
telemetry; `host_permissions` is empty, so the extension has no standing access to the
sites you visit. Captures, recordings, and edits stay in local browser storage until you
export or delete them.

Data can leave your device only when you choose to send it:

- An **error report** you review and send from the popup after a failed capture.
- **Uninstall feedback** you type and send on the uninstall page.
- A **Cloud capture** if you explicitly opt into the separate hosted API with the CLI or
  MCP server.

The authoritative policy is [PRIVACY.md](./PRIVACY.md) and
<https://openscreenshot.app/privacy/>.

<details>
<summary><b>Every permission, line by line</b></summary>

<br />

| Permission                       | Why                                                                                                                                         | Browser          |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| `activeTab`                      | Access the current tab only when you click the extension, use a shortcut, or pick a capture from the right-click menu                       | Chrome & Firefox |
| `scripting`                      | Inject on-demand functions for scroll-and-stitch, element and region selection, quick-mode clipboard write, and the recording click tracker | Chrome & Firefox |
| `storage` (+ `unlimitedStorage`) | Settings, last region rect, editing drafts, a parked Record click, and local capture history                                                | Chrome & Firefox |
| `downloads`                      | Save exports, quick-mode captures, and recording exports to your Downloads folder                                                           | Chrome & Firefox |
| `contextMenus`                   | Add one capture submenu to the page right-click menu                                                                                        | Chrome & Firefox |
| `clipboardWrite`                 | Copy a screenshot from the editor or quick mode; it never reads the clipboard                                                               | Chrome & Firefox |
| `offscreen`                      | Run the recording engine in a hidden document (`MediaRecorder` and IndexedDB chunk writes need a page context)                              | Chrome only      |
| `tabCapture` (optional)          | Requested once at your first recording; every recording after that starts in one click                                                      | Chrome only      |
| `<all_urls>` (optional host)     | Only if you turn on "Record across sites" — keeps click tracking alive across origins during a recording                                    | Chrome only      |

Firefox also declares `data_collection_permissions` with `required: ['none']` and
`optional: ['browsingActivity', 'websiteContent']` for the error report with a page
address; those are requested only if you check that box and press Send.

</details>

## Development

TypeScript (strict) + Preact, bundled by Vite + [@crxjs/vite-plugin](https://github.com/crxjs/crxjs).
One runtime dependency (Preact); unit tests with Vitest. Requires Node.js 22.19+ and
pnpm 10.33.0 (`packageManager` in `package.json`).

```bash
pnpm install --frozen-lockfile
pnpm run icons
```

|              | Chrome                                                                   | Firefox                                                                                         |
| ------------ | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Develop      | `pnpm run dev`                                                           | `pnpm run dev:firefox`                                                                          |
| Build        | `pnpm run build`                                                         | `pnpm run build:firefox`                                                                        |
| Package      | `pnpm run package`                                                       | `pnpm run package:firefox`                                                                      |
| Load locally | `chrome://extensions` → **Developer mode** → **Load unpacked** → `dist/` | `about:debugging` → **This Firefox** → **Load Temporary Add-on** → `dist-firefox/manifest.json` |

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm format:check
pnpm lint:firefox   # validate dist-firefox/ after building
```

The [Firefox release guide](release/firefox/README.md) covers reviewer source archives,
verification, and automated Mozilla submissions. Tagged releases have separate Chrome
and Firefox workflows; store review determines when each update becomes available.

For the website, use `pnpm site:dev`; a push to `main` deploys it via Cloudflare Workers
Builds. See [CONTRIBUTING.md](./CONTRIBUTING.md) for the contribution workflow.

<details>
<summary><b>Project structure</b></summary>

<br />

```
one-frame/
├── manifest.json            # MV3 manifest (crxjs entry)
├── public/                  # icons + i18n messages
├── src/
│   ├── background/          # service worker (capture + recording coordinator)
│   ├── content/             # on-demand capture funcs (scroll, region, click tracker)
│   ├── control/             # recording control tab (Preact)
│   ├── editor/              # annotation editor + export (Preact, own tab)
│   ├── offscreen/           # recording engine: MediaRecorder + IndexedDB chunks
│   ├── popup/               # popup and settings UI (Preact)
│   ├── progress/            # capture progress page
│   ├── recorder/            # recording editor: timeline, zoom, trim, export (Preact)
│   ├── setup/               # first-run setup page
│   └── shared/              # design tokens, messaging, storage, types, utils
├── mcp/                     # optional local CLI + MCP server
├── site/                    # Astro website + localized content
├── site-dist/               # generated site build, served by site-worker.js
├── tests/unit/              # unit tests (Vitest)
└── scripts/                 # icon + screenshot pipelines
```

</details>

## CLI & MCP

[![npm](https://img.shields.io/npm/v/openscreenshot?label=openscreenshot&color=E8503A)](https://www.npmjs.com/package/openscreenshot) [![npm downloads](https://img.shields.io/npm/dt/openscreenshot?label=downloads&color=1B1A17)](https://www.npmjs.com/package/openscreenshot)

`openscreenshot` (npm) is a separate, optional package that drives the Chrome already on
your machine. It is local by default and needs no account. Requires Node.js 22.12+ and
Chrome, Chromium, or Edge. Every option is documented in the
[package README](./mcp/README.md).

```bash
npx -y openscreenshot@1.0.0 shot https://example.com --out shot.png --full
```

Pin the version (for example `npm i -D openscreenshot@1.0.0`) in CI so renders stay
reproducible.

Cover secrets before the pixels are written: `--redact "<css selector>"`,
`--redact-pattern email,phone,secret`, and `--redact-rect x,y,w,h` put black boxes over
their targets, and the capture fails rather than writes an image if a target moves.

Add this server entry to your MCP client's configuration, then call `capture_screenshot`
with `{ "url": "https://example.com", "fullPage": true }`:

```json
{
  "mcpServers": {
    "openscreenshot": { "command": "npx", "args": ["-y", "openscreenshot@1.0.0"] }
  }
}
```

Claude Code: `claude mcp add openscreenshot -- npx -y openscreenshot@1.0.0`.

The server runs locally over **stdio**; your client must support launching a local MCP
process. For clients that accept only remote MCP URLs, the separate, proprietary
[OpenScreenShot Cloud](https://cloud.openscreenshot.app) provides a hosted
`https://cloud.openscreenshot.app/mcp` endpoint (`Authorization: Bearer <api-key>`).
Cloud is not part of this MIT-licensed repository. The CLI and MCP tool return the PNG
to the client, which may send it to a hosted model: use the `redact` input for data that
must not leave the device.

## Contributing

Bug reports, feature ideas, and pull requests are welcome. See
[CONTRIBUTING.md](./CONTRIBUTING.md), the [roadmap](./ROADMAP.md), and
[SECURITY.md](./SECURITY.md).

## License

[MIT](./LICENSE) © One Frame
