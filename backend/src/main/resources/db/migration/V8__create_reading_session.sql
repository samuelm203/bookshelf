CREATE TABLE reading_session (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    read_id    INTEGER NOT NULL REFERENCES book_read (id) ON DELETE CASCADE,
    date       TEXT NOT NULL, -- ISO date
    -- The end position as it was entered: one of the two. It is converted with the page count when read.
    page       INTEGER CHECK (page >= 0),
    percentage INTEGER CHECK (percentage BETWEEN 0 AND 100),
    CHECK ((page IS NULL) <> (percentage IS NULL))
);
CREATE INDEX reading_session_by_read ON reading_session (read_id);
