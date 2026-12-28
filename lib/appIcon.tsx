import { ImageResponse } from "next/og";

/** App colours (dark theme), shared by the icons and the web app manifest. */
export const APP_BG = "#0a0a0a";

const FOUNDERS = "#168aad";
const EARLIER = "#99d98c";
const NEWEST = "#d9ed92";

/**
 * The mark: a cap table over three rounds. Founders (blue) shrink as investors stack on top.
 * Block heights are in units of a 14 × 14 grid, listed top to bottom: columns are 4 wide and all
 * gaps are 1. With a 1-unit margin that is a 16 × 16 grid, so the favicon lands on whole pixels.
 */
const MARK_UNITS = 14;
const ROUNDS: { color: string; units: number }[][] = [
  [{ color: FOUNDERS, units: 14 }],
  [
    { color: EARLIER, units: 4 },
    { color: FOUNDERS, units: 9 },
  ],
  [
    { color: NEWEST, units: 4 },
    { color: EARLIER, units: 3 },
    { color: FOUNDERS, units: 5 },
  ],
];

/** The mark at roughly `target` px, rounded to a whole number of pixels per unit so edges stay sharp. */
function Mark({ target }: { target: number }) {
  const unit = Math.max(1, Math.round(target / MARK_UNITS));
  return (
    <div style={{ display: "flex", gap: unit }}>
      {ROUNDS.map((blocks, i) => (
        <div key={i} style={{ display: "flex", flexDirection: "column", gap: unit }}>
          {blocks.map(({ color, units }, j) => (
            <div key={j} style={{ width: unit * 4, height: unit * units, background: color }} />
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * The app icon. `safeZone` shrinks the mark into the centre 80% for maskable (adaptive) icons;
 * `favicon` rounds the tile and lets the mark fill it, so it reads at 16 px.
 */
export function appIcon(size: number, { safeZone = false, favicon = false } = {}) {
  const target = size * (favicon ? MARK_UNITS / 16 : safeZone ? 0.56 : 0.68);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: APP_BG,
          borderRadius: favicon ? size * 0.2 : 0,
        }}
      >
        <Mark target={target} />
      </div>
    ),
    { width: size, height: size }
  );
}

/**
 * Icon for .captable files in the OS file manager: a page with a folded corner and the app's
 * mark. Transparent around the page, like the OS's own document icons.
 */
export function fileIcon(size: number) {
  const pageW = size * 0.72;
  const pageH = size * 0.9;
  const fold = pageW * 0.28;
  const radius = size * 0.04;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div
          style={{
            position: "relative",
            width: pageW,
            height: pageH,
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "center",
            paddingBottom: pageH * 0.14,
            background: APP_BG,
            borderRadius: radius,
            // In px: ImageResponse resolves % here against the whole image, not the page.
            clipPath: `polygon(0px 0px, ${pageW - fold}px 0px, ${pageW}px ${fold}px, ${pageW}px ${pageH}px, 0px ${pageH}px)`,
          }}
        >
          {/* folded corner */}
          <div
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              width: fold,
              height: fold,
              background: "linear-gradient(to bottom left, transparent 50%, #3a3a3a 50%)",
            }}
          />
          <Mark target={pageW * 0.62} />
        </div>
      </div>
    ),
    { width: size, height: size }
  );
}
