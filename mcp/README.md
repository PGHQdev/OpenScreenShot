<div align="center">

<img src="https://openscreenshot.app/icon-192.png" alt="" width="72" height="72" />

# openscreenshot

**Website screenshots from your terminal, your CI, or your AI agent.**

A local CLI and MCP server. It drives the Chrome already on your machine.<br />
Local by default, with no account and no API key. [OpenScreenShot API](#openscreenshot-api-optional) is optional.

[![npm](https://img.shields.io/npm/v/openscreenshot?color=E8503A)](https://www.npmjs.com/package/openscreenshot) [![npm downloads](https://img.shields.io/npm/dt/openscreenshot?label=downloads&color=1B1A17)](https://www.npmjs.com/package/openscreenshot) [![License](https://img.shields.io/badge/license-MIT-1B1A17)](https://github.com/PGHQdev/OpenScreenShot/blob/main/LICENSE) [![Node](https://img.shields.io/node/v/openscreenshot?color=1B1A17)](https://nodejs.org)

[![openscreenshot MCP server – quality and maintenance score on Glama](https://glama.ai/mcp/servers/PGHQdev/OpenScreenShot/badges/card.svg)](https://glama.ai/mcp/servers/PGHQdev/OpenScreenShot)

[Website](https://openscreenshot.app) · [CLI guide](https://openscreenshot.app/blog/screenshot-cli/) · [MCP guide](https://openscreenshot.app/blog/screenshot-mcp-server/) · [Report a bug](https://github.com/PGHQdev/OpenScreenShot/issues)

</div>

---

## Breaking changes in 3.0.0

- Node.js 24.24 or newer is required. 2.x ran on 22.12.
- MCP captures refuse private, loopback, and link-local addresses, including a public name that resolves to one, unless `OPENSCREENSHOT_ALLOW_PRIVATE=1`. The CLI still captures those dev servers. Both modes refuse `file:` and `data:` URLs, and cloud metadata addresses (`169.254.0.0/16` and `fd00:ec2::254`).
- MCP no longer turns the Chrome sandbox off when `CI` is set. Set `OPENSCREENSHOT_NO_SANDBOX=1` in the server environment to turn it off. The CLI still turns it off when `CI` is set.
- The fixed Chrome 131 user agent is gone. Chrome sends its own.
- A full-page capture taller than 16384px fails. 3.0.1 raises this limit. See [Full-page captures](#full-page-captures).
- A custom API base URL must be `https`, except `http` on localhost.
- A name is resolved once, and Chrome connects to that address through a local proxy. In MCP mode the name is refused if any address in that answer is disallowed. If the first address cannot be reached, the next address from that answer is tried.
- When `HTTP_PROXY`, `HTTPS_PROXY`, or `ALL_PROXY` is set, that connection is sent through the proxy after the address check. A scheme-less `host:port` is treated as `http`. Any other value, such as `socks5://`, fails the capture instead of connecting directly. `NO_PROXY` still connects directly. A configured proxy used to be ignored.
- Names are resolved on this machine before the connection, including for API captures. A network where only the corporate proxy can resolve names cannot capture those names.
- The extension leaves the page address and title out of an error report unless you check **Include page address and title**. The query and fragment are never included.
- Private-window captures, and captures taken with history off, stay out of the history shelf.

## Quick start

```sh
npx openscreenshot shot https://example.com --out example.png --full
```

That opens a headless Chrome, loads the page, saves a full-page PNG, and closes the browser.

**You need:** Node.js 24.24 or newer, and Google Chrome, Chromium, or Microsoft Edge.
The package ships no browser of its own, so the install stays small.

| Package manager | Run once                             | Install globally             |
| --------------- | ------------------------------------ | ---------------------------- |
| npm             | `npx openscreenshot shot <url>`      | `npm i -g openscreenshot`    |
| pnpm            | `pnpm dlx openscreenshot shot <url>` | `pnpm add -g openscreenshot` |
| Bun             | `bunx openscreenshot shot <url>`     | `bun add -g openscreenshot`  |

Install globally to use the `openscreenshot` command everywhere. For CI, add it to the
project instead (`npm i -D openscreenshot`), so each run uses the version in your lockfile.

## CLI

```
openscreenshot shot <url> [--out <file>|-] [--full] [--width <n>] [--height <n>]
                    [--redact <selector>]... [--redact-pattern <name>]... [--redact-rect <x,y,w,h>]...
                    [--api [<base-url>]] [--key <api-key>] [--format <format>]
openscreenshot auth login [--api <base-url>]
openscreenshot auth logout
openscreenshot serve
```

| Option                    | Default          | What it does                                                                        |
| ------------------------- | ---------------- | ----------------------------------------------------------------------------------- |
| `<url>`                   | required         | The page to capture. Use a full URL with `https://`.                                |
| `--out <file>`            | `screenshot.png` | Where to write the PNG. Use `-` to write bytes to stdout.                           |
| `--full`                  | off              | Capture the whole scrollable page, not only the viewport.                           |
| `--width <n>`             | `1280`           | Viewport width in pixels, from 200 to 3840.                                         |
| `--height <n>`            | `800`            | Viewport height in pixels, from 200 to 2160.                                        |
| `--redact <selector>`     | none             | Cover the elements that match a CSS selector. Repeat for more.                      |
| `--redact-pattern <name>` | none             | Cover text that matches `email`, `phone`, or `secret`. Repeat, or use a comma list. |
| `--redact-rect <x,y,w,h>` | none             | Cover a rectangle, in pixels of the output image. Repeat for more.                  |
| `--api [<base-url>]`      | off              | Render on OpenScreenShot API. See [API](#openscreenshot-api-optional).              |
| `--key <api-key>`         | none             | API key (`osc_live_…`) for this run.                                                |
| `--format <format>`       | `png`            | With `--api`: `png`, `jpeg`, `webp`, `pdf`, `html`, or `markdown`.                  |

### Examples

```sh
# Full page
openscreenshot shot https://example.com --out page.png --full

# Fixed desktop viewport
openscreenshot shot https://example.com --out desktop.png --width 1440 --height 900

# Narrow viewport to check a responsive layout
openscreenshot shot https://example.com --out narrow.png --width 390 --height 844

# Pipe the PNG to another tool
openscreenshot shot https://example.com --out - > shot.png

# Cover the account menu, every email address, and a 200x40 area at the top left
openscreenshot shot https://example.com --out safe.png --redact "#account-menu" --redact-pattern email --redact-rect 0,0,200,40
```

See [Redaction](#redaction) for how it works and what it can miss.

Local output is always PNG. A `.jpg` or `.pdf` file name does not convert it. For other
formats, use `--api` with `--format`.

A narrow viewport changes the layout width only. Chrome sends its own user agent, and the
capture does not emulate a phone's touch input or pixel ratio.

### Exit codes

| Code | Meaning                                                        |
| ---- | -------------------------------------------------------------- |
| `0`  | The file was written.                                          |
| `1`  | The capture failed, for example Chrome not found or a timeout. |
| `2`  | Bad usage or an option out of range.                           |

Exit code `0` means the CLI saved the file. It does not prove that the page loaded
correctly, so look at the image for error pages or loading spinners.

## MCP server

`openscreenshot` with no arguments on a piped stdin starts a
[Model Context Protocol](https://modelcontextprotocol.io) server over stdio, which is how an MCP
client runs it. `openscreenshot serve` does the same and stays for existing configs. Your AI
client starts it as a local process; there is no URL to enter.

### Add it to your client

Clients that use an `mcpServers` object (Claude Desktop, Cursor, Windsurf, and others):

```json
{
  "mcpServers": {
    "openscreenshot": {
      "command": "npx",
      "args": ["-y", "openscreenshot"]
    }
  }
}
```

`npx -y openscreenshot` installs the current release. To stay on the release you have reviewed, pin it:

```json
"args": ["-y", "openscreenshot@3.1.1"]
```

Claude Code:

```sh
claude mcp add openscreenshot -- npx -y openscreenshot@3.1.1
```

Restart or reload the client after you save the config. The client must find `npx` (or
`pnpm`, `bunx`) on its `PATH`.

### Tool: `capture_screenshot`

| Input      | Type    | Default | Notes                                                                  |
| ---------- | ------- | ------- | ---------------------------------------------------------------------- |
| `url`      | string  | —       | Required. An `http` or `https` URL.                                    |
| `fullPage` | boolean | `false` | Capture the whole page.                                                |
| `width`    | integer | `1280`  | 200 to 3840.                                                           |
| `height`   | integer | `800`   | 200 to 2160.                                                           |
| `redact`   | object  | —       | Optional. See below.                                                   |
| `api`      | boolean | `false` | Render on OpenScreenShot API. See [API](#openscreenshot-api-optional). |

```json
{ "url": "https://example.com", "fullPage": true, "width": 1440, "height": 900 }
```

`redact` has three optional lists:

| Field       | Type                                     | What it covers                                |
| ----------- | ---------------------------------------- | --------------------------------------------- |
| `selectors` | string[]                                 | Elements that match each CSS selector.        |
| `patterns`  | (`"email"` \| `"phone"` \| `"secret"`)[] | Matching text in the page and in form values. |
| `rects`     | `{ x, y, width, height }`[]              | Rectangles, in pixels of the output image.    |

```json
{
  "url": "https://example.com",
  "redact": {
    "selectors": ["#account-menu"],
    "patterns": ["email", "secret"],
    "rects": [{ "x": 0, "y": 0, "width": 200, "height": 40 }]
  }
}
```

The tool returns the PNG as MCP image content (`image/png`). It does not write a file. To
save a named file, use the CLI.

## Redaction

Redaction puts black boxes over the targets in the page, and then takes the screenshot. The
unredacted pixels never get into the PNG, so they never get to your MCP client or to a hosted
model.

- **Selectors.** The box covers the element and all of its children. If a selector matches no
  element, or is not valid CSS, the capture fails.
- **Patterns.** `email` finds email addresses. `phone` finds numbers with 9 to 15 digits.
  `secret` finds common API key and token shapes (OpenAI, Anthropic, Stripe, GitHub, AWS,
  Slack, Google, JWT). It also finds any run of 32 or more letters, digits, and underscores
  that has both a letter and a digit, such as a hash.
  Patterns look in text and in the values of `input`, `textarea`, and `select` fields.
- **Rectangles.** Use these for canvas, images, and cross-origin iframes, where selectors
  and patterns cannot look. A rectangle that is fully outside the image fails the capture.

When redaction is on, the tool pauses CSS animations, places the boxes, and takes the
screenshot. Then it finds the targets again. If a target moved out of its box, the capture
fails. A failed capture writes no file and returns no image.

Patterns can miss text. They do not find text split across elements, text drawn in a
canvas or an image, or a format they do not know. They can also cover text that only looks
like a match. Look at the image before you share it.

Redaction looks up elements outside the page's own JavaScript world, so a page cannot
hide a target by replacing `querySelector` or `getBoundingClientRect`. That does not make
it a guarantee against a hostile page: text in a canvas or an image, and a page that
changes after the boxes are placed, can still leave something visible. A page that moves
a target fails the capture. With redaction, a full-page capture taller than 16384px fails
instead of growing the viewport without a limit.

## Full-page captures

Every local capture waits for the network to go quiet, for up to 5 seconds. A page that still shows
almost nothing gets 3 more seconds.

With `--full` or `fullPage: true`, the capture also gets the page ready before the screenshot:

- On a page that scrolls, it grows inner scroll boxes to show their content. Boxes in a fixed or
  sticky panel, and boxes that their parent would clip, keep their size.
- In an app shell that fills the window, it makes the window taller until the main panel shows all
  of its content. Smaller scroll boxes keep their size.
- It scrolls to the bottom and back, so lazy images and content that appears on scroll load.
- A feed that loads more on scroll is followed to about 8000px.

A page taller than 65536px fails. An app panel taller than 16384px is cut there, with a warning on
stderr. A list taller than 16384px that removes the rows out of view can show blank rows, also with
a warning. A bar that is fixed to the window can cover the content under it.

## What it can and cannot capture

Each capture starts a fresh headless browser with an empty profile.

- **The CLI can** capture any `http` or `https` page a signed-out visitor can see: public
  sites, docs, status pages, staging builds, and `localhost` or other private-network dev
  servers. `file:`, `data:`, and other schemes are rejected. Cloud metadata addresses
  (`169.254.0.0/16` and `fd00:ec2::254`) are rejected too, including after a redirect.
- **MCP mode** captures public `http` and `https` pages only. Private, loopback, and
  link-local addresses are rejected, including a public name that resolves to one, unless
  you set `OPENSCREENSHOT_ALLOW_PRIVATE=1` in the server environment. Metadata addresses
  stay blocked either way.
- **It cannot** see your cookies or signed-in sessions. A page behind a login shows the
  login screen.
- **It does not** click, type, wait for a selector, or set cookies. Navigation waits until
  the network is quiet (`networkidle2`), for up to 30 seconds.

For signed-in pages, annotations, or PDF export, use the
[OpenScreenShot browser extension](https://openscreenshot.app) for Chrome and Firefox.

## OpenScreenShot API (optional)

[OpenScreenShot API](https://openscreenshot.app/api) is a hosted screenshot API. It renders
the page on our servers, so you do not need Chrome on the machine. Local mode stays the
default and needs no account.

The free plan gives 100 captures per month and needs no card. A failed capture is free. Paid
plans are on the [pricing page](https://openscreenshot.app/api/pricing).

### Sign in

```sh
openscreenshot auth login
```

The command prints a code, such as `ABCD-EFGH`, and opens https://openscreenshot.app/api/device
in your browser. Sign in with the code that OpenScreenShot sends to your email, and approve the code.
The CLI then stores an API key in `~/.openscreenshot.json`. To use another base URL, add
`--api <url>`. `openscreenshot auth logout` removes the stored key.

### API from the CLI

```sh
# Full-page PNG, rendered on OpenScreenShot API
openscreenshot shot https://example.com --out page.png --full --api

# PDF of the page
openscreenshot shot https://example.com --out page.pdf --api --format pdf
```

`--format` accepts `png`, `jpeg`, `webp`, `pdf`, `html`, and `markdown`. `--full`, `--width`,
and `--height` work as in local mode.

The CLI uses the first API key that it finds:

1. `--key osc_live_…` or `--key-file path` (or `--key -` to read stdin)
2. The `OPENSCREENSHOT_API_KEY` environment variable
3. The key that `auth login` stored

`--key` puts the key in the process list and in shell history. Prefer the environment
variable or `--key-file`. The stored key is written so that only your user can read it,
including when the file already existed with looser permissions.

The base URL is `--api <url>`, then `OPENSCREENSHOT_API_URL`, then
`https://api.openscreenshot.app`. It must be `https`, except `http` on localhost for
a local API server. The sign-in page has to be on `https://openscreenshot.app`, or on your own base URL; anything else is
printed and not opened. A host outside `openscreenshot.app` prints a warning.

`--redact`, `--redact-pattern`, and `--redact-rect` work with `--api`. The API server draws
the black boxes before it returns the image. Redaction needs PNG output. As in local mode, a
selector that matches nothing fails the capture, and you get no image.

### API from MCP

Set `api: true` on `capture_screenshot` to render on OpenScreenShot API:

```json
{ "url": "https://example.com", "fullPage": true, "api": true }
```

The server needs a key from `openscreenshot auth login`, or `OPENSCREENSHOT_API_KEY` in the
server's `env` block. `redact` works in both modes.

OpenScreenShot also serves a remote MCP endpoint over Streamable HTTP, for clients that accept only a
remote MCP URL:

- URL: `https://api.openscreenshot.app/mcp`
- Header: `Authorization: Bearer <api-key>`
- Tool: `capture_screenshot`

### The old name, `--cloud`

Before 3.1.0 this was OpenScreenShot Cloud. `--cloud`, `cloud: true`, and
`OPENSCREENSHOT_CLOUD_URL` still work, and so does a stored key. Versions before 3.1.0 can
capture with a stored key, but they cannot sign in.

### Privacy in API mode

With `--api` or `api: true`, the URL and the options go to OpenScreenShot API, and the
page renders on our servers. The CLI also sends its version number. Read the [API privacy policy](https://openscreenshot.app/api/privacy).
Local mode sends nothing to OpenScreenShot.

The [API docs](https://openscreenshot.app/api/docs) have every option.

## Use cases

- **CI/CD:** capture pages on every deploy for release notes, docs, or visual review.
  See the [CI guide](https://openscreenshot.app/blog/screenshots-for-ci/).
- **DevOps:** snapshot dashboards and status pages into incident reports and runbooks
  from cron or a chat command.
- **AI agents:** let an agent look at the page it just built or changed.

## Troubleshooting

**`Chrome not found`.** The CLI checks the standard install paths on macOS, Linux, and
Windows. If your browser is somewhere else, set `CHROME_PATH` to the executable file:

```sh
CHROME_PATH=/usr/bin/chromium openscreenshot shot https://example.com
```

On Windows, Chrome installed for one user lives under `%LOCALAPPDATA%`, and Edge is not
probed. Set `CHROME_PATH` for both. In an MCP client, set `CHROME_PATH` in the server's
`env` block.

**A script hangs on `openscreenshot` with no arguments.** With no arguments and a piped stdin,
the command starts the MCP server and waits for a client. It prints one line to stderr that says
so. Run `openscreenshot shot <url>` for a capture.

**Timeout.** The page did not go quiet within 30 seconds. Pages with long-polling or
streaming connections can do this.

**Blank or half-loaded image.** Some pages render after the network goes quiet. The CLI
has no extra wait option yet.

## Privacy and security

- In local mode, everything runs on your machine. The package sends no telemetry and calls no
  OpenScreenShot server. It calls OpenScreenShot API only for `auth login`, `--api`, or
  `api: true`.
- In MCP mode, your client receives the image. If the client uses a hosted model, it may
  send the image to that model's provider. Use `redact` to cover data before the image
  leaves the tool.
- Chrome's renderer sandbox stays on. It is turned off when you set
  `OPENSCREENSHOT_NO_SANDBOX=1`, or when the process is root. The CLI also turns it
  off when you pass `--no-sandbox` or when `CI` is set. MCP mode does not, so an agent in CI still renders
  with the sandbox unless you opt out explicitly. A warning is printed whenever the
  sandbox is off. If Chrome cannot start with the sandbox, the error names that opt-out.
- Names are resolved once on this machine, then Chrome connects through a local proxy
  to that address, so a later DNS answer cannot point the same name somewhere else
  during the capture. API captures check the name the same way before the URL is
  sent. A network where only the corporate proxy can resolve a name cannot capture it.
  If `HTTP_PROXY`, `HTTPS_PROXY`, or `ALL_PROXY` is set, the local proxy forwards the
  already-checked connection through it. A scheme-less `host:port` is `http`. `socks`
  and any other scheme fail the capture instead of connecting directly. `NO_PROXY`
  is connected to directly. The proxy URL can include a username and password.

## Links

- Source: [`mcp/` in PGHQdev/OpenScreenShot](https://github.com/PGHQdev/OpenScreenShot/tree/main/mcp)
- Browser extension: [Chrome Web Store](https://chromewebstore.google.com/detail/hdabbojjccojlapnfjpdppcpfcnhgmdp) · [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/openscreenshot/)
- Support the project: [ko-fi.com/pghqdev](https://ko-fi.com/pghqdev)

MIT © OpenScreenShot @PGHQdev
