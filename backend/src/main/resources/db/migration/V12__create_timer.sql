CREATE TABLE timer (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    read_id    INTEGER NOT NULL REFERENCES book_read (id) ON DELETE CASCADE,
    started_at INTEGER NOT NULL, -- seconds since the Unix epoch
    date       TEXT NOT NULL,    -- ISO date, the day it was started where the Owner was
    -- The same for every row and yet unique, so there is at most one.
    running    INTEGER NOT NULL DEFAULT 1 UNIQUE CHECK (running = 1)
);
