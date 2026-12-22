import { describe, expect, it, vi } from "vitest";
import { desktopUserAgent, serverFetch } from "./slot";

vi.mock("electron", () => ({
  app: { getVersion: () => "0.1.0" },
}));

const chrome =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

describe("desktopUserAgent", () => {
  it("drops the package's name, keeps Electron's, and appends ours", () => {
    const electron =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) stoop-desktop/0.1.0 Chrome/134.0.0.0 Electron/35.0.0 Safari/537.36";
    expect(desktopUserAgent(electron)).toBe(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Electron/35.0.0 Safari/537.36 Stoop-Desktop/0.1.0",
    );
  });

  it("leaves a plain Chrome user agent as it is, marked", () => {
    expect(desktopUserAgent(chrome)).toBe(`${chrome} Stoop-Desktop/0.1.0`);
  });
});

describe("serverFetch", () => {
  const origin = "https://chat.example.com";
  const made = (cookies: { name: string; value: string }[]) => {
    const get = vi.fn().mockResolvedValue(cookies);
    const fetch = vi.fn().mockResolvedValue(new Response("{}"));
    const ses = { cookies: { get }, fetch } as unknown as Parameters<
      typeof serverFetch
    >[0];
    return { get, fetch, ask: serverFetch(ses, origin) };
  };

  it("carries the clearance and leaves the session's cookies out", async () => {
    const { get, fetch, ask } = made([{ name: "cf_clearance", value: "abc" }]);
    await ask(`${origin}/version`, { headers: { accept: "image/png" } });
    expect(get).toHaveBeenCalledWith({
      url: `${origin}/version`,
      name: "cf_clearance",
    });
    const init = fetch.mock.calls[0][1];
    expect(init.credentials).toBe("omit");
    expect(Object.fromEntries(init.headers)).toEqual({
      accept: "image/png",
      cookie: "cf_clearance=abc",
    });
  });

  it("sends no cookie when there is no clearance", async () => {
    const { fetch, ask } = made([]);
    await ask(`${origin}/version`, { redirect: "error" });
    const init = fetch.mock.calls[0][1];
    expect(init.headers.has("cookie")).toBe(false);
    expect(init.redirect).toBe("error");
  });

  it("asks no one but its own server", async () => {
    const { get, fetch, ask } = made([]);
    await expect(ask("https://other.example.com/version")).rejects.toThrow();
    await expect(ask("http://chat.example.com/version")).rejects.toThrow();
    expect(get).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
