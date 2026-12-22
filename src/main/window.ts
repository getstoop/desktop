import { join } from "node:path";
import {
  app,
  BrowserWindow,
  Menu,
  type MenuItemConstructorOptions,
  Notification,
  powerMonitor,
  type WebContents,
  WebContentsView,
} from "electron";
import type {
  ChromeState,
  ChromeVoice,
  DndSwitch,
  Palette,
  ServerRow,
  SettingsView,
  SwitcherView,
  VoiceAction,
} from "../shared/bridge";
import { BRIDGE, IPC } from "../shared/bridge";
import { type ThemeId, themePreference } from "../shared/themes";
import { AddChallenge } from "./addChallenge";
import { Calls } from "./calls";
import { type DeepLink, linkToServer, targetUrl } from "./deeplink";
import { iconFor, loadIcon } from "./icons";
import { askKeyAccess, keyAccess } from "./keys";
import { appMenu, serverMenuItems } from "./menu";
import { meetsMinimum, probeIdentity, probeServer } from "./probe";
import {
  type Identity,
  loadServers,
  newServer,
  refreshIdentity,
  type Server,
  saveServers,
} from "./servers";
import type { Settings } from "./settings";
import { serverHint } from "./shortcuts";
import { makeSlot, type Slot } from "./slot";
import { loadWindowState, saveWindowState, type WindowState } from "./state";
import { Switcher } from "./switcher";
import { checkAfterLoad, watchSystemUse } from "./systemActive";
import { activeTheme, onSystemTheme, paletteFor, shellTheme } from "./theme";
import { AppTray, hideOnClose } from "./tray";
import { windowIcon } from "./trayIcon";
import type { Updates } from "./updates";
import { zoomLevel } from "./zoom";

// One window. The shell draws the title strip (a small view across the
// top: traffic lights, the front server's name as a menu, a dot when
// another server has unread) and places one view per server beneath it,
// one visible at a time. The app's own pages (add a server, a server
// that needs updating) are one more view in the same slot.
//
// The theme is the app's, not a server's: chosen in App settings, kept
// in settings.json, worn by every shell page whether or not a server is
// in front, and handed whole to every server page through window.stoop
// so the web app wears it too, whether or not it has a theme of that
// name.

const STRIP_HEIGHT = 32;
const shellPreload = join(__dirname, "../preload/shell.js");

const rendererUrl = (page: string, query = "") =>
  process.env.ELECTRON_RENDERER_URL
    ? `${process.env.ELECTRON_RENDERER_URL}/${page}/index.html${query}`
    : null;
const rendererFile = (page: string) =>
  join(__dirname, `../renderer/${page}/index.html`);

// A loaded server is asked again this long after its last answer, when
// the window comes back to the front. A gated one is asked every
// GATE_POLL_MS regardless, so the page clears as soon as it can.
const RECHECK_MS = 5 * 60 * 1000;
const GATE_POLL_MS = 30 * 1000;
// How old a server's last word on its name and icon may be before
// opening the switcher asks again. Short, so a name changed in Server
// settings shows the next time the panel opens; long enough that a
// panel flicked open and shut does not ask every time.
const IDENTITY_MS = 5 * 1000;
// How long the strip says what just happened out of sight.
const NOTICE_MS = 4000;

const idleSeconds = () => powerMonitor.getSystemIdleTime();

export class MainWindow {
  readonly win: BrowserWindow;
  private chrome: WebContentsView;
  private page: WebContentsView;
  private slots = new Map<string, Slot>();
  private front: string | null = null; // server id, or null for the page view
  // What the page view last loaded, and whether it is the one showing:
  // the strip's gear lights for App settings and nothing else.
  private pageName: string | null = null;
  private servers: Server[] = loadServers();
  private state: WindowState = loadWindowState();
  readonly tray: AppTray;
  // The theme the app wears now, resolved from the preference.
  private theme: ThemeId;
  private switcher: Switcher;
  // The live indicator's popover, over whichever server is in front.
  private voicePanel: Switcher<ChromeVoice>;
  // The strip's notice and the timer that clears it.
  private notice = "";
  private noticeTimer: ReturnType<typeof setTimeout> | undefined;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private dndTimer: ReturnType<typeof setTimeout> | undefined;
  // The server an `open` link offered to add, and the path it named.
  private invited: { server: string; path: string } | null = null;
  // The add page's check of an address, and the challenge it may meet.
  readonly adding = new AddChallenge({
    place: (view, host) => {
      this.switcher.hide(false);
      this.voicePanel.hide(false);
      view.setBackgroundColor(this.palette().canvas);
      this.keepZoom(view.webContents);
      this.win.contentView.addChildView(view);
      this.challengeTop = null;
      this.layout();
      this.page.webContents.send(IPC.addChallenge, host);
      if (this.win.isFocused()) view.webContents.focus();
    },
    remove: (view) => {
      if (!this.win.isDestroyed()) {
        this.win.contentView.removeChildView(view);
        this.page.webContents.send(IPC.addChallenge, null);
        const panel = this.switcher.open || this.voicePanel.open;
        if (this.win.isFocused() && !panel) this.refocus();
      }
      // A page that closed itself has left the view without contents.
      view.webContents?.close();
    },
  });
  // How much of the add page its line about the challenge takes, once the
  // page has said.
  private challengeTop: number | null = null;
  // Which server holds voice, and the actions that reach it.
  private calls = new Calls({
    slots: () => this.slots.values(),
    front: () => this.front,
    settings: () => this.tray.settings,
    changed: () => this.voiceChanged(),
    notice: (text) => this.flashNotice(text),
    show: (id) => {
      this.voicePanel.hide(false);
      this.reveal();
      this.show(id);
    },
  });

  constructor(private updates: Updates) {
    this.tray = new AppTray({
      updateItems: () => this.updateTrayItems(),
      serverItems: () => this.serverMenuItems(),
      voiceItems: () => this.calls.trayItems(),
      voiceTooltip: () => this.calls.tooltip(),
      unreadTotal: () => {
        let total = 0;
        for (const s of this.slots.values()) total += s.badge;
        return total;
      },
      showWindow: () => this.reveal(),
      showAddServer: () => {
        this.reveal();
        this.showPage("add");
      },
      showSettings: () => {
        this.reveal();
        this.showPage("settings");
      },
    });
    this.theme = activeTheme(this.tray.settings.theme);
    this.win = new BrowserWindow({
      width: 1200,
      height: 800,
      ...this.state.bounds,
      minWidth: 720,
      minHeight: 480,
      show: false,
      titleBarStyle: "hidden",
      trafficLightPosition: { x: 13, y: 10 },
      backgroundColor: this.palette().canvas,
      icon: windowIcon(),
    });
    this.switcher = new Switcher(
      this.win,
      STRIP_HEIGHT,
      (view) => this.load(view, "switcher"),
      () => this.refocus(),
    );
    this.voicePanel = new Switcher<ChromeVoice>(
      this.win,
      STRIP_HEIGHT,
      (view) => this.load(view, "voice"),
      () => this.refocus(),
      IPC.voicePanel,
    );
    this.chrome = this.shellView("chrome");
    // The strip stays at actual size. The stock View menu this app once
    // had could zoom it while it held the keyboard, and Chromium would
    // remember that; nothing in the menu reaches it now.
    this.chrome.webContents.once("did-navigate", () => {
      this.chrome.webContents.setZoomLevel(0);
    });
    this.page = this.shellView("add");
    this.keepZoom(this.page.webContents);
    // The page view moving to anything else leaves the add page.
    this.page.webContents.on("did-start-navigation", (details) => {
      if (details.isMainFrame && !details.isSameDocument) this.adding.drop();
    });
    this.win.contentView.addChildView(this.chrome);
    this.win.contentView.addChildView(this.page);
    this.win.on("resize", () => {
      this.layout();
      this.remember();
    });
    this.win.on("move", () => this.remember());
    this.win.on("blur", () => {
      this.switcher.hide(false);
      this.voicePanel.hide(false);
    });
    this.win.on("focus", () => this.recheck(false));
    const poll = setInterval(() => this.recheck(true), GATE_POLL_MS);
    this.win.on("closed", () => clearInterval(poll));
    this.win.on("close", (event) => {
      this.remember(true);
      if (hideOnClose(this.tray.settings)) {
        event.preventDefault();
        // Nothing of an address being added runs on out of sight.
        this.adding.drop();
        this.win.hide();
      }
    });
    const unfollow = onSystemTheme(() => this.applyTheme());
    const unwatch = this.updates.onChange(() => this.updateChanged());
    this.armDndEnd();
    const rearm = () => this.armDndEnd();
    powerMonitor.on("resume", rearm);
    const unwatchUse = watchSystemUse(idleSeconds, () =>
      this.tellServers(IPC.stoopSystemActive),
    );
    this.win.on("closed", () => {
      unfollow();
      unwatch();
      unwatchUse();
      clearTimeout(this.dndTimer);
      powerMonitor.off("resume", rearm);
      this.adding.drop();
      this.switcher.destroy();
      this.voicePanel.destroy();
      this.tray.destroy();
    });
    if (this.state.maximized) this.win.maximize();
    // The window loads no page of its own, so ready-to-show never fires;
    // show once the strip has painted, or after a moment regardless.
    const reveal = () => {
      if (!this.win.isDestroyed() && !this.win.isVisible()) this.win.show();
    };
    this.chrome.webContents.once("did-finish-load", () => {
      this.pushChrome();
      reveal();
    });
    setTimeout(reveal, 1500);
    this.layout();

    for (const server of this.servers) this.openSlot(server);
    const front =
      this.servers.find((s) => s.id === this.state.front) ?? this.servers[0];
    if (front) this.show(front.id);
    else this.showPage("add");
  }

  // Brings the window back from hidden or minimized.
  reveal() {
    if (this.win.isMinimized()) this.win.restore();
    this.win.show();
    this.win.focus();
  }

  // Writes the window state a moment after the last change, or now.
  private remember(now = false) {
    clearTimeout(this.saveTimer);
    const write = () => {
      if (this.win.isDestroyed()) return;
      saveWindowState({
        bounds: this.win.isMaximized()
          ? this.state.bounds
          : this.win.getNormalBounds(),
        maximized: this.win.isMaximized(),
        front: this.front ?? undefined,
      });
    };
    if (now) write();
    else this.saveTimer = setTimeout(write, 400);
  }

  // ---- views ----

  private shellView(page: string): WebContentsView {
    const view = new WebContentsView({
      webPreferences: {
        preload: shellPreload,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    view.setBackgroundColor(this.palette().canvas);
    this.load(view, page);
    return view;
  }

  private load(view: WebContentsView, page: string, query = "") {
    // Everything the page view is ever given comes through here — the
    // gate page and the filled-in add page go straight to load — so this
    // is the one place that can know what it holds.
    if (view === this.page) this.pageName = page;
    const dev = rendererUrl(page, query);
    if (dev) void view.webContents.loadURL(dev);
    else void view.webContents.loadFile(rendererFile(page), { search: query });
  }

  private openSlot(server: Server): Slot {
    const slot = makeSlot(server, {
      win: this.win,
      palette: () => this.palette(),
      theme: () => this.theme,
      settings: () => this.tray.settings,
      rememberShareMode: (shareMode) => {
        if (shareMode !== this.tray.settings.shareMode)
          this.tray.update({ shareMode });
      },
      bannersAllowed: () => this.bannersAllowed(),
      left: (slot) => this.calls.drop(slot),
      navigated: (slot) => {
        if (slot.challenge !== "none") void this.checkAndLoad(server);
      },
      failed: (slot, detail) => {
        slot.loaded = false;
        this.gate(server, "unreachable", detail);
      },
      // Bring that server forward, and the window with it.
      focused: () => {
        if (this.front !== server.id) this.show(server.id);
        if (!this.win.isFocused()) this.reveal();
      },
      openedHere: (url) => {
        const link = linkToServer(
          url,
          this.servers.map((s) => s.url),
          server.url,
        );
        if (!link) return false;
        // Opening it reloads that server's page, which would end a call
        // the person is in there. The browser takes the link instead.
        const target = this.servers.find((s) => s.url === link.server);
        if (target && this.slots.get(target.id)?.voice) return false;
        this.openDeepLink(link);
        return true;
      },
    });
    this.slots.set(server.id, slot);
    this.keepZoom(slot.view.webContents);
    this.tellUseAfterLoad(slot.view.webContents);
    this.win.contentView.addChildView(slot.view);
    this.layout();
    void this.checkAndLoad(server);
    return slot;
  }

  // Asks the server what it is, then loads it, keeps it, or gates it.
  // A server already showing its web app is never reloaded by a check
  // that comes back fine; only a failure or a recovery changes the view.
  private async checkAndLoad(server: Server) {
    const slot = this.slots.get(server.id);
    if (!slot) return;
    // Asked now, so an older question from the switcher still out
    // cannot write over what this one brings back.
    const asked = Date.now();
    slot.identityAt = asked;
    const check = ++slot.checks;
    const probe = await probeServer(server.url, slot.fetch);
    // Asked again since: a slow no must not undo a newer yes.
    if (slot.checks !== check) return;
    slot.probedAt = Date.now();
    if (!probe.ok && probe.kind === "challenge") {
      this.meetChallenge(slot);
      return;
    }
    if (!probe.ok) {
      this.gate(server, probe.kind, probe.detail);
      return;
    }
    if (!meetsMinimum(probe.version)) {
      this.gate(server, "too-old", probe.version);
      return;
    }
    // Every answer is a chance to learn what the server calls itself now:
    // at start, when a gated server comes back, and when the window
    // returns to the front after a while (recheck).
    // Unless the switcher has asked since: its answer is the newer one.
    if (slot.identityAt === asked && refreshIdentity(server, probe)) {
      saveServers(this.servers);
      // The menu and the tray list servers by name.
      this.rebuildAppMenu();
      this.tray.refresh();
    }
    void this.fetchIcon(slot);
    slot.newer = probe.bridge > BRIDGE;
    slot.version = probe.version;
    slot.challenge = "none";
    // A challenge or an error page behind the gate is not worth coming
    // back to.
    const stale = slot.gated && !slot.loading && !slot.landed;
    if (!slot.loaded || stale || slot.pending) this.loadSlot(slot);
    this.ungate(slot);
  }

  // Only a page can pass a challenge, so the view is loaded to meet it:
  // once, however long the challenge lasts, and never under a call. The
  // check is made again whenever the view lands on a page.
  private meetChallenge(slot: Slot) {
    if (slot.challenge !== "met") {
      // A load on its way may meet the challenge by itself.
      if (slot.voice || (slot.loading && !slot.pending)) {
        slot.challenge = "held";
      } else {
        slot.challenge = "met";
        // An error page in front may be the challenge already.
        const shown = slot.loaded && !slot.gated && !slot.landed;
        if (!shown || slot.pending) this.loadSlot(slot);
      }
    }
    this.ungate(slot);
  }

  // Loads the server's root, or the deep link waiting on this slot.
  private loadSlot(slot: Slot) {
    const url = slot.pending ?? `${slot.server.url}/`;
    slot.pending = undefined;
    slot.loaded = true;
    slot.loading = true;
    void slot.view.webContents.loadURL(url);
  }

  private ungate(slot: Slot) {
    const { server } = slot;
    const wasGated = slot.gated;
    slot.gated = false;
    // A recovered server takes the place of its gate page, and of
    // nothing else: App settings stays up until the person leaves it.
    if (wasGated && this.front === server.id && !this.onOwnPage())
      this.show(server.id);
    this.pushChrome();
  }

  // Has the server's icon ready for the pages that draw it, then has them
  // drawn again. Only ever asked of a server that has just answered.
  private async fetchIcon(slot: Slot) {
    const { url, iconFileId } = slot.server;
    if (!iconFileId || iconFor(url, iconFileId)) return;
    const icon = await loadIcon(url, iconFileId, slot.fetch);
    if (icon && !this.win.isDestroyed()) this.pushChrome();
  }

  // Marks the server as one that cannot be shown. Its gate page goes up
  // only when it is the server in front and the gate, or the server
  // itself, is what is showing: App settings and the add page share the
  // page view, and a server going quiet behind them leaves them be.
  private gate(server: Server, kind: string, detail: string) {
    const slot = this.slots.get(server.id);
    if (!slot) return;
    slot.gated = true;
    slot.challenge = "none";
    slot.gate = { kind, detail };
    if (this.front === server.id && !this.onOwnPage()) this.showGate(slot);
    // A server behind the front one going quiet changes its row too.
    else this.refreshSwitcher();
  }

  // The gate page for a gated server, in front.
  private showGate(slot: Slot) {
    if (!slot.gate) return;
    const { server } = slot;
    const { kind, detail } = slot.gate;
    const q = `?id=${encodeURIComponent(server.id)}&name=${encodeURIComponent(server.name)}&url=${encodeURIComponent(server.url)}&kind=${kind}&detail=${encodeURIComponent(detail)}`;
    this.load(this.page, "gate", q);
    this.showPage();
  }

  // App settings or the add page is what is showing.
  private onOwnPage(): boolean {
    return this.page.getVisible() && this.pageName !== "gate";
  }

  // Gated servers are asked again on every poll, as are those with a
  // challenge held up; loaded ones only when the window comes back to the
  // front and their last answer is old.
  private recheck(pollOnly: boolean) {
    const now = Date.now();
    for (const slot of this.slots.values()) {
      const due =
        slot.gated ||
        slot.challenge === "held" ||
        (!pollOnly && now - slot.probedAt > RECHECK_MS);
      if (due) void this.checkAndLoad(slot.server);
    }
  }

  private layout() {
    const [w, h] = this.win.getContentSize();
    this.chrome.setBounds({ x: 0, y: 0, width: w, height: STRIP_HEIGHT });
    const body = { x: 0, y: STRIP_HEIGHT, width: w, height: h - STRIP_HEIGHT };
    this.page.setBounds(body);
    for (const slot of this.slots.values()) slot.view.setBounds(body);
    // Below the line, and nowhere until its height is known.
    const top = Math.min(this.challengeTop ?? body.height, body.height);
    this.adding.view?.setBounds({
      ...body,
      y: body.y + top,
      height: body.height - top,
    });
    this.switcher.layout();
    this.voicePanel.layout();
  }

  // The add page's line about the challenge is this tall, in its own
  // pixels, which the zoom scales.
  placeChallenge(height: number) {
    const zoom = this.page.webContents.getZoomFactor();
    this.challengeTop = Math.ceil(height * zoom);
    this.layout();
  }

  // ---- what is in front ----

  show(id: string) {
    const slot = this.slots.get(id);
    if (!slot) return;
    if (slot.gated && slot.gate) {
      this.front = id;
      // The gate page comes up through showPage, which closes the panel.
      this.showGate(slot);
      this.remember();
      return;
    }
    for (const s of this.slots.values()) s.view.setVisible(s === slot);
    this.page.setVisible(false);
    this.front = id;
    this.adding.drop();
    this.pageName = null;
    // Chosen from the panel, a shortcut, or a menu: the panel is done
    // either way, and the server takes the keyboard itself.
    this.switcher.hide(false);
    slot.view.webContents.focus();
    this.pushChrome();
    this.remember();
  }

  showPage(name?: string, query = "") {
    // From a challenge, the add page is the way back: it is still there
    // underneath, with the address in it, and is not loaded again.
    const back = name === "add" && this.adding.view !== null;
    if (back) this.adding.drop();
    const page = back ? undefined : name;
    // The add page opened any other way is not the invitation.
    if (page === "add") this.invited = null;
    if (page) this.load(this.page, page, query);
    for (const s of this.slots.values()) s.view.setVisible(false);
    this.page.setVisible(true);
    this.switcher.hide();
    this.voicePanel.hide(false);
    // The page takes the keyboard, as a server does when it comes
    // forward. Without this the strip keeps it, and whatever was clicked
    // to get here — the gear — stays lit as though still being pressed.
    // Closing the switcher refocuses too, so this is only doing the work
    // when the panel was never open.
    this.refocus();
    this.pushChrome();
  }

  // App settings, open on About: where the app says how it stands with
  // its next version.
  showAbout() {
    this.showPage("settings", "?section=about");
  }

  // What the shell's own pages paint with: the active theme. A picker
  // window asks for it as it loads; the page view is told whenever it
  // changes.
  palette(): Palette {
    return paletteFor(this.theme);
  }

  // ---- the theme ----

  // A settings change from the page, the tray or the menu. The theme
  // and the zoom are the settings that repaint things, so they are
  // checked and applied here.
  updateSettings(patch: Partial<Settings>) {
    const next = { ...patch };
    if ("theme" in next) next.theme = themePreference(next.theme);
    if ("zoom" in next) next.zoom = zoomLevel(next.zoom);
    // An end belongs to an "on", and one already past is off.
    if ("dnd" in next || "dndUntil" in next) {
      const until =
        "dndUntil" in next
          ? (next.dndUntil ?? null)
          : this.tray.settings.dndUntil;
      next.dnd =
        (next.dnd ?? this.tray.settings.dnd) &&
        (until === null || until > Date.now());
      next.dndUntil = next.dnd ? until : null;
    }
    this.tray.update(next);
    this.applyTheme();
    if ("dnd" in next) {
      // Every server page sets its own server to match the switch.
      this.tellServers(IPC.stoopDnd, this.dnd);
      this.armDndEnd();
    }
    if ("notifications" in next || "dnd" in next)
      this.tellServers(IPC.stoopNotifications, this.bannersAllowed());
    if ("voiceCues" in next) {
      // Every server page asks the app before a cue plays; the Voice
      // menu's checkbox shows the same switch.
      this.tellServers(IPC.stoopVoiceCues, this.tray.settings.voiceCues);
      this.rebuildAppMenu();
    }
    if ("pushToTalk" in next) {
      if (next.pushToTalk) askKeyAccess();
      this.calls.syncKeys();
    }
    if ("volumeKeys" in next) {
      // The Voice menu's checkbox shows the same switch.
      this.calls.syncKeys();
      this.rebuildAppMenu();
    }
    if ("zoom" in next) {
      this.applyZoom();
      // The View menu prints the percentage.
      this.rebuildAppMenu();
    }
  }

  // ---- zoom ----

  // The app's one zoom, set on every server page and on the page view
  // (App settings, add, the gate). The strip and its panels keep their
  // size: the main process lays them out in pixels. Under `make dev`
  // the app's own pages share a host, so there the strip follows too.
  private applyZoom() {
    const level = this.tray.settings.zoom;
    this.page.webContents.setZoomLevel(level);
    this.adding.view?.webContents.setZoomLevel(level);
    for (const slot of this.slots.values())
      slot.view.webContents.setZoomLevel(level);
  }

  // Chromium remembers zoom per site and falls back to that on every
  // navigation, so a page arriving anywhere is set to the app's again.
  private keepZoom(wc: WebContents) {
    wc.on("did-navigate", () => {
      wc.setZoomLevel(this.tray.settings.zoom);
    });
  }

  // A page that has just loaded hears whether the computer is in use a
  // moment later, rather than at the next minute's check.
  private tellUseAfterLoad(wc: WebContents) {
    let cancel = () => {};
    wc.on("did-finish-load", () => {
      cancel();
      cancel = checkAfterLoad(idleSeconds, () => {
        if (!wc.isDestroyed()) wc.send(IPC.stoopSystemActive);
      });
    });
    wc.on("destroyed", () => cancel());
  }

  // The switch as it stands, for a page asking as it loads.
  get dnd(): DndSwitch {
    const { dnd, dndUntil } = this.tray.settings;
    const on = dnd && (dndUntil === null || dndUntil > Date.now());
    return { on, until: on ? dndUntil : null };
  }

  // When the switch's end passes, banners come back. No server is told:
  // each ends it on its own, and an "off" from here would clear one set
  // since on another device. Armed again after sleep, which holds timers.
  private armDndEnd() {
    clearTimeout(this.dndTimer);
    const { dnd, dndUntil } = this.tray.settings;
    if (!dnd || dndUntil === null) return;
    this.dndTimer = setTimeout(
      () => {
        this.tray.update({ dnd: false, dndUntil: null });
        this.tellServers(IPC.stoopNotifications, this.bannersAllowed());
      },
      Math.max(0, dndUntil - Date.now()),
    );
  }

  // Banners come through only with notifications on and do not disturb
  // off; the app holds them itself the moment either changes, before any
  // server has answered.
  private bannersAllowed(): boolean {
    return this.tray.settings.notifications && !this.dnd.on;
  }

  // One message to every server page that has one to receive it. The
  // shell's own pages are told through pushChrome and the settings view.
  private tellServers(channel: string, ...value: unknown[]) {
    for (const slot of this.slots.values()) {
      if (!slot.view.webContents.isDestroyed())
        slot.view.webContents.send(channel, ...value);
    }
  }

  // Fired from main rather than from a page, so what it proves is the
  // app's own plumbing to the OS — which is the part that was in doubt.
  // A page's test notification only ever proved that page's.
  testNotification() {
    if (!Notification.isSupported()) return;
    new Notification({
      title: "Stoop notifications are working",
      body: "This is what a mention looks like.",
    }).show();
  }

  // Resolves the preference again and, when the answer moved, repaints
  // everything the shell draws and tells every server page.
  private applyTheme() {
    const theme = activeTheme(this.tray.settings.theme);
    if (theme === this.theme) return;
    this.theme = theme;
    const canvas = this.palette().canvas;
    this.chrome.setBackgroundColor(canvas);
    this.page.setBackgroundColor(canvas);
    this.adding.view?.setBackgroundColor(canvas);
    const whole = shellTheme(theme);
    for (const slot of this.slots.values()) {
      slot.view.setBackgroundColor(canvas);
      if (!slot.view.webContents.isDestroyed())
        slot.view.webContents.send(IPC.stoopTheme, whole);
    }
    this.pushChrome();
  }

  private pushChrome() {
    const slot = this.front ? this.slots.get(this.front) : undefined;
    const palette = this.palette();
    const state: ChromeState = {
      name: slot?.server.name ?? (this.servers.length ? "Stoop" : ""),
      icon: slot ? iconFor(slot.server.url, slot.server.iconFileId) : null,
      dot: [...this.slots.values()].some((s) => s !== slot && s.badge > 0),
      color: palette.canvas,
      symbol: palette.text,
      accent: palette.accent,
      onAccent: palette.onAccent,
      platform: process.platform,
      newer: slot?.newer ?? false,
      update:
        this.updates.state.kind === "ready" ? this.updates.state.version : null,
      settings: this.pageName === "settings",
      voice: this.calls.chrome(),
      ok: palette.ok,
      danger: palette.danger,
      notice: this.notice,
    };
    this.win.setBackgroundColor(palette.canvas);
    this.chrome.webContents.send(IPC.chromeState, state);
    this.page.webContents.send(IPC.theme, palette);
    this.switcher.theme(palette);
    this.refreshSwitcher();
    this.voicePanel.theme(palette);
    // The popover follows the call: repainted as it changes, gone with it.
    if (state.voice) this.voicePanel.update(state.voice);
    else this.voicePanel.hide(false);
  }

  // ---- servers ----

  async addServer(url: string, found: Identity): Promise<Server> {
    const existing = this.servers.find((s) => s.url === url);
    if (existing) {
      this.show(existing.id);
      return existing;
    }
    const server = newServer(url, found.name);
    refreshIdentity(server, found);
    this.servers.push(server);
    saveServers(this.servers);
    const slot = this.openSlot(server);
    // Added from an invitation: the first load goes to the path it named.
    if (this.invited?.server === url) {
      const target = targetUrl({ action: "open", ...this.invited }, url);
      this.invited = null;
      if (target) slot.pending = target;
    }
    this.show(server.id);
    this.rebuildAppMenu();
    this.tray.refresh();
    return server;
  }

  removeServer(id: string) {
    const slot = this.slots.get(id);
    if (slot) {
      this.win.contentView.removeChildView(slot.view);
      slot.view.webContents.close();
      // Nothing a check still out brings back has a view to go to.
      slot.checks += 1;
      this.slots.delete(id);
      if (slot.voice) this.calls.changed();
    }
    this.servers = this.servers.filter((s) => s.id !== id);
    saveServers(this.servers);
    // Removing from the settings page keeps the page; removing the
    // server in front moves to the next one.
    const wasFront = this.front === id;
    if (wasFront) this.front = null;
    const next = this.servers[0];
    if (!next) this.showPage("add");
    else if (wasFront) this.show(next.id);
    this.rebuildAppMenu();
    this.tray.refresh();
  }

  retryServer(id: string) {
    const server = this.servers.find((s) => s.id === id);
    if (server) void this.checkAndLoad(server);
  }

  // ---- deep links ----

  // Reveals the window, then navigates the named server's view, or offers
  // to add a server that is not in the list.
  openDeepLink(link: DeepLink) {
    this.reveal();
    const server = this.servers.find((s) => s.url === link.server);
    if (!server) {
      // Only `open` may introduce a server; an `auth` link naming one
      // that is not in the list is dropped.
      if (link.action === "open") this.offerServer(link);
      return;
    }
    const target = targetUrl(link, server.url);
    if (!target) return;
    const known = this.slots.get(server.id);
    const slot = known ?? this.openSlot(server);
    if (slot.loaded && !slot.gated) {
      // The view already open for this server: a same-origin load keeps
      // its session storage, which the auth hand-back reads.
      void slot.view.webContents.loadURL(target);
    } else {
      slot.pending = target;
      // openSlot already probes; an existing slot is probed again.
      if (known) void this.checkAndLoad(server);
    }
    this.show(server.id);
  }

  // The add page with the address filled in, holding the path until the
  // server is added. Nothing is added here.
  private offerServer(link: DeepLink & { action: "open" }) {
    this.invited = { server: link.server, path: link.path };
    this.load(this.page, "add", `?url=${encodeURIComponent(link.server)}`);
    this.showPage();
  }

  // ---- the switcher ----

  toggleSwitcher() {
    if (this.switcher.open) this.switcher.hide();
    else {
      this.voicePanel.hide(false);
      this.switcher.show(this.switcherView());
      this.refreshIdentities();
    }
  }

  // Asks every server that is up what it calls itself now, and repaints
  // whatever moved: the panel in place, the strip, the menu and the tray.
  // An admin who renames the server or changes its icon would otherwise
  // see the old ones until the window next came
  // back to the front after a while. Only the instance status is asked,
  // never the version: a server that does not answer here keeps its page
  // and its name, and the regular checks decide whether it is down.
  private refreshIdentities() {
    const now = Date.now();
    for (const slot of this.slots.values()) {
      if (slot.gated || !slot.loaded) continue;
      if (now - slot.identityAt < IDENTITY_MS) continue;
      slot.identityAt = now;
      void this.refreshIdentity(slot, now);
    }
  }

  private async refreshIdentity(slot: Slot, asked: number) {
    const { server } = slot;
    const found = await probeIdentity(server.url, slot.fetch);
    // Removed while the question was out, or asked again since: the
    // later answer is the one that counts.
    if (this.win.isDestroyed() || !this.servers.includes(server)) return;
    if (slot.identityAt !== asked) return;
    const changed = refreshIdentity(server, found);
    // After the identity, so a new icon id is the one fetched. Every
    // time, so an icon that failed to load before gets another try; it
    // does nothing when the icon is already here or there is none.
    void this.fetchIcon(slot);
    if (!changed) return;
    saveServers(this.servers);
    this.rebuildAppMenu();
    this.tray.refresh();
    this.pushChrome();
  }

  closeSwitcher() {
    this.switcher.hide();
  }

  private switcherView(): SwitcherView {
    return {
      rows: this.serverRows(),
      // Under the strip button, which sits past the traffic lights on
      // macOS and at the left edge everywhere else.
      left: process.platform === "darwin" ? 84 : 12,
    };
  }

  private serverRows(): ServerRow[] {
    const mac = process.platform === "darwin";
    return this.servers.map((server, i) => {
      const slot = this.slots.get(server.id);
      const state = slot?.gated
        ? ((slot.gate?.kind ?? "unreachable") as ServerRow["state"])
        : "ok";
      return {
        id: server.id,
        name: server.name,
        icon: iconFor(server.url, server.iconFileId),
        host: hostOf(server.url),
        badge: slot?.badge ?? 0,
        state,
        current: server.id === this.front,
        accelerator: serverHint(i, mac),
      };
    });
  }

  // A list that changed under an open panel: repaint it where it stands.
  private refreshSwitcher() {
    if (this.switcher.open) this.switcher.update(this.switcherView());
  }

  // Where the keyboard goes when the panel closes: whatever is showing.
  // Without this the composer keeps its caret nowhere and the next
  // keystroke is lost.
  private refocus() {
    if (this.page.getVisible()) {
      (this.adding.view ?? this.page).webContents.focus();
      return;
    }
    const slot = this.front ? this.slots.get(this.front) : undefined;
    if (slot && !slot.view.webContents.isDestroyed())
      slot.view.webContents.focus();
  }

  // The server to return to from one of the app's own pages: the one
  // in front, or the last one that was.
  private lastFront(): Server | undefined {
    const id = this.front ?? this.state.front;
    return this.servers.find((s) => s.id === id) ?? this.servers[0];
  }

  // Leaves the app's own page for the server it came from.
  back() {
    const server = this.lastFront();
    if (server) this.show(server.id);
    else this.showPage("add");
  }

  // What the settings page shows.
  settingsView(): SettingsView {
    return {
      keepRunning: this.tray.settings.keepRunning,
      launchAtLogin: this.tray.settings.launchAtLogin,
      theme: this.tray.settings.theme,
      dnd: this.dnd.on,
      dndUntil: this.dnd.until,
      notifications: this.tray.settings.notifications,
      voiceCues: this.tray.settings.voiceCues,
      pushToTalk: this.tray.settings.pushToTalk,
      volumeKeys: this.tray.settings.volumeKeys,
      keyAccess: keyAccess(),
      version: app.getVersion(),
      platform: process.platform,
      update: this.updates.state,
      deb: this.updates.deb,
      front: this.lastFront()?.name ?? null,
      servers: this.servers.map((s) => ({
        id: s.id,
        name: s.name,
        icon: iconFor(s.url, s.iconFileId),
        url: s.url,
        version: this.slots.get(s.id)?.version ?? "",
      })),
    };
  }

  serverFor(webContentsId: number): Slot | undefined {
    for (const slot of this.slots.values())
      if (slot.view.webContents.id === webContentsId) return slot;
    return undefined;
  }

  setBadge(webContentsId: number, count: number) {
    const slot = this.serverFor(webContentsId);
    if (!slot) return;
    slot.badge = count;
    let total = 0;
    for (const s of this.slots.values()) total += s.badge;
    app.setBadgeCount(total);
    this.pushChrome();
    this.tray.refresh();
  }

  // ---- the live indicator ----

  setVoice(webContentsId: number, raw: unknown) {
    const slot = this.serverFor(webContentsId);
    if (slot) this.calls.set(slot, raw);
  }

  private flashNotice(text: string) {
    clearTimeout(this.noticeTimer);
    this.notice = text;
    this.noticeTimer = setTimeout(() => {
      this.notice = "";
      if (!this.win.isDestroyed()) this.pushChrome();
    }, NOTICE_MS);
  }

  // Everything that shows the call follows it.
  private voiceChanged() {
    this.pushChrome();
    this.tray.refresh();
    this.rebuildAppMenu();
  }

  voiceAction(action: VoiceAction) {
    this.calls.act(action);
  }

  toggleVoicePanel() {
    if (this.voicePanel.open) {
      this.voicePanel.hide();
      return;
    }
    const voice = this.calls.chrome();
    if (!voice) return;
    this.switcher.hide(false);
    this.voicePanel.show(voice);
  }

  closeVoicePanel() {
    this.voicePanel.hide();
  }

  // ---- updates ----

  // The updater moved: the strip's pill and the tray's item follow, and
  // the page view is told in case About is the page showing.
  private updateChanged() {
    this.pushChrome();
    this.tray.refresh();
    if (!this.page.webContents.isDestroyed())
      this.page.webContents.send(IPC.updateState, this.updates.state);
  }

  // The tray's one line about an update: the restart, once there is a
  // version to restart into.
  updateTrayItems(): MenuItemConstructorOptions[] {
    const state = this.updates.state;
    if (state.kind !== "ready") return [];
    return [
      {
        label: `Restart to update to Stoop ${state.version}`,
        click: () => this.updates.install(),
      },
    ];
  }

  // ---- the menu ----

  serverMenuItems(): MenuItemConstructorOptions[] {
    return serverMenuItems(
      this.servers.map((server) => ({
        id: server.id,
        name: server.name,
        badge: this.slots.get(server.id)?.badge ?? 0,
      })),
      this.front,
      (id) => this.show(id),
    );
  }

  rebuildAppMenu() {
    const template = appMenu({
      servers: this.serverMenuItems(),
      voice: this.calls.report(),
      settings: this.tray.settings,
      showPage: (page) => this.showPage(page),
      voiceAction: (action) => this.voiceAction(action),
      updateSettings: (patch) => this.updateSettings(patch),
      // On macOS the menu outlives a closed window; with no window there
      // is nothing to zoom.
      setZoom: (zoom) => {
        if (!this.win.isDestroyed()) this.updateSettings({ zoom });
      },
    });
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  }
}

// The address as someone would check it, without the scheme.
function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
