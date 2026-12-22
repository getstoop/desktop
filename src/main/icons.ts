import { nativeImage } from "electron";
import { type Fetch, isFileId } from "./probe";

// Server icons, as the app's own pages draw them.
//
// Main fetches an icon the way it probes the server (the same fetch, from
// the same origin: through the server's own session once it is in the
// list), checks it is the PNG the server says it is, and hands the pages a
// small copy as a data URL. No page of the
// app ever loads anything from a server, so no content-security policy
// names one, and what reaches a page is an image this process encoded.
//
// A file's bytes never change under its id, so an icon is fetched once
// per run and kept by its address. One that fails is not kept: the next
// probe that names it asks again, and until then the page draws the
// server's initial.

// The server stores a square 512 px PNG. Twice that edge, and its upload
// cap, are the most this reads or decodes.
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_EDGE = 1024;
// The largest tile is 44 px, drawn at up to two device pixels each.
const DRAWN_EDGE = 96;

const drawn = new Map<string, string>();
const loading = new Map<string, Promise<string>>();

// Where a server's icon is: always under the server's own origin, and
// null for anything that is not a file id.
export function iconUrl(origin: string, fileId: string): string | null {
  if (!isFileId(fileId)) return null;
  try {
    const url = new URL(`/files/${fileId}`, origin);
    return url.origin === origin ? url.href : null;
  } catch {
    return null;
  }
}

// The icon if it has been loaded this run, as a data URL; empty otherwise.
export function iconFor(origin: string, fileId: string): string {
  const url = iconUrl(origin, fileId);
  return (url && drawn.get(url)) || "";
}

// Loads the icon unless it is already here. Resolves to the data URL, or
// to empty when there is no icon or it could not be had.
export function loadIcon(
  origin: string,
  fileId: string,
  request: Fetch = fetch,
): Promise<string> {
  const url = iconUrl(origin, fileId);
  if (!url) return Promise.resolve("");
  const have = drawn.get(url);
  if (have) return Promise.resolve(have);
  let pending = loading.get(url);
  if (!pending) {
    pending = download(url, request).then((icon) => {
      loading.delete(url);
      if (icon) drawn.set(url, icon);
      return icon;
    });
    loading.set(url, pending);
  }
  return pending;
}

async function download(url: string, request: Fetch): Promise<string> {
  const stop = new AbortController();
  try {
    const res = await request(url, {
      signal: AbortSignal.any([AbortSignal.timeout(6000), stop.signal]),
      // The icon is on the server or it is nowhere: a redirect could
      // name any address at all.
      redirect: "error",
      headers: { accept: "image/png" },
    });
    if (!res.ok) return "";
    const bytes = await capped(res);
    if (!bytes) return "";
    const size = pngSize(bytes);
    if (!size || size.width !== size.height || size.width > MAX_EDGE) return "";
    const image = nativeImage.createFromBuffer(bytes);
    if (image.isEmpty()) return "";
    const small =
      size.width > DRAWN_EDGE ? image.resize({ width: DRAWN_EDGE }) : image;
    const drawn = small.getSize();
    if (small.isEmpty() || !drawn.width || !drawn.height) return "";
    return small.toDataURL();
  } catch {
    return "";
  } finally {
    // Whatever is still on its way is not wanted.
    stop.abort();
  }
}

// The body, read a piece at a time and given up on the moment it passes
// the cap. Never read whole first: a server need not say how long its
// answer is, and a compressed megabyte can unfold into a thousand. Null
// for a body over the cap.
async function capped(res: Response): Promise<Buffer | null> {
  if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return null;
  if (!res.body) return Buffer.alloc(0);
  const reader = res.body.getReader();
  const pieces: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    pieces.push(value);
  }
  return Buffer.concat(pieces);
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

// A PNG's size as its header states it, read before anything is decoded
// so that a few bytes claiming an enormous picture are refused unopened.
// Null for what is not a PNG.
export function pngSize(
  bytes: Uint8Array,
): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  if (PNG.some((b, i) => bytes[i] !== b)) return null;
  if (String.fromCharCode(...bytes.subarray(12, 16)) !== "IHDR") return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  return width > 0 && height > 0 ? { width, height } : null;
}
