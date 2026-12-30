import type { ChromePlate } from "../../shared/bridge";

// What a plate says, and how the row of them fits the strip. Kept apart
// from the page so it can be read without a DOM.

// One thing at a time beside the name, first match wins: a server that
// cannot be shown says so, then what is waiting there. The front server's
// page shows its own count and unread, so its plate does not.
export type PlateStatus = "offline" | "count" | "dot" | "none";

export function plateStatus(plate: ChromePlate): PlateStatus {
  if (plate.state !== "ok") return "offline";
  if (plate.front) return "none";
  if (plate.badge > 0) return "count";
  if (plate.unread) return "dot";
  return "none";
}

export const countText = (badge: number) =>
  badge > 99 ? "99+" : String(badge);

const REASON: Record<Exclude<ChromePlate["state"], "ok">, string> = {
  unreachable: "cannot be reached",
  "too-old": "needs updating",
  "not-stoop": "is not a Stoop server",
};

// Everything the plate shows, in words: its label, and its tooltip when
// it is only a tile.
export function plateLabel(plate: ChromePlate): string {
  const parts = [plate.name];
  const status = plateStatus(plate);
  if (plate.state !== "ok") parts.push(REASON[plate.state]);
  if (status === "count")
    parts.push(
      plate.badge === 1 ? "1 alert" : `${countText(plate.badge)} alerts`,
    );
  if (status === "dot") parts.push("unread messages");
  if (plate.inCall) parts.push("in a call");
  return parts.join(", ");
}

// Which plates show their name and which only their tile, given each
// plate's full width, the tile's width, the gap between plates and the
// room the row has. Quiet plates give up their names first, from the
// right; then the ones that matter (the front server, any with alerts,
// the one in a call), from the right, the front server last. A row that
// still does not fit scrolls.
export interface FitPlate {
  full: number;
  priority: boolean;
  front: boolean;
}

export function fitPlates(
  plates: readonly FitPlate[],
  tile: number,
  gap: number,
  room: number,
): boolean[] {
  const full = plates.map(() => true);
  let width =
    plates.reduce((sum, p) => sum + p.full, 0) +
    gap * Math.max(0, plates.length - 1);
  const order = [
    ...indexes(plates, (p) => !p.priority),
    ...indexes(plates, (p) => p.priority && !p.front),
    ...indexes(plates, (p) => p.front),
  ];
  for (const i of order) {
    if (width <= room) break;
    full[i] = false;
    width -= plates[i].full - tile;
  }
  return full;
}

// The indexes of the plates that match, rightmost first.
function indexes(
  plates: readonly FitPlate[],
  match: (p: FitPlate) => boolean,
): number[] {
  const found: number[] = [];
  for (let i = plates.length - 1; i >= 0; i--)
    if (match(plates[i])) found.push(i);
  return found;
}

// A plate that keeps its name longest.
export const isPriority = (plate: ChromePlate) =>
  plate.front || plate.inCall || plateStatus(plate) === "count";
