-- AUTOINCREMENT keeps the address of a removed book from being reused for another one.
CREATE TABLE new_book (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    title           TEXT NOT NULL,
    isbn            TEXT, -- always ISBN-13, digits only
    first_published INTEGER, -- negative for years BC
    publisher       TEXT,
    language        TEXT, -- ISO 639-1 code
    page_count      INTEGER
);
INSERT INTO new_book (id, title) SELECT id, title FROM book;
DROP TABLE book;
ALTER TABLE new_book RENAME TO book;

CREATE TABLE book_author (
    book_id  INTEGER NOT NULL REFERENCES book (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    name     TEXT NOT NULL,
    PRIMARY KEY (book_id, position)
);
