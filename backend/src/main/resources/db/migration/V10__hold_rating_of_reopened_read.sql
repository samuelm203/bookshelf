-- A reopened Read keeps its Rating aside until it is finished again, because only a finished Read may show one.
ALTER TABLE book_read ADD COLUMN held_rating INTEGER CHECK (held_rating BETWEEN 1 AND 5);
