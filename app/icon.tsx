import { appIcon } from "@/lib/appIcon";

// A multiple of 16, so the browser scales it down to a sharp 16 px tab icon.
export const size = { width: 64, height: 64 };
export const contentType = "image/png";

export default function Icon() {
  return appIcon(64, { favicon: true });
}
