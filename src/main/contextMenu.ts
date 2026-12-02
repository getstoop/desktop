import {
  type BrowserWindow,
  type ContextMenuParams,
  Menu,
  type MenuItemConstructorOptions,
  type WebContents,
} from "electron";

// The right-click menu on a server's page. Electron shows none of its
// own, so without this a misspelled word is underlined with no way to
// take a correction. A text field gets the corrections and the edit
// commands; selected text anywhere else gets Copy; the rest of the page
// gets no menu.

// What the menu does to the page it was opened on.
export interface ContextMenuActions {
  replaceMisspelling(word: string): void;
  learnSpelling(word: string): void;
  undo(): void;
  redo(): void;
  cut(): void;
  copy(): void;
  paste(): void;
  selectAll(): void;
}

// What of a right-click the menu is built from.
export type ContextMenuClick = Pick<
  ContextMenuParams,
  | "isEditable"
  | "misspelledWord"
  | "dictionarySuggestions"
  | "selectionText"
  | "editFlags"
>;

export function contextMenuItems(
  click: ContextMenuClick,
  actions: ContextMenuActions,
): MenuItemConstructorOptions[] {
  if (!click.isEditable) {
    if (!click.selectionText.trim()) return [];
    return [{ label: "Copy", click: () => actions.copy() }];
  }
  const items: MenuItemConstructorOptions[] = [];
  const word = click.misspelledWord;
  if (word) {
    if (click.dictionarySuggestions.length === 0) {
      items.push({ label: "No Guesses Found", enabled: false });
    }
    for (const suggestion of click.dictionarySuggestions) {
      items.push({
        label: suggestion,
        click: () => actions.replaceMisspelling(suggestion),
      });
    }
    items.push(
      { type: "separator" },
      { label: "Learn Spelling", click: () => actions.learnSpelling(word) },
      { type: "separator" },
    );
  }
  const can = click.editFlags;
  items.push(
    { label: "Undo", enabled: can.canUndo, click: () => actions.undo() },
    { label: "Redo", enabled: can.canRedo, click: () => actions.redo() },
    { type: "separator" },
    { label: "Cut", enabled: can.canCut, click: () => actions.cut() },
    { label: "Copy", enabled: can.canCopy, click: () => actions.copy() },
    { label: "Paste", enabled: can.canPaste, click: () => actions.paste() },
    { type: "separator" },
    {
      label: "Select All",
      enabled: can.canSelectAll,
      click: () => actions.selectAll(),
    },
  );
  return items;
}

// Shows the menu on every right-click in the page that has one, in the
// window the page sits in.
export function attachContextMenu(wc: WebContents, win: BrowserWindow): void {
  wc.on("context-menu", (_event, params) => {
    const items = contextMenuItems(params, {
      replaceMisspelling: (word) => wc.replaceMisspelling(word),
      learnSpelling: (word) => wc.session.addWordToSpellCheckerDictionary(word),
      undo: () => wc.undo(),
      redo: () => wc.redo(),
      cut: () => wc.cut(),
      copy: () => wc.copy(),
      paste: () => wc.paste(),
      selectAll: () => wc.selectAll(),
    });
    if (items.length === 0 || win.isDestroyed()) return;
    Menu.buildFromTemplate(items).popup({
      window: win,
      frame: params.frame ?? undefined,
    });
  });
}
