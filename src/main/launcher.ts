import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { SCHEME } from "./deeplink";

// The desktop entry an AppImage writes for itself.
//
// Linux hands a stoop:// link to whichever desktop entry claims the
// scheme. The .deb installs one. An AppImage is a file the person runs:
// its entry stays inside the image where the system never reads it, so a
// link from the browser went nowhere. Each start, an app running from an
// AppImage writes an entry into the person's own applications folder,
// pointing at wherever the file is now, and makes it the default for the
// scheme. An update that renames the file rewrites it (updates.ts).
//
// The entry has a name of its own. Under the .deb's name it would stand
// in front of the installed one for as long as it existed, and being
// hidden, take the installed app out of the app menu with it. For the
// same reason it names no window class: a window belongs to the entry
// the package or an integration tool provides, not to this one.
//
// It is hidden from the app menu because it is there to receive links,
// and a person who uses an AppImage integration tool already has a menu
// entry from that. A moved AppImage is found again the next time it is
// opened. A deleted one leaves the entry behind, pointing at nothing.
//
// Checked against xdg-utils 1.2.1 and GLib's own lookup: a plain path
// works with both, a path with a space works wherever the desktop reads
// Exec properly, and a path with a "%" in it does not work with GLib,
// which looks for the file before it undoubles the sign.

// Not the .deb's stoop-desktop.desktop, which is desktopName in
// package.json and the name Electron claims the scheme for.
export const ENTRY_NAME = "stoop-desktop-appimage.desktop";

/**
 * The path of the AppImage this process runs from, or null when it does
 * not run from one. APPIMAGE alone is not proof: it is inherited by
 * anything started from inside another AppImage, so the binary also has
 * to sit under the mount APPDIR names.
 */
export function appImagePath(
  env: NodeJS.ProcessEnv,
  execPath: string,
): string | null {
  const image = env.APPIMAGE;
  const mount = env.APPDIR;
  if (!image?.startsWith("/") || !mount) return null;
  const root = mount.endsWith("/") ? mount : `${mount}/`;
  if (!execPath.startsWith(root)) return null;
  // A line break cannot be written into an entry at all.
  if (/[\n\r]/.test(image)) return null;
  return image;
}

/**
 * A path as one argument of an Exec line. A literal `%` is doubled, a
 * single one being a field code. A plain path is left bare, because the
 * simpler readers of an entry (xdg-utils among them) take the first word
 * of Exec as a file name and do not understand quotes. Anything else is
 * quoted: inside the quotes the specification escapes `"`, `` ` ``, `$`
 * and `\`, and a backslash is then escaped once more as any string
 * value's is.
 */
export function execArg(path: string): string {
  const literal = path.replace(/%/g, "%%");
  if (/^[\w./+@:,=%-]+$/.test(literal)) return literal;
  const quoted = literal.replace(/(["`$\\])/g, "\\$1");
  return `"${quoted.replace(/\\/g, "\\\\")}"`;
}

/** The entry's text for an AppImage at `image`. */
export function entryText(image: string): string {
  return [
    "[Desktop Entry]",
    "Type=Application",
    "Name=Stoop",
    `Exec=${execArg(image)} %U`,
    "Terminal=false",
    "NoDisplay=true",
    `MimeType=x-scheme-handler/${SCHEME};`,
    "",
  ].join("\n");
}

/**
 * Writes the entry for the AppImage at `image` and makes it the default
 * for the scheme. Nothing here may stop the app starting or quitting, so
 * a failure is dropped: the app runs as it did before, without links.
 */
export function writeAppImageEntry(image: string) {
  try {
    const data = process.env.XDG_DATA_HOME?.startsWith("/")
      ? process.env.XDG_DATA_HOME
      : join(homedir(), ".local", "share");
    const dir = join(data, "applications");
    const file = join(dir, ENTRY_NAME);
    const text = entryText(image);
    let current = "";
    try {
      current = readFileSync(file, "utf8");
    } catch {
      // Not there yet.
    }
    if (current !== text) {
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, text);
      // Desktops that look a scheme up in the folder's cache rather than
      // in the person's defaults see the entry once the cache is rebuilt.
      execFile("update-desktop-database", [dir], () => {});
    }
    // Neither tool is on every system; a missing one is not an error.
    execFile(
      "xdg-mime",
      ["default", ENTRY_NAME, `x-scheme-handler/${SCHEME}`],
      () => {},
    );
  } catch {
    // Read-only home, or no home at all.
  }
}

/**
 * Claims the scheme for an app running from an AppImage.
 *
 * @returns false when this is not one, and the claim is still to make
 */
export function claimAsAppImage(): boolean {
  if (process.platform !== "linux") return false;
  const image = appImagePath(process.env, process.execPath);
  if (!image) return false;
  writeAppImageEntry(image);
  return true;
}
