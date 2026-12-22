import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isFileId,
  meetsMinimum,
  normalizeServerUrl,
  probeIdentity,
  probeServer,
} from "./probe";

describe("normalizeServerUrl", () => {
  it("adds https:// when no scheme was typed", () => {
    expect(normalizeServerUrl("chat.example.com")).toBe(
      "https://chat.example.com",
    );
  });

  it("keeps http:// as given", () => {
    expect(normalizeServerUrl("http://localhost:8091")).toBe(
      "http://localhost:8091",
    );
  });

  it("keeps the port and drops the path, query and fragment", () => {
    expect(
      normalizeServerUrl("https://chat.example.com:8443/join/CODE?x=1#top"),
    ).toBe("https://chat.example.com:8443");
  });

  it("trims whitespace and lowercases the host", () => {
    expect(normalizeServerUrl("  HTTPS://Chat.Example.COM  ")).toBe(
      "https://chat.example.com",
    );
  });

  it("returns null for nothing", () => {
    expect(normalizeServerUrl("")).toBeNull();
    expect(normalizeServerUrl("   ")).toBeNull();
  });

  it("returns null for schemes other than http and https", () => {
    expect(normalizeServerUrl("ftp://chat.example.com")).toBeNull();
    expect(normalizeServerUrl("file:///etc/hosts")).toBeNull();
    expect(normalizeServerUrl("javascript://alert(1)")).toBeNull();
  });

  it("returns null for what is not a URL", () => {
    expect(normalizeServerUrl("not a url")).toBeNull();
    expect(normalizeServerUrl("https://")).toBeNull();
  });
});

describe("meetsMinimum", () => {
  it("passes the minimum and anything above it", () => {
    expect(meetsMinimum("0.1.0")).toBe(true);
    expect(meetsMinimum("0.1.1")).toBe(true);
    expect(meetsMinimum("0.2.0")).toBe(true);
    expect(meetsMinimum("1.0.0")).toBe(true);
  });

  it("fails anything below it", () => {
    expect(meetsMinimum("0.0.9")).toBe(false);
    expect(meetsMinimum("0.0.0")).toBe(false);
  });

  it("reads a v prefix and ignores a suffix", () => {
    expect(meetsMinimum("v0.1.0")).toBe(true);
    expect(meetsMinimum("v0.0.1")).toBe(false);
    expect(meetsMinimum("0.1.0-rc.1")).toBe(true);
    expect(meetsMinimum("0.0.1+build.7")).toBe(false);
  });

  it("passes a build without a stamp", () => {
    expect(meetsMinimum("dev")).toBe(true);
    expect(meetsMinimum("")).toBe(true);
    expect(meetsMinimum("abc123")).toBe(true);
  });
});

describe("probeServer", () => {
  const origin = "https://chat.example.com";

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json; charset=utf-8" },
    });

  const version = (body: unknown) =>
    vi.fn().mockResolvedValueOnce(json(body)).mockResolvedValue(json({}));

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks GET /version, then the instance for its name", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        json({ name: "stoop", version: "0.3.0", bridge: 5 }),
      )
      .mockResolvedValueOnce(json({ instanceName: "The Stoop" }));
    vi.stubGlobal("fetch", fetch);

    await expect(probeServer(origin)).resolves.toEqual({
      ok: true,
      version: "0.3.0",
      bridge: 5,
      named: true,
      name: "The Stoop",
      description: "",
      iconFileId: "",
    });
    expect(fetch.mock.calls[0][0]).toBe(`${origin}/version`);
    expect(fetch.mock.calls[1][0]).toBe(
      `${origin}/stoop.instance.v1.InstanceService/GetInstanceStatus`,
    );
    expect(fetch.mock.calls[1][1]).toMatchObject({ method: "POST" });
  });

  it("reads bridge 0 from a server that publishes none", async () => {
    vi.stubGlobal("fetch", version({ name: "stoop", version: "0.1.0" }));
    await expect(probeServer(origin)).resolves.toMatchObject({
      ok: true,
      bridge: 0,
    });
  });

  const status = (body: unknown, code = 200) =>
    vi
      .fn()
      .mockResolvedValueOnce(json({ name: "stoop", version: "0.25.0" }))
      .mockResolvedValueOnce(json(body, code));

  const icon = "0b9f6c7e-2a41-4a51-9d0e-6f1c2b3a4d5e";

  it("reads the description and the icon beside the name", async () => {
    vi.stubGlobal(
      "fetch",
      status({
        instanceName: "Maple Street",
        instanceDescription: "Chat for the block.",
        instanceIconFileId: icon,
      }),
    );
    await expect(probeServer(origin)).resolves.toMatchObject({
      named: true,
      name: "Maple Street",
      description: "Chat for the block.",
      iconFileId: icon,
    });
  });

  it("reads neither from a server older than both", async () => {
    vi.stubGlobal(
      "fetch",
      status({ instanceName: "The Stoop", setupRequired: false }),
    );
    await expect(probeServer(origin)).resolves.toMatchObject({
      named: true,
      name: "The Stoop",
      description: "",
      iconFileId: "",
    });
  });

  it("keeps a description to one line of 160 characters", async () => {
    vi.stubGlobal(
      "fetch",
      status({ instanceDescription: `  one\n\ttwo  ${"x".repeat(200)}` }),
    );
    const probe = await probeServer(origin);
    expect(probe).toMatchObject({ ok: true });
    if (!probe.ok) return;
    expect(probe.description.startsWith("one two x")).toBe(true);
    expect(probe.description).toHaveLength(160);
  });

  it("takes nothing but a file id for the icon", async () => {
    for (const id of ["../../version", "https://elsewhere.example/a.png", 7]) {
      vi.stubGlobal("fetch", status({ instanceIconFileId: id }));
      await expect(probeServer(origin)).resolves.toMatchObject({
        iconFileId: "",
      });
    }
  });

  it("names the server by host when the instance does not answer", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({ name: "stoop", version: "0.3.0" }))
      .mockRejectedValueOnce(new Error("boom"));
    vi.stubGlobal("fetch", fetch);
    await expect(probeServer(origin)).resolves.toMatchObject({
      ok: true,
      named: false,
      name: "chat.example.com",
      description: "",
      iconFileId: "",
    });
  });

  it("is not named by an instance that answers with an error", async () => {
    vi.stubGlobal("fetch", status({ code: "unavailable" }, 503));
    await expect(probeServer(origin)).resolves.toMatchObject({
      ok: true,
      named: false,
      name: "chat.example.com",
    });
  });

  it("names the server by host when the instance name is empty", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(json({ name: "stoop", version: "0.3.0" }))
      .mockResolvedValueOnce(json({ instanceName: "" }));
    vi.stubGlobal("fetch", fetch);
    await expect(probeServer(origin)).resolves.toMatchObject({
      named: true,
      name: "chat.example.com",
    });
  });

  it("is not Stoop when /version is not JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("<html>", {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
      ),
    );
    await expect(probeServer(origin)).resolves.toEqual({
      ok: false,
      kind: "not-stoop",
      detail: `Got 200 text/html from ${origin}/version`,
    });
  });

  const page = (headers: Record<string, string> = {}) =>
    new Response("<html>", {
      status: 403,
      headers: { "content-type": "text/html; charset=UTF-8", ...headers },
    });

  it("is a challenge when the answer is marked as one", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(page({ "cf-mitigated": "challenge" })),
    );
    await expect(probeServer(origin)).resolves.toEqual({
      ok: false,
      kind: "challenge",
      detail: `Got 403 text/html from ${origin}/version`,
    });
  });

  it("is not Stoop when a 403 page is not marked as a challenge", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(page()));
    await expect(probeServer(origin)).resolves.toMatchObject({
      kind: "not-stoop",
    });
  });

  it("asks everything through the fetch it is given", async () => {
    const global = vi.fn();
    vi.stubGlobal("fetch", global);
    const own = version({ name: "stoop", version: "0.3.0" });
    await expect(probeServer(origin, own)).resolves.toMatchObject({ ok: true });
    expect(own).toHaveBeenCalledTimes(2);
    expect(global).not.toHaveBeenCalled();
  });

  it("reads Chromium's names for the same failures", async () => {
    const failing = (message: string) =>
      probeServer(origin, vi.fn().mockRejectedValue(new Error(message)));
    await expect(failing("net::ERR_CONNECTION_REFUSED")).resolves.toMatchObject(
      {
        kind: "unreachable",
        detail:
          "Connection refused. Check the address, or that the server is running.",
      },
    );
    for (const code of ["NAME_NOT_RESOLVED", "INTERNET_DISCONNECTED"])
      await expect(failing(`net::ERR_${code}`)).resolves.toMatchObject({
        kind: "unreachable",
        detail: "That host name does not resolve. Check the address.",
      });
  });

  it("is not Stoop when /version is missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("", {
          status: 404,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
    await expect(probeServer(origin)).resolves.toMatchObject({
      ok: false,
      kind: "not-stoop",
      detail: `Got 404 application/json from ${origin}/version`,
    });
  });

  it("is not Stoop when the JSON does not parse", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("{not json", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      ),
    );
    await expect(probeServer(origin)).resolves.toEqual({
      ok: false,
      kind: "not-stoop",
      detail: `${origin}/version is not JSON`,
    });
  });

  it("is not Stoop when the JSON says something else", async () => {
    vi.stubGlobal("fetch", version({ name: "other", version: "1.0.0" }));
    await expect(probeServer(origin)).resolves.toMatchObject({
      ok: false,
      kind: "not-stoop",
      detail: `${origin}/version answered, but not as Stoop`,
    });
    vi.stubGlobal("fetch", version({ name: "stoop", version: 3 }));
    await expect(probeServer(origin)).resolves.toMatchObject({
      kind: "not-stoop",
    });
  });

  it("is unreachable when the connection is refused", async () => {
    const err = new TypeError("fetch failed", {
      cause: { code: "ECONNREFUSED" },
    });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(err));
    await expect(probeServer(origin)).resolves.toEqual({
      ok: false,
      kind: "unreachable",
      detail:
        "Connection refused. Check the address, or that the server is running.",
    });
  });

  it("is unreachable when the host does not resolve", async () => {
    const err = new TypeError("fetch failed", { cause: { code: "ENOTFOUND" } });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(err));
    await expect(probeServer(origin)).resolves.toMatchObject({
      kind: "unreachable",
      detail: "That host name does not resolve. Check the address.",
    });
  });

  it("is unreachable when the server does not answer in time", async () => {
    const err = new Error("The operation was aborted due to timeout");
    err.name = "TimeoutError";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(err));
    await expect(probeServer(origin)).resolves.toMatchObject({
      kind: "unreachable",
      detail: "No answer within six seconds.",
    });
  });

  it("passes any other failure through in words", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("certificate has expired")),
    );
    await expect(probeServer(origin)).resolves.toMatchObject({
      kind: "unreachable",
      detail: "certificate has expired",
    });
  });
});

describe("probeIdentity", () => {
  const origin = "https://chat.example.com";
  const id = "0b6f6a52-2f1c-4d4e-9a55-3f3c1b2a9d10";

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks the instance alone, never /version", async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          instanceName: "Renamed",
          instanceDescription: "New words",
          instanceIconFileId: id,
        }),
        { headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetch);
    await expect(probeIdentity(origin)).resolves.toEqual({
      named: true,
      name: "Renamed",
      description: "New words",
      iconFileId: id,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe(
      `${origin}/stoop.instance.v1.InstanceService/GetInstanceStatus`,
    );
  });

  it("asks through the fetch it is given", async () => {
    const global = vi.fn();
    vi.stubGlobal("fetch", global);
    const own = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ instanceName: "Own" })));
    await expect(probeIdentity(origin, own)).resolves.toMatchObject({
      name: "Own",
    });
    expect(global).not.toHaveBeenCalled();
  });

  it("is not named when the instance does not answer", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("boom")));
    await expect(probeIdentity(origin)).resolves.toMatchObject({
      named: false,
    });
  });
});

describe("isFileId", () => {
  it("is a UUID and nothing else", () => {
    expect(isFileId("0b9f6c7e-2a41-4a51-9d0e-6f1c2b3a4d5e")).toBe(true);
    expect(isFileId("")).toBe(false);
    expect(isFileId("0b9f6c7e-2a41-4a51-9d0e-6f1c2b3a4d5e/..")).toBe(false);
    expect(isFileId("0b9f6c7e2a414a519d0e6f1c2b3a4d5e")).toBe(false);
    expect(isFileId(undefined)).toBe(false);
  });
});
