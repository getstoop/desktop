import { describe, expect, it, vi } from "vitest";
import { desktopUserAgent } from "./slot";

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
