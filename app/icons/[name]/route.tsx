import { appIcon, fileIcon } from "@/lib/appIcon";

/** Stable PNG URLs for the web app manifest: /icons/icon-192.png etc. Rendered at build time. */
const ICONS: Record<string, { size: number; maskable?: boolean; file?: boolean }> = {
  "icon-192.png": { size: 192 },
  "icon-512.png": { size: 512 },
  "icon-maskable-512.png": { size: 512, maskable: true },
  // .captable document icon, shown by the OS for files the installed app handles.
  "file-256.png": { size: 256, file: true },
};

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(ICONS).map((name) => ({ name }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const icon = ICONS[(await params).name];
  if (!icon) return new Response("Not found", { status: 404 });
  return icon.file ? fileIcon(icon.size) : appIcon(icon.size, { safeZone: icon.maskable });
}
