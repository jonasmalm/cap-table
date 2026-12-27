import { ImageResponse } from "next/og";

/** App colours (dark theme), shared by the icons and the web app manifest. */
export const APP_BG = "#0a0a0a";
const BARS = ["#1e6091", "#168aad", "#52b69a", "#99d98c", "#d9ed92"];

/**
 * The app icon: rising bars in the module colours, like columns of a cap table.
 * `safeZone` shrinks the artwork into the centre 80% for maskable (adaptive) icons.
 */
export function appIcon(size: number, { safeZone = false, rounded = false } = {}) {
  const inner = size * (safeZone ? 0.56 : 0.7);
  const gap = inner * 0.05;
  const barWidth = (inner - gap * (BARS.length - 1)) / BARS.length;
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
          borderRadius: rounded ? size * 0.2 : 0,
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-end", width: inner, height: inner, gap }}>
          {BARS.map((color, i) => (
            <div key={color} style={{ width: barWidth, height: inner * (0.3 + (0.7 * i) / (BARS.length - 1)), background: color }} />
          ))}
        </div>
      </div>
    ),
    { width: size, height: size }
  );
}

/**
 * Icon for .captable files in the OS file manager: a page with a folded corner and the app's
 * bars. Transparent around the page, like the OS's own document icons.
 */
export function fileIcon(size: number) {
  const pageW = size * 0.72;
  const pageH = size * 0.9;
  const fold = pageW * 0.28;
  const inner = pageW * 0.62;
  const gap = inner * 0.06;
  const barWidth = (inner - gap * (BARS.length - 1)) / BARS.length;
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
            clipPath: `polygon(0 0, ${pageW - fold}px 0, 100% ${fold}px, 100% 100%, 0 100%)`,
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
          <div style={{ display: "flex", alignItems: "flex-end", width: inner, height: inner, gap }}>
            {BARS.map((color, i) => (
              <div key={color} style={{ width: barWidth, height: inner * (0.3 + (0.7 * i) / (BARS.length - 1)), background: color }} />
            ))}
          </div>
        </div>
      </div>
    ),
    { width: size, height: size }
  );
}
