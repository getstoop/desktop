import type { ChromePlate } from "../shared/bridge";

// The strip's plates, one per server in the saved order, from what the
// window already knows about each. Kept apart from the window so it can
// be read without Electron.

interface PlateServer {
  id: string;
  name: string;
  url: string;
  iconFileId: string;
}

export interface PlateSlot {
  badge: number;
  unread: boolean;
  gated: boolean;
  gate?: { kind: string };
}

export function chromePlates(
  servers: readonly PlateServer[],
  slots: ReadonlyMap<string, PlateSlot>,
  front: string | null,
  // The server whose page holds the call, if any.
  inCall: string | undefined,
  icon: (url: string, iconFileId: string) => string,
): ChromePlate[] {
  return servers.map((server) => {
    const slot = slots.get(server.id);
    return {
      id: server.id,
      name: server.name,
      icon: icon(server.url, server.iconFileId),
      badge: slot?.badge ?? 0,
      unread: slot?.unread ?? false,
      state: plateState(slot),
      front: server.id === front,
      inCall: server.id === inCall,
    };
  });
}

// A gated server says why; anything else is fine to show.
function plateState(slot: PlateSlot | undefined): ChromePlate["state"] {
  if (!slot?.gated) return "ok";
  const kind = slot.gate?.kind;
  return kind === "too-old" || kind === "not-stoop" ? kind : "unreachable";
}
