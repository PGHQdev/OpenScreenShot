/** SF Symbols-style line icons on a 24x24 grid: 1.8px stroke, round cap/join,
 * no bundled icon font or network. Visual language follows site/src/lib/icons.ts.
 * Existing semantic exports keep every control and accessible label intact.
 */
export interface IconProps {
  size?: number;
}

function SfIcon({ size = 20, children }: IconProps & { children: preact.ComponentChildren }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width={1.8}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export function IconSelect(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M5 3l6.5 16 2.2-6.3 6.3-2.2L5 3z" />
      <path d="M13.7 12.7L18 17" />
    </SfIcon>
  );
}

export function IconRectangle(props: IconProps) {
  return (
    <SfIcon {...props}>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <path d="M3 9h18" />
    </SfIcon>
  );
}

export function IconArrow(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M7 17L17 7M8 7h9v9" />
    </SfIcon>
  );
}

export function IconLine(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M5 19L19 5" />
      <circle cx="5" cy="19" r="1.4" />
      <circle cx="19" cy="5" r="1.4" />
    </SfIcon>
  );
}

export function IconPen(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M15.5 4.5l4 4L8.5 19.5l-5 1 1-5L15.5 4.5z" />
      <path d="M13.5 6.5l4 4" />
    </SfIcon>
  );
}

export function IconHighlight(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M14.5 4.5l5 5L11 18H6v-5l8.5-8.5z" />
      <path d="M13.5 6.5l4 4M4 20.5h16" />
    </SfIcon>
  );
}

export function IconStep(props: IconProps) {
  return (
    <SfIcon {...props}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
      <path d="M10.5 9.5l2-1.5v7M9.5 15.5h5" />
    </SfIcon>
  );
}

export function IconText(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M5 6.5h14M12 6.5V19M9.5 19h5" />
    </SfIcon>
  );
}

export function IconBlur(props: IconProps) {
  return (
    <SfIcon {...props}>
      <rect x="5" y="5" width="14" height="14" rx="3" />
      <path d="M2 9h1.5M2 15h1.5M20.5 9H22M20.5 15H22M9 2v1.5M15 2v1.5M9 20.5V22M15 20.5V22" />
    </SfIcon>
  );
}

export function IconSpotlight(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3" />
      <circle cx="12" cy="12" r="3" />
    </SfIcon>
  );
}

export function IconEyedropper(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M17.8 3.7a1.9 1.9 0 0 1 2.7 2.7l-1.6 1.6-2.7-2.7 1.6-1.6z" />
      <path d="M15.6 6.7l1.7 1.7-8.3 8.3-3.5.8.8-3.5 8.3-8.3z" />
      <path d="M5 20.5h14" />
    </SfIcon>
  );
}

export function IconCrop(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14" />
    </SfIcon>
  );
}

export function IconCut(props: IconProps) {
  return (
    <SfIcon {...props}>
      <circle cx="6" cy="6" r="2.5" />
      <circle cx="6" cy="18" r="2.5" />
      <path d="M8 7.8L20 18M8 16.2L20 6" />
    </SfIcon>
  );
}

export function IconMore(props: IconProps) {
  return (
    <SfIcon {...props}>
      <circle cx="5" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.3" fill="currentColor" stroke="none" />
    </SfIcon>
  );
}

export function IconImage(props: IconProps) {
  return (
    <SfIcon {...props}>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="M4 17l5-5 3.5 3.5 3-3 4.5 4.5" />
    </SfIcon>
  );
}

export function IconAlert(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M10.3 4.3a2 2 0 0 1 3.4 0l7.1 12.3a2 2 0 0 1-1.7 3H4.9a2 2 0 0 1-1.7-3L10.3 4.3z" />
      <path d="M12 9.5v4M12 16.8h.01" />
    </SfIcon>
  );
}

export function IconUndo(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M9 7L4 12l5 5" />
      <path d="M4 12h10a5 5 0 0 1 0 10h-2" />
    </SfIcon>
  );
}

export function IconRedo(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M15 7l5 5-5 5" />
      <path d="M20 12H10a5 5 0 0 0 0 10h2" />
    </SfIcon>
  );
}

export function IconTrash(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M10 11v6M14 11v6" />
    </SfIcon>
  );
}

export function IconLayers(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M12 3l9 5-9 5-9-5 9-5z" />
      <path d="M3 12l9 5 9-5M3 16l9 5 9-5" />
    </SfIcon>
  );
}

export function IconHistory(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6M3.5 5v4h4" />
      <path d="M12 7.5V12l3 2" />
    </SfIcon>
  );
}

export function IconStar(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8L12 3.5z" />
    </SfIcon>
  );
}

export function IconBolt(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M13 2.5L5.5 13.5H11l-.5 8 8-11H13l0-8z" />
    </SfIcon>
  );
}

export function IconPalette(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M12 3a9 9 0 1 0 0 18h1.2a2 2 0 0 0 1.5-3.3 1.8 1.8 0 0 1 1.4-2.9H18a3 3 0 0 0 3-3A9 9 0 0 0 12 3z" />
      <circle cx="7.5" cy="11" r="1" fill="currentColor" stroke="none" />
      <circle cx="10" cy="7.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="14.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="17" cy="11" r="1" fill="currentColor" stroke="none" />
    </SfIcon>
  );
}

export function IconKeyboard(props: IconProps) {
  return (
    <SfIcon {...props}>
      <rect x="2.5" y="5.5" width="19" height="13" rx="2.5" />
      <path d="M6 9.5h.01M9.5 9.5h.01M13 9.5h.01M16.5 9.5h.01M6 13h.01M9.5 13h.01M13 13h.01M16.5 13h.01M8 16h8" />
    </SfIcon>
  );
}

export function IconTimer(props: IconProps) {
  return (
    <SfIcon {...props}>
      <circle cx="12" cy="13" r="8" />
      <path d="M12 9v4l2.5 1.5M9.5 2.5h5M12 2.5V5" />
    </SfIcon>
  );
}

export function IconCopy(props: IconProps) {
  return (
    <SfIcon {...props}>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </SfIcon>
  );
}

export function IconDownload(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M12 3v12M7.5 10.5L12 15l4.5-4.5M4 18.5h16" />
    </SfIcon>
  );
}

export function IconChevronRight(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M9 5l7 7-7 7" />
    </SfIcon>
  );
}

export function IconPictureInPicture(props: IconProps) {
  return (
    <SfIcon {...props}>
      <rect x="3" y="4" width="18" height="16" rx="2.5" />
      <rect x="12" y="11" width="7" height="7" rx="1.5" />
    </SfIcon>
  );
}

export function IconChevronDown(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M5 9l7 7 7-7" />
    </SfIcon>
  );
}

export function IconPage(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z" />
      <path d="M14 3v5h5M8.5 13h7M8.5 16.5h5" />
    </SfIcon>
  );
}

export function IconGift(props: IconProps) {
  return (
    <SfIcon {...props}>
      <rect x="3.5" y="9" width="17" height="11" rx="2" />
      <path d="M3 9h18v3H3zM12 9v11M12 9S9 3.5 7 5.5 9 9 12 9zM12 9s3-5.5 5-3.5S15 9 12 9z" />
    </SfIcon>
  );
}

export function IconVisible(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" />
      <circle cx="12" cy="12" r="2.8" />
    </SfIcon>
  );
}

export function IconRegion(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" />
    </SfIcon>
  );
}

export function IconRecordDot(props: IconProps) {
  return (
    <SfIcon {...props}>
      <circle cx="12" cy="12" r="7.5" fill="currentColor" stroke="none" />
    </SfIcon>
  );
}

export function IconGear(props: IconProps) {
  return (
    <SfIcon {...props}>
      <circle cx="12" cy="12" r="7.2" />
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6" />
    </SfIcon>
  );
}

export function IconCoffee(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8z" />
      <path d="M17 9.5h1.5a2.5 2.5 0 0 1 0 5H17M7 4v1.5M11 3.5V5M15 4v1.5M3 21h16" />
    </SfIcon>
  );
}

export function IconBack(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M19 12H5M11 6l-6 6 6 6" />
    </SfIcon>
  );
}

export function IconPlay(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M8 5.5l11 6.5-11 6.5v-13z" />
    </SfIcon>
  );
}

export function IconPause(props: IconProps) {
  return (
    <SfIcon {...props}>
      <rect x="6.5" y="5" width="3.5" height="14" rx="1.2" fill="currentColor" stroke="none" />
      <rect x="14" y="5" width="3.5" height="14" rx="1.2" fill="currentColor" stroke="none" />
    </SfIcon>
  );
}

export function IconDisplay(props: IconProps) {
  return (
    <SfIcon {...props}>
      <rect x="2.5" y="4" width="19" height="13" rx="2" />
      <path d="M8.5 20.5h7M12 17v3.5" />
    </SfIcon>
  );
}

export function IconCamera(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M3 8.5A2 2 0 0 1 5 6.5h2l1.3-2h7.4l1.3 2h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9z" />
      <circle cx="12" cy="13" r="3.5" />
    </SfIcon>
  );
}

export function IconMic(props: IconProps) {
  return (
    <SfIcon {...props}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6" />
    </SfIcon>
  );
}

export function IconGlobe(props: IconProps) {
  return (
    <SfIcon {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18z" />
    </SfIcon>
  );
}

export function IconCode(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M8.5 7L4 12l4.5 5M15.5 7L20 12l-4.5 5M13.5 4.5l-3 15" />
    </SfIcon>
  );
}

export function IconShield(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M12 3l8 3v5.5c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10V6l8-3z" />
      <path d="M8.8 12l2.2 2.2 4.2-4.4" />
    </SfIcon>
  );
}

export function IconEyeOff(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M3 3l18 18M10.6 6.2A10 10 0 0 1 12 6c5.5 0 9.5 6 9.5 6a15 15 0 0 1-3 3.6M6.4 8.1A15.5 15.5 0 0 0 2.5 12S6.5 18 12 18a9.6 9.6 0 0 0 3.4-.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </SfIcon>
  );
}

export function IconZoom(props: IconProps) {
  return (
    <SfIcon {...props}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L21 21M8 10.5h5M10.5 8v5" />
    </SfIcon>
  );
}

export function IconPencil(props: IconProps) {
  return (
    <SfIcon {...props}>
      <path d="M4 20l1-4.5L16 4.5a2.1 2.1 0 0 1 3 3L8 18.5 4 20z" />
      <path d="M14 6.5l3.5 3.5" />
    </SfIcon>
  );
}
