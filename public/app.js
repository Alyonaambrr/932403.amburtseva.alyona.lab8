const $ = id => document.getElementById(id);
const api = '/api/logs';
const form = $('editor');
const fields = form.elements;
let editing = null;
let requestId = 0;

async function request(url, method = 'GET', data) {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  if (response.status === 204) return;
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function element(parent, type, text, className = '') {
  const node = document.createElement(type);
  node.textContent = text;
  node.className = className;
  parent.append(node);
  return node;
}

function button(parent, text, action) {
  const node = element(parent, 'button', text, 'secondary');
  node.onclick = action;
  return node;
}

function renderList(rows, empty) {
  const list = $('list');
  list.replaceChildren();
  if (!rows.length) element(list, 'p', empty, 'empty');
  for (const row of rows) {
    const article = element(list, 'article', '', 'panel');
    element(article, 'h3', row.book_title);
    element(article, 'small', format(row.date) + ' · ' + row.pages_read + ' стр.');
    element(article, 'p', row.notes);
    const actions = element(article, 'div', '', 'row');
    button(actions, 'Изменить', () => openEditor(row));
    button(actions, 'Удалить', async () => {
      if (!confirm('Удалить запись «' + row.book_title + '»?')) return;
      try {
        await request(api + '/' + row.id, 'DELETE');
        await load();
      } catch (error) {
        $('error').textContent = error.message;
      }
    });
  }
}

function openEditor(row = {}) {
  editing = row.id;
  form.reset();
  $('warning').textContent = '';
  $('heading').textContent = editing ? 'Изменить запись' : 'Новая запись';
  fields.book_title.value = row.book_title || '';
  fields.date.value = row.date || selected || anchor;
  fields.pages_read.value = row.pages_read || '';
  fields.notes.value = row.notes || '';
  fillTotal();
  $('modal').showModal();
}

$('add').onclick = () => openEditor();
$('cancel').onclick = () => $('modal').close();
form.onsubmit = async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  data.pages_read = Number(data.pages_read);
  data.total_pages = Number(data.total_pages) || null;
  const submit = event.submitter;
  submit.disabled = true;
  try {
    await request(editing ? api + '/' + editing : api, editing ? 'PUT' : 'POST', data);
    $('modal').close();
    anchor = data.date;
    selected = '';
    await load();
  } catch (error) {
    $('warning').textContent = error.message;
  } finally {
    submit.disabled = false;
  }
};

const today = new Date().toLocaleDateString('sv-SE');
let anchor = today;
let selected = '';
let result;
const format = day => day.split('-').reverse().join('.');
const iso = date => date.toISOString().slice(0, 10);

function fillTotal() {
  const book = result?.progress.find(item => item.book_title === fields.book_title.value.trim());
  fields.total_pages.value = book?.total_pages || '';
}
fields.book_title.oninput = fillTotal;

function renderCalendar() {
  const calendar = $('calendar');
  calendar.replaceChildren();
  for (const name of ['Пн','Вт','Ср','Чт','Пт','Сб','Вс']) element(calendar, 'small', name);
  const totals = new Map();
  for (const log of result.logs) totals.set(log.date, (totals.get(log.date) || 0) + log.pages_read);
  const date = new Date(result.from);
  while (iso(date) <= result.to) {
    const day = iso(date);
    const pages = totals.get(day) || 0;
    const cell = button(calendar, date.getUTCDate(), () => {
      selected = selected === day ? '' : day;
      showEntries();
    });
    cell.dataset.date = day;
    cell.style.gridColumn = (date.getUTCDay() + 6) % 7 + 1;
    cell.setAttribute('aria-label', format(day) + ', страниц ' + pages);
    if (day === today) cell.setAttribute('aria-current', 'date');
    if (pages) {
      cell.classList.add('read');
      element(cell, 'small', pages);
    }
    date.setUTCDate(date.getUTCDate() + 1);
  }
}

function showEntries() {
  for (const cell of $('calendar').querySelectorAll('button')) {
    cell.setAttribute('aria-pressed', cell.dataset.date === selected);
  }
  $('clear').hidden = !selected;
  $('count').textContent = selected ? 'Записи за ' + format(selected) : 'Записи за период';
  const logs = selected ? result.logs.filter(log => log.date === selected) : result.logs;
  renderList(logs, selected ? 'В этот день записей нет.' : 'Добавьте запись о чтении за этот период.');
}

function renderProgress() {
  const books = $('books');
  books.replaceChildren();
  $('titles').replaceChildren();
  if (!result.progress.length) element(books, 'p', 'Здесь появятся книги из ваших записей.');
  for (const book of result.progress) {
    element($('titles'), 'option', book.book_title);
    element(books, 'strong', book.book_title);
    if (book.total_pages) {
      const percent = Math.min(100, Math.floor(100 * book.pages / book.total_pages));
      element(books, 'small', book.pages + ' из ' + book.total_pages + ' стр. · ' + percent + '%');
      const bar = element(books, 'progress', percent + '%');
      bar.max = book.total_pages;
      bar.value = Math.min(book.pages, bar.max);
      bar.setAttribute('aria-label', book.book_title);
    } else {
      element(books, 'small', book.pages + ' стр. · Укажите объём книги для расчёта процента');
    }
  }
}

async function load() {
  const id = ++requestId;
  $('error').textContent = '';
  try {
    const period = $('period').value;
    const data = await request(api + '?period=' + period + '&date=' + anchor);
    if (id !== requestId) return;
    result = data;
    selected = '';
    $('caption').textContent = period === 'week'
      ? format(data.from) + ' – ' + format(data.to)
      : new Date(data.from).toLocaleDateString('ru-RU', {month:'long', year:'numeric', timeZone:'UTC'});
    $('summary').replaceChildren();
    const labels = { pages: 'Страниц', days: 'Дней чтения', books: 'Книг', entries: 'Записей' };
    for (const [key, label] of Object.entries(labels)) {
      const block = element($('summary'), 'div', '');
      element(block, 'strong', data.summary[key]);
      element(block, 'small', label);
    }
    renderCalendar();
    renderProgress();
    showEntries();
  } catch (error) {
    if (id === requestId) $('error').textContent = error.message;
  }
}

function move(step) {
  const date = new Date(anchor);
  if ($('period').value === 'week') date.setUTCDate(date.getUTCDate() + step * 7);
  else date.setUTCMonth(date.getUTCMonth() + step, 1);
  anchor = iso(date);
  load();
}

$('period').onchange = () => { anchor = selected || anchor; load(); };
$('prev').onclick = () => move(-1);
$('next').onclick = () => move(1);
$('today').onclick = () => { anchor = today; load(); };
$('clear').onclick = () => { selected = ''; showEntries(); };
load();
