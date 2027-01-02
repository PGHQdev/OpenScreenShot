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
Take a screenshot of a whole web page, mark it up, and save it as an image or PDF. You can also record the tab as a video.

OpenScreenShot is free and open source. You do not need an account, and there is no watermark. Your screenshots and recordings stay on your computer.

CAPTURE
- Full page: click the icon, and the page scrolls and joins into one image (a very long page saves as several)
- Selected region: drag to select, adjust with the arrow keys, or repeat your last region
- Page element: pick one card, chart, image, or table
- Visible area: capture what is on your screen now
- Delay of 3, 5, or 10 seconds, for menus and hover states
- Quick capture: copy or save without the editor
- History: open your recent captures again, up to 12

MARK UP AND EDIT
- Number the steps with badges that count up for you
- Add arrows, shapes, text, pen, and highlighter
- Hide private details with blur, blocks, or a solid color
- Use the spotlight to dim everything except one area
- Crop, or cut a section out of a long page
- Add a background, padding, rounded corners, and a shadow
- Drop or paste in any other image to edit it
- Pin a capture in a floating window
- Undo and redo. Your draft is saved as you work.

RECORD A TAB
- Automatic zoom where you click, plus your own zooms on a timeline
- Microphone, tab sound, and a webcam bubble, with separate volume for voice and tab
- Trim the start and end
- Export as WebM, or as MP4 in recent versions of Chrome
- Saved every second while you record, so you can recover an interrupted recording

SAVE AND SHARE
- PNG, JPEG, WebP, or PDF, or copy to the clipboard
- PDF in A4 or Letter, on one page or split across several
- Any size from 25% to 200%, or an exact width in pixels
- Your own file name pattern

PRIVACY
- Screenshots and recordings are never uploaded, and there is no tracking
- Capture, editing, and export work offline
- At install, OpenScreenShot asks for no access to your websites
- If a capture fails, you can choose to send an error report. Nothing is sent unless you press Send.

PEOPLE USE IT FOR
Bug reports, QA notes, design feedback, help articles, tutorials, support replies, and copies of web pages.

You can use the editor from the keyboard, and it announces changes to screen readers.

FOR DEVELOPERS
Need screenshots from your own code? OpenScreenShot API is a separate hosted service: send a URL, and get back an image or a PDF. It has a free plan. The extension does not use it.
https://openscreenshot.app/api

LINKS
Website: https://openscreenshot.app
Source code (MIT): https://github.com/pghqdev/OpenScreenShot
Report a problem: https://github.com/pghqdev/OpenScreenShot/issues
Privacy: https://openscreenshot.app/privacy/

More from PGHQ: https://minimalistnotes.com and https://pghq.dev
```

## Gallery slides and video

`pnpm run shots:gallery` renders the five slides into `store/screenshots/`. Upload them in this
order:

1. `slide-1.png` — For pages longer than your screen
2. `slide-2.png` — Show them where to click
3. `slide-3.png` — Hide your email before you share
4. `slide-4.png` — Turn the page into a PDF
5. `slide-5.png` — Recordings that zoom where you click

`OSS_LOCALE=de pnpm run shots:gallery` renders the German slides into `store/screenshots/de/`. The
headings and the sample shop's text come from `scripts/shots/gallery-copy.json`, which has de, es, fr,
it, ja, ko, pt_BR, ru, zh_CN, and zh_TW. Upload each set under its language in the dashboard.

`pnpm run shots:gallery --video` also renders `store/video/openscreenshot.mp4` (1920x1080, silent,
not tracked in git). Upload it to YouTube, then put the new link in the dashboard's promo video
field.

The same command renders the two promo tiles: `media/store/promo-tile.jpg` (440x280) and
`media/store/marquee.jpg` (1400x560).

Each heading names one moment that a user has, in everyday words, and the picture shows that
moment. Keep out paired fragments ("X. One click."), praise of the product, and words such as
"effortless" or "seamless".

Permission justifications, localized descriptions, and the rest of the
dashboard walkthrough stay in `agent_docs/store-listing.md` (local, untracked).
