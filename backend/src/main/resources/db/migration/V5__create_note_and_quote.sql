-- AUTOINCREMENT keeps the id of a deleted note or quote from being reused, so a stale page cannot change another one.
CREATE TABLE note (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id INTEGER NOT NULL REFERENCES book (id) ON DELETE CASCADE,
    text    TEXT NOT NULL,
    date    TEXT NOT NULL, -- ISO 8601, such as 2026-01-31
    page    INTEGER
);
CREATE INDEX note_book_id ON note (book_id);

CREATE TABLE quote (
    id      INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id INTEGER NOT NULL REFERENCES book (id) ON DELETE CASCADE,
    text    TEXT NOT NULL,
    date    TEXT NOT NULL, -- ISO 8601, such as 2026-01-31
    page    INTEGER
);
CREATE INDEX quote_book_id ON quote (book_id);
