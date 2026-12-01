import { describe, expect, it } from "vitest";
import { initial } from "./tile";

describe("initial", () => {
  it("is the first letter of the name, in capitals", () => {
    expect(initial("maple street")).toBe("M");
    expect(initial("  Rusty Awning")).toBe("R");
  });

  it("keeps a first character that is more than one code unit whole", () => {
    expect(initial("🌙 Night Shift")).toBe("🌙");
  });

  it("is a question mark for no name", () => {
    expect(initial("")).toBe("?");
    expect(initial("   ")).toBe("?");
  });
});
