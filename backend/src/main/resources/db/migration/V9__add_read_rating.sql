-- Whole stars for a finished Read; missing while it is unrated.
ALTER TABLE book_read ADD COLUMN rating INTEGER
    CHECK (rating IS NULL OR (rating BETWEEN 1 AND 5 AND finished_on IS NOT NULL));
