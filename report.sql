-- Итоги за период. Обе даты входят в выборку.
SELECT COUNT(*) AS entries, COUNT(DISTINCT date) AS days,
       COUNT(DISTINCT book_title) AS books, COALESCE(SUM(pages_read), 0) AS pages
FROM reading_logs WHERE date BETWEEN ? AND ?;
