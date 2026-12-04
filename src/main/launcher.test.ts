import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { appImagePath, ENTRY_NAME, entryText, execArg } from "./launcher";

describe("appImagePath", () => {
  const env = {
    APPIMAGE: "/home/robin/Apps/Stoop-0.6.0.AppImage",
    APPDIR: "/tmp/.mount_StoopAbC123",
  };

  it("is the AppImage when the binary runs from its mount", () => {
    expect(appImagePath(env, "/tmp/.mount_StoopAbC123/stoop-desktop")).toBe(
      env.APPIMAGE,
    );
  });

  it("is null outside an AppImage", () => {
    expect(appImagePath({}, "/opt/Stoop/stoop-desktop")).toBeNull();
  });

  it("is null when the variables are another AppImage's", () => {
    expect(appImagePath(env, "/opt/Stoop/stoop-desktop")).toBeNull();
    expect(
      appImagePath(env, "/tmp/.mount_StoopAbC123456/stoop-desktop"),
    ).toBeNull();
  });

  it("is null for a path an entry cannot hold", () => {
    const mount = "/tmp/.mount_StoopAbC123/stoop-desktop";
    expect(appImagePath({ ...env, APPIMAGE: "Stoop.AppImage" }, mount)).toBe(
      null,
    );
    expect(
      appImagePath({ ...env, APPIMAGE: "/home/robin/a\nExec=x" }, mount),
    ).toBeNull();
  });
});

describe("execArg", () => {
  it("leaves a plain path bare", () => {
    expect(execArg("/home/robin/Apps/Stoop-0.6.0.AppImage")).toBe(
      "/home/robin/Apps/Stoop-0.6.0.AppImage",
    );
  });

  it("keeps a path with spaces as one argument", () => {
    expect(execArg("/home/robin/My Apps/Stoop.AppImage")).toBe(
      '"/home/robin/My Apps/Stoop.AppImage"',
    );
  });

  it("escapes what the quotes do not make literal", () => {
    expect(execArg('/a/"b"')).toBe('"/a/\\\\"b\\\\""');
    expect(execArg("/a/$HOME")).toBe('"/a/\\\\$HOME"');
    expect(execArg("/a/`b`")).toBe('"/a/\\\\`b\\\\`"');
    expect(execArg("/a/b\\c")).toBe('"/a/b\\\\\\\\c"');
  });

  it("doubles a percent sign so it is not read as a field code", () => {
    expect(execArg("/a/100%U")).toBe("/a/100%%U");
    expect(execArg("/a/100% U")).toBe('"/a/100%% U"');
  });
});

describe("entryText", () => {
  const text = entryText("/home/robin/Apps/Stoop.AppImage");

  it("runs the AppImage with the link", () => {
    expect(text).toContain("\nExec=/home/robin/Apps/Stoop.AppImage %U\n");
  });

  it("claims the scheme and stays out of the app menu", () => {
    expect(text).toContain("\nMimeType=x-scheme-handler/stoop;\n");
    expect(text).toContain("\nNoDisplay=true\n");
  });

  it("names no window class, so no window is matched to it", () => {
    expect(text).not.toContain("StartupWMClass");
  });
});

describe("ENTRY_NAME", () => {
  it("is not the entry the .deb installs and Electron claims for", () => {
    const pkg = JSON.parse(
      readFileSync(join(__dirname, "..", "..", "package.json"), "utf8"),
    ) as { desktopName?: string };
    expect(pkg.desktopName).toBe("stoop-desktop.desktop");
    expect(ENTRY_NAME).not.toBe(pkg.desktopName);
  });
});
