import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const image = vi.hoisted(() => ({
  empty: false,
  // What a resize comes back as: its width, 0 for one that failed.
  resizedTo: 96,
  resized: [] as unknown[],
}));

vi.mock("electron", () => ({
  nativeImage: {
    createFromBuffer: (bytes: Buffer) => ({
      isEmpty: () => image.empty,
      getSize: () => ({ width: 1, height: 1 }),
      resize(options: unknown) {
        image.resized.push(options);
        return {
          isEmpty: () => image.resizedTo === 0,
          getSize: () => ({ width: image.resizedTo, height: image.resizedTo }),
          toDataURL: () => "data:image/png;base64,small",
        };
      },
      toDataURL: () => `data:image/png;base64,${bytes.length}`,
    }),
  },
}));

const origin = "https://chat.example.com";
const id = "0b9f6c7e-2a41-4a51-9d0e-6f1c2b3a4d5e";
const other = "9d2c4b1a-7e3f-4f60-8a15-3c2b1a0f9e8d";

// The first bytes of a PNG: its signature and the header that states its
// size. Enough for everything here, which decodes nothing.
function png(width: number, height: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

const served = (bytes: Uint8Array<ArrayBuffer>, status = 200) =>
  new Response(bytes, { status, headers: { "content-type": "image/png" } });

// The cache lives in the module, so each test gets a fresh one.
async function icons() {
  vi.resetModules();
  return import("./icons");
}

beforeEach(() => {
  image.empty = false;
  image.resizedTo = 96;
  image.resized = [];
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("iconUrl", () => {
  it("is the file on the server's own origin", async () => {
    const { iconUrl } = await icons();
    expect(iconUrl(origin, id)).toBe(`${origin}/files/${id}`);
    expect(iconUrl("http://localhost:8091", id)).toBe(
      `http://localhost:8091/files/${id}`,
    );
  });

  it("is nothing for what is not a file id", async () => {
    const { iconUrl } = await icons();
    expect(iconUrl(origin, "")).toBeNull();
    expect(iconUrl(origin, "../version")).toBeNull();
    expect(iconUrl(origin, "//elsewhere.example/a.png")).toBeNull();
    expect(iconUrl(origin, `${id}?invite=x`)).toBeNull();
  });

  it("is nothing for what is not an origin", async () => {
    const { iconUrl } = await icons();
    expect(iconUrl("not a url", id)).toBeNull();
    expect(iconUrl(`${origin}/somewhere`, id)).toBeNull();
  });
});

describe("pngSize", () => {
  it("reads the size a PNG states", async () => {
    const { pngSize } = await icons();
    expect(pngSize(png(512, 512))).toEqual({ width: 512, height: 512 });
  });

  it("is null for anything else", async () => {
    const { pngSize } = await icons();
    expect(pngSize(new Uint8Array(0))).toBeNull();
    expect(
      pngSize(new TextEncoder().encode("<svg></svg>".repeat(4))),
    ).toBeNull();
    expect(pngSize(png(0, 512))).toBeNull();
    const jpeg = png(512, 512);
    jpeg.set([0xff, 0xd8, 0xff, 0xe0]);
    expect(pngSize(jpeg)).toBeNull();
  });
});

describe("loadIcon", () => {
  it("fetches the icon from the server, with no redirect followed", async () => {
    const fetch = vi.fn().mockResolvedValue(served(png(512, 512)));
    vi.stubGlobal("fetch", fetch);
    const { loadIcon } = await icons();
    await expect(loadIcon(origin, id)).resolves.toBe(
      "data:image/png;base64,small",
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe(`${origin}/files/${id}`);
    expect(fetch.mock.calls[0][1]).toMatchObject({ redirect: "error" });
    expect(image.resized).toEqual([{ width: 96 }]);
  });

  it("asks through the fetch it is given", async () => {
    const global = vi.fn();
    vi.stubGlobal("fetch", global);
    const own = vi.fn().mockResolvedValue(served(png(512, 512)));
    const { loadIcon } = await icons();
    await expect(loadIcon(origin, id, own)).resolves.not.toBe("");
    expect(own.mock.calls[0][1]).toMatchObject({ redirect: "error" });
    expect(global).not.toHaveBeenCalled();
  });

  it("leaves a small icon the size it is", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(served(png(64, 64))));
    const { loadIcon } = await icons();
    await expect(loadIcon(origin, id)).resolves.toBe(
      "data:image/png;base64,33",
    );
    expect(image.resized).toEqual([]);
  });

  it("fetches an icon once, however often it is asked for", async () => {
    const fetch = vi.fn().mockResolvedValue(served(png(512, 512)));
    vi.stubGlobal("fetch", fetch);
    const { iconFor, loadIcon } = await icons();
    expect(iconFor(origin, id)).toBe("");
    const [a, b] = await Promise.all([
      loadIcon(origin, id),
      loadIcon(origin, id),
    ]);
    expect(a).toBe(b);
    await loadIcon(origin, id);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(iconFor(origin, id)).toBe(a);
  });

  it("keeps each server's icon, and each icon, apart", async () => {
    const fetch = vi.fn(async () => served(png(512, 512)));
    vi.stubGlobal("fetch", fetch);
    const { iconFor, loadIcon } = await icons();
    await loadIcon(origin, id);
    expect(iconFor("https://other.example.com", id)).toBe("");
    expect(iconFor(origin, other)).toBe("");
    await loadIcon(origin, other);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("asks nothing for a server with no icon", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { loadIcon } = await icons();
    await expect(loadIcon(origin, "")).resolves.toBe("");
    await expect(loadIcon(origin, "../version")).resolves.toBe("");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("is empty, and asks again next time, when the fetch fails", async () => {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce(served(png(512, 512), 401))
      .mockResolvedValueOnce(served(png(512, 512)));
    vi.stubGlobal("fetch", fetch);
    const { iconFor, loadIcon } = await icons();
    await expect(loadIcon(origin, id)).resolves.toBe("");
    await expect(loadIcon(origin, id)).resolves.toBe("");
    expect(iconFor(origin, id)).toBe("");
    await expect(loadIcon(origin, id)).resolves.not.toBe("");
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("refuses what is not a PNG of a sane size", async () => {
    const { loadIcon } = await icons();
    const refused = async (bytes: Uint8Array<ArrayBuffer>) => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(served(bytes)));
      await expect(loadIcon(origin, id)).resolves.toBe("");
    };
    await refused(new TextEncoder().encode("<svg onload=alert(1)></svg>"));
    await refused(png(30000, 30000));
    await refused(png(512, 96));
    await refused(png(96, 512));
    const heavy = new Uint8Array(2 * 1024 * 1024 + 1);
    heavy.set(png(512, 512));
    await refused(heavy);
    image.empty = true;
    await refused(png(512, 512));
  });

  it("stops reading a body that never says how long it is", async () => {
    // Half a megabyte a piece, for as long as anyone goes on asking.
    let sent = 0;
    let cancelled = false;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        controller.enqueue(new Uint8Array(512 * 1024));
      },
      cancel() {
        cancelled = true;
      },
    });
    const fetch = vi.fn(
      async (_url: string, _init: { signal: AbortSignal }) =>
        new Response(endless, { headers: { "content-type": "image/png" } }),
    );
    vi.stubGlobal("fetch", fetch);
    const { iconFor, loadIcon } = await icons();
    await expect(loadIcon(origin, id)).resolves.toBe("");
    expect(cancelled).toBe(true);
    // Just past the 2 MB cap, and no further.
    expect(sent).toBeLessThanOrEqual(6);
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
    expect(iconFor(origin, id)).toBe("");
  });

  it("does not keep an icon whose small copy came out empty", async () => {
    const fetch = vi.fn(async () => served(png(512, 512)));
    vi.stubGlobal("fetch", fetch);
    const { iconFor, loadIcon } = await icons();
    image.resizedTo = 0;
    await expect(loadIcon(origin, id)).resolves.toBe("");
    expect(iconFor(origin, id)).toBe("");
    image.resizedTo = 96;
    await expect(loadIcon(origin, id)).resolves.not.toBe("");
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
