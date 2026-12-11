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
    const search = screen.getByRole<HTMLInputElement>("textbox", { name: "Search notes", exact: true });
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
      expect(screen.getByRole("textbox", { name: "Search notes", exact: true })).toBe(search);
      expect(search.value).toBe(query);
      expect(search.placeholder).toBe("Search notes");
      expect(existing()).toBeTruthy();
      expect(shopping()).toBeNull();
    }

    fireEvent.change(search, { target: { value: "no-match" } });
    expect(existing()).toBeNull();
    expect(shopping()).toBeNull();
    expect(screen.getByText('No notes match “no-match”')).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Clear search", exact: true }));
    expect(search.value).toBe("");
    assertRestored();
    expect(screen.queryByRole("button", { name: "Clear search", exact: true })).toBeNull();

    fireEvent.change(search, { target: { value: "COFFEE" } });
    expect(existing()).toBeNull();
    expect(shopping()).toBeTruthy();
    fireEvent.change(search, { target: { value: "" } });
    assertRestored();
    expect(search.value).toBe("");
    expect(screen.queryByRole("button", { name: "Clear search", exact: true })).toBeNull();
    fireEvent.change(search, { target: { value: "   " } });
    assertRestored();
  });

});
