import type { MetadataRoute } from "next";
import { APP_BG } from "@/lib/appIcon";
import { FILE_EXTENSION, FILE_MIME } from "@/lib/fileAccess";

/**
 * Web app manifest. `file_handlers` makes the installed app (Chromium desktop) the handler for
 * .captable files; page.tsx picks them up through `window.launchQueue`. Next's Manifest type
 * doesn't know `file_handlers` yet, hence the widened type.
 */
export default function manifest(): MetadataRoute.Manifest {
  const m: MetadataRoute.Manifest & {
    file_handlers: {
      action: string;
      accept: Record<string, string[]>;
      icons?: { src: string; sizes: string; type: string }[];
    }[];
  } = {
    id: "/",
    name: "Cap Table Simulator",
    short_name: "Cap Table",
    description: "Simulate cap tables for startups with drag-and-drop modules",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: APP_BG,
    theme_color: APP_BG,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    file_handlers: [
      {
        action: "/",
        accept: { [FILE_MIME]: [FILE_EXTENSION] },
        // Windows/ChromeOS use this for .captable files in the file manager.
        icons: [{ src: "/icons/file-256.png", sizes: "256x256", type: "image/png" }],
      },
    ],
  };
  return m;
}
