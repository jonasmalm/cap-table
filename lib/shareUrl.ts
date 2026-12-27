/**
 * Share links (Save ▾ → Copy sharable link) carry the table in the URL hash:
 * `#d=<base64url(deflate-raw(minified JSON))>`. The app opens it and then strips it from the
 * address bar; it is not kept in sync while editing. The hash never reaches the server. The JSON is the same v1 file format as a saved file, so
 * its `version` field lets the link format evolve along with it.
 */

export const HASH_PREFIX = "#d=";
/** Longer links get mangled by chat/email clients: Copy sharable link refuses past this. */
export const MAX_SHARE_HASH_LENGTH = 8000;

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** JSON → full hash string, including the `#d=` prefix. */
export async function encodeShareHash(json: string): Promise<string> {
  const compressed = await pipe(new TextEncoder().encode(json), new CompressionStream("deflate-raw"));
  return HASH_PREFIX + toBase64Url(compressed);
}

/** Hash string → JSON, or null if the hash isn't a share link. Throws on a corrupt payload. */
export async function decodeShareHash(hash: string): Promise<string | null> {
  if (!hash.startsWith(HASH_PREFIX)) return null;
  const payload = hash.slice(HASH_PREFIX.length);
  if (!payload) return null;
  const bytes = await pipe(fromBase64Url(payload), new DecompressionStream("deflate-raw"));
  return new TextDecoder().decode(bytes);
}
