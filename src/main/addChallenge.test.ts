import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddChallenge } from "./addChallenge";

const made = vi.hoisted(() => ({
  sessions: [] as {
    fetch: ReturnType<typeof vi.fn>;
    clearStorageData: ReturnType<typeof vi.fn>;
  }[],
  // What a request through any throwaway session is answered with.
  answer: (_url: string): Response => new Response(),
}));

vi.mock("electron", () => {
  class WebContentsView {
    visible = true;
    webContents = Object.assign(new EventEmitter(), {
      loadURL: vi.fn(async () => {}),
      setWindowOpenHandler: vi.fn(),
    });
    setVisible(on: boolean) {
      this.visible = on;
    }
  }
  return {
    app: { getVersion: () => "0.1.0" },
    WebContentsView,
    session: {
      fromPartition: () => {
        const ses = Object.assign(new EventEmitter(), {
          getUserAgent: () => "Chrome",
          setUserAgent: vi.fn(),
          setPermissionRequestHandler: vi.fn(),
          setPermissionCheckHandler: vi.fn(),
          clearStorageData: vi.fn(async () => {}),
          cookies: { get: async () => [] },
          fetch: vi.fn(async (url: string) => made.answer(url)),
        });
        made.sessions.push(ses);
        return ses;
      },
    },
  };
});

const origin = "https://chat.example.com";
const challenge = () =>
  new Response("<html>", {
    status: 403,
    headers: { "content-type": "text/html", "cf-mitigated": "challenge" },
  });
const stoop = () =>
  new Response(JSON.stringify({ name: "stoop", version: "0.3.0" }), {
    headers: { "content-type": "application/json" },
  });

// The placed views, as the fake above makes them.
type View = { visible: boolean; webContents: EventEmitter };
let up: View[];
let adding: AddChallenge;
const settled = () => new Promise((resolve) => setTimeout(resolve));
const shown = () => vi.waitFor(() => expect(up).toHaveLength(1));

beforeEach(() => {
  made.sessions = [];
  made.answer = challenge;
  up = [];
  adding = new AddChallenge({
    place: (view) => up.push(view as unknown as View),
    remove: (view) => {
      up = up.filter((v) => v !== (view as unknown as View));
    },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => challenge()),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("AddChallenge", () => {
  it("shows nothing for an address that answers", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => stoop()),
    );
    await expect(adding.probe(origin)).resolves.toMatchObject({ ok: true });
    expect(made.sessions).toHaveLength(0);
  });

  it("stays up through a challenge and answers once it is passed", async () => {
    const probe = adding.probe(origin);
    await shown();
    const [view] = up;
    view.webContents.emit("did-navigate", {}, `${origin}/version`, 403);
    await vi.waitFor(() =>
      expect(made.sessions[0].fetch).toHaveBeenCalledTimes(1),
    );
    // Past the recheck's answer, not only its question.
    await settled();
    expect(up).toEqual([view]);
    expect(view.visible).toBe(true);
    made.answer = stoop;
    view.webContents.emit("did-navigate", {}, `${origin}/version`, 200);
    expect(view.visible).toBe(false);
    await expect(probe).resolves.toMatchObject({ ok: true });
    expect(up).toEqual([]);
  });

  it("asks again through the same session, and afresh for a new probe", async () => {
    const probe = adding.probe(origin);
    await shown();
    made.answer = stoop;
    up[0].webContents.emit("did-navigate", {}, `${origin}/version`, 200);
    await probe;
    await expect(adding.check(origin)).resolves.toMatchObject({ ok: true });
    expect(made.sessions).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(adding.fetchFor(origin)).toBeDefined();
    expect(adding.fetchFor("https://other.example.com")).toBeUndefined();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => stoop()),
    );
    await adding.probe(origin);
    expect(fetch).toHaveBeenCalled();
    expect(made.sessions[0].clearStorageData).toHaveBeenCalled();
  });

  it("answers with the challenge when the page is left", async () => {
    const probe = adding.probe(origin);
    await shown();
    adding.drop();
    await expect(probe).resolves.toEqual({
      ok: false,
      kind: "challenge",
      detail: `Got 403 text/html from ${origin}/version`,
    });
    expect(up).toEqual([]);
    expect(made.sessions[0].clearStorageData).toHaveBeenCalled();
  });

  it("puts nothing up when the page was left before the answer", async () => {
    const probe = adding.probe(origin);
    adding.drop();
    await expect(probe).resolves.toMatchObject({ kind: "challenge" });
    expect(up).toEqual([]);
    expect(made.sessions).toHaveLength(0);
  });

  it("gives up when the page closes itself", async () => {
    // The window may fail on a view whose contents are gone; whoever
    // waits is answered all the same.
    const failing = new AddChallenge({
      place: (view) => up.push(view as unknown as View),
      remove: () => {
        throw new Error("no contents");
      },
    });
    const probe = failing.probe(origin);
    await shown();
    const { webContents } = up[0];
    (up[0] as { webContents?: EventEmitter }).webContents = undefined;
    expect(() => webContents.emit("destroyed")).toThrow("no contents");
    await expect(probe).resolves.toMatchObject({ kind: "challenge" });
    expect(failing.view).toBeNull();
    expect(() => failing.drop()).not.toThrow();
  });

  it("gives up when the check is refused past the challenge", async () => {
    const probe = adding.probe(origin);
    await shown();
    up[0].webContents.emit("did-navigate", {}, `${origin}/version`, 200);
    await expect(probe).resolves.toMatchObject({ kind: "challenge" });
    expect(up).toEqual([]);
  });

  it("goes by the page the view landed on last", async () => {
    const probe = adding.probe(origin);
    await shown();
    const [view] = up;
    let late = (_res: Response) => {};
    made.sessions[0].fetch.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        late = resolve;
      }),
    );
    view.webContents.emit("did-navigate", {}, `${origin}/version`, 200);
    await settled();
    view.webContents.emit("did-navigate", {}, `${origin}/version`, 403);
    await settled();
    late(new Response("gone", { status: 502 }));
    await settled();
    expect(up).toEqual([view]);
    expect(view.visible).toBe(true);
    made.answer = stoop;
    view.webContents.emit("did-navigate", {}, `${origin}/version`, 200);
    await expect(probe).resolves.toMatchObject({ ok: true });
  });

  it("keeps the view on the address", async () => {
    const probe = adding.probe(origin);
    await shown();
    const { webContents } = up[0];
    const away = { preventDefault: vi.fn() };
    webContents.emit("will-navigate", away, "https://elsewhere.example/");
    expect(away.preventDefault).toHaveBeenCalled();
    const same = { preventDefault: vi.fn() };
    webContents.emit("will-navigate", same, `${origin}/version?x=1`);
    expect(same.preventDefault).not.toHaveBeenCalled();
    const redirect = {
      isMainFrame: true,
      url: "https://elsewhere.example/",
      preventDefault: vi.fn(),
    };
    webContents.emit("will-redirect", redirect);
    expect(redirect.preventDefault).toHaveBeenCalled();
    await expect(probe).resolves.toMatchObject({ kind: "challenge" });
  });
});
