import { describe, expect, it, vi } from "vitest";
import {
  type ContextMenuActions,
  type ContextMenuClick,
  contextMenuItems,
} from "./contextMenu";

vi.mock("electron", () => ({ Menu: {} }));

const click = (over: Partial<ContextMenuClick> = {}): ContextMenuClick => ({
  isEditable: false,
  misspelledWord: "",
  dictionarySuggestions: [],
  selectionText: "",
  editFlags: {
    canUndo: false,
    canRedo: false,
    canCut: false,
    canCopy: false,
    canPaste: true,
    canDelete: false,
    canSelectAll: true,
    canEditRichly: false,
  },
  ...over,
});

const actions = (): ContextMenuActions => ({
  replaceMisspelling: vi.fn(),
  learnSpelling: vi.fn(),
  cut: vi.fn(),
  copy: vi.fn(),
  paste: vi.fn(),
  selectAll: vi.fn(),
});

const labels = (items: ReturnType<typeof contextMenuItems>) =>
  items.map((item) => item.label ?? item.type);

const press = (
  items: ReturnType<typeof contextMenuItems>,
  label: string,
): void => {
  const item = items.find((i) => i.label === label);
  if (!item) throw new Error(`no ${label} item`);
  (item.click as () => void)();
};

describe("contextMenuItems", () => {
  it("offers nothing on the page itself", () => {
    expect(contextMenuItems(click(), actions())).toEqual([]);
  });

  it("offers Copy on selected text outside a field", () => {
    const does = actions();
    const items = contextMenuItems(click({ selectionText: "hello" }), does);
    expect(labels(items)).toEqual(["Copy"]);
    press(items, "Copy");
    expect(does.copy).toHaveBeenCalled();
  });

  it("offers the edit commands in a field", () => {
    const items = contextMenuItems(click({ isEditable: true }), actions());
    expect(labels(items)).toEqual([
      "Cut",
      "Copy",
      "Paste",
      "separator",
      "Select All",
    ]);
    expect(items[0].enabled).toBe(false);
    expect(items[2].enabled).toBe(true);
  });

  it("puts the corrections for a misspelled word first", () => {
    const does = actions();
    const items = contextMenuItems(
      click({
        isEditable: true,
        misspelledWord: "teh",
        dictionarySuggestions: ["the", "ten"],
      }),
      does,
    );
    expect(labels(items)).toEqual([
      "the",
      "ten",
      "separator",
      "Learn Spelling",
      "separator",
      "Cut",
      "Copy",
      "Paste",
      "separator",
      "Select All",
    ]);
    press(items, "the");
    expect(does.replaceMisspelling).toHaveBeenCalledWith("the");
    press(items, "Learn Spelling");
    expect(does.learnSpelling).toHaveBeenCalledWith("teh");
  });

  it("says so when a misspelled word has no corrections", () => {
    const items = contextMenuItems(
      click({ isEditable: true, misspelledWord: "zzxq" }),
      actions(),
    );
    expect(labels(items).slice(0, 3)).toEqual([
      "No Guesses Found",
      "separator",
      "Learn Spelling",
    ]);
    expect(items[0].enabled).toBe(false);
  });
});
