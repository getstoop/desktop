import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { app } from "electron";
import type { Probe } from "../shared/bridge";

// The list of servers this computer knows, kept as one JSON file in the
// app's data directory. Nothing about the person's account lives here;
// each server's session cookie lives in that server's own partition.

export interface Server {
  id: string;
  url: string; // origin, no trailing slash
  name: string;
  // What the server last said of itself, beside the name: its icon's file
  // id and its one-line description, each empty when it has none. Kept so
  // the next start knows them before the server has answered.
  iconFileId: string;
  description: string;
}

const file = () => join(app.getPath("userData"), "servers.json");

export function loadServers(): Server[] {
  try {
    const raw = JSON.parse(readFileSync(file(), "utf8"));
    if (!Array.isArray(raw.servers)) return [];
    // An entry saved before servers had icons and descriptions has
    // neither field; it reads as a server with none.
    return raw.servers
      .filter((s: unknown) => typeof s === "object" && s !== null)
      .map((s: Server) => ({
        ...s,
        iconFileId: typeof s.iconFileId === "string" ? s.iconFileId : "",
        description: typeof s.description === "string" ? s.description : "",
      }));
  } catch {
    return [];
  }
}

export function saveServers(servers: Server[]) {
  mkdirSync(app.getPath("userData"), { recursive: true });
  writeFileSync(file(), JSON.stringify({ servers }, null, 2));
}

// What a probe that found a server says the server calls itself.
export type Identity = Pick<
  Extract<Probe, { ok: true }>,
  "named" | "name" | "description" | "iconFileId"
>;

export function newServer(url: string, name: string): Server {
  return { id: randomUUID(), url, name, iconFileId: "", description: "" };
}

// Brings a saved server up to what its probe just said, and reports
// whether anything moved, so the caller knows to save. A probe the
// instance did not answer for itself changes nothing: the host standing
// in for the name must not replace the name, nor an icon be forgotten,
// because one request failed.
export function refreshIdentity(server: Server, found: Identity): boolean {
  if (!found.named) return false;
  const changed =
    server.name !== found.name ||
    server.iconFileId !== found.iconFileId ||
    server.description !== found.description;
  server.name = found.name;
  server.iconFileId = found.iconFileId;
  server.description = found.description;
  return changed;
}

// The session partition for one server: persisted, and never shared.
export function partitionFor(server: Server): string {
  return `persist:server-${server.id}`;
}
