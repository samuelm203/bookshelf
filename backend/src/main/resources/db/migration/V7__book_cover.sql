-- Covers have their own table, so listing Books never reads the images.
CREATE TABLE book_cover (
    book_id INTEGER PRIMARY KEY REFERENCES book (id) ON DELETE CASCADE,
    type    TEXT NOT NULL, -- media type, such as image/jpeg
    image   BLOB NOT NULL
);
