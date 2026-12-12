"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, FileText, Menu, Moon, Palette, Plus, Search, Sun, Trash2, X } from "lucide-react";
import { NOTE_COLORS, type Note } from "@/domain/note";
import { useNotes } from "@/hooks/use-notes";
import { useTheme } from "@/hooks/use-theme";

function preview(note: Note) {
  return note.body.trim() || "No additional text";
}

function relativeTime(timestamp: number) {
  const minutes = Math.floor((Date.now() - timestamp) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(timestamp);
}

export default function NotesPage() {
  const {
    notes, activeId, setActiveId, ready, saveStatus, totalCount, hasMore, loadingMore, loadMoreError,
    loadMore, canRetry, authenticationRequired, authenticate, create, update, retryFailed, remove,
  } = useNotes();
  const { theme, toggleTheme } = useTheme();
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [authToken, setAuthToken] = useState("");
  const localAuthToken = process.env.NEXT_PUBLIC_PAPIER_LOCAL_TOKEN;

  useEffect(() => {
    if (confirmingDelete) return;
    const focusSearch = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key.toLowerCase() !== "k" ||
          event.ctrlKey === event.metaKey || event.altKey || event.shiftKey) return;
      const target = event.target;
      if (target instanceof Element) {
        if (target.closest("input, textarea, select")) return;
        const editable = target.closest(
          '[contenteditable=""], [contenteditable="true" i], [contenteditable="plaintext-only" i], [contenteditable="false" i]',
        );
        if (editable && editable.getAttribute("contenteditable")?.toLowerCase() !== "false") return;
      }
      const search = searchRef.current;
      if (!search) return;
      search.focus({ preventScroll: true });
      if (document.activeElement !== search) return;
      if (window.matchMedia("(max-width: 760px)").matches) setSidebarOpen(true);
      event.preventDefault();
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, [confirmingDelete]);

  useEffect(() => {
    if (!confirmingDelete) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConfirmingDelete(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [confirmingDelete]);

  const filteredNotes = useMemo(() => {
    const normalized = query.toLowerCase().trim();
    return notes
      .filter((note) => `${note.title} ${note.body}`.toLowerCase().includes(normalized))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [notes, query]);

  const activeNote = notes.find((note) => note.id === activeId) ?? null;

  function createNote() {
    void create().catch(() => undefined);
    setSidebarOpen(false);
  }

  function updateNote(changes: Partial<Pick<Note, "title" | "body" | "color">>) {
    if (!activeNote) return;
    update(activeNote.id, changes);
  }

  async function deleteNote() {
    if (!activeNote) return;
    try {
      await remove(activeNote.id);
      setConfirmingDelete(false);
    } catch {
      setConfirmingDelete(false);
    }
  }

  return (
    <main className="app-shell">
      {sidebarOpen && (
        <button className="scrim" aria-label="Close notes" onClick={() => setSidebarOpen(false)} />
      )}

      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand-row">
          <div className="brand-mark" aria-hidden="true"><span /></div>
          <span className="brand-name">papier</span>
          <button
            className="icon-button theme-toggle"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          >
            {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button className="icon-button mobile-close" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar">
            <X size={18} />
          </button>
        </div>

        <button className="new-note-button" onClick={createNote}>
          <Plus size={18} strokeWidth={2.2} />
          New note
          <span className="shortcut">N</span>
        </button>

        <label className="search-box">
          <Search size={17} />
          <input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search notes" aria-label="Search notes" aria-keyshortcuts="Control+K Meta+K" />
          {query && <button onClick={() => setQuery("")} aria-label="Clear search"><X size={14} /></button>}
        </label>
        <p className="search-shortcut-hint">Ctrl+K / Cmd+K</p>

        <div className="section-heading">
          <span>Notes</span>
          <span>{query.trim() ? filteredNotes.length : totalCount}</span>
        </div>

        <div className="note-list">
          {filteredNotes.map((note) => (
            <button
              className={`note-card ${note.id === activeId ? "note-card-active" : ""}`}
              key={note.id}
              style={{ "--note-color": NOTE_COLORS.find((color) => color.id === note.color)?.value } as React.CSSProperties}
              onClick={() => { setActiveId(note.id); setSidebarOpen(false); }}
            >
              <span className="note-card-title-row">
                <span className="note-color-dot" />
                <span className="note-card-title">{note.title.trim() || "Untitled note"}</span>
              </span>
              <span className="note-card-preview">{preview(note)}</span>
              <span className="note-card-time">{relativeTime(note.updatedAt)}</span>
            </button>
          ))}

          {ready && filteredNotes.length === 0 && query && (
            <p className="no-results">No notes match “{query}”</p>
          )}

          {ready && hasMore && (
            <button className="load-more-button" onClick={() => void loadMore().catch(() => undefined)} disabled={loadingMore}>
              {loadingMore ? "Loading…" : loadMoreError ? "Try loading again" : "Load more notes"}
            </button>
          )}
        </div>

        <div className="sidebar-footer">
          <span>
            {saveStatus === "loading" && "Connecting to database…"}
            {saveStatus === "saving" && "Saving to database…"}
            {saveStatus === "saved" && "Saved to PostgreSQL"}
            {saveStatus === "error" && (canRetry ? "Changes not saved" : "Database connection failed")}
          </span>
          {canRetry && <button className="retry-save" onClick={retryFailed}>Retry saving</button>}
          <span className={`status-dot status-${saveStatus}`} />
        </div>
      </aside>

      <section className="workspace">
        <header className="mobile-header">
          <button className="icon-button" onClick={() => setSidebarOpen(true)} aria-label="Open sidebar"><Menu size={20} /></button>
          <div className="mobile-brand"><div className="brand-mark small"><span /></div>papier</div>
          <div className="mobile-actions">
            <button
              className="icon-button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button className="icon-button" onClick={createNote} aria-label="New note"><Plus size={20} /></button>
          </div>
        </header>

        {authenticationRequired ? (
          <form
            className="auth-panel"
            onSubmit={(event) => {
              event.preventDefault();
              authenticate(authToken);
            }}
          >
            <FileText size={28} aria-hidden="true" />
            <h1>Unlock your notes</h1>
            <p>Enter the bearer token provided by your Papier administrator.</p>
            {localAuthToken && (
              <p className="local-token-hint">
                Local preview token: <code>{localAuthToken}</code>
              </p>
            )}
            <label htmlFor="auth-token">Access token</label>
            <input
              id="auth-token"
              type="password"
              value={authToken}
              onChange={(event) => setAuthToken(event.target.value)}
              autoComplete="current-password"
              required
              autoFocus
            />
            <button type="submit">Continue</button>
          </form>
        ) : !ready ? (
          <div className="loading-state">Loading your notes…</div>
        ) : activeNote ? (
          <article className="editor">
            <div className="editor-toolbar">
              <span>Last edited {relativeTime(activeNote.updatedAt)}</span>
              <div className="toolbar-actions">
                <div className="color-picker" aria-label="Note color">
                  <Palette size={16} aria-hidden="true" />
                  {NOTE_COLORS.map((color) => (
                    <button
                      key={color.id}
                      className={`color-swatch ${activeNote.color === color.id ? "color-swatch-active" : ""}`}
                      style={{ backgroundColor: color.value }}
                      onClick={() => updateNote({ color: color.id })}
                      aria-label={`Tag as ${color.label}`}
                      aria-pressed={activeNote.color === color.id}
                      title={color.label}
                    />
                  ))}
                </div>
                <button className="icon-button danger" onClick={() => setConfirmingDelete(true)} aria-label="Delete note"><Trash2 size={17} /></button>
              </div>
            </div>
            <div className="paper">
              <input
                className="title-input"
                value={activeNote.title}
                onChange={(event) => updateNote({ title: event.target.value })}
                placeholder="Untitled note"
                aria-label="Note title"
              />
              <textarea
                className="body-input"
                value={activeNote.body}
                onChange={(event) => updateNote({ body: event.target.value })}
                placeholder="Start writing…"
                aria-label="Note body"
                aria-describedby="body-character-count"
                autoFocus
              />
              <output
                id="body-character-count"
                className="character-count"
                aria-live="polite"
              >
                {activeNote.body.length.toLocaleString("en")} {activeNote.body.length === 1 ? "character" : "characters"}
              </output>
            </div>
          </article>
        ) : (
          <div className="empty-state">
            <div className="empty-icon"><FileText size={30} strokeWidth={1.4} /></div>
            <h1>Your thoughts, in one place.</h1>
            <p>Create your first note and give that idea somewhere to live.</p>
            <button onClick={createNote}><Plus size={17} />Create a note</button>
            <span>Press <kbd>N</kbd> anytime</span>
          </div>
        )}
      </section>

      {confirmingDelete && activeNote && (
        <div className="dialog-backdrop" onMouseDown={() => setConfirmingDelete(false)}>
          <div
            className="confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-dialog-title"
            aria-describedby="delete-dialog-description"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="dialog-icon"><AlertTriangle size={21} strokeWidth={1.8} /></div>
            <div className="dialog-copy">
              <h2 id="delete-dialog-title">Delete this note?</h2>
              <p id="delete-dialog-description">
                “{activeNote.title.trim() || "Untitled note"}” will be permanently removed from the database.
              </p>
            </div>
            <div className="dialog-actions">
              <button className="dialog-cancel" onClick={() => setConfirmingDelete(false)} autoFocus>Cancel</button>
              <button className="dialog-delete" onClick={deleteNote}><Trash2 size={15} />Delete note</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
