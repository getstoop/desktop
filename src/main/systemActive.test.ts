import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AFTER_LOAD_MS,
  CHECK_EVERY_MS,
  checkAfterLoad,
  usedWithin,
  watchSystemUse,
} from "./systemActive";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("usedWithin", () => {
  it("is true for input inside the minute", () => {
    expect(usedWithin(0, CHECK_EVERY_MS)).toBe(true);
    expect(usedWithin(59, CHECK_EVERY_MS)).toBe(true);
  });

  it("is false once a whole minute has gone by idle", () => {
    expect(usedWithin(60, CHECK_EVERY_MS)).toBe(false);
    expect(usedWithin(3600, CHECK_EVERY_MS)).toBe(false);
  });
});

describe("watchSystemUse", () => {
  it("tells once a minute while the computer is in use", () => {
    const tell = vi.fn();
    const stop = watchSystemUse(() => 3, tell);
    vi.advanceTimersByTime(CHECK_EVERY_MS - 1);
    expect(tell).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(tell).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(CHECK_EVERY_MS * 2);
    expect(tell).toHaveBeenCalledTimes(3);
    stop();
  });

  it("says nothing while the computer sits idle", () => {
    const tell = vi.fn();
    let idle = 0;
    const stop = watchSystemUse(() => idle, tell);
    idle = 61;
    vi.advanceTimersByTime(CHECK_EVERY_MS * 3);
    expect(tell).not.toHaveBeenCalled();
    idle = 1;
    vi.advanceTimersByTime(CHECK_EVERY_MS);
    expect(tell).toHaveBeenCalledTimes(1);
    stop();
  });

  it("stops", () => {
    const tell = vi.fn();
    watchSystemUse(() => 0, tell)();
    vi.advanceTimersByTime(CHECK_EVERY_MS * 3);
    expect(tell).not.toHaveBeenCalled();
  });
});

describe("checkAfterLoad", () => {
  it("tells once, a moment after the load, when in use", () => {
    const tell = vi.fn();
    checkAfterLoad(() => 10, tell);
    vi.advanceTimersByTime(AFTER_LOAD_MS);
    expect(tell).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(CHECK_EVERY_MS * 3);
    expect(tell).toHaveBeenCalledTimes(1);
  });

  it("says nothing when idle", () => {
    const tell = vi.fn();
    checkAfterLoad(() => 120, tell);
    vi.advanceTimersByTime(AFTER_LOAD_MS);
    expect(tell).not.toHaveBeenCalled();
  });

  it("can be cancelled", () => {
    const tell = vi.fn();
    checkAfterLoad(() => 0, tell)();
    vi.advanceTimersByTime(AFTER_LOAD_MS);
    expect(tell).not.toHaveBeenCalled();
  });
});
