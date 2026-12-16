const STORAGE_KEY = 'ege_progress_v1';
const VOWELS = new Set('аеёиоуыэюя'.split(''));
const POS_MAP = {
  'Сущ.': 'Существительное', 'Сущ': 'Существительное',
  'Прил.': 'Прилагательное', 'Прил': 'Прилагательное',
  'Глаг.': 'Глагол', 'Глаг': 'Глагол',
  'Прич.': 'Причастие', 'Прич': 'Причастие',
  'Деепр.': 'Деепричастие', 'Деепр': 'Деепричастие',
  'Нареч.': 'Наречие', 'Нареч': 'Наречие'
};
function posFull(p) { return POS_MAP[p] || p || 'Другое'; }

let SUBJECTS = [];
let WORDS = [];
let progress = { correct: {}, wrong: {}, total: 0 };
let currentSubject = null;
let currentTopic = null;
let currentTab = 'rule';
let currentView = 'home';
let selectedGrades = new Set();
let selectedExams = new Set();
let keyHandler = null;
let variantFilterSubject = null;

const $ = id => document.getElementById(id);

function loadProgress() {
  try {
    const s = localStorage.getItem(STORAGE_KEY);
    if (s) return JSON.parse(s);
  } catch (e) {}
  return { correct: {}, wrong: {}, total: 0 };
}
function saveProgress() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(progress)); } catch (e) {}
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function replaceCmd(str, cmd, builder) {
  let out = '', i = 0;
  while (i < str.length) {
    if (str.startsWith('\\' + cmd + '{', i)) {
      let start = i + cmd.length + 2, depth = 1, j = start;
      while (j < str.length && depth > 0) {
        if (str[j] === '{') depth++;
        else if (str[j] === '}') depth--;
        j++;
      }
      const a = str.slice(start, j - 1);
      if (cmd === 'frac' && str[j] === '{') {
        let s2 = j + 1, d2 = 1, k = s2;
        while (k < str.length && d2 > 0) {
          if (str[k] === '{') d2++;
          else if (str[k] === '}') d2--;
          k++;
        }
        out += builder(a, str.slice(s2, k - 1));
        i = k;
      } else {
        out += builder(a);
        i = j;
      }
    } else {
      out += str[i++];
    }
  }
  return out;
}
function fmtRaw(t) {
  const greeks = { Delta: 'Δ', nu: 'ν', varepsilon: 'ε', alpha: 'α', beta: 'β', pi: 'π', cdot: '·', times: '×', lambda: 'λ', omega: 'ω' };
  t = t.replace(/\\(Delta|nu|varepsilon|alpha|beta|pi|cdot|times|lambda|omega)/g, (m, k) => greeks[k] || m);
  t = t.replace(/\\sin/g, 'sin').replace(/\\cos/g, 'cos').replace(/\\tan/g, 'tan').replace(/\\log/g, 'log');
  t = replaceCmd(t, 'frac', (a, b) => '<span class="frac"><span class="num">' + fmtRaw(a) + '</span><span class="den">' + fmtRaw(b) + '</span></span>');
  t = replaceCmd(t, 'sqrt', a => '<span class="sqrt">√<span class="sqrt-in">' + fmtRaw(a) + '</span></span>');
  t = replaceCmd(t, 'vec', a => '<span class="vec">' + fmtRaw(a) + '</span>');
  t = t.replace(/_\{([^{}]+)\}/g, '<sub>$1</sub>');
  t = t.replace(/\^\{([^{}]+)\}/g, '<sup>$1</sup>');
  t = t.replace(/\^(\d+)/g, '<sup>$1</sup>');
  t = t.replace(/(^|[\s(])(\d+)\s*\/\s*(\d+)(?=$|[\s).,;:!?])/g, '$1<span class="frac"><span class="num">$2</span><span class="den">$3</span></span>');
  return t;
}
function fmt(s) {
  let t = esc(String(s));
  t = t.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  return fmtRaw(t);
}

function getTasks(topic) {
  if (!topic) return [];
  if (topic.type === 'stress') {
    return WORDS.map(w => ({
      id: 'stress::' + w.word,
      progressKey: w.word,
      topicId: topic.id,
      type: 'stress',
      word: w.word,
      stress_idx: w.stress_idx,
      clarify: w.clarify || '',
      pos: posFull(w.pos),
      rule: w.rule || 'исключение',
      explain: w.explain || ''
    }));
  }
  return (topic.tasks || []).map((t, i) => ({
    id: topic.id + '::' + (t.prompt || i),
    progressKey: topic.id + '::' + (t.prompt || i),
    topicId: topic.id,
    type: 'orthography',
    prompt: t.prompt || '',
    options: t.options || [],
    answer: t.answer,
    note: t.note || '',
    explain: t.explain || '',
    rule: topic.rule_text || ''
  }));
}
function taskCount(topic) {
  return topic.type === 'stress' ? WORDS.length : (topic.tasks || []).length;
}
function topicMatches(t) {
  if (selectedGrades.size && !selectedGrades.has(String(t.grade))) return false;
  if (selectedExams.size && !selectedExams.has(t.exam)) return false;
  return true;
}

async function init() {
  progress = loadProgress();
  history.replaceState({ view: 'home' }, '');
  try {
    const r = await fetch('data/subjects.json');
    if (!r.ok) throw new Error('data/subjects.json');
    const idx = await r.json();
    SUBJECTS = await Promise.all((idx.subjects || []).map(async s => {
      const sr = await fetch(s.file);
      if (!sr.ok) throw new Error(s.file);
      const sj = await sr.json();
      return { ...s, topics: sj.topics || [] };
    }));
    const wr = await fetch('words.json');
    const wj = wr.ok ? await wr.json() : { words: [] };
    WORDS = wj.words || [];
  } catch (e) {
    $('subjectsList').innerHTML = '<div class="search-item">Ошибка загрузки базы: ' + esc(e.message) + '</div>';
    return;
  }
  bindGlobal();
  renderState({ view: 'home' });
}

function bindGlobal() {
  document.querySelectorAll('[data-back]').forEach(b => b.addEventListener('click', () => history.back()));
  $('openVariantBtn').addEventListener('click', () => navigate({ view: 'variant' }));
  $('gradeChips').addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    const v = b.dataset.grade;
    if (v === 'all') selectedGrades.clear();
    else selectedGrades.has(v) ? selectedGrades.delete(v) : selectedGrades.add(v);
    updateChips($('gradeChips'), 'grade', selectedGrades);
    replaceHome();
  });
  $('examChips').addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    const v = b.dataset.exam;
    if (v === 'all') selectedExams.clear();
    else selectedExams.has(v) ? selectedExams.delete(v) : selectedExams.add(v);
    updateChips($('examChips'), 'exam', selectedExams);
    replaceHome();
  });
  $('searchInput').addEventListener('input', onSearch);
  document.querySelectorAll('.ttab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.ttab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      currentTab = tab.dataset.tab;
      renderTab();
    });
  });
  window.addEventListener('popstate', e => renderState(e.state || { view: 'home' }));
  document.addEventListener('keydown', e => {
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      if (e.key === 'Escape') document.activeElement.blur();
      return;
    }
    if (e.key === 'Escape') {
      if (currentView !== 'home') { e.preventDefault(); history.back(); }
      return;
    }
    if (keyHandler) keyHandler(e);
  });
}
function updateChips(container, attr, set) {
  container.querySelectorAll('.chip').forEach(c => {
    const v = c.dataset[attr];
    c.classList.toggle('active', v === 'all' ? set.size === 0 : set.has(v));
  });
}
function replaceHome() {
  if (currentView === 'home') history.replaceState({ view: 'home' }, '');
  renderState({ view: 'home' });
}
function navigate(st) { history.pushState(st, ''); renderState(st); }
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
}

function renderState(st) {
  const s = st || { view: 'home' };
  keyHandler = null;
  currentView = s.view;
  if (s.view === 'topic') {
    const subj = SUBJECTS.find(x => x.id === s.subjectId);
    const topic = subj && subj.topics.find(x => x.id === s.topicId);
    if (subj && topic) {
      currentSubject = subj; currentTopic = topic; currentTab = 'rule';
      showScreen('topicScreen');
      $('topicTitle').textContent = topic.name;
      document.querySelectorAll('.ttab').forEach(t => t.classList.toggle('active', t.dataset.tab === 'rule'));
      renderTab();
      return;
    }
  }
  if (s.view === 'subject') {
    const subj = SUBJECTS.find(x => x.id === s.subjectId);
    if (subj) {
      currentSubject = subj;
      showScreen('subjectScreen');
      $('subjectTitle').textContent = subj.name;
      renderSubject(subj);
      return;
    }
  }
  if (s.view === 'variant') {
    showScreen('variantScreen');
    renderVariantBuilder(s.subjectId || null);
    return;
  }
  showScreen('homeScreen');
  renderHome();
  updateChips($('gradeChips'), 'grade', selectedGrades);
  updateChips($('examChips'), 'exam', selectedExams);
}

function renderHome() {
  const box = $('subjectsList');
  box.innerHTML = '';
  let total = 0;
  SUBJECTS.forEach(subj => {
    const f = subj.topics.filter(topicMatches);
    if (!f.length) return;
    total += f.length;
    const card = document.createElement('div');
    card.className = 'subject-card';
    card.innerHTML = '<div class="subject-icon">' + (subj.icon || '📚') + '</div>' +
      '<div><div class="subject-name">' + esc(subj.name) + '</div>' +
      '<div class="subject-topics">Тем: ' + f.length + ' · заданий: ' + f.reduce((a, t) => a + taskCount(t), 0) + '</div></div>';
    card.addEventListener('click', () => navigate({ view: 'subject', subjectId: subj.id }));
    box.appendChild(card);
  });
  if (!total) box.innerHTML = '<div class="search-item">Нет тем под выбранные фильтры</div>';
}

function onSearch() {
  const q = $('searchInput').value.trim().toLowerCase();
  const box = $('subjectsList'), resBox = $('searchResults');
  if (!q) { box.classList.remove('hidden'); resBox.classList.add('hidden'); return; }
  box.classList.add('hidden'); resBox.classList.remove('hidden'); resBox.innerHTML = '';
  const res = [];
  SUBJECTS.forEach(s => s.topics.forEach(t => {
    if (!topicMatches(t)) return;
    if (t.name.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)) res.push({ s, t });
  }));
  if (!res.length) { resBox.innerHTML = '<div class="search-item">Ничего не найдено</div>'; return; }
  res.forEach(({ s, t }) => {
    const i = document.createElement('div');
    i.className = 'search-item';
    i.innerHTML = '<div class="t-name">' + esc(t.name) + '</div><div class="t-sub">' +
      esc(s.name) + ' · ' + esc(t.exam || '') + ' · ' + (t.grade ? esc(t.grade) + ' класс' : '') + '</div>';
    i.addEventListener('click', () => navigate({ view: 'topic', subjectId: s.id, topicId: t.id }));
    resBox.appendChild(i);
  });
}

function renderSubject(subj) {
  const box = $('subjectContent');
  box.innerHTML = '';
  const btn = document.createElement('button');
  btn.className = 'variant-cta';
  btn.style.marginTop = '0';
  btn.innerHTML = '🎯 Собрать вариант по предмету<small>выберите темы и количество заданий</small>';
  btn.addEventListener('click', () => navigate({ view: 'variant', subjectId: subj.id }));
  box.appendChild(btn);
  const list = document.createElement('div');
  list.className = 'search-results';
  list.style.marginTop = '12px';
  const f = subj.topics.filter(topicMatches);
  if (!f.length) list.innerHTML = '<div class="search-item">Нет тем</div>';
  f.forEach(t => {
    const i = document.createElement('div');
    i.className = 'search-item';
    i.innerHTML = '<div class="t-name">' + esc(t.name) + '</div><div class="t-sub">' +
      esc(t.exam || '') + ' · ' + (t.grade ? esc(t.grade) + ' класс' : '') + ' · заданий: ' + taskCount(t) + '</div>';
    i.addEventListener('click', () => navigate({ view: 'topic', subjectId: subj.id, topicId: t.id }));
    list.appendChild(i);
  });
  box.appendChild(list);
}

function renderTab() {
  $('topicContent').innerHTML = '';
  keyHandler = null;
  if (currentTab === 'rule') renderRule();
  else if (currentTab === 'trainer') renderTrainer();
  else renderTest();
}

function renderRule() {
  const card = document.createElement('div');
  card.className = 'rule-card';
  const header = document.createElement('div');
  header.className = 'rule-header';
  const title = document.createElement('div');
  title.className = 'rule-title';
  title.textContent = currentTopic.name;
  const badges = document.createElement('div');
  badges.className = 'rule-badges';
  if (currentTopic.exam) badges.innerHTML += '<span class="badge">' + esc(currentTopic.exam) + '</span>';
  if (currentTopic.grade) badges.innerHTML += '<span class="badge badge-soft">' + esc(currentTopic.grade) + ' кл.</span>';
  header.append(title, badges);
  card.appendChild(header);
  const body = document.createElement('div');
  body.className = 'rule-body';
  const lines = (currentTopic.rule_text || 'Правило пока не добавлено.').split('\n').map(x => x.trim()).filter(Boolean);
  lines.forEach(line => {
    const html = fmt(line);
    if (line.startsWith('• ') || line.startsWith('- ')) {
      const d = document.createElement('div');
      d.className = 'rule-li';
      d.innerHTML = '<span class="rule-dot">•</span><span>' + html.replace(/^[•\-]\s*/, '') + '</span>';
      body.appendChild(d);
    } else if (line.startsWith('! ')) {
      const d = document.createElement('div');
      d.className = 'rule-exception';
      d.innerHTML = '<span class="rule-box-icon">⚠️</span><div>' + html.replace(/^!\s*/, '') + '</div>';
      body.appendChild(d);
    } else if (line.startsWith('= ') || /^Примеры?:/i.test(line)) {
      const d = document.createElement('div');
      d.className = 'rule-example';
      const clean = line.startsWith('= ') ? html.replace(/^=\s*/, '') : html;
      d.innerHTML = '<span class="rule-box-icon">📌</span><div>' + clean + '</div>';
      body.appendChild(d);
    } else {
      const p = document.createElement('p');
      p.className = 'rule-p';
      p.innerHTML = html;
      body.appendChild(p);
    }
  });
  card.appendChild(body);
  $('topicContent').appendChild(card);
}

/* Общие помощники отображения задания */
function renderTaskCard(card, task, onPick, keyMap) {
  card.innerHTML = '';
  keyMap.length = 0;
  if (task.type === 'stress') {
    const wEl = document.createElement('div');
    wEl.className = 'word'; wEl.textContent = task.word;
    const cl = document.createElement('div');
    cl.className = 'clarify'; cl.textContent = task.clarify || '';
    const letters = document.createElement('div');
    letters.className = 'letters';
    const len = task.word.length;
    if (len > 12) letters.classList.add('xs');
    else if (len > 9) letters.classList.add('sm');
    else if (len > 7) letters.classList.add('md');
    task.word.split('').forEach((ch, i) => {
      const sp = document.createElement('span');
      sp.className = 'letter'; sp.textContent = ch;
      if (VOWELS.has(ch.toLowerCase())) {
        sp.classList.add('vowel');
        sp.dataset.idx = String(i);
        sp.addEventListener('click', () => onPick(i));
        keyMap.push(i);
      } else sp.classList.add('consonant');
      letters.appendChild(sp);
    });
    card.append(wEl, cl, letters);
  } else {
    const p = document.createElement('div');
    p.className = 'ortho-prompt'; p.innerHTML = fmt(task.prompt);
    const opts = document.createElement('div');
    opts.className = 'ortho-options';
    task.options.forEach(opt => {
      const b = document.createElement('button');
      b.className = 'ortho-option'; b.dataset.raw = opt; b.innerHTML = fmt(opt);
      b.addEventListener('click', () => onPick(opt));
      opts.appendChild(b);
      keyMap.push(opt);
    });
    card.append(p, opts);
  }
}
function applyTaskResult(card, task, chosen, ok) {
  if (task.type === 'stress') {
    card.querySelectorAll('.letter.vowel').forEach(el => {
      const i = +el.dataset.idx;
      el.classList.add('disabled');
      if (i === task.stress_idx) el.classList.add('correct');
      if (i === chosen && !ok) el.classList.add('wrong');
    });
  } else {
    card.querySelectorAll('.ortho-option').forEach(b => {
      if (b.dataset.raw === String(task.answer)) b.classList.add('correct');
      else if (b.dataset.raw === String(chosen) && !ok) b.classList.add('wrong');
    });
  }
}
function correctAnswerText(task) {
  if (task.type === 'stress') {
    return task.word.slice(0, task.stress_idx) + task.word[task.stress_idx].toUpperCase() + task.word.slice(task.stress_idx + 1);
  }
  return fmt(task.answer);
}
function ruleResult(task) {
  const ex = task.explain || task.note || '';
  if (ex) return { html: fmt(ex), cls: 'rule' };
  if (task.rule && task.rule !== 'исключение') return { html: 'Правило: ' + fmt(task.rule), cls: 'rule' };
  return { text: 'Исключение — запомните', cls: 'rule exception' };
}
function updateProgress(task, ok) {
  progress.total++;
  if (ok) {
    progress.correct[task.progressKey] = (progress.correct[task.progressKey] || 0) + 1;
    delete progress.wrong[task.progressKey];
  } else {
    progress.wrong[task.progressKey] = (progress.wrong[task.progressKey] || 0) + 1;
    delete progress.correct[task.progressKey];
  }
  saveProgress();
}

/* Тренажёр */
function renderTrainer() {
  const base = getTasks(currentTopic);
  const isStress = currentTopic.type === 'stress';
  const root = $('topicContent');
  root.innerHTML = '';
  if (!base.length) { root.innerHTML = '<div class="rule-text">Нет заданий.</div>'; return; }

  let selectedPos = new Set();
  let selectedCats = new Set();
  let infinite = false;
  let pool = [...base];
  let remaining = null;
  let history = [];
  let histIdx = -1;
  let current = null;
  let answered = false;
  let sCorrect = 0, sWrong = 0;
  let sessionWrong = {};
  const keyMap = [];

  const statsEl = document.createElement('div');
  statsEl.className = 'trainer-stats';
  root.appendChild(statsEl);

  let posRow = null, catRow = null;
  if (isStress) {
    const posAll = [...new Set(base.map(t => t.pos))].sort();
    posRow = document.createElement('div');
    posRow.className = 'chip-row';
    posRow.innerHTML = '<button class="chip active" data-pos="all">Все части речи</button>' +
      posAll.map(p => '<button class="chip" data-pos="' + esc(p) + '">' + esc(p) + '</button>').join('');
    root.appendChild(posRow);
    catRow = document.createElement('div');
    catRow.className = 'chip-row';
    catRow.innerHTML = '<button class="chip active" data-cat="all">Все категории</button>' +
      '<button class="chip" data-cat="rule">С правилом</button>' +
      '<button class="chip" data-cat="exception">Исключения</button>';
    root.appendChild(catRow);
  }
  const countInfo = document.createElement('div');
  countInfo.className = 'count-avail';
  root.appendChild(countInfo);

  const controls = document.createElement('div');
  controls.className = 'trainer-controls';
  const infLabel = document.createElement('label');
  const infCheck = document.createElement('input');
  infCheck.type = 'checkbox';
  infLabel.append(infCheck, document.createTextNode('Бесконечный режим'));
  controls.appendChild(infLabel);
  const resetBtn = document.createElement('button');
  resetBtn.className = 'reset-btn';
  resetBtn.textContent = 'Сбросить прогресс';
  controls.appendChild(resetBtn);
  root.appendChild(controls);

  const card = document.createElement('div');
  card.className = 'word-area';
  root.appendChild(card);
  const feedback = document.createElement('div');
  feedback.className = 'feedback';
  root.appendChild(feedback);
  const ruleEl = document.createElement('div');
  ruleEl.className = 'rule';
  root.appendChild(ruleEl);
  const hintBtn = document.createElement('button');
  hintBtn.className = 'hint-btn-trainer';
  hintBtn.textContent = '💡 Подсказка';
  root.appendChild(hintBtn);
  const hintText = document.createElement('div');
  hintText.className = 'hint-text-trainer hidden';
  root.appendChild(hintText);
  const btnRow = document.createElement('div');
  btnRow.className = 'trainer-nav';
  root.appendChild(btnRow);
  const prevBtn = document.createElement('button');
  prevBtn.className = 'btn-secondary';
  prevBtn.textContent = '← Назад';
  btnRow.appendChild(prevBtn);
  const nextBtn = document.createElement('button');
  nextBtn.className = 'btn-primary';
  nextBtn.textContent = 'Дальше →';
  btnRow.appendChild(nextBtn);

  function updStats() {
    const acc = (sCorrect + sWrong) === 0 ? 0 : Math.round(100 * sCorrect / (sCorrect + sWrong));
    statsEl.innerHTML = '<span><span class="ls-ok">✅ ' + sCorrect + '</span> · <span class="ls-bad">❌ ' + sWrong + '</span></span><span>🎯 ' + acc + '%</span>';
  }
  function computePool() {
    let arr = base;
    if (isStress) {
      if (selectedPos.size) arr = arr.filter(t => selectedPos.has(t.pos));
      if (selectedCats.size === 1 && selectedCats.has('exception')) arr = arr.filter(t => t.rule === 'исключение');
      else if (selectedCats.size === 1 && selectedCats.has('rule')) arr = arr.filter(t => t.rule && t.rule !== 'исключение');
    }
    return arr;
  }
  function updateMultiChips(container, attr, allVal, set) {
    container.querySelectorAll('.chip').forEach(c => {
      const v = c.dataset[attr];
      c.classList.toggle('active', v === allVal ? set.size === 0 : set.has(v));
    });
  }
  function pickWeighted(list) {
    const wts = list.map(t => 1 + (progress.wrong[t.progressKey] || 0) * 2 + (sessionWrong[t.id] || 0) * 3);
    const tot = wts.reduce((a, b) => a + b, 0);
    let r = Math.random() * tot;
    for (let i = 0; i < list.length; i++) { r -= wts[i]; if (r <= 0) return list[i]; }
    return list[list.length - 1];
  }
  function resetSession() {
    pool = computePool();
    countInfo.textContent = 'Доступно заданий: ' + pool.length;
    remaining = infinite ? new Set(pool.map(t => t.id)) : null;
    history = []; histIdx = -1; sessionWrong = {}; sCorrect = 0; sWrong = 0;
    updStats();
    nextTrainer();
  }
  function showTask(task) {
    answered = false;
    current = task;
    feedback.textContent = ''; feedback.className = 'feedback';
    ruleEl.textContent = ''; ruleEl.className = 'rule';
    hintText.classList.add('hidden'); hintText.textContent = '';
    hintBtn.style.display = 'block';
    renderTaskCard(card, task, chosen => answerTask(chosen), keyMap);
    hintBtn.onclick = () => {
      const ex = task.explain || task.note || task.rule || currentTopic.rule_text || '';
      hintText.innerHTML = '💡 ' + fmt(ex);
      hintText.classList.remove('hidden');
      hintBtn.style.display = 'none';
    };
    prevBtn.disabled = histIdx <= 0;
    nextBtn.textContent = 'Дальше →';
  }
  function nextTrainer() {
    if (history.length && histIdx + 1 < history.length) {
      histIdx++; showTask(history[histIdx]); return;
    }
    if (!pool.length) { feedback.textContent = 'Нет заданий в фильтре'; return; }
    let task = null;
    if (infinite) {
      if (!remaining) remaining = new Set(pool.map(t => t.id));
      const rem = pool.filter(t => remaining.has(t.id));
      if (!rem.length) {
        card.innerHTML = '<div class="all-done">Все задания пройдены! 🎉</div>';
        hintBtn.style.display = 'none'; prevBtn.disabled = histIdx <= 0; current = null; answered = true; return;
      }
      task = pickWeighted(rem);
    } else task = pickWeighted(pool);
    history.push(task); histIdx = history.length - 1;
    showTask(task);
  }
  function answerTask(chosen) {
    if (answered || !current) return;
    answered = true;
    const task = current;
    const ok = task.type === 'stress' ? chosen === task.stress_idx : chosen === task.answer;
    if (ok) { sCorrect++; if (infinite && remaining) remaining.delete(task.id); }
    else { sWrong++; sessionWrong[task.id] = (sessionWrong[task.id] || 0) + 1; }
    updStats();
    updateProgress(task, ok);
    applyTaskResult(card, task, chosen, ok);
    feedback.innerHTML = ok ? '✅ Верно!' : '❌ Правильно: ' + correctAnswerText(task);
    feedback.className = 'feedback ' + (ok ? 'correct' : 'wrong');
    const rr = ruleResult(task);
    if (rr.html) { ruleEl.innerHTML = rr.html; ruleEl.className = rr.cls; }
    else { ruleEl.textContent = rr.text; ruleEl.className = rr.cls; }
    hintBtn.style.display = 'none';
    nextBtn.textContent = (infinite && remaining && remaining.size === 0) ? 'Завершить' : 'Дальше →';
  }

  nextBtn.addEventListener('click', nextTrainer);
  prevBtn.addEventListener('click', () => { if (histIdx > 0) { histIdx--; showTask(history[histIdx]); } });
  resetBtn.addEventListener('click', () => {
    if (confirm('Сбросить прогресс по всем заданиям?')) {
      progress = { correct: {}, wrong: {}, total: 0 };
      saveProgress();
      resetSession();
    }
  });
  infCheck.addEventListener('change', () => { infinite = infCheck.checked; resetSession(); });
  if (isStress) {
    posRow.addEventListener('click', e => {
      const b = e.target.closest('.chip'); if (!b) return;
      const v = b.dataset.pos;
      if (v === 'all') selectedPos.clear();
      else selectedPos.has(v) ? selectedPos.delete(v) : selectedPos.add(v);
      updateMultiChips(posRow, 'pos', 'all', selectedPos);
      resetSession();
    });
    catRow.addEventListener('click', e => {
      const b = e.target.closest('.chip'); if (!b) return;
      const v = b.dataset.cat;
      if (v === 'all') selectedCats.clear();
      else selectedCats.has(v) ? selectedCats.delete(v) : selectedCats.add(v);
      updateMultiChips(catRow, 'cat', 'all', selectedCats);
      resetSession();
    });
  }

  keyHandler = e => {
    if (e.key >= '1' && e.key <= '9') {
      const n = +e.key - 1;
      if (!answered && n >= 0 && n < keyMap.length) answerTask(keyMap[n]);
      e.preventDefault(); return;
    }
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
      e.preventDefault(); nextTrainer(); return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (histIdx > 0) { histIdx--; showTask(history[histIdx]); }
      return;
    }
  };

  resetSession();
}

/* Настройка количества заданий */
function buildCountPicker(total, initial) {
  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = '6px';
  const label = document.createElement('div');
  label.className = 'count-label';
  const avail = document.createElement('span');
  avail.className = 'count-avail';
  label.innerHTML = '<span>Количество заданий</span>';
  label.appendChild(avail);
  const row = document.createElement('div');
  row.className = 'count-input-row';
  const input = document.createElement('input');
  input.type = 'number';
  input.className = 'count-input';
  input.min = '1';
  input.value = String(Math.min(Math.max(1, initial), Math.max(1, total)));
  const suffix = document.createElement('span');
  suffix.className = 'count-avail';
  row.append(input, suffix);
  const chips = document.createElement('div');
  chips.className = 'suggest-chips';
  let curTotal = total;

  function refreshChips() {
    chips.innerHTML = '';
    input.max = String(Math.max(1, curTotal));
    suffix.textContent = 'из ' + curTotal;
    avail.textContent = 'доступно: ' + curTotal;
    let cands = curTotal <= 2 ? [] : curTotal <= 6 ? [Math.max(2, Math.ceil(curTotal / 2))] : [5, 10, 15, 20, 30, 50].filter(n => n < curTotal).slice(0, 4);
    const uniq = [...new Set(cands.filter(n => n > 0 && n < curTotal))];
    const setActive = v => chips.querySelectorAll('.suggest-chip').forEach(c => c.classList.toggle('active', c.dataset.val === String(v)));
    uniq.forEach(n => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'suggest-chip'; b.dataset.val = String(n); b.textContent = String(n);
      b.onclick = () => { input.value = String(n); setActive(n); };
      chips.appendChild(b);
    });
    const allBtn = document.createElement('button');
    allBtn.type = 'button'; allBtn.className = 'suggest-chip all-chip';
    allBtn.dataset.val = String(curTotal);
    allBtn.textContent = 'Все (' + curTotal + ')';
    allBtn.onclick = () => { input.value = String(curTotal); setActive(curTotal); };
    chips.appendChild(allBtn);
    input.oninput = () => {
      const v = Math.max(1, Math.min(curTotal, parseInt(input.value || '1', 10) || 1));
      setActive(v);
    };
    setActive(Math.min(parseInt(input.value || '1', 10) || 1, curTotal));
  }
  refreshChips();
  wrap.append(label, row, chips);
  return {
    wrap, input,
    setTotal(n) { curTotal = Math.max(1, n); if (+input.value > curTotal) input.value = String(curTotal); refreshChips(); }
  };
}

/* Универсальный запуск теста / варианта */
function runQuestionnaire(container, questions, opts) {
  opts = opts || {};
  let currentQuestions = questions;
  let qIndex = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let wrongQuestions = [];
  let answers = [];
  let isAnswered = false;
  const keyMap = [];

  container.innerHTML = '';
  const live = document.createElement('div');
  live.className = 'test-live-stats';
  container.appendChild(live);
  const card = document.createElement('div');
  card.className = 'word-area';
  container.appendChild(card);
  const feedback = document.createElement('div');
  feedback.className = 'feedback';
  container.appendChild(feedback);
  const ruleEl = document.createElement('div');
  ruleEl.className = 'rule';
  container.appendChild(ruleEl);
  const btnRow = document.createElement('div');
  btnRow.className = 'trainer-nav';
  container.appendChild(btnRow);
  const prevBtn = document.createElement('button');
  prevBtn.className = 'btn-secondary';
  prevBtn.textContent = '← Назад';
  btnRow.appendChild(prevBtn);
  const nextBtn = document.createElement('button');
  nextBtn.className = 'btn-primary';
  btnRow.appendChild(nextBtn);
  const resultEl = document.createElement('div');
  resultEl.className = 'test-result hidden';
  container.appendChild(resultEl);
  const actionsEl = document.createElement('div');
  actionsEl.className = 'test-result-actions hidden';
  container.appendChild(actionsEl);

  function updateLive() {
    const tot = currentQuestions.length;
    const acc = (correctCount + wrongCount) === 0 ? 0 : Math.round(100 * correctCount / (correctCount + wrongCount));
    live.innerHTML = '<span>Вопрос ' + Math.min(qIndex + 1, tot) + ' из ' + tot + '</span>' +
      '<span><span class="ls-ok">✅ ' + correctCount + '</span> · <span class="ls-bad">❌ ' + wrongCount + '</span> · 🎯 ' + acc + '%</span>';
  }
  function showFeedbackFor(q, chosen, ok) {
    feedback.innerHTML = ok ? '✅ Верно!' : '❌ Правильно: ' + correctAnswerText(q);
    feedback.className = 'feedback ' + (ok ? 'correct' : 'wrong');
    const rr = ruleResult(q);
    if (rr.html) { ruleEl.innerHTML = rr.html; ruleEl.className = rr.cls; }
    else { ruleEl.textContent = rr.text; ruleEl.className = rr.cls; }
  }
  function showQ(idx) {
    qIndex = idx;
    const q = currentQuestions[idx];
    const saved = answers[idx];
    isAnswered = !!saved;
    feedback.textContent = ''; feedback.className = 'feedback';
    ruleEl.textContent = ''; ruleEl.className = 'rule';
    renderTaskCard(card, q, chosen => { if (!isAnswered) answer(chosen); }, keyMap);
    prevBtn.disabled = idx === 0;
    nextBtn.disabled = !isAnswered;
    nextBtn.textContent = isAnswered ? (idx + 1 >= currentQuestions.length ? 'Показать результат' : 'Дальше →') : 'Ответьте';
    if (saved) {
      applyTaskResult(card, q, saved.chosen, saved.ok);
      showFeedbackFor(q, saved.chosen, saved.ok);
    }
    updateLive();
  }
  function answer(chosen) {
    if (isAnswered) return;
    const q = currentQuestions[qIndex];
    const ok = q.type === 'stress' ? chosen === q.stress_idx : chosen === q.answer;
    answers[qIndex] = { chosen, ok };
    isAnswered = true;
    if (ok) correctCount++;
    else { wrongCount++; wrongQuestions.push(q); }
    updateProgress(q, ok);
    applyTaskResult(card, q, chosen, ok);
    showFeedbackFor(q, chosen, ok);
    updateLive();
    nextBtn.disabled = false;
    nextBtn.textContent = qIndex + 1 >= currentQuestions.length ? 'Показать результат' : 'Дальше →';
  }
  function nextQ() {
    if (!isAnswered) return;
    if (qIndex + 1 >= currentQuestions.length) finish();
    else showQ(qIndex + 1);
  }
  function startWith(qs) {
    currentQuestions = qs;
    qIndex = 0; correctCount = 0; wrongCount = 0; wrongQuestions = []; answers = []; isAnswered = false;
    resultEl.classList.add('hidden'); actionsEl.classList.add('hidden'); actionsEl.innerHTML = '';
    card.style.display = 'flex'; btnRow.style.display = 'flex'; live.style.display = 'flex';
    feedback.textContent = ''; ruleEl.textContent = '';
    showQ(0);
  }
  function finish() {
    card.style.display = 'none'; btnRow.style.display = 'none';
    feedback.textContent = ''; ruleEl.textContent = '';
    const tot = currentQuestions.length;
    const acc = tot ? Math.round(100 * correctCount / tot) : 0;
    live.innerHTML = '<span>Завершено</span><span><span class="ls-ok">✅ ' + correctCount + '</span> · <span class="ls-bad">❌ ' + wrongCount + '</span> · 🎯 ' + acc + '%</span>';
    resultEl.classList.remove('hidden');
    resultEl.innerHTML = '<div>Тест завершён</div><div style="font-size:15px;margin-top:6px;color:var(--muted)">Правильных: ' + correctCount + ' из ' + tot + ' (' + acc + '%)</div>';
    actionsEl.classList.remove('hidden');
    actionsEl.innerHTML = '';
    const retry = document.createElement('button');
    retry.className = 'btn-primary';
    retry.textContent = 'Пройти ещё раз';
    retry.onclick = () => startWith([...currentQuestions]);
    actionsEl.appendChild(retry);
    if (wrongQuestions.length) {
      const wb = document.createElement('button');
      wb.className = 'btn-warn';
      wb.textContent = 'Прорешать ошибки (' + wrongQuestions.length + ')';
      wb.onclick = () => startWith([...wrongQuestions]);
      actionsEl.appendChild(wb);
    }
    const backBtn = document.createElement('button');
    backBtn.className = 'btn-secondary';
    if (opts.onBackToSetup) {
      backBtn.textContent = 'Изменить настройки';
      backBtn.onclick = () => opts.onBackToSetup();
    } else if (opts.onBackToBuilder) {
      backBtn.textContent = 'Собрать новый вариант';
      backBtn.onclick = () => opts.onBackToBuilder();
    } else {
      backBtn.textContent = 'К темам';
      backBtn.onclick = () => history.back();
    }
    actionsEl.appendChild(backBtn);
  }

  nextBtn.addEventListener('click', nextQ);
  prevBtn.addEventListener('click', () => { if (qIndex > 0) showQ(qIndex - 1); });
  keyHandler = e => {
    if (e.key >= '1' && e.key <= '9') {
      const n = +e.key - 1;
      if (!isAnswered && n >= 0 && n < keyMap.length) answer(keyMap[n]);
      e.preventDefault(); return;
    }
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') {
      e.preventDefault();
      if (isAnswered) nextQ();
      else if (opts.allowSkip) nextQ();
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (qIndex > 0) showQ(qIndex - 1);
    }
  };
  startWith(questions);
}

function renderTest() {
  const tasks = getTasks(currentTopic);
  const root = $('topicContent');
  root.innerHTML = '';
  if (!tasks.length) { root.innerHTML = '<div class="rule-text">Для этой темы пока нет заданий.</div>'; return; }
  const setup = document.createElement('div');
  setup.className = 'test-setup';
  const h3 = document.createElement('h3');
  h3.textContent = 'Настройка теста';
  setup.appendChild(h3);
  const srcLabel = document.createElement('label');
  srcLabel.textContent = 'Отбор заданий';
  const sourceSel = document.createElement('select');
  sourceSel.innerHTML = '<option value="all">Все задания</option><option value="wrong">Только с ошибками</option><option value="fresh">Только не выученные</option>';
  srcLabel.appendChild(sourceSel);
  setup.appendChild(srcLabel);
  const getFiltered = () => {
    let p = [...tasks];
    if (sourceSel.value === 'wrong') p = p.filter(t => progress.wrong[t.progressKey]);
    else if (sourceSel.value === 'fresh') p = p.filter(t => !progress.correct[t.progressKey]);
    return p;
  };
  const picker = buildCountPicker(getFiltered().length, Math.min(10, getFiltered().length));
  setup.appendChild(picker.wrap);
  sourceSel.addEventListener('change', () => picker.setTotal(getFiltered().length));
  const startBtn = document.createElement('button');
  startBtn.className = 'test-start-btn';
  startBtn.textContent = 'Начать тест';
  setup.appendChild(startBtn);
  const runner = document.createElement('div');
  runner.className = 'hidden';
  root.append(setup, runner);
  startBtn.addEventListener('click', () => {
    const poolAll = getFiltered();
    if (!poolAll.length) { alert('Нет подходящих заданий.'); return; }
    let count = parseInt(picker.input.value || '1', 10) || 1;
    count = Math.max(1, Math.min(poolAll.length, count));
    const qs = [...poolAll].sort(() => Math.random() - 0.5).slice(0, count);
    setup.classList.add('hidden');
    runner.classList.remove('hidden');
    runQuestionnaire(runner, qs, {
      allowSkip: false,
      onBackToSetup: () => { runner.classList.add('hidden'); runner.innerHTML = ''; setup.classList.remove('hidden'); }
    });
  });
}

/* Конструктор индивидуального варианта */
function renderVariantBuilder(subjectFilter) {
  if (subjectFilter !== undefined) variantFilterSubject = subjectFilter || null;
  const builder = $('variantBuilder');
  const runner = $('variantRunner');
  builder.classList.remove('hidden');
  builder.innerHTML = '';
  runner.classList.add('hidden');
  runner.innerHTML = '';
  keyHandler = null;

  const top = document.createElement('div');
  top.className = 'test-setup';
  top.innerHTML = '<h3>Индивидуальный вариант</h3>' +
    '<div class="variant-presets">' +
    '<button id="presetEge" class="btn-primary">Классический ЕГЭ</button>' +
    '<button id="presetOge" class="btn-secondary">Классический ОГЭ</button>' +
    '<button id="clearVariant" class="btn-secondary">Очистить</button>' +
    '</div>';
  if (variantFilterSubject) {
    const cur = SUBJECTS.find(s => s.id === variantFilterSubject);
    const allBtn = document.createElement('button');
    allBtn.className = 'btn-secondary';
    allBtn.textContent = 'Показать все предметы';
    allBtn.onclick = () => { variantFilterSubject = null; renderVariantBuilder(null); };
    if (cur) top.appendChild(allBtn);
  }
  builder.appendChild(top);

  const rows = [];
  const subjectsToShow = variantFilterSubject ? SUBJECTS.filter(s => s.id === variantFilterSubject) : SUBJECTS;
  subjectsToShow.forEach(subj => {
    const has = subj.topics.some(topicMatches);
    if (!has) return;
    const head = document.createElement('div');
    head.className = 'variant-subject';
    head.textContent = (subj.icon || '📚') + ' ' + subj.name;
    builder.appendChild(head);
    subj.topics.filter(topicMatches).forEach(topic => {
      const max = getTasks(topic).length;
      if (!max) return;
      const row = document.createElement('div');
      row.className = 'v-topic';
      row.innerHTML = '<div class="v-info"><b>' + esc(topic.name) + '</b><small>' +
        esc(topic.exam || '') + ' · ' + (topic.grade ? esc(topic.grade) + ' класс · ' : '') +
        'доступно: ' + max + '</small></div>' +
        '<div class="stepper"><button class="step-btn">−</button>' +
        '<input class="v-count" type="number" min="0" max="' + max + '" value="0">' +
        '<button class="step-btn">+</button></div>';
      const input = row.querySelector('.v-count');
      const btns = row.querySelectorAll('.step-btn');
      const minus = btns[0], plus = btns[1];
      minus.addEventListener('click', () => { input.value = String(Math.max(0, (parseInt(input.value || '0', 10) || 0) - 1)); updateTotal(); });
      plus.addEventListener('click', () => { input.value = String(Math.min(max, (parseInt(input.value || '0', 10) || 0) + 1)); updateTotal(); });
      input.addEventListener('input', () => { input.value = String(Math.max(0, Math.min(max, parseInt(input.value || '0', 10) || 0))); updateTotal(); });
      builder.appendChild(row);
      rows.push({ topic, max, input });
    });
  });

  const footer = document.createElement('div');
  footer.className = 'variant-footer';
  footer.innerHTML = '<div class="count-label"><span>Выбрано заданий</span><b id="variantTotal">0</b></div>';
  const startBtn = document.createElement('button');
  startBtn.className = 'test-start-btn';
  startBtn.textContent = 'Начать вариант';
  footer.appendChild(startBtn);
  builder.appendChild(footer);

  function updateTotal() {
    const t = rows.reduce((a, r) => a + (parseInt(r.input.value || '0', 10) || 0), 0);
    $('variantTotal').textContent = String(t);
  }
  top.querySelector('#presetEge').addEventListener('click', () => {
    rows.forEach(r => {
      const c = r.topic.exam === 'ЕГЭ' ? Math.min(r.max, r.topic.type === 'stress' ? 5 : 3) : 0;
      r.input.value = String(c);
    });
    updateTotal();
  });
  top.querySelector('#presetOge').addEventListener('click', () => {
    rows.forEach(r => {
      const c = r.topic.exam === 'ОГЭ' ? Math.min(r.max, 4) : 0;
      r.input.value = String(c);
    });
    updateTotal();
  });
  top.querySelector('#clearVariant').addEventListener('click', () => {
    rows.forEach(r => { r.input.value = '0'; });
    updateTotal();
  });
  startBtn.addEventListener('click', () => {
    const selected = [];
    rows.forEach(r => {
      const c = Math.max(0, Math.min(r.max, parseInt(r.input.value || '0', 10) || 0));
      if (c > 0) {
        const arr = [...getTasks(r.topic)].sort(() => Math.random() - 0.5).slice(0, c);
        selected.push(...arr);
      }
    });
    if (!selected.length) { alert('Выберите хотя бы одно задание.'); return; }
    const qs = selected.sort(() => Math.random() - 0.5);
    builder.classList.add('hidden');
    runner.classList.remove('hidden');
    runQuestionnaire(runner, qs, {
      allowSkip: false,
      onBackToBuilder: () => renderVariantBuilder(variantFilterSubject)
    });
  });
  updateTotal();
}

init();