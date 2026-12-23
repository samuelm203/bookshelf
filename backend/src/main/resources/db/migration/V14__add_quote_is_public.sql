-- Quotes are private until the Owner makes them public.
ALTER TABLE quote ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0;
