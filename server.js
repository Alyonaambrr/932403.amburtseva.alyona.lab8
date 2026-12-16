const express = require('express');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const { readFileSync } = require('node:fs');
const db = new DatabaseSync(path.join(__dirname, 'reading.db'));
const sql = file => readFileSync(path.join(__dirname, file), 'utf8');
db.exec(sql('schema.sql'));
const report = db.prepare(sql('report.sql'));

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return !isNaN(date) && date.toISOString().slice(0, 10) === value;
}

function range(period, date) {
  const start = new Date(date);
  if (period === 'week') start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
  else start.setUTCDate(1);
  const end = new Date(start);
  if (period === 'week') end.setUTCDate(end.getUTCDate() + 6);
  else end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return [start, end].map(day => day.toISOString().slice(0, 10));
}

app.get('/api/logs', (req, res) => {
  const { period = 'month', date = new Date().toLocaleDateString('sv-SE') } = req.query;
  if (!validDate(date) || !['week', 'month'].includes(period)) {
    return res.status(400).json({ error: 'Проверьте период и дату' });
  }
  const [from, to] = range(period, date);
  const logs = db.prepare('SELECT * FROM reading_logs WHERE date BETWEEN ? AND ? ORDER BY date DESC, id DESC').all(from, to);
  const progress = db.prepare(`SELECT l.book_title, SUM(l.pages_read) AS pages, b.total_pages
    FROM reading_logs l LEFT JOIN books b ON b.book_title = l.book_title
    GROUP BY l.book_title ORDER BY MAX(l.date) DESC, l.book_title`).all();
  res.json({ from, to, logs, summary: report.get(from, to), progress });
});

function saveLog(req, res) {
  const { book_title, pages_read, date, notes = '', total_pages } = req.body || {};
  if (typeof book_title !== 'string' || !book_title.trim() || !validDate(date) || typeof notes !== 'string') {
    return res.status(400).json({ error: 'Проверьте название, дату и заметки' });
  }
  const positive = n => Number.isSafeInteger(n) && n > 0;
  if (!positive(pages_read) || (total_pages != null && !positive(total_pages))) {
    return res.status(400).json({ error: 'Число страниц должно быть целым и больше нуля' });
  }
  const title = book_title.trim();
  const id = req.params.id;
  db.exec('BEGIN');
  try {
    const row = id
      ? db.prepare('UPDATE reading_logs SET book_title=?, pages_read=?, date=?, notes=? WHERE id=? RETURNING *')
          .get(title, pages_read, date, notes, id)
      : db.prepare('INSERT INTO reading_logs (book_title, pages_read, date, notes) VALUES (?, ?, ?, ?) RETURNING *')
          .get(title, pages_read, date, notes);
    if (row && total_pages != null) {
      db.prepare('INSERT OR REPLACE INTO books (book_title, total_pages) VALUES (?, ?)').run(title, total_pages);
    }
    db.exec('COMMIT');
    if (!row) return res.status(404).json({ error: 'Запись не найдена' });
    res.status(id ? 200 : 201).json(row);
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

app.post('/api/logs', saveLog);
app.put('/api/logs/:id', saveLog);
app.delete('/api/logs/:id', (req, res) => {
  const result = db.prepare('DELETE FROM reading_logs WHERE id=?').run(req.params.id);
  if (!result.changes) return res.status(404).json({ error: 'Запись не найдена' });
  res.sendStatus(204);
});

app.use((error, req, res, next) => {
  if (error.status === 400) return res.status(400).json({ error: 'Проверьте формат JSON' });
  console.error(error);
  res.status(500).json({ error: 'Ошибка сервера' });
});

const port = Number(process.env.PORT || 3018);
app.listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
