import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  loadServers,
  newServer,
  partitionFor,
  refreshIdentity,
  saveServers,
} from "./servers";

const electron = vi.hoisted(() => ({ userData: "" }));

vi.mock("electron", () => ({
  app: { getPath: () => electron.userData },
}));

let root: string;
const icon = "0b9f6c7e-2a41-4a51-9d0e-6f1c2b3a4d5e";

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "stoop-servers-"));
  electron.userData = root;
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("the server list", () => {
  it("is empty when nothing was saved", () => {
    expect(loadServers()).toEqual([]);
  });

  it("is empty when the file has no list in it", () => {
    writeFileSync(join(root, "servers.json"), "{}");
    expect(loadServers()).toEqual([]);
    writeFileSync(join(root, "servers.json"), '{"servers": "x"}');
    expect(loadServers()).toEqual([]);
    writeFileSync(join(root, "servers.json"), "[");
    expect(loadServers()).toEqual([]);
  });

  it("reads back what was saved, in order", () => {
    electron.userData = join(root, "fresh");
    const servers = [
      newServer("https://chat.example.com", "The Stoop"),
      newServer("http://localhost:8091", "localhost:8091"),
    ];
    saveServers(servers);
    expect(loadServers()).toEqual(servers);
  });
});

describe("a list saved before servers had icons and descriptions", () => {
  const old = {
    id: "5e1f0c52-6f0a-4c8e-9a53-0f6f2f6f7a11",
    url: "https://chat.example.com",
    name: "The Stoop",
  };

  it("loads, each server with neither", () => {
    writeFileSync(
      join(root, "servers.json"),
      JSON.stringify({ servers: [old] }),
    );
    expect(loadServers()).toEqual([
      { ...old, iconFileId: "", description: "" },
    ]);
  });

  it("reads a field of the wrong type as none", () => {
    writeFileSync(
      join(root, "servers.json"),
      JSON.stringify({
        servers: [{ ...old, iconFileId: 7, description: null }],
      }),
    );
    expect(loadServers()).toEqual([
      { ...old, iconFileId: "", description: "" },
    ]);
  });

  it("keeps the fields once they are saved", () => {
    const [server] = [{ ...old, iconFileId: icon, description: "Chat." }];
    saveServers([server]);
    expect(loadServers()).toEqual([server]);
  });
});

describe("refreshIdentity", () => {
  const saved = () => ({
    ...newServer("https://chat.example.com", "The Stoop"),
    iconFileId: icon,
    description: "Chat for the block.",
  });
  const found = {
    named: true,
    name: "The Stoop",
    iconFileId: icon,
    description: "Chat for the block.",
  };

  it("changes nothing when the server says what is saved", () => {
    const server = saved();
    expect(refreshIdentity(server, found)).toBe(false);
    expect(server).toMatchObject({ name: "The Stoop", iconFileId: icon });
  });

  it("takes a new name, icon or description, and says so", () => {
    const other = "9d2c4b1a-7e3f-4f60-8a15-3c2b1a0f9e8d";
    for (const change of [
      { name: "Maple Street" },
      { iconFileId: other },
      { description: "Who has the ladder." },
    ]) {
      const server = saved();
      expect(refreshIdentity(server, { ...found, ...change })).toBe(true);
      expect(server).toMatchObject(change);
    }
  });

  it("drops an icon and a description the server no longer has", () => {
    const server = saved();
    expect(
      refreshIdentity(server, { ...found, iconFileId: "", description: "" }),
    ).toBe(true);
    expect(server).toMatchObject({ iconFileId: "", description: "" });
  });

  it("fills in a server saved before it had either", () => {
    const server = newServer("https://chat.example.com", "The Stoop");
    expect(refreshIdentity(server, found)).toBe(true);
    expect(server).toMatchObject({ iconFileId: icon });
  });

  it("keeps what is saved when the instance did not answer", () => {
    const server = saved();
    const unanswered = {
      named: false,
      name: "chat.example.com",
      iconFileId: "",
      description: "",
    };
    expect(refreshIdentity(server, unanswered)).toBe(false);
    expect(server).toMatchObject({
      name: "The Stoop",
      iconFileId: icon,
      description: "Chat for the block.",
    });
  });
});

describe("newServer", () => {
  it("gives each server its own id", () => {
    const a = newServer("https://chat.example.com", "A");
    const b = newServer("https://chat.example.com", "A");
    expect(a).toMatchObject({
      url: "https://chat.example.com",
      name: "A",
      iconFileId: "",
      description: "",
    });
    expect(a.id).not.toBe(b.id);
    expect(a.id).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("partitionFor", () => {
  it("is persisted and named for the server alone", () => {
    const server = newServer("https://chat.example.com", "A");
    expect(partitionFor(server)).toBe(`persist:server-${server.id}`);
  });
});
