import { nativeImage } from "electron";
import { isFileId } from "./probe";

// Server icons, as the app's own pages draw them.
//
// Main fetches an icon the way it probes the server (the same fetch, from
// the same origin, with no session), checks it is the PNG the server says
// it is, and hands the pages a small copy as a data URL. No page of the
// app ever loads anything from a server, so no content-security policy
// names one, and what reaches a page is an image this process encoded.
//
// A file's bytes never change under its id, so an icon is fetched once
// per run and kept by its address. One that fails is not kept: the next
// probe that names it asks again, and until then the page draws the
// server's initial.

// The server stores a 512 px PNG. Twice that, and its upload cap, are
// the most this reads or decodes.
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
export function loadIcon(origin: string, fileId: string): Promise<string> {
  const url = iconUrl(origin, fileId);
  if (!url) return Promise.resolve("");
  const have = drawn.get(url);
  if (have) return Promise.resolve(have);
  let pending = loading.get(url);
  if (!pending) {
    pending = download(url).then((icon) => {
      loading.delete(url);
      if (icon) drawn.set(url, icon);
      return icon;
    });
    loading.set(url, pending);
  }
  return pending;
}

async function download(url: string): Promise<string> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(6000),
      // The icon is on the server or it is nowhere: a redirect could
      // name any address at all.
      redirect: "error",
      headers: { accept: "image/png" },
    });
    if (!res.ok) return "";
    if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return "";
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > MAX_BYTES) return "";
    const size = pngSize(bytes);
    if (!size || size.width > MAX_EDGE || size.height > MAX_EDGE) return "";
    const image = nativeImage.createFromBuffer(bytes);
    if (image.isEmpty()) return "";
    const small =
      size.width > DRAWN_EDGE ? image.resize({ width: DRAWN_EDGE }) : image;
    return small.toDataURL();
  } catch {
    return "";
  }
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
