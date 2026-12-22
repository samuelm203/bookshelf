CREATE TABLE book_read (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id     INTEGER NOT NULL REFERENCES book (id) ON DELETE CASCADE,
    started_on  TEXT, -- ISO date; only a past Read may lack it, when the start is unknown
    finished_on TEXT, -- ISO date; missing while the Read is in progress or paused
    paused      INTEGER NOT NULL DEFAULT 0 CHECK (paused IN (0, 1)),
    CHECK (started_on IS NOT NULL OR finished_on IS NOT NULL),
    CHECK (finished_on >= started_on),
    CHECK (finished_on IS NULL OR paused = 0)
);
CREATE INDEX book_read_by_book ON book_read (book_id);
-- A Book has at most one Read that is in progress or paused.
CREATE UNIQUE INDEX one_open_read_per_book ON book_read (book_id) WHERE finished_on IS NULL;
