CREATE TABLE IF NOT EXISTS reading_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book_title TEXT NOT NULL CHECK(length(trim(book_title)) > 0),
  pages_read INTEGER NOT NULL CHECK(pages_read > 0),
  date TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT ''
) STRICT;

CREATE INDEX IF NOT EXISTS logs_by_date ON reading_logs(date);

-- Объём задаётся один раз для всех записей одной книги.
CREATE TABLE IF NOT EXISTS books (
  book_title TEXT PRIMARY KEY,
  total_pages INTEGER NOT NULL CHECK(total_pages > 0)
) STRICT;
