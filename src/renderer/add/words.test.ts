import { describe, expect, it } from "vitest";
import { challengeLine, reason } from "./words";

describe("reason", () => {
  it("tells the failures apart", () => {
    expect(reason("unreachable")).toBe("Could not reach that address.");
    expect(reason("not-stoop")).toBe(
      "That address answered, but not as a Stoop server.",
    );
    expect(reason("challenge")).toBe(
      "That address didn't let the app through.",
    );
  });
});

describe("challengeLine", () => {
  it("names the host that is checking", () => {
    expect(challengeLine("chat.example.com")).toBe(
      "chat.example.com is checking your browser before it lets you in.",
    );
  });
});
