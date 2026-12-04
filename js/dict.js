'use strict';
/* Мой словарь: папки, слова, быстрый ввод списка, плашка «В словарь». */

const myFolders = () => S.folders.filter((f) => (f.lang || 'de') === S.lang);
function addFolder(name) {
  const f = { id: 'f' + S.seq++, name: name.trim() || 'Без названия', learn: true, lang: S.lang };
  S.folders.push(f); save(); return f;
}
/** Слово из базы с точно такой же начальной формой (для автоподстановки). */
function baseMatch(text) {
  const t = norm(text).replace(/^(der|die|das) /, '');
  return t ? DATA.words.find((w) => norm(w.word) === t || norm(w.word.replace(/^sich /, '')) === t) || null : null;
}
function addOwnWord(data) {
  const id = 'u' + S.seq++;
  const b = baseMatch(data.word);
  const w = { id, lang: S.lang, learn: true, pos: 'x', level: 1, note: '', ex: '', exru: '' };
  if (b) for (const k of ['pos', 'art', 'plural', 'forms', 'prefix', 'gov', 'comp', 'ex', 'exru', 'level']) if (b[k]) w[k] = b[k];
  for (const [k, v] of Object.entries(data)) if (v !== '' && v != null) w[k] = v;
  if (b) w.word = b.word;
  if (w.art) w.pos = 'n'; else if (w.forms) w.pos = 'v';
  if (!w.tr || !w.tr.length) w.tr = b ? b.tr : ['—'];
  S.words[id] = w; save(); checkAchievements();
  return w;
}
function removeOwnWord(id) { delete S.words[id]; delete S.cards[id]; save(); }

/* ---------- разбор строк «слово — перевод» ---------- */
function umlautWord(w) {
  const au = w.toLowerCase().lastIndexOf('au');
  for (let i = w.length - 1; i >= 0; i--) {
    const m = { a: 'ä', o: 'ö', u: 'ü', A: 'Ä', O: 'Ö', U: 'Ü' }[w[i]];
    if (!m) continue;
    if (w[i] === 'u' && au === i - 1 && au >= 0) { i = au; return w.slice(0, i) + (w[i] === 'A' ? 'Ä' : 'ä') + w.slice(i + 1); }
    return w.slice(0, i) + m + w.slice(i + 1);
  }
  return w;
}
function parsePlural(word, spec) {
  let s = spec.trim();
  if (!s) return '';
  if (s === '—' || /^(kein plural|nur sg\.?|sg\.?)$/i.test(s)) return '—';
  const uml = /[¨"=̈]/.test(s);
  s = s.replace(/[¨"=̈]/g, '').replace(/^die\s+/i, '').trim();
  if (s === '' || /^[-–]/.test(s)) return (uml ? umlautWord(word) : word) + s.replace(/^[-–]/, '');
  return s;
}
function parseLine(line) {
  const clean = line.replace(/^\s*(\d+[.)]|[•*])\s*/, '').trim();
  if (!clean) return null;
  let left, right;
  const m = clean.match(/^(.*?)(?:\s*[—–]\s+|\s+[—–-]\s*(?=[а-яё(])|\s+-\s+|\t+|\s+=\s+)(.*)$/i);
  if (m) [, left, right] = m;
  else { const c = clean.search(/[а-яё]/i); if (c > 0) { left = clean.slice(0, c); right = clean.slice(c); } else { left = clean; right = ''; } }
  left = left.trim().replace(/[,:;]$/, ''); right = right.trim();
  if (!left || /[а-яё]/i.test(left)) return { error: 'не нашёл слово перед переводом', line };
  const data = { tr: right ? right.split(/\s*;\s*/) : [] };
  const pl = /\((pl\.?|plural|мн\.?)\)/i.test(left);
  left = left.replace(/\((pl\.?|plural|мн\.?)\)/i, '').trim();
  const a = isDe() && left.match(/^(der|die|das)\s+(.+)$/i);
  const parts = (a ? a[2] : left).split(/\s*,\s*/);
  data.word = parts[0].trim();
  if (a) {
    data.art = pl ? 'pl' : a[1].toLowerCase();
    if (parts[1]) data.plural = parsePlural(data.word, parts[1]);
  } else if (parts.length === 4) data.forms = parts.slice(1);
  else data.word = parts.join(', ');
  if (!data.tr.length && !baseMatch(data.word)) return { error: 'нет перевода', line };
  return { data };
}

/* ---------- формы ---------- */
const folderOptions = (sel) => myFolders().map((f) => `<option value="${esc(f.id)}" ${f.id === sel ? 'selected' : ''}>${esc(f.name)}</option>`).join('') + '<option value="">+ новая папка…</option>';
let lastFolder = '';
function wordSheet(prefill = {}, id = null, onSaved = () => {}) {
  const cur = id ? S.words[id] : prefill;
  if (!myFolders().length) addFolder('Репетитор');
  const folder = cur.folder || (myFolders().some((f) => f.id === lastFolder) ? lastFolder : myFolders()[0].id);
  const de = isDe() ? '' : 'hidden';
  const s = sheet(`<h2>${id ? 'Изменить слово' : 'Новое слово'}</h2>
    <label>Слово</label>${inputHTML(isDe() ? 'например, der Vertrag' : 'например, receipt', 'f-word')}${umlautsHTML()}
    <div class="auto hint"></div>
    <label>Перевод (варианты через ;)</label>${inputHTML('договор', 'f-tr')}
    <div class="row2" ${de}><div><label>Артикль</label><select class="f-art"><option value="">—</option><option>der</option><option>die</option><option>das</option><option value="pl">только мн. ч.</option></select></div>
    <div><label>Мн. ч.</label>${inputHTML('Verträge или -e', 'f-pl')}</div></div>
    <div ${de}><label>Формы глагола (3 через запятую)</label>${inputHTML('ruft an, rief an, hat angerufen', 'f-forms')}</div>
    <label>Заметка</label>${inputHTML('с урока, пример…', 'f-note')}
    <label>Папка</label><select class="f-folder">${folderOptions(folder)}</select><input type="text" class="f-newf" placeholder="Название новой папки" hidden>
    <button class="btn ok">Сохранить</button>${id ? '<button class="btn ghost del">Удалить слово</button>' : ''}`);
  const q = (c) => $(c, s.el);
  const art = cur.art || '';
  q('.f-word').value = cur.word || '';
  q('.f-tr').value = (cur.tr || []).join('; ');
  q('.f-art').value = art;
  q('.f-pl').value = cur.plural || '';
  q('.f-forms').value = (cur.forms || []).join(', ');
  q('.f-note').value = cur.note || '';
  const auto = () => {
    const b = baseMatch(q('.f-word').value);
    q('.auto').innerHTML = b ? `Есть в базе: ${wordHTML(b)} — подставил формы` : '';
    if (!b) return;
    if (!q('.f-tr').value) q('.f-tr').value = trText(b);
    if (b.art) q('.f-art').value = b.art;
    if (b.plural) q('.f-pl').value = b.plural;
    if (b.forms) q('.f-forms').value = b.forms.join(', ');
  };
  q('.f-word').addEventListener('change', auto);
  if (!id && cur.word) auto();
  q('.f-folder').onchange = (e) => { q('.f-newf').hidden = !!e.target.value; };
  q('.ok').onclick = () => {
    let word = q('.f-word').value.trim(), a = q('.f-art').value;
    const m = isDe() && word.match(/^(der|die|das)\s+(.+)$/i);
    if (m) { word = m[2]; a = a || m[1].toLowerCase(); }
    if (!word) return toast('Впиши слово');
    let f = q('.f-folder').value;
    if (!f) f = addFolder(q('.f-newf').value).id;
    lastFolder = f;
    const forms = q('.f-forms').value.split(/\s*,\s*/).filter(Boolean);
    const data = { word, folder: f, tr: q('.f-tr').value.split(/\s*;\s*/).filter(Boolean), art: a, plural: a && a !== 'pl' ? parsePlural(word, q('.f-pl').value) : '', forms: forms.length === 3 ? forms : null, note: q('.f-note').value.trim() };
    if (id) {
      const w = S.words[id];
      Object.assign(w, data, { tr: data.tr.length ? data.tr : ['—'] });
      if (!w.forms) delete w.forms;
      w.pos = w.art ? 'n' : w.forms ? 'v' : 'x'; save();
    } else addOwnWord(data);
    s.close(); toast('Сохранено в словарь'); onSaved();
  };
  if (id) q('.del').onclick = () => { s.close(); confirmSheet('Удалить слово и его прогресс?', 'Удалить', () => { removeOwnWord(id); onSaved(); }); };
}
function quickSheet(folderId, onSaved) {
  if (!myFolders().length) addFolder('Репетитор');
  const examples = isDe() ? ['die Rechnung, -en — счёт', 'der Anruf, -e — звонок', 'zuständig — ответственный'] : ['receipt — чек', 'to look for — искать', 'busy — занятый'];
  const s = sheet(`<h2>Быстрый ввод списка</h2><p class="hint">Одна строка — одно слово: <br>${examples.map((x) => `<code>${x}</code>`).join('<br>')}</p>
    <textarea rows="8" placeholder="Вставь список сюда" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea>${umlautsHTML()}
    <label>Папка</label><select class="f-folder">${folderOptions(folderId || (myFolders().some((f) => f.id === lastFolder) ? lastFolder : myFolders()[0].id))}</select><input type="text" class="f-newf" placeholder="Название новой папки" hidden>
    <button class="btn parse">Разобрать</button><div class="preview"></div>`);
  const q = (c) => $(c, s.el);
  q('.f-folder').onchange = (e) => { q('.f-newf').hidden = !!e.target.value; };
  q('textarea').oninput = () => { q('.preview').innerHTML = ''; };
  q('.parse').onclick = () => {
    const res = q('textarea').value.split('\n').map(parseLine).filter(Boolean);
    const good = res.filter((r) => r.data), bad = res.filter((r) => r.error);
    q('.preview').innerHTML = `<div class="list">${good.map((r) => { const b = baseMatch(r.data.word); const w = Object.assign({}, b, r.data, { word: b ? b.word : r.data.word, tr: r.data.tr.length ? r.data.tr : b.tr }); return `<div class="row"><div>${wordHTML(w)}<small>${esc(w.tr.join('; '))}${w.art && w.plural ? ' · ' + pluralHTML(w) : ''}</small></div></div>`; }).join('')}
      ${bad.map((r) => `<div class="row err">⚠️ ${esc(r.line)}<small>${esc(r.error)}</small></div>`).join('')}</div>
      ${good.length ? `<button class="btn addall">Добавить ${good.length} ${plural(good.length, 'слово', 'слова', 'слов')}</button>` : ''}`;
    const add = q('.addall');
    if (add) add.onclick = () => {
      let f = q('.f-folder').value; if (!f) f = addFolder(q('.f-newf').value).id; lastFolder = f;
      good.forEach((r) => addOwnWord({ ...r.data, folder: f }));
      s.close(); toast(`Добавлено: ${good.length}`); onSaved();
    };
  };
}

/* ---------- экраны ---------- */
const toggle = (on, attr) => `<button class="switch ${on ? 'on' : ''}" ${attr} role="switch" aria-checked="${on}" aria-label="учить в карточках"><i></i></button>`;
function dictView(main) {
  const count = (f) => Object.values(S.words).filter((w) => w.folder === f).length;
  main.innerHTML = `<h1>Мой словарь · ${L().name}</h1><div class="btnrow"><button class="btn add">+ Слово</button><button class="btn ghost quick">Список</button></div>
    <div class="list">${myFolders().map((f) => `<div class="row"><button class="grow" data-f="${esc(f.id)}"><b>📁 ${esc(f.name)}</b><small>${count(f.id)} ${plural(count(f.id), 'слово', 'слова', 'слов')}</small></button>${toggle(f.learn, `data-t="${esc(f.id)}"`)}</div>`).join('') || '<p class="hint">Пока пусто. Создай папку — например «Репетитор 12.02».</p>'}</div>
    <p class="hint">Переключатель — «учить в карточках».</p><button class="btn ghost newf">+ Папка</button>`;
  const re = () => dictView(main);
  $('.add', main).onclick = () => wordSheet({}, null, re);
  $('.quick', main).onclick = () => quickSheet('', re);
  $('.newf', main).onclick = () => {
    const s = sheet('<h2>Новая папка</h2><input type="text" placeholder="Учебник, глава 3"><button class="btn ok">Создать</button>');
    $('.ok', s.el).onclick = () => { addFolder($('input', s.el).value); s.close(); re(); };
  };
  $$('[data-f]', main).forEach((b) => (b.onclick = () => go('folder', { id: b.dataset.f })));
  $$('[data-t]', main).forEach((b) => (b.onclick = () => { const f = S.folders.find((x) => x.id === b.dataset.t); f.learn = !f.learn; save(); re(); }));
}
function folderView(main, { id }) {
  const f = S.folders.find((x) => x.id === id);
  if (!f || (f.lang || 'de') !== S.lang) return go('dict');
  const re = () => folderView(main, { id });
  const words = Object.values(S.words).filter((w) => w.folder === id).reverse();
  const can = words.filter((w) => w.learn).length;
  main.innerHTML = `<div class="study-top"><button class="icon" data-go="dict">‹</button><h2>${esc(f.name)}</h2><button class="icon ren" aria-label="Переименовать">✏️</button></div>
    <button class="btn train" ${can ? '' : 'disabled'}>Тренировать папку (${can})</button>
    <div class="btnrow"><button class="btn ghost add">+ Слово</button><button class="btn ghost quick">Список</button></div>
    <div class="list">${words.map((w) => `<div class="row"><button class="grow" data-w="${esc(w.id)}">${wordHTML(w)}<small>${esc(trText(w))}${w.art && w.plural ? ' · ' + pluralHTML(w) : ''}${w.note ? ' · ' + esc(w.note) : ''}</small></button>${sayBtn(wordPlain(w), 'mini')}${toggle(w.learn, `data-t="${esc(w.id)}"`)}</div>`).join('') || '<p class="hint">В папке пока нет слов.</p>'}</div>
    <button class="btn ghost delf">Удалить папку</button>`;
  $('.train', main).onclick = () => startSession({ mode: 'folder', folder: id });
  $('.add', main).onclick = () => wordSheet({ folder: id }, null, re);
  $('.quick', main).onclick = () => quickSheet(id, re);
  $$('.row [data-w]', main).forEach((b) => (b.onclick = () => wordSheet({}, b.dataset.w, re)));
  $$('[data-t]', main).forEach((b) => (b.onclick = () => { const w = S.words[b.dataset.t]; w.learn = !w.learn; save(); re(); }));
  $('.ren', main).onclick = () => {
    const s = sheet('<h2>Название папки</h2><input type="text"><button class="btn ok">Сохранить</button>');
    $('input', s.el).value = f.name;
    $('.ok', s.el).onclick = () => { f.name = $('input', s.el).value.trim() || f.name; save(); s.close(); re(); };
  };
  $('.delf', main).onclick = () => confirmSheet(`Удалить папку «${f.name}» и все слова в ней (${words.length})?`, 'Удалить', () => {
    words.forEach((w) => removeOwnWord(w.id)); S.folders = S.folders.filter((x) => x.id !== id); save(); go('dict');
  });
}

/* ---------- плашка «В словарь»: нажать на слово или перетащить его на плашку ---------- */
let picked = '';
function resetAddBar() { picked = ''; $('#addbar').innerHTML = '➕ В словарь'; }
/** Нажатое слово: сначала точная форма из карточек, затем словарик, затем разбор окончания. */
function explain(text) {
  const k = norm(text), exact = DATA.forms[k];
  if (exact) return { w: exact };
  if (DATA.glossary[k]) return { gloss: DATA.glossary[k] };
  return { w: findWord(text) };
}
function pickWord(text) {
  picked = text;
  const { w, gloss } = explain(text);
  $('#addbar').innerHTML = `<span>${w ? `${wordHTML(w)} — ${esc(trText(w))}` : `<b>${esc(text)}</b> — ${esc(gloss || 'нет перевода')}`}</span><b>➕ В словарь</b>`;
}
function openAdd(text) {
  stopTimers(); $('#main .fb .bar')?.remove();
  const { w, gloss } = text ? explain(text) : {};
  wordSheet(w ? { word: w.word } : { word: text || '', tr: gloss ? [gloss] : [] });   // артикль и формы подставятся из базы
  resetAddBar();
}
let drag = null;
addEventListener('pointerdown', (e) => {
  const w = e.target.closest('.w');
  if (w && document.body.classList.contains('addbar-on')) drag = { text: w.dataset.w, x: e.clientX, y: e.clientY, ghost: null };
});
addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (!drag.ghost && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 12) {
    drag.ghost = document.createElement('div'); drag.ghost.className = 'ghost-word'; drag.ghost.textContent = drag.text;
    document.body.append(drag.ghost); stopTimers();
  }
  if (drag.ghost) {
    drag.ghost.style.transform = `translate(${e.clientX - 30}px, ${e.clientY - 50}px)`;
    $('#addbar').classList.toggle('over', e.clientY > $('#addbar').getBoundingClientRect().top - 20);
  }
});
function endDrag(e) {
  if (!drag) return;
  const d = drag; drag = null; $('#addbar').classList.remove('over');
  if (!d.ghost) return;
  d.ghost.remove();
  if (e.type === 'pointerup' && e.clientY > $('#addbar').getBoundingClientRect().top - 20) openAdd(d.text);
}
addEventListener('pointerup', endDrag);
addEventListener('pointercancel', endDrag);
addEventListener('click', (e) => {
  const w = e.target.closest('.w');
  if (w && document.body.classList.contains('addbar-on')) pickWord(w.dataset.w);
  if (e.target.closest('#addbar')) openAdd(picked);
});
