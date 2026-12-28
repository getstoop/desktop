import { describe, expect, it } from "vitest";
import { serverAccelerator } from "./shortcuts";

describe("serverAccelerator", () => {
  it("binds the first nine servers to 1 through 9", () => {
    expect(serverAccelerator(0)).toBe("CmdOrCtrl+1");
    expect(serverAccelerator(8)).toBe("CmdOrCtrl+9");
  });

  it("binds nothing past the ninth", () => {
    expect(serverAccelerator(9)).toBeUndefined();
    expect(serverAccelerator(20)).toBeUndefined();
  });
});
