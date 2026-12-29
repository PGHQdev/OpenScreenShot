/**
 * The "ink viewfinder" brand mark — same artwork as the toolbar icon
 * (scripts/generate-icons.mjs and media/brand-mark.svg). Brand colors are
 * fixed, not themed: the mark is the paper tile in both light and dark UI.
 */
export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 128 128" aria-hidden="true">
      <defs>
        <linearGradient id="of-tile" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#FFFFFF" />
          <stop offset="1" stop-color="#F2F1EE" />
        </linearGradient>
        <radialGradient id="of-shutter" cx="0.35" cy="0.3" r="0.75">
          <stop offset="0" stop-color="#FF6E5A" />
          <stop offset="1" stop-color="#E24330" />
        </radialGradient>
      </defs>
      <path
        d="M40 4 L88 4 C114 4 124 14 124 40 L124 88 C124 114 114 124 88 124 L40 124 C14 124 4 114 4 88 L4 40 C4 14 14 4 40 4 Z"
        fill="url(#of-tile)"
      />
      <path
        d="M40 5.5 L88 5.5 C112.5 5.5 122.5 15.5 122.5 40 L122.5 88 C122.5 112.5 112.5 122.5 88 122.5 L40 122.5 C15.5 122.5 5.5 112.5 5.5 88 L5.5 40 C5.5 15.5 15.5 5.5 40 5.5 Z"
        fill="none"
        stroke="#FFFFFF"
        stroke-width="1.5"
        opacity="0.9"
      />
      <path
        d="M40 4 L88 4 C114 4 124 14 124 40 L124 88 C124 114 114 124 88 124 L40 124 C14 124 4 114 4 88 L4 40 C4 14 14 4 40 4 Z"
        fill="none"
        stroke="#1D1D1F"
        stroke-width="1.5"
        opacity="0.12"
      />
      <g
        stroke="#1D1D1F"
        stroke-width="10"
        stroke-linecap="round"
        stroke-linejoin="round"
        fill="none"
      >
        <path d="M28 48 V39 A11 11 0 0 1 39 28 H48" />
        <path d="M80 28 H89 A11 11 0 0 1 100 39 V48" />
        <path d="M100 80 V89 A11 11 0 0 1 89 100 H80" />
        <path d="M48 100 H39 A11 11 0 0 1 28 89 V80" />
      </g>
      <circle cx="64" cy="64" r="14" fill="url(#of-shutter)" />
    </svg>
  );
}
