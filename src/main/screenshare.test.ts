import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ShareMode } from "../shared/bridge";
import { answerScreenShare, screenShareMode } from "./screenshare";

// Electron as far as the picker goes: one screen to offer, and a picker
// window the test answers for the person.
const electron = vi.hoisted(() => ({
  picker: null as null | {
    loaded: () => void;
    sent: unknown;
    closed: () => void;
  },
  onChoice: null as null | ((event: unknown, choice: unknown) => void),
}));

vi.mock("electron", () => {
  const image = { isEmpty: () => true, toDataURL: () => "" };
  class BrowserWindow {
    webContents = {
      id: 7,
      once: (_event: string, fn: () => void) => {
        if (electron.picker) electron.picker.loaded = fn;
      },
      send: (_channel: string, payload: unknown) => {
        if (electron.picker) electron.picker.sent = payload;
      },
    };
    constructor() {
      electron.picker = { loaded: () => {}, sent: null, closed: () => {} };
    }
    on(_event: string, fn: () => void) {
      if (electron.picker) electron.picker.closed = fn;
    }
    setMenuBarVisibility() {}
    show() {}
    close() {}
    isDestroyed() {
      return false;
    }
    loadURL() {
      return Promise.resolve();
    }
    loadFile() {
      return Promise.resolve();
    }
  }
  return {
    app: { getPath: () => "" },
    BrowserWindow,
    desktopCapturer: {
      getSources: async () => [
        { id: "screen:1:0", name: "Screen 1", thumbnail: image, appIcon: null },
      ],
    },
    dialog: { showMessageBox: vi.fn() },
    ipcMain: {
      on: (_channel: string, fn: (event: unknown, choice: unknown) => void) => {
        electron.onChoice = fn;
      },
      removeListener: () => {},
    },
    shell: { openExternal: vi.fn() },
    systemPreferences: { getMediaAccessStatus: () => "granted" },
  };
});

type Handler = (request: unknown, callback: (streams: unknown) => void) => void;

// Starts a share and returns what main hands the page, together with the
// mode screenShareMode answered at the moment it did.
function share(last: ShareMode, remember = vi.fn()) {
  let handler: Handler = () => {};
  const session = {
    setDisplayMediaRequestHandler: (fn: Handler) => {
      handler = fn;
    },
  };
  answerScreenShare(
    session as never,
    () => null,
    () => ({ panel: "#000" }) as never,
    { last: () => last, remember },
  );
  const answered = new Promise<{ streams: unknown; mode: ShareMode }>(
    (resolve) =>
      handler({}, (streams) => resolve({ streams, mode: screenShareMode() })),
  );
  return { answered, remember };
}

async function pickerOpen() {
  await vi.waitFor(() => expect(electron.picker).not.toBeNull());
  electron.picker?.loaded();
}

const choose = (choice: unknown) =>
  electron.onChoice?.({ sender: { id: 7 } }, choice);

const wayland = process.env.WAYLAND_DISPLAY;
const platform = process.platform;

beforeEach(() => {
  electron.picker = null;
  electron.onChoice = null;
  delete process.env.WAYLAND_DISPLAY;
});

afterEach(() => {
  if (wayland === undefined) delete process.env.WAYLAND_DISPLAY;
  else process.env.WAYLAND_DISPLAY = wayland;
  Object.defineProperty(process, "platform", { value: platform });
});

describe("screen share mode", () => {
  it("is detail before any share", () => {
    expect(screenShareMode()).toBe("detail");
  });

  it("opens the picker on the last mode used", async () => {
    share("motion");
    await pickerOpen();
    expect(electron.picker?.sent).toMatchObject({ mode: "motion" });
  });

  it("records the chosen mode before the share is handed over, and keeps it", async () => {
    const { answered, remember } = share("detail");
    await pickerOpen();
    choose({ id: "screen:1:0", audio: false, mode: "motion" });
    const { streams, mode } = await answered;
    expect(streams).toMatchObject({ video: { id: "screen:1:0" } });
    expect(mode).toBe("motion");
    expect(remember).toHaveBeenCalledWith("motion");
  });

  it("changes nothing when the picker is cancelled", async () => {
    const first = share("detail");
    await pickerOpen();
    choose({ id: "screen:1:0", audio: false, mode: "motion" });
    await first.answered;

    electron.picker = null;
    const remember = vi.fn();
    const second = share("motion", remember);
    await pickerOpen();
    choose(null);
    expect(await second.answered).toEqual({ streams: null, mode: "motion" });
    expect(remember).not.toHaveBeenCalled();
  });

  it("is detail on Wayland, where no picker is shown", async () => {
    Object.defineProperty(process, "platform", { value: "linux" });
    process.env.WAYLAND_DISPLAY = "wayland-0";
    const { answered, remember } = share("motion");
    expect(await answered).toMatchObject({ mode: "detail" });
    expect(electron.picker).toBeNull();
    expect(remember).not.toHaveBeenCalled();
  });
});
