import { describe, expect, it } from "vitest";
import type { ChromePlate } from "../../shared/bridge";
import {
  countText,
  fitPlates,
  isPriority,
  plateLabel,
  plateStatus,
  readableOn,
} from "./plates";

const plate = (over: Partial<ChromePlate> = {}): ChromePlate => ({
  id: "w",
  name: "Woodshop",
  icon: "",
  badge: 0,
  unread: false,
  state: "ok",
  front: false,
  inCall: false,
  ...over,
});

describe("plateStatus", () => {
  it("puts a server that cannot be shown before what is waiting there", () => {
    expect(
      plateStatus(plate({ state: "unreachable", badge: 3, unread: true })),
    ).toBe("offline");
  });

  it("shows the count over the unread dot", () => {
    expect(plateStatus(plate({ badge: 2, unread: true }))).toBe("count");
    expect(plateStatus(plate({ unread: true }))).toBe("dot");
    expect(plateStatus(plate())).toBe("none");
  });

  it("leaves the front server's count and unread to its own page", () => {
    expect(plateStatus(plate({ front: true, badge: 2, unread: true }))).toBe(
      "none",
    );
    expect(plateStatus(plate({ front: true, state: "too-old" }))).toBe(
      "offline",
    );
  });
});

describe("countText", () => {
  it("caps the count at 99+", () => {
    expect(countText(7)).toBe("7");
    expect(countText(99)).toBe("99");
    expect(countText(100)).toBe("99+");
  });
});

describe("plateLabel", () => {
  it("says everything the plate shows", () => {
    expect(plateLabel(plate({ badge: 3, inCall: true }))).toBe(
      "Woodshop, 3 alerts, in a call",
    );
    expect(plateLabel(plate({ badge: 1 }))).toBe("Woodshop, 1 alert");
    expect(plateLabel(plate({ unread: true }))).toBe(
      "Woodshop, unread messages",
    );
    expect(plateLabel(plate({ state: "unreachable" }))).toBe(
      "Woodshop, cannot be reached",
    );
    expect(plateLabel(plate({ front: true, badge: 4 }))).toBe("Woodshop");
  });
});

describe("readableOn", () => {
  it("picks the dark canvas over white on Brownstone's accent", () => {
    expect(readableOn("#e2725b", "#141517", "#ffffff")).toBe("#141517");
  });

  it("picks white on a dark accent", () => {
    expect(readableOn("#1f4fa0", "#141517", "#ffffff")).toBe("#ffffff");
  });

  it("reads three-digit colours", () => {
    expect(readableOn("#000", "#fff", "#111")).toBe("#fff");
  });
});

describe("fitPlates", () => {
  const quiet = (full: number) => ({ full, priority: false, front: false });
  const alerting = (full: number) => ({ full, priority: true, front: false });
  const front = (full: number) => ({ full, priority: true, front: true });

  it("keeps every name when the row fits", () => {
    expect(fitPlates([front(100), quiet(100)], 24, 4, 204)).toEqual([
      true,
      true,
    ]);
  });

  it("shrinks quiet plates from the right first", () => {
    const plates = [front(100), quiet(100), quiet(100), alerting(100)];
    // 412 wide; one quiet plate to a tile saves 76.
    expect(fitPlates(plates, 24, 4, 340)).toEqual([true, true, false, true]);
    expect(fitPlates(plates, 24, 4, 260)).toEqual([true, false, false, true]);
  });

  it("shrinks the plates that matter only after every quiet one, the front last", () => {
    const plates = [front(100), quiet(100), alerting(100)];
    expect(fitPlates(plates, 24, 4, 200)).toEqual([true, false, false]);
    expect(fitPlates(plates, 24, 4, 100)).toEqual([false, false, false]);
  });

  it("leaves the row to scroll when even tiles do not fit", () => {
    expect(fitPlates([front(100), quiet(100)], 24, 4, 10)).toEqual([
      false,
      false,
    ]);
  });
});

describe("isPriority", () => {
  it("is the front server, one with alerts, or the one in a call", () => {
    expect(isPriority(plate({ front: true }))).toBe(true);
    expect(isPriority(plate({ badge: 1 }))).toBe(true);
    expect(isPriority(plate({ inCall: true }))).toBe(true);
    expect(isPriority(plate({ unread: true }))).toBe(false);
    expect(isPriority(plate({ state: "unreachable", badge: 2 }))).toBe(false);
  });
});
