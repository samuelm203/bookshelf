-- How long the session lasted. Sessions from before have none.
ALTER TABLE reading_session ADD COLUMN minutes INTEGER CHECK (minutes BETWEEN 1 AND 1440);
