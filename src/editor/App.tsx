import { Fragment } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { isTypingTarget, useEditor } from './useEditor';
import {
  isDefaultRail,
  normalizeToolRail,
  overflowTools,
  placeOnRail,
  PRIMARY_TOOLS,
  removeFromRail,
  TOOL_DIVIDER_AFTER,
  TOOL_LIST,
  type Tool,
  type ToolDef,
} from './tools';
import { IMAGE_FORMATS, type ImageFormat } from './export';
import { clampPdfMargin, MAX_PDF_MARGIN_MM, MIN_PDF_MARGIN_MM, type PdfOptions } from './pdf';
import {
  BLUR_STRENGTH_MAX,
  BLUR_STRENGTH_MIN,
  BLUR_STRENGTH_STEP,
  STROKE_WIDTHS,
  strokeBarHeight,
  type BlurMode,
  type SpotlightShape,
} from './annotations';
import { COLOR_PALETTE, colorName, MAX_RECENT_COLORS } from './palette';
import { arrowNav, getFocusable, syncRovingTabIndex, trapFocus } from './focus';
import { pickImageFile } from './import-image';
import type { Draft } from './draft';
import { BrandMark } from '../shared/BrandMark';
import {
  IconAlert,
  IconArrow,
  IconBlur,
  IconCrop,
  IconCoffee,
  IconCut,
  IconEyedropper,
  IconHighlight,
  IconHistory,
  IconGear,
  IconImage,
  IconLayers,
  IconLine,
  IconMore,
  IconPen,
  IconPictureInPicture,
  IconRectangle,
  IconRedo,
  IconSelect,
  IconSpotlight,
  IconStar,
  IconStep,
  IconStitch,
  IconText,
  IconTrash,
  IconUndo,
} from '../shared/icons';
import { getSettings, setSettings } from '../shared/storage';
import type { ArrowHead, BoxShape } from '../shared/types';
import {
  SUPPORT_PROJECT_URL,
  openReviewPage,
  markRatePromptShown,
  remindRateLater,
  recordExportSuccess,
  shouldShowRatePrompt,
} from '../shared/rating';
import { labelForSource } from './capture-label';
import { ZoomMenu } from './ZoomMenu';
import { BeautifyMenu } from './BeautifyMenu';
import { stylebarEmpty, stylebarFields } from './stylebar';
import { ShortcutSheet } from './ShortcutSheet';
import { ExpressBar } from './ExpressBar';
import { HistorySheet } from './HistorySheet';
import { hasScreenPicker, openScreenPicker } from './eyedropper';
import { hasPinWindow } from './pin';
import {
  clampTargetWidth,
  exportWidthCeiling,
  minExportWidth,
  scaledHeight,
  SCALE_PRESETS,
} from './scale';
import { DUR_MID, useExitDelay, useFrozenWhileClosing } from './transition';
import { t } from './i18n';

type DialogFormat = ImageFormat | 'pdf';

export function App() {
  const ed = useEditor();
  const [exportOpen, setExportOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(() =>
    new URLSearchParams(window.location.search).has('shortcuts'),
  );
  const [navigationError, setNavigationError] = useState(false);
  async function openSettings() {
    try {
      await chrome.runtime.openOptionsPage();
      setNavigationError(false);
    } catch {
      setNavigationError(true);
    }
  }
  // The popup's History footer link opens the editor with ?history=1 (see
  // openHistory() in popup/App.tsx) — read once, at mount, same as the
  // recorder page reads its own ?session= param.
  const [historyOpen, setHistoryOpen] = useState(() =>
    new URLSearchParams(window.location.search).has('history'),
  );
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  // Document Picture-in-Picture is absent on some browsers — checked once at
  // mount (it doesn't change mid-session), same as canPickScreen below for
  // the eyedropper. Absent means the Pin button is hidden outright rather
  // than shown disabled: matches this file's only existing precedent for a
  // missing browser API.
  const [canPin] = useState(() => hasPinWindow(window));
  const [dragOver, setDragOver] = useState(false);
  const [canvasPointerActive, setCanvasPointerActive] = useState(false);
  // Contextual controls must not resize/refit the canvas between down and up.
  useEffect(() => {
    const end = () => setCanvasPointerActive(false);
    window.addEventListener('mouseup', end);
    window.addEventListener('blur', end);
    return () => {
      window.removeEventListener('mouseup', end);
      window.removeEventListener('blur', end);
    };
  }, []);
  const toolbarRef = useRef<HTMLElement>(null);

  // The tool rail's order: the user's, from settings, or PRIMARY_TOOLS.
  const [rail, setRail] = useState<Tool[]>(() => [...PRIMARY_TOOLS]);
  useEffect(() => {
    void getSettings().then((s) => setRail(normalizeToolRail(s.toolRail)));
  }, []);
  function saveRail(next: Tool[]) {
    setRail(next);
    void setSettings({ toolRail: isDefaultRail(next) ? [] : next });
  }

  // A drag carries a tool id, read back on drop; dragover cannot read
  // dataTransfer, so the id also sits here for the drop-side indicator.
  const dragToolRef = useRef<Tool | null>(null);
  const [dropAt, setDropAt] = useState<{ tool: Tool; side: 'before' | 'after' } | null>(null);
  function startToolDrag(e: DragEvent, id: Tool) {
    dragToolRef.current = id;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', id);
    }
  }
  function endToolDrag() {
    dragToolRef.current = null;
    setDropAt(null);
  }
  function dropSide(e: DragEvent): 'before' | 'after' {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return e.clientY < r.top + r.height / 2 ? 'before' : 'after';
  }
  function overRailTool(e: DragEvent, id: Tool) {
    if (!dragToolRef.current) return;
    e.preventDefault();
    const side = dropSide(e);
    setDropAt((prev) => (prev?.tool === id && prev.side === side ? prev : { tool: id, side }));
  }
  function dropOnRailTool(e: DragEvent, id: Tool) {
    const dragged = dragToolRef.current;
    if (!dragged) return;
    e.preventDefault();
    const index = rail.indexOf(id) + (dropSide(e) === 'after' ? 1 : 0);
    saveRail(placeOnRail(rail, dragged, index));
    endToolDrag();
  }

  // Alt+Up / Alt+Down moves the focused rail tool: the keyboard's reorder.
  // A moved button is a new DOM position, so focus follows it after render.
  const refocusToolRef = useRef<Tool | null>(null);
  function moveFocusedTool(e: KeyboardEvent): boolean {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return false;
    const id = (document.activeElement as HTMLElement | null)?.dataset?.tool as Tool | undefined;
    const from = id ? rail.indexOf(id) : -1;
    if (!id || from === -1) return false;
    e.preventDefault();
    // placeOnRail counts slots before the move, so one step down is from + 2.
    const to = e.key === 'ArrowUp' ? from - 1 : from + 2;
    if (to < 0 || to > rail.length) return true;
    const next = placeOnRail(rail, id, to);
    refocusToolRef.current = id;
    saveRail(next);
    ed.say({ kind: 'tool-moved', tool: id, position: next.indexOf(id) + 1, total: next.length });
    return true;
  }
  useLayoutEffect(() => {
    const id = refocusToolRef.current;
    if (!id) return;
    refocusToolRef.current = null;
    toolbarRef.current?.querySelector<HTMLElement>(`[data-tool="${id}"]`)?.focus();
  }, [rail]);
  // Echoes stageNoticeT.mounted for draftPromptT to gate on, one render
  // behind — see the coordination comment below for why the delay is
  // harmless. A plain ref write here would not be: nothing forces the
  // extra render that picks the new value up, so draftPromptT could stay
  // gated indefinitely once stage-notice actually unmounts, waiting on
  // some unrelated future render to happen to notice. Routing the echo
  // through state + an effect below guarantees that render happens on its
  // own, from this change alone.
  const [stageNoticeMountedEcho, setStageNoticeMountedEcho] = useState(false);

  // Each modal/notice stays mounted for its own exit transition — see
  // transition.ts. `active` mirrors the render condition each one used
  // before this task (exportOpen also needed ed.capture; pendingImport and
  // stageNotice are ed's own state, not local booleans).
  const exportT = useExitDelay(exportOpen && !!ed.capture, DUR_MID);
  const sheetT = useExitDelay(sheetOpen, DUR_MID);
  const historyT = useExitDelay(historyOpen, DUR_MID);
  const importT = useExitDelay(!!ed.pendingImport, DUR_MID);
  // draft-restore, stage-notice and crop-confirm all share the same pill
  // position (top: s-3, centred), so each waits for the others to be fully
  // gone (mounted, not just the ed state that names them) before it starts
  // — without that, they stack at identical coordinates for 150ms whenever
  // one becomes true within a window of another's exit. Gating both hooks
  // on each other's live `.mounted` is circular within one render, so
  // draftPromptT reads the echo above (one render behind, made safe by the
  // effect that drives it) while stageNoticeT reads draftPromptT.mounted
  // directly, computed earlier this same render.
  //
  // The two directions are NOT symmetric, on purpose. A stage notice can
  // mean "your drag-and-drop image failed to import" — a real error, not
  // just informational — so it must win immediately over a draft prompt
  // that is still actively pending (ed.draftPrompt truthy): forcing it to
  // wait behind an unrelated pill the user has not even acted on yet would
  // silently swallow the error with no visual and no role="status"
  // announcement until the user happened to deal with the other pill. The
  // one case still worth a short wait is restoreDraft's own failure path:
  // it clears draftPrompt immediately and sets a stage notice moments
  // later (once getDraftImage's promise settles), so by the time the
  // notice arrives the draft pill is not "pending" any more, only still
  // visually finishing its own exit — waiting the ~150ms for that specific
  // pill to clear avoids a jarring overlap for a message that is itself
  // about to disappear anyway. `draftPromptT.mounted && !ed.draftPrompt`
  // is exactly that case: mounted only for its exit tail, not because a
  // prompt is still live.
  const draftPromptT = useExitDelay(
    !!ed.draftPrompt && !stageNoticeMountedEcho && !ed.cropActive,
    DUR_MID,
  );
  const stageNoticeT = useExitDelay(
    !!ed.stageNotice && !(draftPromptT.mounted && !ed.draftPrompt) && !ed.cropActive,
    DUR_MID,
  );
  useEffect(() => {
    setStageNoticeMountedEcho(stageNoticeT.mounted);
  }, [stageNoticeT.mounted]);
  const cropConfirmT = useExitDelay(ed.cropActive && !stageNoticeT.mounted, DUR_MID);
  // ed.pendingImport/ed.stageNotice/ed.draftPrompt null out the moment
  // confirm/cancel/dismiss/restore fires — the same tick the exit transition
  // above starts — so the closing frame needs its own frozen copy of the
  // text rather than reading ed live.
  const stageNoticeText = useFrozenWhileClosing(ed.stageNotice, !!ed.stageNotice);
  const pendingImportSnapshot = useFrozenWhileClosing(
    ed.pendingImport ? { name: ed.pendingImport.name, count: ed.annotations.length } : null,
    !!ed.pendingImport,
  );
  // What the draft holds, in words, so a draft of nothing but cuts does not
  // offer itself back as "0 annotations".
  const draftPromptSummary = useFrozenWhileClosing(
    ed.draftPrompt ? draftSummary(ed.draftPrompt) : '',
    !!ed.draftPrompt,
  );

  // Seed the rail's single tab stop once its tools become available.
  useEffect(() => {
    if (toolbarRef.current) syncRovingTabIndex(toolbarRef.current);
  }, [ed.hasImage]);

  // A non-blocking prompt after successful exports, with a usage-based snooze.
  const [ratePrompt, setRatePrompt] = useState(false);

  async function recordSuccess() {
    await recordExportSuccess();
    if (await shouldShowRatePrompt()) {
      await markRatePromptShown();
      setRatePrompt(true);
    }
  }

  async function openReviews() {
    try {
      await openReviewPage();
      setRatePrompt(false);
      setNavigationError(false);
    } catch {
      setNavigationError(true);
    }
  }

  function dismissRatePrompt() {
    void remindRateLater();
    setRatePrompt(false);
  }

  function copyToClipboard() {
    ed.copyImage()
      .then(() => {
        setCopyState('copied');
        void recordSuccess();
      })
      .catch(() => setCopyState('failed'))
      .finally(() => setTimeout(() => setCopyState('idle'), 1500));
  }

  const [pdfFailed, setPdfFailed] = useState(false);

  // The header's one-click PDF: the stored PDF preferences, the default
  // filename, no dialog. The export dialog stays the place to change them.
  async function exportPdfDirect() {
    // ed.settings is a mount-time snapshot; a "Remember these settings" from
    // an earlier export dialog lives only in storage. Same re-read as
    // ExportDialog's own effect.
    const s = await getSettings().catch(() => ed.settings);
    const opts: PdfOptions = {
      pageSize: s?.pdfPageSize ?? 'a4',
      orientation: s?.pdfOrientation ?? 'portrait',
      multiPage: s?.pdfMultiPage ?? true,
      marginMm: s?.pdfMarginMm ?? 8,
    };
    try {
      await ed.exportPdf(opts, ed.defaultFilename());
      void recordSuccess();
    } catch {
      setPdfFailed(true);
      setTimeout(() => setPdfFailed(false), 1500);
    }
  }

  // The capture progress window's PDF quick action opens the editor with
  // ?pdf: export once, as soon as the capture image has loaded, using the
  // stored PDF preferences — the same one-click path as the header button.
  const autoPdf = useRef(new URLSearchParams(window.location.search).has('pdf'));
  useEffect(() => {
    if (!autoPdf.current || ed.loading || !ed.hasImage) return;
    autoPdf.current = false;
    void exportPdfDirect();
  }, [ed.loading, ed.hasImage]);

  // Cmd/Ctrl+C copies the composed image, unless the user is typing or has
  // text selected (native copy wins there).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key !== 'c') return;
      if (isTypingTarget(e.target) || window.getSelection()?.toString()) return;
      if (!ed.hasImage) return;
      e.preventDefault();
      copyToClipboard();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ed.copyImage, ed.hasImage]);

  // ⌘S opens Export; ? toggles the shortcut sheet.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if ((e.metaKey || e.ctrlKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        if (ed.hasImage) setExportOpen(true);
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setSheetOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ed.hasImage]);

  // Without this, a file dropped anywhere but the stage navigates this tab to it.
  useEffect(() => {
    const stop = (e: DragEvent) => e.preventDefault();
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragover', stop);
      window.removeEventListener('drop', stop);
    };
  }, []);

  // Paste an image to open it. Text fields keep their own paste.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const file = pickImageFile(Array.from(e.clipboardData?.files ?? []));
      if (!file) return;
      e.preventDefault();
      void ed.importFromFile(file);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [ed.importFromFile]);

  const cursor = ed.spaceHeld
    ? 'grab'
    : ed.tool === 'text'
      ? 'text'
      : ed.tool === 'select'
        ? 'default'
        : 'crosshair';

  return (
    <div class="editor">
      <header class="topbar">
        <div class="topbar-brand">
          <span class="brand-mark" aria-hidden="true">
            <BrandMark size={22} />
          </span>
          <span class="brand-name">OpenScreenShot</span>
          {ed.capture ? <span class="brand-mode">{labelForSource(ed.capture.mode)}</span> : null}
        </div>
        {
          <div class="topbar-actions" role="group" aria-label={t('editorAriaDocumentActions')}>
            <button
              class="icon-btn labeled-action"
              title={t('editorUndoTitle')}
              disabled={!ed.canUndo}
              onClick={ed.undo}
              aria-label={t('editorUndoLabel')}
            >
              <IconUndo />
              <span>{t('editorUndoLabel')}</span>
            </button>
            <button
              class="icon-btn labeled-action"
              title={t('editorRedoTitle')}
              disabled={!ed.canRedo}
              onClick={ed.redo}
              aria-label={t('editorRedoLabel')}
            >
              <IconRedo />
              <span>{t('editorRedoLabel')}</span>
            </button>
            <button
              class="icon-btn icon-btn-danger labeled-action"
              title={t('editorDeleteSelectedTitle')}
              disabled={!ed.hasSelection}
              onClick={ed.deleteSelection}
              aria-label={t('editorDeleteSelectedLabel')}
            >
              <IconTrash />
              <span>{t('editorDelete')}</span>
            </button>
          </div>
        }
        <div class="topbar-controls">
          <button class="icon-btn labeled-action" onClick={() => void openSettings()}>
            <IconGear size={16} />
            <span>{t('settingsTitle')}</span>
          </button>
          <button
            class="icon-btn labeled-action"
            title={t('editorCaptureHistory')}
            aria-label={t('editorCaptureHistory')}
            onClick={() => setHistoryOpen(true)}
          >
            <IconHistory size={16} />
            <span>{t('editorCaptureHistory')}</span>
          </button>
          {canPin ? (
            <button
              class="icon-btn labeled-action"
              title={t('editorPinTitle')}
              aria-label={t('editorPinLabel')}
              disabled={!ed.capture}
              onClick={ed.pinCapture}
            >
              <IconPictureInPicture size={16} />
              <span>{t('editorPinLabel')}</span>
            </button>
          ) : null}
          <button
            class="icon-btn labeled-action"
            title={t('editorShortcutsTitle')}
            aria-label={t('editorShortcutsLabel')}
            onClick={() => setSheetOpen(true)}
          >
            <span aria-hidden="true">?</span>
            <span>{t('editorShortcutsLabel')}</span>
          </button>
          <ZoomMenu
            zoomPct={ed.zoomPct}
            disabled={!ed.hasImage}
            onZoomIn={ed.zoomIn}
            onZoomOut={ed.zoomOut}
            onFit={ed.fit}
            onFitWidth={ed.fitWidth}
            fitMode={ed.fitMode}
            onActualSize={ed.resetZoom}
            onZoomTo={ed.zoomTo}
          />
          <BeautifyMenu
            frame={ed.frame}
            disabled={!ed.hasImage}
            imageSize={ed.imageSize}
            onChange={ed.setFrame}
          />
          <button
            class="btn-secondary btn-fixed"
            title={t('editorCopyTitle')}
            disabled={!ed.hasImage}
            onClick={copyToClipboard}
          >
            {copyState === 'copied'
              ? t('editorCopyDone')
              : copyState === 'failed'
                ? t('editorCopyFailed')
                : t('editorCopyIdle')}
          </button>
          <button
            class="btn-secondary"
            title={t('editorPdfTitle')}
            disabled={!ed.hasImage || ed.exporting}
            onClick={() => void exportPdfDirect()}
          >
            {pdfFailed ? t('editorPdfFailed') : t('editorPdfLabel')}
          </button>
          <button
            class="btn-primary"
            title={t('editorSaveImageTitle')}
            disabled={!ed.hasImage}
            onClick={() => setExportOpen(true)}
          >
            {t('editorSaveImage')}
          </button>
          <button
            class="btn-secondary labeled-action rate-btn"
            title={t('editorRateTooltip')}
            onClick={openReviews}
          >
            <IconStar size={18} />
            <span>{t('editorRateLabel')}</span>
          </button>
          <button
            class="btn-secondary labeled-action"
            onClick={() => window.open(SUPPORT_PROJECT_URL, '_blank', 'noopener')}
          >
            <IconCoffee size={18} />
            <span>{t('supportProject')}</span>
          </button>
        </div>
      </header>

      {navigationError && <p role="alert">{t('popupOpenFailed')}</p>}
      {/* After the capture load, so the editor's own settings read goes first. */}
      {!ed.loading && <ExpressBar />}
      <StyleBar ed={ed} pointerActive={canvasPointerActive} />

      <div class="workspace">
        {
          <aside
            class="toolbar"
            role="toolbar"
            aria-orientation="vertical"
            aria-label={t('editorAriaAnnotationTools')}
            ref={toolbarRef}
            onKeyDown={(e) => {
              if (!moveFocusedTool(e)) arrowNav(e.currentTarget as HTMLElement, e);
            }}
            onFocusIn={(e) =>
              syncRovingTabIndex(e.currentTarget as HTMLElement, e.target as HTMLElement)
            }
          >
            {rail
              .map((id) => TOOL_LIST.find((x) => x.id === id)!)
              .map((t) => (
                <Fragment key={t.id}>
                  <button
                    class={`tool-btn${ed.tool === t.id ? ' is-active' : ''}`}
                    data-tool={t.id}
                    data-drop={dropAt?.tool === t.id ? dropAt.side : undefined}
                    title={`${t.label} (${t.shortcut})`}
                    aria-pressed={ed.tool === t.id}
                    disabled={!ed.hasImage}
                    draggable={ed.hasImage}
                    onClick={() => ed.setTool(t.id)}
                    onDragStart={(e) => startToolDrag(e, t.id)}
                    onDragEnd={endToolDrag}
                    onDragOver={(e) => overRailTool(e, t.id)}
                    onDragLeave={() => setDropAt((prev) => (prev?.tool === t.id ? null : prev))}
                    onDrop={(e) => dropOnRailTool(e, t.id)}
                  >
                    <ToolIcon id={t.id} />
                    <span class="tool-label">{t.label}</span>
                  </button>
                  {/* The groups the dividers mark only hold in the default order. */}
                  {isDefaultRail(rail) && TOOL_DIVIDER_AFTER.has(t.id) ? (
                    <div class="toolbar-divider" role="separator" aria-orientation="horizontal" />
                  ) : null}
                </Fragment>
              ))}
            <MoreTools
              ed={ed}
              rail={rail}
              dragToolRef={dragToolRef}
              onDragStart={startToolDrag}
              onDragEnd={endToolDrag}
              onRemove={(id) => saveRail(removeFromRail(rail, id))}
              onReset={() => saveRail([...PRIMARY_TOOLS])}
            />

            {ed.annotations.length > 0 ? (
              <div class="toolbar-count" title={annotationCount(ed.annotations.length)}>
                <IconLayers size={14} />
                <span>{ed.annotations.length}</span>
              </div>
            ) : null}
          </aside>
        }

        <div
          class="stage"
          data-dropping={dragOver ? 'true' : undefined}
          onDragOver={(e) => {
            // A tool dragged off the rail is not an image to import.
            if (dragToolRef.current) return;
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const file = pickImageFile(Array.from(e.dataTransfer?.files ?? []));
            if (file) void ed.importFromFile(file);
          }}
        >
          {/*
            role="application" so a screen reader hands the arrow keys straight
            to the canvas instead of using them to read the page. tabindex puts
            it in the normal tab order and nothing here claims Tab, so focus
            leaves again the way it arrived.
          */}
          <canvas
            ref={ed.canvasRef}
            class="stage-canvas"
            data-cursor={cursor}
            role="application"
            tabIndex={0}
            aria-label={
              ed.imageSize
                ? t('editorScreenshotCanvasSized', [String(ed.imageSize.w), String(ed.imageSize.h)])
                : t('editorScreenshotCanvasEmpty')
            }
            onMouseDown={(e) => {
              setCanvasPointerActive(true);
              ed.onCanvasMouseDown(e);
            }}
            onDblClick={ed.onCanvasDoubleClick}
            onKeyDown={ed.onCanvasKeyDown}
          >
            <p>
              {ed.imageSize
                ? t('editorCanvasDescLoaded', [
                    String(ed.imageSize.w),
                    String(ed.imageSize.h),
                    annotationCount(ed.annotations.length),
                  ])
                : t('editorCanvasDescEmpty')}{' '}
              {t('editorCanvasKeyboardHelp')}
            </p>
          </canvas>

          {stageNoticeT.mounted ? (
            <div
              class={`stage-notice${stageNoticeT.closing ? ' is-closing' : ''}`}
              role="status"
              inert={stageNoticeT.closing}
            >
              <span>{stageNoticeText}</span>
              <button class="text-btn" onClick={ed.dismissStageNotice}>
                {t('dismiss')}
              </button>
            </div>
          ) : null}

          {draftPromptT.mounted ? (
            <div
              class={`draft-restore${draftPromptT.closing ? ' is-closing' : ''}`}
              role="status"
              inert={draftPromptT.closing}
            >
              <span>{t('editorDraftRestoreText', [draftPromptSummary])}</span>
              <button class="btn-primary btn-sm" onClick={ed.restoreDraft}>
                {t('editorRestore')}
              </button>
              <button class="text-btn" onClick={ed.discardDraft}>
                {t('editorDiscard')}
              </button>
            </div>
          ) : null}

          {cropConfirmT.mounted ? (
            <div
              class={`crop-confirm${cropConfirmT.closing ? ' is-closing' : ''}`}
              inert={cropConfirmT.closing}
            >
              <span>{t('editorCropToSelection')}</span>
              <button class="btn-primary btn-sm" onClick={ed.applyCrop}>
                {t('editorApply')}
              </button>
              <button class="text-btn" onClick={ed.cancelCrop}>
                {t('editorCancel')}
              </button>
            </div>
          ) : null}

          {ed.textEdit ? <TextOverlay ed={ed} /> : null}

          {ed.loading ? (
            <div class="overlay-msg">
              <span class="spinner" aria-label={t('editorLoading')} />
              <span>{t('editorLoadingScreenshot')}</span>
            </div>
          ) : null}
          {!ed.loading && !ed.capture && !ed.error ? <EmptyState /> : null}
          {ed.error ? (
            <div class="overlay-msg" role="alert">
              <div class="empty">
                <div class="empty-icon empty-icon-error" aria-hidden="true">
                  <IconAlert size={40} />
                </div>
                <h2>{t('editorSomethingWrong')}</h2>
                <p>{ed.error}</p>
                <div class="empty-actions">
                  <button class="btn-primary" onClick={ed.retryLoad}>
                    {t('editorRetry')}
                  </button>
                  <button class="text-btn" onClick={ed.dismissError}>
                    {t('dismiss')}
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <footer class="statusbar">
        <span>{ed.imageSize ? `${ed.imageSize.w} × ${ed.imageSize.h}px` : '—'}</span>
        <span class="status-spacer" />
        <span class="status-hint">{hintForTool(ed.tool)}</span>
      </footer>

      {/*
        Mounted for the life of the page and never rewrapped, so every change to
        ed.announcement is a text edit inside a region that is already being
        watched. A region created in the same frame as its message is not.
      */}
      <div class="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {ed.announcement}
      </div>

      {exportT.mounted ? (
        <ExportDialog
          ed={ed}
          onClose={() => setExportOpen(false)}
          onSuccess={() => void recordSuccess()}
          closing={exportT.closing}
        />
      ) : null}
      {ratePrompt ? (
        <div class="rate-prompt" role="region" aria-label={t('ratePromptHeadline')}>
          <p class="rate-prompt-headline">{t('ratePromptHeadline')}</p>
          <p class="rate-prompt-body">{t('ratePromptBody')}</p>
          <div class="rate-prompt-actions">
            <button class="btn-primary" onClick={openReviews}>
              {t('ratePromptRate')}
            </button>
            <button
              class="text-btn"
              onClick={() => {
                window.open(SUPPORT_PROJECT_URL, '_blank', 'noopener');
                dismissRatePrompt();
              }}
            >
              {t('supportProject')}
            </button>
            <button class="btn-secondary" onClick={dismissRatePrompt}>
              {t('ratePromptLater')}
            </button>
          </div>
        </div>
      ) : null}
      {sheetT.mounted ? (
        <ShortcutSheet onClose={() => setSheetOpen(false)} closing={sheetT.closing} />
      ) : null}
      {historyT.mounted ? (
        <HistorySheet
          onOpen={(entry) => {
            setHistoryOpen(false);
            void ed.openHistoryEntry(entry);
          }}
          onClose={() => setHistoryOpen(false)}
          closing={historyT.closing}
        />
      ) : null}
      {importT.mounted && pendingImportSnapshot ? (
        <ImportConfirm
          name={pendingImportSnapshot.name}
          count={pendingImportSnapshot.count}
          onConfirm={ed.confirmImport}
          onCancel={ed.cancelImport}
          closing={importT.closing}
        />
      ) : null}
    </div>
  );
}

function StyleBar({
  ed,
  pointerActive,
}: {
  ed: ReturnType<typeof useEditor>;
  pointerActive: boolean;
}) {
  // Chrome 95+. Feature-detected once: the answer cannot change while the page lives.
  const [canPickScreen] = useState(() => hasScreenPicker(window));
  const sel = ed.selectedAnnotation;
  const nextFields = stylebarFields(ed.tool, sel?.type ?? null);
  const lastFields = useRef(nextFields);
  if (!pointerActive) lastFields.current = nextFields;
  const fields = lastFields.current;
  // Keyboard tool changes can be followed by Enter before ResizeObserver runs.
  useLayoutEffect(
    () => ed.syncViewport(),
    [
      fields.color,
      fields.stroke,
      fields.fontSize,
      fields.shape,
      fields.redaction,
      fields.strength,
      ed.syncViewport,
    ],
  );
  const barRef = useRef<HTMLDivElement>(null);

  // Unlike the tool rail, this toolbar's membership changes: switching tools
  // swaps which field group renders, recentColors grows, and the strength
  // slider drops out of the set (disabled, not unmounted) while the mode is
  // Solid. Re-sync after every render that can change it, so the tab stop
  // never lands on a member that just unmounted or went disabled.
  useEffect(() => {
    if (barRef.current) syncRovingTabIndex(barRef.current);
  }, [
    fields.color,
    fields.stroke,
    fields.shape,
    fields.redaction,
    fields.strength,
    fields.fontSize,
    ed.recentColors.length,
    ed.blurMode,
  ]);

  function pickFromScreen() {
    void openScreenPicker(window).then((hex) => {
      if (hex) ed.setStyleColor(hex);
    });
  }

  if (stylebarEmpty(fields)) return null;
  return (
    <div
      class="stylebar"
      role="toolbar"
      aria-orientation="horizontal"
      aria-label={t('editorAriaAnnotationStyle')}
      ref={barRef}
      onKeyDown={(e) => arrowNav(e.currentTarget as HTMLElement, e)}
      onFocusIn={(e) => syncRovingTabIndex(e.currentTarget as HTMLElement, e.target as HTMLElement)}
    >
      {fields.color ? (
        <div class="stylebar-group">
          <span class="stylebar-label">{t('editorStyleColor')}</span>
          <div class="swatches">
            {COLOR_PALETTE.map((c) => (
              <button
                key={c}
                class="swatch"
                style={{ backgroundColor: c }}
                data-light={isLight(c) ? '1' : undefined}
                aria-label={colorName(c)}
                aria-pressed={ed.style.color === c}
                onClick={() => ed.setStyleColor(c)}
              />
            ))}
            {ed.recentColors.map((c) => (
              <button
                key={c}
                class="swatch"
                style={{ backgroundColor: c }}
                data-light={isLight(c) ? '1' : undefined}
                aria-label={colorName(c)}
                aria-pressed={ed.style.color === c}
                onClick={() => ed.setStyleColor(c)}
              />
            ))}
            {/*
              Reserves room for the recent colours this session hasn't picked
              yet, so the group's width is set by MAX_RECENT_COLORS, not by
              ed.recentColors.length — the one thing in the style bar that
              grows over a session. Without this, each new recent colour
              nudges every group after Color to the right, the same reflow
              class of bug .btn-fixed exists to stop (editor.css).
            */}
            {Array.from({ length: MAX_RECENT_COLORS - ed.recentColors.length }, (_, i) => (
              <span key={`recent-empty-${i}`} class="swatch swatch-empty" aria-hidden="true" />
            ))}
            <label class="swatch swatch-custom" title={t('editorCustomColorLabel')}>
              <input
                type="color"
                aria-label={t('editorCustomColorLabel')}
                value={ed.style.color}
                onChange={(e) => ed.setStyleColor((e.target as HTMLInputElement).value)}
              />
            </label>
            {canPickScreen ? (
              <button
                class="swatch swatch-screen"
                title={t('editorPickScreenColor')}
                aria-label={t('editorPickScreenColor')}
                onClick={pickFromScreen}
              >
                <IconEyedropper size={11} />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {fields.stroke ? (
        <div class="stylebar-group">
          <span class="stylebar-label">{t('editorStyleStroke')}</span>
          <div class="widths">
            {STROKE_WIDTHS.map((w) => (
              <button
                key={w}
                class="width-btn"
                aria-label={`${w * ed.strokeScale}px`}
                aria-pressed={ed.style.strokeWidth === w}
                onClick={() => ed.setStyleStrokeWidth(w)}
              >
                <span class="width-bar" style={{ height: `${strokeBarHeight(w)}px` }} />
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {fields.arrowHead ? (
        <div class="stylebar-group">
          <span class="stylebar-label">{t('editorStyleArrowHead')}</span>
          <div class="widths">
            {ARROW_HEAD_OPTIONS.map((h) => (
              <button
                key={h.id}
                class="shape-btn"
                title={h.label}
                aria-label={h.label}
                aria-pressed={ed.arrowHead === h.id}
                onClick={() => ed.setArrowHead(h.id)}
              >
                <ArrowHeadGlyph head={h.id} />
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {fields.boxShape ? (
        <div class="stylebar-group">
          <span class="stylebar-label">{t('editorStyleShape')}</span>
          {/* Glyphs, not words: four labels overflow the bar on a narrow window. */}
          <div class="widths">
            {BOX_SHAPE_OPTIONS.map((s) => (
              <button
                key={s.id}
                class="shape-btn"
                title={s.label}
                aria-label={s.label}
                aria-pressed={ed.boxShape === s.id}
                onClick={() => ed.setBoxShape(s.id)}
              >
                <BoxShapeGlyph shape={s.id} />
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {fields.fill ? (
        <div class="stylebar-group">
          <span class="stylebar-label">{t('editorStyleFill')}</span>
          <div class="segmented">
            {RECT_FILLS.map((f) => (
              <button
                key={f.label}
                class={`segmented-btn${ed.rectFill === f.fill ? ' is-selected' : ''}`}
                aria-pressed={ed.rectFill === f.fill}
                onClick={() => ed.setRectFill(f.fill)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {fields.shape ? (
        <div class="stylebar-group">
          <span class="stylebar-label">{t('editorStyleShape')}</span>
          <div class="segmented">
            {SPOTLIGHT_SHAPES.map((s) => (
              <button
                key={s.id}
                class={`segmented-btn${ed.spotlightShape === s.id ? ' is-selected' : ''}`}
                aria-pressed={ed.spotlightShape === s.id}
                onClick={() => ed.setSpotlightShape(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {fields.redaction ? (
        <div class="stylebar-group">
          <span class="stylebar-label">{t('editorStyleRedaction')}</span>
          <div class="segmented">
            {BLUR_MODES.map((m) => (
              <button
                key={m.id}
                class={`segmented-btn${ed.blurMode === m.id ? ' is-selected' : ''}`}
                title={m.hint}
                aria-pressed={ed.blurMode === m.id}
                onClick={() => ed.setBlurMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {fields.strength ? (
        <div class="stylebar-group">
          <span class="stylebar-label">{t('editorStyleStrength', [String(ed.blurStrength)])}</span>
          <input
            class="range stylebar-range"
            type="range"
            min={BLUR_STRENGTH_MIN}
            max={BLUR_STRENGTH_MAX}
            step={BLUR_STRENGTH_STEP}
            aria-label={t('editorAriaBlurStrength')}
            aria-valuetext={`${ed.blurStrength}`}
            // Solid fill reads no strength at all (drawBlur, annotations.ts) —
            // disabled rather than hidden, so the group doesn't reflow as the
            // mode segmented control is toggled.
            disabled={ed.blurMode === 'solid'}
            value={ed.blurStrength}
            onInput={(e) => ed.setBlurStrength(Number((e.target as HTMLInputElement).value))}
          />
        </div>
      ) : null}
      {fields.fontSize ? (
        <div class="stylebar-group">
          <span class="stylebar-label">{t('editorStyleSize', [String(ed.style.fontSize)])}</span>
          <input
            class="range stylebar-range"
            type="range"
            min="12"
            max="96"
            step="2"
            aria-label={t('editorAriaSize')}
            value={ed.style.fontSize}
            onInput={(e) => ed.setStyleFontSize(Number((e.target as HTMLInputElement).value))}
          />
        </div>
      ) : null}
    </div>
  );
}

const BLUR_MODES: { id: BlurMode; label: string; hint: string }[] = [
  { id: 'blur', label: t('editorToolBlur'), hint: t('editorBlurModeBlurHint') },
  { id: 'mosaic', label: t('editorBlurModeMosaic'), hint: t('editorBlurModeMosaicHint') },
  { id: 'solid', label: t('editorBlurModeSolid'), hint: t('editorBlurModeSolidHint') },
];

const ARROW_HEAD_OPTIONS: { id: ArrowHead; label: string }[] = [
  { id: 'filled', label: t('editorArrowHeadFilled') },
  { id: 'open', label: t('editorArrowHeadOpen') },
  { id: 'double', label: t('editorArrowHeadDouble') },
  { id: 'dot', label: t('editorArrowHeadDot') },
];

const BOX_SHAPE_OPTIONS: { id: BoxShape; label: string }[] = [
  { id: 'rect', label: t('editorToolRectangle') },
  { id: 'rounded', label: t('editorShapeRounded') },
  { id: 'ellipse', label: t('editorShapeEllipse') },
  { id: 'triangle', label: t('editorShapeTriangle') },
];

/** A short left-to-right arrow in each tip style, drawn like the shape glyphs. */
function ArrowHeadGlyph({ head }: { head: ArrowHead }) {
  const tip = (x: number, dir: 1 | -1) =>
    head === 'dot' ? (
      <circle cx={x} cy="7" r="2.6" class="glyph-solid" />
    ) : head === 'open' ? (
      <path d={`M${x - 5 * dir} 2.5 ${x} 7 ${x - 5 * dir} 11.5`} />
    ) : (
      <path d={`M${x} 7 ${x - 6 * dir} 2.5V11.5Z`} class="glyph-solid" />
    );
  // Wider than the shape glyphs, so two tips leave a visible shaft between them.
  return (
    <svg
      class="shape-glyph"
      width="22"
      height="14"
      viewBox="0 0 22 14"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M2 7H20" />
      {tip(20, 1)}
      {head === 'double' ? tip(2, -1) : null}
    </svg>
  );
}

function BoxShapeGlyph({ shape }: { shape: BoxShape }) {
  return (
    <svg
      class="shape-glyph"
      width="18"
      height="14"
      viewBox="0 0 18 14"
      aria-hidden="true"
      focusable="false"
    >
      {shape === 'ellipse' ? (
        <ellipse cx="9" cy="7" rx="8" ry="6" />
      ) : shape === 'triangle' ? (
        <path d="M9 1 17 13H1Z" />
      ) : (
        <rect x="1" y="1" width="16" height="12" rx={shape === 'rounded' ? 4 : 0} />
      )}
    </svg>
  );
}

const RECT_FILLS: { fill: boolean; label: string }[] = [
  { fill: false, label: t('editorFillNone') },
  { fill: true, label: t('editorFillSolid') },
];

const SPOTLIGHT_SHAPES: { id: SpotlightShape; label: string }[] = [
  { id: 'rect', label: t('editorToolRectangle') },
  { id: 'rounded', label: t('editorShapeRounded') },
  { id: 'ellipse', label: t('editorShapeEllipse') },
];

function isLight(hex: string): boolean {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1], 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 200;
}

function ExportDialog({
  ed,
  onClose,
  onSuccess,
  closing,
}: {
  ed: ReturnType<typeof useEditor>;
  onClose: () => void;
  onSuccess: () => void;
  closing: boolean;
}) {
  const df = ed.settings?.defaultFormat ?? 'png';
  const initialFormat: DialogFormat =
    df === 'pdf' || df === 'png' || df === 'jpeg' || df === 'webp' ? df : 'png';
  const [format, setFormat] = useState<DialogFormat>(initialFormat);
  const [quality, setQuality] = useState(ed.settings?.quality ?? 0.92);
  // Scale is per-export intent: it starts at 100% every time the dialog opens
  // and stays out of "Remember these settings".
  const [targetWidth, setTargetWidth] = useState<number | null>(null);
  // What the Width field displays while the user is typing. null means "follow
  // the derived outW" — set on preset clicks and on commit (blur), so the field
  // never shows stale typed text once a value lands.
  const [widthText, setWidthText] = useState<string | null>(null);
  // Set only when a commit (blur) actually rewrote the typed value — cleared
  // on the next keystroke, so it never outlives the field it explains.
  const [widthNotice, setWidthNotice] = useState<string | null>(null);
  const [filenameBase, setFilenameBase] = useState(ed.defaultFilename());

  const [pdfPageSize, setPdfPageSize] = useState<'a4' | 'letter' | 'full'>(
    ed.settings?.pdfPageSize ?? 'a4',
  );
  const [pdfOrientation, setPdfOrientation] = useState<'portrait' | 'landscape'>(
    ed.settings?.pdfOrientation ?? 'portrait',
  );
  const [pdfMultiPage, setPdfMultiPage] = useState(ed.settings?.pdfMultiPage ?? true);
  const [pdfMargin, setPdfMargin] = useState(ed.settings?.pdfMarginMm ?? 8);
  // Same raw-text-then-commit split as widthText/widthNotice above.
  const [marginText, setMarginText] = useState<string | null>(null);
  const [marginNotice, setMarginNotice] = useState<string | null>(null);
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  // ed.settings is loaded once at editor mount and never refreshes, so a
  // previous export's "Remember these settings" write is invisible to the
  // initial state above. Re-read from storage so a dialog reopened later in
  // the same tab reflects what was actually persisted.
  useEffect(() => {
    let cancelled = false;
    getSettings()
      .then((s) => {
        if (cancelled) return;
        const fmt = s.defaultFormat;
        if (fmt === 'pdf' || fmt === 'png' || fmt === 'jpeg' || fmt === 'webp') setFormat(fmt);
        setQuality(s.quality);
        setPdfPageSize(s.pdfPageSize);
        setPdfOrientation(s.pdfOrientation);
        setPdfMultiPage(s.pdfMultiPage);
        setPdfMargin(s.pdfMarginMm);
      })
      // Same rationale as the swallowed catch in doExport below: the dialog
      // already holds usable values from ed.settings, so there is nothing to
      // recover if the read itself fails.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const isFull = pdfPageSize === 'full';
  const showQuality = format === 'jpeg' || format === 'webp';
  const showPdfOptions = format === 'pdf';
  const ext = format === 'pdf' ? 'pdf' : format === 'jpeg' ? 'jpg' : format;

  const composed = ed.composedSize;
  const outW = targetWidth ?? composed?.w ?? 0;
  const outH = composed ? scaledHeight(composed.w, composed.h, outW) : 0;
  // A shape so extreme that no width fits the canvas caps has nothing to offer:
  // the row would present a range the export cannot honour.
  const showScale =
    format !== 'pdf' && composed !== null && exportWidthCeiling(composed.w, composed.h) >= 1;

  async function doExport() {
    // The Export button disables on the next render once busy is true, and
    // Chrome moves focus to <body> when the focused element is disabled.
    // Focusing the modal first keeps focus inside it, so the modal's
    // stopPropagation still shields window shortcuts (⌘Z, ?) while the
    // export runs.
    modalRef.current?.focus();
    setBusy(true);
    setExportError(null);
    try {
      if (format === 'pdf') {
        const opts: PdfOptions = {
          pageSize: pdfPageSize,
          orientation: pdfOrientation,
          multiPage: pdfMultiPage,
          marginMm: pdfMargin,
        };
        await ed.exportPdf(opts, filenameBase);
      } else {
        await ed.exportImage(format, quality, filenameBase, targetWidth ?? undefined);
      }
      // The export is the action the user asked for. Persisting the choice is a
      // convenience, so it runs after and can never prevent the export.
      if (remember) {
        // The file is already on disk at this point, so there is nothing left
        // for the user to retry — a storage failure here must not look like
        // the export itself failed.
        try {
          await setSettings({
            defaultFormat: format,
            quality,
            pdfPageSize,
            pdfOrientation,
            pdfMultiPage,
            pdfMarginMm: pdfMargin,
          });
        } catch {
          // Swallowed: see comment above.
        }
      }
      onSuccess();
      onClose();
    } catch {
      // Keep the dialog open on failure — there is no other surface for this
      // error, and the fields (scale, format) are right here to adjust and retry.
      setExportError(t('editorExportError'));
    } finally {
      // ed.exporting only covers the export call itself, so it clears before the
      // settings write. This flag spans the whole operation, so the button
      // cannot fire a second export in the gap.
      setBusy(false);
    }
  }

  const modalRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    // Runs on the true mount AND on every later render where `closing` goes
    // back to false without one — a fast reopen (click Export again before
    // the exit timer unmounts it) cancels the close via useExitDelay's own
    // render-phase update, so this SAME component instance survives and a
    // []-only mount effect would never fire again to refocus into it. That
    // used to leave a real keyboard trap: onKeyDown resumes trapping the
    // instant `closing` clears, but nothing had moved focus back inside, so
    // Shift+Tab from outside would suddenly jump into a dialog the user
    // never re-focused into on purpose.
    if (closing) {
      // The dialog stays mounted through its exit animation (useExitDelay),
      // so unmount-time focus restoration would leave focus trapped inside a
      // modal that is only still there to fade out — a shortcut typed right
      // after Escape (⌘S closes, then ? for the shortcut sheet) would be
      // swallowed by this modal's own onKeyDown below instead of reaching
      // the window listener. Restoring the moment closing starts, not at
      // unmount, is what keeps that keystroke free; onKeyDown stops trapping
      // the same moment, for the same reason.
      prevFocusRef.current?.focus?.();
      return;
    }
    prevFocusRef.current = (document.activeElement as HTMLElement | null) ?? null;
    const focusable = modalRef.current ? getFocusable(modalRef.current) : [];
    focusable[0]?.focus();
  }, [closing]);

  return (
    <div class={`modal-backdrop${closing ? ' is-closing' : ''}`} onMouseDown={onClose}>
      <div
        ref={modalRef}
        class={`modal${closing ? ' is-closing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={t('editorExportDialogAria')}
        tabIndex={-1}
        inert={closing}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (closing) return; // let keys bubble normally during the exit fade
          // A modal owns the keyboard while it is open — see ShortcutSheet's onKeyDown.
          e.stopPropagation();
          trapFocus(modalRef.current!, e);
          if (e.key === 'Escape') onClose();
        }}
      >
        <h2 class="modal-title">{t('editorExport')}</h2>

        <div class="field-label">{t('editorFormat')}</div>
        <div class="format-grid">
          {IMAGE_FORMATS.map((f) => (
            <button
              key={f.id}
              class={`format-card${format === f.id ? ' is-selected' : ''}`}
              aria-pressed={format === f.id}
              onClick={() => setFormat(f.id)}
            >
              <span class="format-name">{f.label}</span>
              <span class="format-hint">{f.hint}</span>
            </button>
          ))}
          <button
            class={`format-card${format === 'pdf' ? ' is-selected' : ''}`}
            aria-pressed={format === 'pdf'}
            onClick={() => setFormat('pdf')}
          >
            <span class="format-name">{t('editorFormatPdfLabel')}</span>
            <span class="format-hint">{t('editorFormatPdfHint')}</span>
          </button>
        </div>

        {showScale && composed ? (
          <div class="modal-row">
            <div class="field-label">{t('editorScale')}</div>
            <div class="scale-row">
              <div class="segmented">
                {SCALE_PRESETS.map((p) => {
                  const raw = Math.max(1, Math.round(composed.w * p));
                  const ceiling = exportWidthCeiling(composed.w, composed.h);
                  const exceeds = raw > ceiling;
                  const w = clampTargetWidth(raw, composed.w, composed.h);
                  return (
                    <button
                      key={p}
                      class={`segmented-btn${!exceeds && outW === w ? ' is-selected' : ''}`}
                      aria-pressed={!exceeds && outW === w}
                      disabled={exceeds}
                      title={exceeds ? t('editorPctExceedsLimit', [String(p * 100)]) : undefined}
                      onClick={() => {
                        setTargetWidth(p === 1 ? null : w);
                        setWidthText(null);
                      }}
                    >
                      {p * 100}%
                    </button>
                  );
                })}
              </div>
              <label class="check-label">
                {t('editorWidth')}
                <input
                  class="num-input num-input-wide"
                  type="number"
                  min={minExportWidth(exportWidthCeiling(composed.w, composed.h))}
                  max={exportWidthCeiling(composed.w, composed.h)}
                  value={widthText ?? String(outW)}
                  onInput={(e) => {
                    const raw = (e.target as HTMLInputElement).value;
                    setWidthText(raw);
                    setWidthNotice(null);
                    const n = Number(raw);
                    const ceiling = exportWidthCeiling(composed.w, composed.h);
                    if (Number.isFinite(n) && n >= minExportWidth(ceiling) && n <= ceiling) {
                      setTargetWidth(Math.round(n));
                    }
                  }}
                  onChange={(e) => {
                    const raw = (e.target as HTMLInputElement).value;
                    const n = Number(raw);
                    const ceiling = exportWidthCeiling(composed.w, composed.h);
                    const floor = minExportWidth(ceiling);
                    const clamped = clampTargetWidth(n, composed.w, composed.h);
                    setWidthNotice(
                      !Number.isFinite(n) || n !== clamped
                        ? t('editorWidthClamped', [String(clamped), String(floor), String(ceiling)])
                        : null,
                    );
                    setTargetWidth(clamped);
                    setWidthText(null);
                  }}
                />
                px
              </label>
              <span class="scale-readout">
                {composed.w} × {composed.h} → {outW} × {outH}
              </span>
            </div>
            <p class="field-notice" role="status">
              {widthNotice ?? ''}
            </p>
          </div>
        ) : null}

        {showQuality ? (
          <div class="modal-row">
            <label class="field-label" for="oss-quality">
              {t('editorQuality', [String(Math.round(quality * 100))])}
            </label>
            <input
              id="oss-quality"
              class="range"
              type="range"
              min="0.1"
              max="1"
              step="0.05"
              aria-valuetext={`${Math.round(quality * 100)}%`}
              value={quality}
              onInput={(e) => setQuality(Number((e.target as HTMLInputElement).value))}
            />
          </div>
        ) : null}

        {showPdfOptions ? (
          <>
            <div class="modal-row">
              <div class="field-label">{t('editorPageSize')}</div>
              <div class="segmented">
                <button
                  class={`segmented-btn${pdfPageSize === 'a4' ? ' is-selected' : ''}`}
                  aria-pressed={pdfPageSize === 'a4'}
                  onClick={() => setPdfPageSize('a4')}
                >
                  {t('editorA4')}
                </button>
                <button
                  class={`segmented-btn${pdfPageSize === 'letter' ? ' is-selected' : ''}`}
                  aria-pressed={pdfPageSize === 'letter'}
                  onClick={() => setPdfPageSize('letter')}
                >
                  {t('editorLetter')}
                </button>
                <button
                  class={`segmented-btn${pdfPageSize === 'full' ? ' is-selected' : ''}`}
                  aria-pressed={pdfPageSize === 'full'}
                  onClick={() => setPdfPageSize('full')}
                >
                  {t('editorFull')}
                </button>
              </div>
            </div>
            <div class="modal-row">
              <div class="field-label">{t('editorOrientation')}</div>
              <div class="segmented">
                <button
                  class={`segmented-btn${pdfOrientation === 'portrait' ? ' is-selected' : ''}`}
                  aria-pressed={pdfOrientation === 'portrait'}
                  disabled={isFull}
                  onClick={() => setPdfOrientation('portrait')}
                >
                  {t('editorPortrait')}
                </button>
                <button
                  class={`segmented-btn${pdfOrientation === 'landscape' ? ' is-selected' : ''}`}
                  aria-pressed={pdfOrientation === 'landscape'}
                  disabled={isFull}
                  onClick={() => setPdfOrientation('landscape')}
                >
                  {t('editorLandscape')}
                </button>
              </div>
            </div>
            <div class="modal-row check-row">
              <label class="check-label">
                <input
                  type="checkbox"
                  class="switch"
                  checked={pdfMultiPage && !isFull}
                  disabled={isFull}
                  onChange={(e) => setPdfMultiPage((e.target as HTMLInputElement).checked)}
                />
                {t('editorSplitPages')}
              </label>
              <label class="check-label">
                {t('editorMargin')}
                <input
                  class="num-input"
                  type="number"
                  min={MIN_PDF_MARGIN_MM}
                  max={MAX_PDF_MARGIN_MM}
                  step="1"
                  value={marginText ?? String(pdfMargin)}
                  disabled={isFull}
                  onInput={(e) => {
                    const raw = (e.target as HTMLInputElement).value;
                    setMarginText(raw);
                    setMarginNotice(null);
                    const n = Number(raw);
                    if (Number.isFinite(n) && n >= MIN_PDF_MARGIN_MM && n <= MAX_PDF_MARGIN_MM) {
                      setPdfMargin(n);
                    }
                  }}
                  onChange={(e) => {
                    const raw = (e.target as HTMLInputElement).value;
                    const n = Number(raw);
                    const clamped = clampPdfMargin(n);
                    setMarginNotice(
                      !Number.isFinite(n) || n !== clamped
                        ? t('editorMarginClamped', [
                            String(clamped),
                            String(MIN_PDF_MARGIN_MM),
                            String(MAX_PDF_MARGIN_MM),
                          ])
                        : null,
                    );
                    setPdfMargin(clamped);
                    setMarginText(null);
                  }}
                />
                mm
              </label>
            </div>
            <p class="field-notice" role="status">
              {marginNotice ?? ''}
            </p>
            {isFull ? <p class="pdf-hint">{t('editorFullPdfHint')}</p> : null}
          </>
        ) : null}

        <div class="modal-row">
          <label class="field-label" for="oss-filename">
            {t('editorFilename')}
          </label>
          <div class="filename-row">
            <input
              id="oss-filename"
              class="filename-input"
              type="text"
              value={filenameBase}
              onInput={(e) => setFilenameBase((e.target as HTMLInputElement).value)}
            />
            <span class="filename-ext">.{ext}</span>
          </div>
        </div>

        {exportError ? (
          <p class="export-error" role="alert">
            {exportError}
          </p>
        ) : null}

        {busy ? (
          // Real per-page progress for the multi-page PDF path (pdf.ts's own
          // page loop reports it — see useEditor's exportProgress); an
          // honest indeterminate spinner everywhere else, since PNG/JPEG/WebP
          // and the single-page/full PDF paths are one synchronous call with
          // no stage to report — a bar animating through invented numbers
          // there would be a lie told in CSS.
          <div class="export-progress" role="status">
            {ed.exportProgress ? (
              <>
                <span class="export-progress-bar-track">
                  <progress
                    class="export-progress-bar"
                    value={ed.exportProgress.page}
                    max={ed.exportProgress.total}
                  />
                </span>
                <span>
                  {t('editorExportingPage', [
                    String(ed.exportProgress.page),
                    String(ed.exportProgress.total),
                  ])}
                </span>
              </>
            ) : (
              <>
                <span class="spinner" aria-hidden="true" />
                <span>{t('editorExporting')}</span>
              </>
            )}
          </div>
        ) : null}

        <div class="modal-actions">
          <label class="check-label">
            <input
              type="checkbox"
              class="switch"
              checked={remember}
              onChange={(e) => setRemember((e.target as HTMLInputElement).checked)}
            />
            {t('editorRememberSettings')}
          </label>
          <span class="modal-actions-spacer" />
          <button class="text-btn" onClick={onClose}>
            {t('editorCancel')}
          </button>
          <button
            class="btn-primary btn-fixed-export"
            onClick={doExport}
            disabled={ed.exporting || busy}
          >
            {ed.exporting ? t('editorExporting') : t('editorExport')}
          </button>
        </div>
      </div>
    </div>
  );
}

function ImportConfirm({
  name,
  count,
  onConfirm,
  onCancel,
  closing,
}: {
  name: string;
  count: number;
  onConfirm: () => void;
  onCancel: () => void;
  closing: boolean;
}) {
  const modalRef = useRef<HTMLDivElement>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    // See ExportDialog's own consolidated focus effect for why this must
    // re-run on any closing -> not-closing edge, not just the true mount —
    // a fast reopen survives as the same instance under useExitDelay.
    if (closing) {
      prevFocusRef.current?.focus?.();
      return;
    }
    prevFocusRef.current = (document.activeElement as HTMLElement | null) ?? null;
    const focusable = modalRef.current ? getFocusable(modalRef.current) : [];
    focusable[0]?.focus();
  }, [closing]);

  return (
    <div class={`modal-backdrop${closing ? ' is-closing' : ''}`} onMouseDown={onCancel}>
      <div
        ref={modalRef}
        class={`modal${closing ? ' is-closing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={t('editorReplaceImage')}
        tabIndex={-1}
        inert={closing}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (closing) return; // let keys bubble normally during the exit fade
          // A modal owns the keyboard while it is open — see ShortcutSheet's onKeyDown.
          e.stopPropagation();
          trapFocus(modalRef.current!, e);
          if (e.key === 'Escape') onCancel();
        }}
      >
        <h2 class="modal-title">{t('editorReplaceImageTitle')}</h2>
        <p class="modal-text">{t('editorReplaceImageBody', [name, annotationCount(count)])}</p>
        <div class="modal-actions">
          <span class="modal-actions-spacer" />
          <button class="text-btn" onClick={onCancel}>
            {t('editorCancel')}
          </button>
          <button class="btn-primary" onClick={onConfirm}>
            {t('editorReplace')}
          </button>
        </div>
      </div>
    </div>
  );
}

function TextOverlay({ ed }: { ed: ReturnType<typeof useEditor> }) {
  const id = ed.textEdit!.id;
  const pos = ed.textOverlayPos(id);
  const ann = ed.annotations.find((a) => a.id === id && a.type === 'text');
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);

  if (!pos || !ann || ann.type !== 'text') return null;

  return (
    <textarea
      ref={ref}
      class="text-overlay"
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        fontSize: `${pos.fontSize}px`,
        lineHeight: 1.25,
        width: `${Math.max(60, pos.width + 12)}px`,
        height: `${Math.max(pos.fontSize * 1.4, pos.height + 4)}px`,
      }}
      value={ann.text}
      placeholder={t('editorTypePlaceholder')}
      onInput={(e) => ed.updateText(id, (e.target as HTMLTextAreaElement).value)}
      onBlur={() => ed.finishText(id)}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
          e.preventDefault();
          // The blur is what commits the text. Focus then goes back to the
          // canvas rather than to <body>, which is where it lands otherwise —
          // and <body> is 18 Tab presses away from the canvas.
          (e.target as HTMLTextAreaElement).blur();
          ed.canvasRef.current?.focus();
        }
      }}
    />
  );
}

function EmptyState() {
  const [failed, setFailed] = useState(false);

  // openPopup lands in Chrome 127+ and still refuses in some window states, so
  // the fallback line is the guaranteed path rather than a nicety.
  function openPopup() {
    try {
      const result = chrome.action?.openPopup?.();
      if (result && typeof result.then === 'function') {
        result.catch(() => setFailed(true));
      } else if (!chrome.action?.openPopup) {
        setFailed(true);
      }
    } catch {
      setFailed(true);
    }
  }

  return (
    <div class="overlay-msg">
      <div class="empty">
        <div class="empty-icon" aria-hidden="true">
          <IconImage size={40} />
        </div>
        <h2>{t('editorNothingToEdit')}</h2>
        <p>{t('editorCaptureHint')}</p>
        <p class="empty-alt">{t('editorDropHint')}</p>
        <button class="btn-primary empty-cta" onClick={openPopup}>
          {t('editorCapturePage')}
        </button>
        {failed ? <p class="empty-fallback">{t('editorOpenExtensionIcon')}</p> : null}
      </div>
    </div>
  );
}

/**
 * The tool rail's overflow: every TOOL_LIST member not in PRIMARY_TOOLS
 * (OVERFLOW_TOOLS). Popover mechanics mirror ZoomMenu's: capture-phase keys so
 * the editor's window shortcuts stay out, Escape restores the trigger, Tab
 * closes and moves on.
 */
function MoreTools({
  ed,
  rail,
  dragToolRef,
  onDragStart,
  onDragEnd,
  onRemove,
  onReset,
}: {
  ed: ReturnType<typeof useEditor>;
  rail: readonly Tool[];
  dragToolRef: { current: Tool | null };
  onDragStart: (e: DragEvent, id: Tool) => void;
  onDragEnd: () => void;
  /** A rail tool dropped on this button leaves the rail for this menu. */
  onRemove: (id: Tool) => void;
  onReset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [dropHere, setDropHere] = useState(false);
  // A tool dragged out of this menu leaves it on drop, taking its dragend
  // handler with it, so the rail changing is what closes the menu.
  useEffect(() => setOpen(false), [rail]);
  const { mounted, closing } = useExitDelay(open, DUR_MID);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const overflow: ToolDef[] = overflowTools(rail)
    .filter((id) => id !== 'stitch' || ed.hasStitchStrips)
    .map((id) => TOOL_LIST.find((x) => x.id === id)!);
  const active = overflow.find((x) => x.id === ed.tool) ?? null;

  useLayoutEffect(() => {
    if (!open) return;
    const popover = popoverRef.current;
    // position: fixed, placed beside the trigger by hand: the rail scrolls,
    // and its overflow would clip an absolutely positioned child at the
    // rail's 48px edge (see .more-popover in editor.css). Clamped so a short
    // window still shows the whole menu.
    const trig = triggerRef.current;
    if (popover && trig) {
      const r = trig.getBoundingClientRect();
      const top = Math.max(8, Math.min(r.top, window.innerHeight - popover.offsetHeight - 8));
      popover.style.top = `${top}px`;
      const left = Math.max(8, Math.min(r.right + 10, window.innerWidth - popover.offsetWidth - 8));
      popover.style.left = `${left}px`;
    }
    const items = popover ? getFocusable(popover) : [];
    items[0]?.focus();
    if (popover) syncRovingTabIndex(popover, items[0]);

    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onFocusIn = () => {
      if (popover) syncRovingTabIndex(popover, document.activeElement as HTMLElement | null);
    };
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (e.key === 'Tab') {
        setOpen(false);
        return;
      }
      if (
        popover &&
        (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End')
      ) {
        arrowNav(popover, e);
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey, true);
    popover?.addEventListener('focusin', onFocusIn);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey, true);
      popover?.removeEventListener('focusin', onFocusIn);
    };
  }, [open]);

  return (
    <div class="more-tools" ref={wrapRef}>
      <button
        ref={triggerRef}
        class={`tool-btn${active ? ' is-active' : ''}`}
        title={t('editorMoreTools')}
        disabled={!ed.hasImage}
        aria-label={active ? `${t('editorMoreTools')}: ${active.label}` : t('editorMoreTools')}
        aria-haspopup="menu"
        aria-expanded={open}
        data-drop={dropHere ? 'into' : undefined}
        onClick={() => setOpen((v) => !v)}
        onDragOver={(e) => {
          const id = dragToolRef.current;
          if (!id || !rail.includes(id) || rail.length <= 1) return;
          e.preventDefault();
          setDropHere(true);
        }}
        onDragLeave={() => setDropHere(false)}
        onDrop={(e) => {
          const id = dragToolRef.current;
          setDropHere(false);
          if (!id || !rail.includes(id)) return;
          e.preventDefault();
          onRemove(id);
          onDragEnd();
        }}
      >
        {/* An armed overflow tool shows itself here, so the rail never hides
            the active tool behind three dots. */}
        {active ? <ToolIcon id={active.id} /> : <IconMore />}
        <span class="tool-label">{active ? active.label : t('editorMoreTools')}</span>
      </button>
      {mounted ? (
        <div
          class={`more-popover${closing ? ' is-closing' : ''}`}
          role="menu"
          aria-orientation="vertical"
          ref={popoverRef}
          inert={closing}
        >
          {overflow.map((x) => (
            <button
              key={x.id}
              class="more-item"
              role="menuitemradio"
              aria-checked={ed.tool === x.id}
              tabIndex={-1}
              draggable
              onDragStart={(e) => onDragStart(e, x.id)}
              onDragEnd={() => {
                onDragEnd();
                setOpen(false);
              }}
              onClick={() => {
                ed.setTool(x.id);
                setOpen(false);
                triggerRef.current?.focus();
              }}
            >
              <ToolIcon id={x.id} />
              <span>{x.label}</span>
              <kbd>{x.shortcut}</kbd>
            </button>
          ))}
          <div class="more-separator" role="separator" />
          <div class="more-hint" role="none">
            {t('editorToolbarHint')}
          </div>
          {isDefaultRail(rail) ? null : (
            <>
              <button
                class="more-item"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  onReset();
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
              >
                <span>{t('editorToolbarReset')}</span>
              </button>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

function ToolIcon({ id }: { id: Tool }) {
  switch (id) {
    case 'select':
      return <IconSelect />;
    case 'rect':
      return <IconRectangle />;
    case 'arrow':
      return <IconArrow />;
    case 'line':
      return <IconLine />;
    case 'pen':
      return <IconPen />;
    case 'highlight':
      return <IconHighlight />;
    case 'step':
      return <IconStep />;
    case 'text':
      return <IconText />;
    case 'blur':
      return <IconBlur />;
    case 'spotlight':
      return <IconSpotlight />;
    case 'eyedropper':
      return <IconEyedropper />;
    case 'crop':
      return <IconCrop />;
    case 'cut':
      return <IconCut />;
    case 'stitch':
      return <IconStitch />;
  }
}

/** The "$1 annotation(s)" phrase, the plural pair keyboard.ts's live region also uses. */
function annotationCount(n: number): string {
  return t(n === 1 ? 'editorAnnotationCountOne' : 'editorAnnotationCountOther', [String(n)]);
}

/** The "$1 cut(s)" phrase, draftSummary's own plural pair. */
function cutCount(n: number): string {
  return t(n === 1 ? 'editorCutCountOne' : 'editorCutCountOther', [String(n)]);
}

/** What a stored draft holds, for the restore pill: annotations, cuts, or both. */
function draftSummary(draft: Draft): string {
  const parts: string[] = [];
  if (draft.annotations.length > 0) parts.push(annotationCount(draft.annotations.length));
  if (draft.bands.length > 0) parts.push(cutCount(draft.bands.length));
  return parts.join(', ');
}

function hintForTool(tool: Tool): string {
  switch (tool) {
    case 'rect':
      return t('editorHintRect');
    case 'arrow':
      return t('editorHintArrow');
    case 'line':
      return t('editorHintLine');
    case 'pen':
      return t('editorHintPen');
    case 'highlight':
      return t('editorHintHighlight');
    case 'step':
      return t('editorHintStep');
    case 'text':
      return t('editorHintText');
    case 'blur':
      return t('editorHintBlur');
    case 'spotlight':
      return t('editorHintSpotlight');
    case 'crop':
      return t('editorHintCrop');
    case 'cut':
      return t('editorHintCut');
    case 'stitch':
      return t('editorHintStitch');
    case 'eyedropper':
      return t('editorHintEyedropper');
    case 'select':
      return t('editorHintSelect');
  }
}
