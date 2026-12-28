import { join } from "node:path";
import {
  app,
  type BrowserWindow,
  type Session,
  session,
  shell,
  WebContentsView,
} from "electron";
import type { Palette, ShareMode, VoiceReport } from "../shared/bridge";
import { IPC } from "../shared/bridge";
import type { ThemeId } from "../shared/themes";
import { attachContextMenu } from "./contextMenu";
import type { Fetch } from "./probe";
import { answerScreenShare } from "./screenshare";
import { partitionFor, type Server } from "./servers";
import type { Settings } from "./settings";
import { shellTheme } from "./theme";

// One server's place in the window: its own session, the view its web
// app loads into, and what the window has learned about it since.

const bridgePreload = join(__dirname, "../preload/bridge.js");

export interface Slot {
  server: Server;
  view: WebContentsView;
  // Asks the server, and only it, through its own session.
  fetch: Fetch;
  badge: number;
  // Unread messages that are not alerts, as the page last said (bridge 9).
  unread: boolean;
  // Whether the server's web app is loaded, or the gate page stands in.
  loaded: boolean;
  gated: boolean;
  // Its last check met a challenge, which only a page can pass, so it is
  // checked again each time the view lands on one. "met": the view has had
  // its one load to show it, and is not loaded again for it. "held": that
  // load is owed, and waits for a call on the page to end or for a load
  // already on its way.
  challenge: "none" | "held" | "met";
  // A load is on its way to the view.
  loading: boolean;
  // The page the view last landed on came back fine, rather than as a
  // challenge or an error standing in for the web app.
  landed: boolean;
  // Counts the checks asked, so only the latest one's answer is used.
  checks: number;
  probedAt: number;
  // When it was last asked what it calls itself, by a check or by the
  // window coming to the front.
  identityAt: number;
  // Why the gate page stands in, for showing it again on a switch.
  gate?: { kind: string; detail: string };
  // The server publishes a bridge level above what this app implements.
  newer: boolean;
  version: string;
  // URL a deep link asked for, loaded by the next checkAndLoad.
  pending?: string;
  // What the page says it captures; null outside voice.
  voice: VoiceReport | null;
  // When its current call started, so the latest call speaks for the strip.
  joinedAt: number;
}

// What a slot reads from the window as it is made, and what it tells the
// window afterwards.
export interface SlotHost {
  win: BrowserWindow;
  palette(): Palette;
  theme(): ThemeId;
  settings(): Settings;
  // The screen picker chose a share mode: kept as the next one's start.
  rememberShareMode(mode: ShareMode): void;
  bannersAllowed(): boolean;
  // The page reloaded, navigated away or crashed.
  left(slot: Slot): void;
  // The main frame landed on a page, whatever its status.
  navigated(slot: Slot): void;
  // The main frame failed to load.
  failed(slot: Slot, detail: string): void;
  // The page took the focus.
  focused(slot: Slot): void;
  // A link leaving this server: opened here when it leads to another
  // server in the list, and true said back; false leaves it to the
  // browser.
  openedHere(url: string): boolean;
}

// Makes the server's view, hidden and not yet loaded or placed: the
// window adds it, lays it out and asks the server what it is.
export function makeSlot(server: Server, host: SlotHost): Slot {
  const ses = session.fromPartition(partitionFor(server));
  answerScreenShare(
    ses,
    () => (host.win.isDestroyed() ? null : host.win),
    () => host.palette(),
    {
      last: () => host.settings().shareMode,
      remember: (mode) => host.rememberShareMode(mode),
    },
  );
  ses.setUserAgent(desktopUserAgent(ses.getUserAgent()));
  const view = new WebContentsView({
    webPreferences: {
      session: ses,
      preload: bridgePreload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // The preload reads these back: the version so window.stoop and
      // the user agent name the same build, the theme so the page's
      // first paint is already in it.
      additionalArguments: [
        `--stoop-desktop-version=${app.getVersion()}`,
        `--stoop-theme=${encodeURIComponent(JSON.stringify(shellTheme(host.theme())))}`,
        `--stoop-notifications=${host.bannersAllowed()}`,
        `--stoop-voice-cues=${host.settings().voiceCues}`,
      ],
    },
  });
  view.setBackgroundColor(host.palette().canvas);
  const slot: Slot = {
    server,
    view,
    fetch: serverFetch(ses, server.url),
    badge: 0,
    unread: false,
    loaded: false,
    gated: false,
    challenge: "none",
    loading: false,
    landed: false,
    checks: 0,
    probedAt: 0,
    identityAt: 0,
    newer: false,
    version: "",
    voice: null,
    joinedAt: 0,
  };
  const wc = view.webContents;
  wc.on("did-start-navigation", (details) => {
    if (!details.isMainFrame || details.isSameDocument) return;
    slot.loading = true;
    host.left(slot);
  });
  // A download or a refused link starts like any load and lands nowhere.
  wc.on("did-stop-loading", () => {
    slot.loading = false;
  });
  // Main frame only, and never a move within the page.
  wc.on("did-navigate", (_event, _url, status) => {
    slot.loading = false;
    slot.landed = status < 400;
    host.navigated(slot);
  });
  wc.on("render-process-gone", () => host.left(slot));
  attachContextMenu(wc, host.win);
  // A link to another server in the list switches to it; anything else
  // that leaves this page is the browser's.
  const leave = (url: string) => {
    if (!host.openedHere(url)) void shell.openExternal(url);
  };
  wc.setWindowOpenHandler(({ url }) => {
    leave(url);
    return { action: "deny" };
  });
  wc.on("will-navigate", (event, next) => {
    if (new URL(next).origin !== server.url) {
      event.preventDefault();
      leave(next);
    }
  });
  // The theme may have moved between the view being made and the page
  // loading; the page listens from its first script, so saying it
  // again here lands.
  wc.on("did-finish-load", () => {
    wc.send(IPC.stoopTheme, shellTheme(host.theme()));
  });
  wc.on("did-fail-load", (_event, code, description, _url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    host.failed(slot, `${description} (${code})`);
  });
  // A notification click calls window.focus() inside the page, which
  // is this event.
  wc.on("focus", () => host.focused(slot));
  view.setVisible(false);
  return slot;
}

// A server's own fetch, for the shell's questions to it. The one cookie it
// carries is the clearance a challenge passed in the view left behind.
// That cookie is partitioned, so Chromium sends it from a page but not
// from here, and it is added by hand.
//
// The sign-in cookie stays out. The server sends it again once a day to
// keep the sign-in going, and an answer to a request that leaves cookies
// out has its Set-Cookie dropped: asking as the person would lose it.
export function serverFetch(
  ses: Pick<Session, "cookies" | "fetch">,
  origin: string,
): Fetch {
  return async (url, init) => {
    if (new URL(url).origin !== origin)
      throw new Error(`${url} is not on ${origin}`);
    const headers = new Headers(init?.headers);
    const clearance = await ses.cookies.get({ url, name: "cf_clearance" });
    if (clearance.length)
      headers.set(
        "cookie",
        clearance.map((c) => `${c.name}=${c.value}`).join("; "),
      );
    // A cookie header is only heeded when the session's own are left out.
    return ses.fetch(url, { ...init, headers, credentials: "omit" });
  };
}

// Electron's own user agent with the package's name taken out and our
// marker appended (docs/architecture/desktop.md). It goes on naming
// Electron: a host that checks its visitors, Cloudflare for one, tests
// the page against what the user agent claims to be, and a page that
// claims plain Chrome from inside Electron never passes.
export function desktopUserAgent(base: string): string {
  const own = base
    .replace(/\s?stoop-desktop\/\S+/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return `${own} Stoop-Desktop/${app.getVersion()}`;
}
