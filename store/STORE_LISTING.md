# Chrome Web Store listing — paste-ready copy

Paste these into the Chrome Web Store Developer Dashboard. The dashboard does
not always take the manifest `extName` as the visible title, so the title is
repeated here. Title max 45 characters; short description max 132.

## Title (45 chars max)

Full Page Screenshot & Screen Recorder - OpenScreenShot

## Short description (132 chars max)

Full page screenshot in one click. Open source, 100% private, no account, no uploads.

## Detailed description

```
The full page screenshot you can actually audit.

Click the icon. Get the entire scrolling page. Annotate, export PNG or PDF, done.

OpenScreenShot is MIT-licensed, 100 percent private, and asks for no standing access to the sites you visit. No account, no watermark, no uploads, no telemetry. It works with Wi-Fi off. Read the source: https://github.com/pghqdev/OpenScreenShot

HOW IT WORKS
- Click the OpenScreenShot icon. The page scrolls and stitches itself into one image.
- Annotate with arrows, boxes, text, numbered steps, blur, and crop. All free.
- Export PNG, JPEG, WebP, or PDF, or copy to the clipboard.
- Right-click the page for visible-area or region capture, or to record the tab.

WHY THIS ONE
- One click. No mode menu in the way of a full page screenshot.
- Open source (MIT). You can read every line.
- No standing site access at install. Access is only the tab you just captured.
- No account, no cloud, no watermark. Captures never leave your machine.
- Sticky headers appear once. Nested scrollers and long pages are handled.
- Annotate, blur, crop, and PDF are free.

MORE (when you need it)
- Visible area and selected-region capture from the right-click menu or shortcuts.
- Tab recording with auto-zoom, trim, and WebM export. Optional, local, no account.
- Keyboard: Ctrl or Cmd Shift S full page. Other shortcuts stay as they are today.

OpenScreenShot is free and open source.
Website: https://openscreenshot.app
Source: https://github.com/pghqdev/OpenScreenShot
Privacy: https://openscreenshot.app/privacy/
```

## Gallery slides and video

`pnpm run shots:gallery` renders the five slides into `store/screenshots/`. Upload them in this
order:

1. `slide-1.png` — For pages longer than your screen
2. `slide-2.png` — Show them where to click
3. `slide-3.png` — Hide your email before you share
4. `slide-4.png` — Turn the page into a PDF
5. `slide-5.png` — Recordings that zoom where you click

`pnpm run shots:gallery --video` also renders `store/video/openscreenshot.mp4` (1920x1080, silent,
not tracked in git). Upload it to YouTube, then put the new link in the dashboard's promo video
field.

Each heading names one moment that a user has, in everyday words, and the picture shows that
moment. Keep out paired fragments ("X. One click."), praise of the product, and words such as
"effortless" or "seamless".

Permission justifications, localized descriptions, and the rest of the
dashboard walkthrough stay in `agent_docs/store-listing.md` (local, untracked).
