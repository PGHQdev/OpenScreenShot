# Privacy Policy for OpenScreenShot

The canonical, always-reachable copy is published at
**<https://openscreenshot.app/privacy/>**. That URL is the one given to the Chrome
Web Store, because it does not depend on GitHub being up.

**Last updated:** December 2026

## Data collection

OpenScreenShot does **not** collect usage data automatically, and it has no analytics and no account. Screenshots, recordings, and settings stay on your device.

Two things can leave the device, and only because you send them:

- Feedback you type on the uninstall page. See [Install and uninstall](#install-and-uninstall).
- An error report you review and send from the popup after a capture fails. See [Capture error reports](#capture-error-reports).

## How it works

Page capture, image compositing, annotation editing, and export happen **in your browser**. The extension makes no network request of its own except the error report described below. It declares no standing host permissions, so it has no background access to sites you visit.

The extension requires the following permissions, each with a narrow purpose:

| Permission                       | Why it's needed                                                                                                                                                                                                                          |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activeTab`                      | Capture the tab you are looking at, when you click the toolbar button, press a keyboard shortcut, or pick a capture from the right-click menu. Access is granted for that one tab, for that one capture.                                 |
| `scripting`                      | Inject small, self-contained functions into the captured tab: measure the page height and scroll it during a full-page capture, draw the drag-to-select overlay for a region capture, and write an image to the clipboard in quick mode. |
| `storage` (+ `unlimitedStorage`) | Keep your settings on the device, hold the capture the editor page loads, remember the last region rectangle, and save an in-progress editing draft so a closed or crashed tab does not lose your annotations.                           |
| `downloads`                      | Save an export from the editor, or a quick-mode capture, to your downloads folder. The extension never reads, searches, or opens your download history.                                                                                  |
| `contextMenus`                   | Add one OpenScreenShot submenu to the page right-click menu, as a second way to start a capture. The extension reads only which menu item you clicked.                                                                                   |
| `clipboardWrite`                 | Copy a screenshot to your clipboard, from the editor's Copy button or from quick mode. The extension only ever writes the screenshot you just captured or exported. It never reads what is already on your clipboard.                    |
| `offscreen`                      | Run the screen-recording engine in a hidden document. `MediaRecorder` capture and the crash-safe IndexedDB chunk writes need a page context a service worker does not have. Always present; it adds no install-time warning.             |

`host_permissions` is empty, so the extension has no standing access to any site you visit.

## Screen recording

Recordings, cursor logs, and microphone or webcam streams are handled the same way as
screenshots: **entirely on your device**. Video chunks, the cursor log, and any audio are
written to IndexedDB as you record and stay there until you delete the session; nothing is
ever uploaded. Recording uses two further permissions, both optional and requested only
when you use the recorder:

| Permission                              | Why it's needed                                                                                   | When it's requested                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `tabCapture`                            | Captures the current tab's video, and its audio if you enable the tab-audio track, for recording. | Once, the first time you click Record — a single Chrome permission prompt. |
| `<all_urls>` (optional host permission) | Keeps click tracking alive when a recording's tab navigates to a different origin.                | Only if you turn on "Record across sites" in settings.                     |

The microphone and camera, when you enable them, are opened directly by your browser's own
permission prompt — the extension never sees a stream until you grant it, and the stream
never leaves your device.

## Capture history

The extension can keep up to 12 recent captures in `chrome.storage.local` on your device,
including a thumbnail, the page address, and the page title, so you can reopen them. That
store is not encrypted. Private windows are never written there, and editor drafts are not
saved for those captures either. **Keep capture history** in settings turns the shelf off.
**Clear capture history** deletes the saved captures and editor drafts. None of this is
uploaded.

## Capture error reports

If a capture fails, the popup can send a report to `https://openscreenshot.app/api/capture-errors`.
Nothing is sent until you press Send. The form shows the page address and title. They are
left out unless you check **Include page address and title**. The query string and fragment
are removed either way, so a token in the address is not included. The report also contains
the error text, any detail you type, the extension version, and your UI language.

On Firefox, including the address asks for permission to share browsing activity and website
content for that report. The Firefox manifest declares that collection as optional. If you
do not check the box, the report does not include the address or title and that permission
is not requested.

The endpoint accepts reports only from the published Chrome extension and from Firefox
extension origins, and it rate-limits them. Rows live in the same Cloudflare D1 database as
uninstall feedback and are read only to find out what broke. The schema is in
[`site/migrations/0002_capture_error_reports.sql`](site/migrations/0002_capture_error_reports.sql).

## Install and uninstall

Your browser opens one page at each end of the extension's life: a welcome page at
<https://openscreenshot.app/welcome> when you install it, and a feedback page at
<https://openscreenshot.app/uninstall> when you remove it. Both addresses carry only the
extension version and your UI language. Neither page sets cookies or runs analytics. The
welcome and uninstall pages are not opened automatically on Firefox.

The uninstall page has a feedback box. Nothing is sent until you press Send. What is stored
is exactly four things: the text you wrote, the extension version from the address above,
the language the page was shown in, and an email address only if you chose to type one so
we can reply. Your IP address, browser, and referring page are never stored. The rows live
in a Cloudflare D1 database owned by the project and are read only to find out what broke;
the schema and this promise are in
[`site/migrations/0001_feedback.sql`](site/migrations/0001_feedback.sql). If you would
rather write to us directly, the page shows <support@openscreenshot.app>.

## Third-party services

OpenScreenShot does not use any third-party analytics, advertising, or data-processing services. PDF export is handled by a small writer built into the extension (`src/editor/pdf-writer.ts`), so exporting a PDF makes no network request either.

## Changes to this policy

If this policy ever changes, the updated version will be published at <https://openscreenshot.app/privacy/> with a new "Last updated" date.

## Contact

For questions about this privacy policy, open an issue on the [GitHub repository](https://github.com/pghqdev/OpenScreenShot/issues).
