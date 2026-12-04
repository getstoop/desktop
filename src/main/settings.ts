import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { app } from "electron";
import type { ShareMode } from "../shared/bridge";
import {
  DEFAULT_THEME,
  type ThemePreference,
  themePreference,
} from "../shared/themes";
import { zoomLevel } from "./zoom";

// Settings that belong to this app on this computer. Nothing about the
// person or their servers lives here.

export interface Settings {
  // Closing the window leaves the app running in the tray.
  keepRunning: boolean;
  launchAtLogin: boolean;
  // How the app looks: the shell's choice, worn by its own pages and
  // handed to every server page.
  theme: ThemePreference;
  // Do not disturb for every server the app holds: each server stores its
  // own, and the app sets them all. While on, no banners come through.
  dnd: boolean;
  // When do not disturb ends, in epoch ms, or null for never.
  dndUntil: number | null;
  // Whether banners are allowed through at all, from any server.
  notifications: boolean;
  // A soft tone when someone joins or leaves the call you're in, on any
  // server here. Off silences it on all of them; each page asks the app
  // at the moment a cue would play.
  voiceCues: boolean;
  // Hold Ctrl+` to talk from any app while muted in a call. Needs Input
  // Monitoring on macOS, asked for when it is turned on.
  pushToTalk: boolean;
  // Ctrl+Shift+Up and Down step the call's volume from any app while in
  // a call. Off, the keys stay with whatever app has them.
  volumeKeys: boolean;
  // The zoom every server page is shown at, and App settings, add and
  // the gate with them (zoom.ts). One for the app, so switching servers
  // doesn't change it. The title strip and its panels stay as they are.
  zoom: number;
  // The screen share mode last chosen in the picker, which the next one
  // starts on. Chosen there only; App settings does not show it.
  shareMode: ShareMode;
}

const DEFAULTS: Settings = {
  keepRunning: true,
  launchAtLogin: false,
  theme: DEFAULT_THEME,
  dnd: false,
  dndUntil: null,
  notifications: true,
  voiceCues: true,
  pushToTalk: false,
  volumeKeys: true,
  zoom: 0,
  shareMode: "detail",
};
const file = () => join(app.getPath("userData"), "settings.json");

export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(readFileSync(file(), "utf8")) as Partial<Settings>;
    const until = typeof raw.dndUntil === "number" ? raw.dndUntil : null;
    // One that ended while the app was closed loads as off.
    const dnd = raw.dnd === true && (until === null || until > Date.now());
    return {
      ...DEFAULTS,
      ...raw,
      theme: themePreference(raw.theme),
      zoom: zoomLevel(raw.zoom),
      shareMode: shareMode(raw.shareMode),
      dnd,
      dndUntil: dnd ? until : null,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

// A mode read from the file or sent by the picker; anything else is
// detail, the default.
export function shareMode(value: unknown): ShareMode {
  return value === "motion" ? "motion" : "detail";
}

export function saveSettings(settings: Settings) {
  mkdirSync(app.getPath("userData"), { recursive: true });
  writeFileSync(file(), JSON.stringify(settings, null, 2));
  app.setLoginItemSettings({ openAtLogin: settings.launchAtLogin });
}
