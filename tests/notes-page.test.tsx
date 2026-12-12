// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NotesPage from "@/app/page";

const state = vi.hoisted(() => ({
  authenticationRequired: false,
  note: {
    id: "5e80db90-9a7f-4fa8-b4b5-8fc06f1b8baa",
    title: "Existing",
    body: "Text",
    color: "sage" as const,
    updatedAt: 1_700_000_000_000,
  },
}));

const update = vi.hoisted(() => vi.fn((id: string, changes: { body?: string }) => {
  if (id === state.note.id && changes.body !== undefined) state.note.body = changes.body;
}));

vi.mock("@/hooks/use-notes", () => ({
  useNotes: () => ({
    notes: [state.note, { ...state.note, id: "second", title: "Shopping", body: "Coffee beans", updatedAt: state.note.updatedAt + 1 }],
    activeId: state.note.id,
    setActiveId: vi.fn(),
    ready: true,
    saveStatus: "saved",
    authenticationRequired: state.authenticationRequired,
    authenticate: vi.fn(),
    create: vi.fn(),
    update,
    remove: vi.fn(),
  }),
}));

vi.mock("@/hooks/use-theme", () => ({
  useTheme: () => ({ theme: "light", toggleTheme: vi.fn() }),
}));

describe("NotesPage", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  beforeEach(() => {
    state.authenticationRequired = false;
    state.note.body = "Text";
    update.mockClear();
  });

  it("shows the configured local token on the unlock screen", () => {
    vi.stubEnv("NEXT_PUBLIC_PAPIER_LOCAL_TOKEN", "papier-local");
    state.authenticationRequired = true;

    render(<NotesPage />);

    expect(screen.getByText("Local preview token:")).toBeTruthy();
    expect(screen.getByText("papier-local")).toBeTruthy();
  });

  it("shows a live character count beneath the body editor", () => {
    const { rerender } = render(<NotesPage />);
    const editor = screen.getByLabelText("Note body");
    const counter = screen.getByText("4 characters");

    expect(editor.getAttribute("aria-describedby")).toBe(counter.id);

    fireEvent.change(editor, { target: { value: "A longer note" } });
    rerender(<NotesPage />);

    expect(update).toHaveBeenCalledWith(state.note.id, { body: "A longer note" });
    expect(screen.getByText("13 characters")).toBeTruthy();
  });

  it("keeps the exact search name and placeholder while filtering and clearing", () => {
    render(<NotesPage />);
    const search = screen.getByRole<HTMLInputElement>("textbox", { name: /^Search notes$/ });
    const existing = () => screen.queryByText("Existing", { selector: ".note-card-title", exact: true })?.closest("button.note-card") ?? null;
    const shopping = () => screen.queryByText("Shopping", { selector: ".note-card-title", exact: true })?.closest("button.note-card") ?? null;
    const assertRestored = () => {
      expect(existing()).toBeTruthy();
      expect(shopping()).toBeTruthy();
      expect(shopping()!.compareDocumentPosition(existing()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    };
    expect(search.value).toBe("");
    expect(search.type).toBe("text");
    expect(search.placeholder).toBe("Search notes");
    assertRestored();

    for (const query of ["  eXiStInG  ", "  tExT  "]) {
      fireEvent.change(search, { target: { value: query } });
      expect(screen.getByRole("textbox", { name: /^Search notes$/ })).toBe(search);
      expect(search.value).toBe(query);
      expect(search.placeholder).toBe("Search notes");
      expect(existing()).toBeTruthy();
      expect(shopping()).toBeNull();
    }

    fireEvent.change(search, { target: { value: "no-match" } });
    expect(existing()).toBeNull();
    expect(shopping()).toBeNull();
    expect(screen.getByText('No notes match “no-match”')).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Clear search$/ }));
    expect(search.value).toBe("");
    assertRestored();
    expect(screen.queryByRole("button", { name: /^Clear search$/ })).toBeNull();

    fireEvent.change(search, { target: { value: "COFFEE" } });
    expect(existing()).toBeNull();
    expect(shopping()).toBeTruthy();
    fireEvent.change(search, { target: { value: "" } });
    assertRestored();
    expect(search.value).toBe("");
    expect(screen.queryByRole("button", { name: /^Clear search$/ })).toBeNull();
    fireEvent.change(search, { target: { value: "   " } });
    assertRestored();
  });

});

describe("search shortcut", () => {
  beforeEach(() => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each([
    ["Control", { ctrlKey: true }],
    ["Command", { metaKey: true }],
  ] as const)("opens the mobile sidebar and focuses search with %s+K", (_name, modifier) => {
    vi.mocked(window.matchMedia).mockImplementation((query) => ({
      matches: query === "(max-width: 760px)",
    }) as MediaQueryList);
    render(<NotesPage />);
    const openSidebar = screen.getByRole("button", { name: "Open sidebar" });
    const search = screen.getByRole<HTMLInputElement>("textbox", { name: "Search notes" });

    expect(screen.queryByRole("button", { name: "Close notes" })).toBeNull();
    fireEvent.change(search, { target: { value: "retained query" } });
    openSidebar.focus();
    expect(fireEvent.keyDown(openSidebar, { key: "k", ...modifier })).toBe(false);
    expect(screen.getByRole("button", { name: "Close notes" })).toBeTruthy();
    expect(document.activeElement).toBe(search);

    expect(search.value).toBe("retained query");
    expect(search.closest("aside")?.classList.contains("sidebar-open")).toBe(true);
    fireEvent.change(search, { target: { value: "mobile query" } });
    expect(screen.getByText('No notes match “mobile query”')).toBeTruthy();
  });

  it.each([
    ["Control", { ctrlKey: true }],
    ["Command", { metaKey: true }],
  ] as const)("keeps focus and default handling in the delete confirmation for %s+K", (_name, modifier) => {
    vi.mocked(window.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
    render(<NotesPage />);
    fireEvent.click(screen.getByRole("button", { name: "Delete note" }));
    const cancel = screen.getByRole("button", { name: "Cancel" });
    expect(document.activeElement).toBe(cancel);

    expect(fireEvent.keyDown(cancel, { key: "k", ...modifier })).toBe(true);
    expect(document.activeElement).toBe(cancel);
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Close notes" })).toBeNull();
  });

  it("focuses search from body and buttons with either modifier and either K case", () => {
    render(<NotesPage />);
    const search = screen.getByPlaceholderText("Search notes");
    const button = screen.getByRole("button", { name: "Delete note" });
    for (const target of [document.body, button]) {
      for (const modifier of [{ ctrlKey: true }, { metaKey: true }]) {
        for (const key of ["k", "K"]) {
          (document.activeElement as HTMLElement)?.blur();
          target.focus();
          expect(fireEvent.keyDown(target, { key, ...modifier })).toBe(false);
          expect(document.activeElement).toBe(search);
        }
      }
    }
  });

  it.each([
    ["Control", { ctrlKey: true }],
    ["Command", { metaKey: true }],
  ] as const)("leaves editors in control of %s+K", (_name, modifier) => {
    vi.mocked(window.matchMedia).mockReturnValue({ matches: true } as MediaQueryList);
    const handleKeyDown = vi.fn();
    render(
      <>
        <NotesPage />
        <select aria-label="Test select"><option>Option</option></select>
        <div contentEditable tabIndex={0} aria-label="Test editor">
          <span tabIndex={0} aria-label="Nested editable target" />
        </div>
      </>,
    );

    const editors = [
      screen.getByPlaceholderText("Search notes"),
      ...["Note title", "Note body", "Test select", "Test editor", "Nested editable target"]
        .map((label) => screen.getByLabelText(label)),
    ];
    for (const editor of editors) {
      editor.addEventListener("keydown", handleKeyDown, { once: true });
      editor.focus();
      expect(document.activeElement).toBe(editor);
      handleKeyDown.mockClear();

      expect(fireEvent.keyDown(editor, { key: "k", ...modifier })).toBe(true);
      expect(document.activeElement).toBe(editor);
      expect(handleKeyDown).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("button", { name: "Close notes" })).toBeNull();
    }
  });

  it("leaves unrelated combinations and already prevented events alone", () => {
    render(<NotesPage />);
    const button = screen.getByRole("button", { name: "Delete note" });
    button.focus();
    for (const keys of [
      { key: "k" }, { key: "x", ctrlKey: true }, { key: "x", metaKey: true },
      { key: "k", ctrlKey: true, metaKey: true },
      ...["ctrlKey", "metaKey"].flatMap(modifier =>
        ["altKey", "shiftKey"].map(extra => ({ key: "k", [modifier]: true, [extra]: true }))),
    ]) {
      expect(fireEvent.keyDown(button, keys)).toBe(true);
      expect(document.activeElement).toBe(button);
    }
    const event = new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true });
    event.preventDefault();
    button.dispatchEvent(event);
    expect(document.activeElement).toBe(button);
  });

  it("retains query, filters, clears, and removes listeners across remounts", () => {
    const first = render(<NotesPage />);
    const search = screen.getByPlaceholderText("Search notes") as HTMLInputElement;
    fireEvent.change(search, { target: { value: "missing-query" } });
    expect(screen.getByText('No notes match “missing-query”')).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "k", metaKey: true });
    expect(search.value).toBe("missing-query");
    fireEvent.click(screen.getByLabelText("Clear search"));
    expect(search.value).toBe("");
    const oldFocus = vi.spyOn(search, "focus");
    first.unmount();
    expect(fireEvent.keyDown(document.body, { key: "k", ctrlKey: true })).toBe(true);
    expect(oldFocus).not.toHaveBeenCalled();
    render(<NotesPage />);
    const focus = vi.spyOn(screen.getByPlaceholderText("Search notes"), "focus");
    fireEvent.keyDown(document.body, { key: "k", ctrlKey: true });
    expect(focus).toHaveBeenCalledTimes(1);
    expect(oldFocus).not.toHaveBeenCalled();
  });
});
