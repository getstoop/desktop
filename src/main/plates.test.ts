import { describe, expect, it } from "vitest";
import { chromePlates, type PlateSlot } from "./plates";

const server = (id: string, iconFileId = "") => ({
  id,
  name: id.toUpperCase(),
  url: `https://${id}.example`,
  iconFileId,
});
const slot = (over: Partial<PlateSlot> = {}): PlateSlot => ({
  badge: 0,
  unread: false,
  gated: false,
  ...over,
});
const icon = (url: string, id: string) => (id ? `data:${url}` : "");

describe("chromePlates", () => {
  it("lists every server in the saved order", () => {
    const plates = chromePlates(
      [server("b"), server("a")],
      new Map(),
      null,
      undefined,
      icon,
    );
    expect(plates.map((p) => p.id)).toEqual(["b", "a"]);
  });

  it("carries each slot's counts and marks the front and the call", () => {
    const plates = chromePlates(
      [server("a", "i1"), server("b"), server("c")],
      new Map([
        ["a", slot({ badge: 3 })],
        ["b", slot({ unread: true })],
        ["c", slot()],
      ]),
      "c",
      "b",
      icon,
    );
    expect(plates).toEqual([
      {
        id: "a",
        name: "A",
        icon: "data:https://a.example",
        badge: 3,
        unread: false,
        state: "ok",
        front: false,
        inCall: false,
      },
      {
        id: "b",
        name: "B",
        icon: "",
        badge: 0,
        unread: true,
        state: "ok",
        front: false,
        inCall: true,
      },
      {
        id: "c",
        name: "C",
        icon: "",
        badge: 0,
        unread: false,
        state: "ok",
        front: true,
        inCall: false,
      },
    ]);
  });

  it("says why a gated server cannot be shown", () => {
    const plates = chromePlates(
      [server("a"), server("b"), server("c"), server("d")],
      new Map([
        ["a", slot({ gated: true, gate: { kind: "too-old" } })],
        ["b", slot({ gated: true, gate: { kind: "not-stoop" } })],
        ["c", slot({ gated: true, gate: { kind: "unreachable" } })],
        ["d", slot({ gated: true })],
      ]),
      null,
      undefined,
      icon,
    );
    expect(plates.map((p) => p.state)).toEqual([
      "too-old",
      "not-stoop",
      "unreachable",
      "unreachable",
    ]);
  });

  it("shows a server with no slot yet as fine and quiet", () => {
    const [plate] = chromePlates(
      [server("a")],
      new Map(),
      null,
      undefined,
      icon,
    );
    expect(plate).toMatchObject({ badge: 0, unread: false, state: "ok" });
  });
});
