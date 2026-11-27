'use strict';

/* =========================================================
   a day —— 每天记一点
   ---------------------------------------------------------
   数据只存在你这台设备的浏览器里，键名 aday.v1。

   一条记录：
   {
     id:       唯一字符串
     date:     'YYYY-MM-DD'
     type:     'visit' | 'read' | 'course' | 'other'
     title:    客户名 / 书名 / 课程名
     minutes:  用时（分钟，可为 0）
     note:     备注
     method:   拜访方式（仅 visit）
     result:   结果（仅 visit）
     next:     下次跟进日期（仅 visit）
     createdAt: 创建时间戳
   }

   每日小结：notes['YYYY-MM-DD'] = { summary: '...', mood: 1~5 }
   ========================================================= */

const STORAGE_KEY = 'aday.v1';

const TYPES = {
  visit:  { label: '客户拜访', color: '#a4593f', titleLabel: '客户 / 项目',  titlePh: '张三 · XX公司' },
  read:   { label: '阅读',     color: '#4e7365', titleLabel: '书名 / 章节',   titlePh: '《原则》第 3 章' },
  course: { label: '课程',     color: '#5b6b86', titleLabel: '课程 / 第几节', titlePh: '一建管理 · 第 3 讲', list: 'course-list' },
  sport:  { label: '运动',     color: '#7a7648', titleLabel: '项目',          titlePh: '游泳 / 网球 / 力量训练', list: 'sport-list' },
  other:  { label: '其他',     color: '#86666f', titleLabel: '做了什么',      titlePh: '整理客户档案' }
};

const MOODS = ['😫', '😕', '🙂', '😃', '🤩'];

/* 空状态的小装饰：一朵四瓣小花（纯 SVG，金色细线，只是点缀，不画角色） */
const ORNAMENT =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<g fill="none" stroke="#c2a06b" stroke-width="1.2" stroke-linecap="round">' +
      '<ellipse cx="12" cy="6.2" rx="2.5" ry="3.5"/>' +
      '<ellipse cx="12" cy="17.8" rx="2.5" ry="3.5"/>' +
      '<ellipse cx="6.2" cy="12" rx="3.5" ry="2.5"/>' +
      '<ellipse cx="17.8" cy="12" rx="3.5" ry="2.5"/>' +
    '</g>' +
    '<circle cx="12" cy="12" r="1.5" fill="#c2a06b"/>' +
  '</svg>';

/* 预置的固定日程：每月 1 号报个税、20 号扣保险（可改可删） */
const DEFAULT_TASKS = [
  { id: 'tax-monthly',       title: '报个税（两家公司）', day: 1,  note: '每月 1 号',  enabled: true, createdAt: 0 },
  { id: 'insurance-monthly', title: '扣保险',             day: 20, note: '每月 20 号', enabled: true, createdAt: 0 }
];

/* ---------- 状态 ---------- */
let state = { entries: [], notes: {}, tasks: null, taskDone: {}, plans: [] };
let selectedDate = todayStr();
let calCursor = new Date();
let editingId = null;
let storageOK = true;
let summaryTimer = null;
let savedTimer = null;
let showDonePlans = false;

/* ---------- 小工具 ---------- */
const $ = (sel, root) => (root || document).querySelector(sel);
const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));

function pad2(n) { return String(n).padStart(2, '0'); }

function todayStr(d) {
  const dt = d || new Date();
  return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function typeMeta(t) { return TYPES[t] || TYPES.other; }

/* 空状态：小装饰 + 一句话，列表和段落都能用 */
function emptyHTML(text) {
  return '<span class="empty-art" aria-hidden="true">' + ORNAMENT + '</span>' +
    '<span class="empty-text">' + esc(text) + '</span>';
}

function prettyDate(ds) {
  const parts = ds.split('-').map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  const week = '日一二三四五六'[d.getDay()];
  return ds + ' · 周' + week;
}

/* ---------- 存取 ---------- */
function testStorage() {
  try {
    localStorage.setItem('__aday_probe__', '1');
    localStorage.removeItem('__aday_probe__');
    return true;
  } catch (err) {
    return false;
  }
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw);
    state.entries = Array.isArray(obj.entries) ? obj.entries : [];
    state.notes = (obj.notes && typeof obj.notes === 'object') ? obj.notes : {};
    if (Array.isArray(obj.tasks)) state.tasks = obj.tasks;
    if (obj.taskDone && typeof obj.taskDone === 'object') state.taskDone = obj.taskDone;
    if (Array.isArray(obj.plans)) state.plans = obj.plans;
  } catch (err) {
    console.warn('读取本地数据失败：', err);
  }
}

function save() {
  if (!storageOK) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    storageOK = false;
    $('#storage-warn').hidden = false;
    console.warn('保存失败：', err);
  }
}

/* ---------- 汇总 ---------- */
function summarize(list) {
  const t = { visit: 0, read: 0, course: 0, sport: 0, other: 0, minutes: 0 };
  list.forEach(function (e) {
    t.minutes += Number(e.minutes) || 0;
    const k = (e.type in t) ? e.type : 'other';
    if (k === 'visit' || k === 'course') t[k] += 1;
    else t[k] += Number(e.minutes) || 0;
  });
  return t;
}

function streak() {
  const days = {};
  state.entries.forEach(function (e) { days[e.date] = true; });
  const d = new Date();
  if (!days[todayStr(d)]) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days[todayStr(d)]) {
    n += 1;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

/* 把分钟数变成「数值 + 单位」，超过 60 分钟自动换成小时 */
function fmtMinutes(mins) {
  if (mins >= 60) return [(mins / 60).toFixed(1), '小时'];
  return [mins, '分钟'];
}

/* ---------- 待办事项（单次，带日期） ----------
   plan = { id, date: 'YYYY-MM-DD', title, note, done, doneAt, createdAt }
   和固定日程的区别：固定日程是「每月都会发生」的规则，plan 是「某一件只
   发生一次的事」。所以 plan 用真实日期，不用「每月几号」。 */

function parseDate(ds) {
  const p = String(ds).split('-').map(Number);
  return new Date(p[0], p[1] - 1, p[2]);
}

/* a - b 相差几天（只算日期，忽略时分） */
function dateDiff(a, b) {
  const da = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  const db = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
  return Math.round((da - db) / 86400000);
}

/* 左边的日期标签：今天 / 明天 / 后天 / 昨天 / 12月5日 */
function planLabel(ds) {
  const d = parseDate(ds);
  const diff = dateDiff(d, new Date());
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === 2) return '后天';
  if (diff === -1) return '昨天';
  return (d.getMonth() + 1) + '月' + d.getDate() + '日';
}

function planHTML(p) {
  const diff = dateDiff(parseDate(p.date), new Date());
  let kind = 'future';
  let stateText = '还有 ' + diff + ' 天';

  if (p.done) {
    kind = 'done';
    stateText = '已完成';
  } else if (diff === 0) {
    kind = 'today';
    stateText = '今天要办';
  } else if (diff === 1) {
    kind = 'soon';
    stateText = '明天要办';
  } else if (diff < 0) {
    kind = 'overdue';
    stateText = '逾期 ' + (-diff) + ' 天';
  }

  const btn = p.done
    ? '<button type="button" class="task-btn" data-act="undonep" data-id="' + esc(p.id) + '">撤销</button>'
    : '<button type="button" class="task-btn primary-mini" data-act="donep" data-id="' + esc(p.id) + '">完成</button>';

  return '<li class="task-item plan-item ' + kind + '">' +
      '<span class="task-when">' + esc(planLabel(p.date)) + '</span>' +
      '<span class="task-main"><strong>' + esc(p.title) + '</strong>' +
        (p.note ? '<span class="task-note">' + esc(p.note) + '</span>' : '') +
      '</span>' +
      '<span class="task-state">' + stateText + '</span>' +
      btn +
      '<button type="button" class="task-del" data-act="delp" data-id="' + esc(p.id) + '" title="删除">×</button>' +
    '</li>';
}

/* 提前一天提醒：把「明天要办」的事顶到页面最上面 */
function renderPlanReminder() {
  const el = $('#plan-reminder');
  if (!el) return;

  const lines = [];
  const tom = new Date();
  tom.setDate(tom.getDate() + 1);

  /* 1) 明天的待办 */
  const plans = (state.plans || [])
    .filter(function (p) { return !p.done && dateDiff(parseDate(p.date), new Date()) === 1; })
    .map(function (p) { return p.title; });

  if (plans.length) {
    const shown = plans.slice(0, 3).join('、');
    const rest = plans.length > 3 ? ' 等 ' + plans.length + ' 件' : '';
    lines.push('<span class="rm-line"><span class="rm-k">明天要办</span><strong>' +
      esc(shown) + '</strong>' + esc(rest) + '</span>');
  }

  /* 2) 明天到期的固定日程（按明天的日期判断，跨月也准） */
  const tasks = (state.tasks || []).filter(function (t) {
    return t.enabled !== false && taskStatus(t, tom).kind === 'today';
  });

  if (tasks.length) {
    lines.push('<span class="rm-line"><span class="rm-k">明天到期</span><strong>' +
      esc(tasks.map(function (t) { return t.title; }).join('、')) + '</strong></span>');
  }

  if (!lines.length) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  el.hidden = false;
  el.innerHTML = lines.join('');
}

function renderPlans() {
  const all = state.plans || [];
  const open = all.filter(function (p) { return !p.done; })
    .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
  const done = all.filter(function (p) { return p.done; })
    .sort(function (a, b) { return String(b.doneAt || '').localeCompare(String(a.doneAt || '')); });

  let html = '';
  if (!open.length) {
    html += '<li class="empty">' + emptyHTML('没有待办。点「＋ 新增」记一件明天或以后要做的事。') + '</li>';
  } else {
    html += open.map(planHTML).join('');
  }

  if (done.length) {
    html += '<li class="plan-done-toggle" data-act="toggle-done">' +
      (showDonePlans ? '▾ ' : '▸ ') + '已完成 ' + done.length + ' 条</li>';
    if (showDonePlans) html += done.map(planHTML).join('');
  }

  $('#plan-list').innerHTML = html;
  renderPlanReminder();
}

/* ---------- 固定日程（每月重复） ----------
   task = { id, title, day: 1~31, note, enabled, createdAt }
   完成状态按月存：taskDone['<taskId>:<YYYY-MM>'] = '点完成那天的日期'
   为什么不塞进 entries：entries 记的是「已经发生的事」，task 是「每月都会
   发生的规则」。混在一起，每个月初都得手动重建一次，还分不清哪条是记录。 */

function monthKey(d) {
  const t = d || new Date();
  return t.getFullYear() + '-' + pad2(t.getMonth() + 1);
}

function doneKey(taskId, d) { return taskId + ':' + monthKey(d); }

function isTaskDone(task, d) { return !!state.taskDone[doneKey(task.id, d)]; }

function monthDays(d) {
  const t = d || new Date();
  return new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
}

/* 31 号的日程遇到小月（30 天）或二月，按当月最后一天算 */
function taskDueDay(task, d) {
  return Math.min(task.day, monthDays(d));
}

function taskStatus(task, d) {
  const t = d || new Date();
  const due = taskDueDay(task, t);
  if (isTaskDone(task, t)) return { kind: 'done', diff: 0, due: due };
  const today = t.getDate();
  if (today === due) return { kind: 'today', diff: 0, due: due };
  if (today > due) return { kind: 'overdue', diff: today - due, due: due };
  return { kind: 'upcoming', diff: due - today, due: due };
}

function renderTasks() {
  const list = (state.tasks || [])
    .filter(function (t) { return t.enabled !== false; })
    .sort(function (a, b) { return a.day - b.day; });

  if (!list.length) {
    $('#task-list').innerHTML = '<li class="empty">' + emptyHTML('还没有固定日程。点右上角「＋ 新增」加一条。') + '</li>';
    return;
  }

  $('#task-list').innerHTML = list.map(function (t) {
    const st = taskStatus(t);
    let stateText, btn;

    if (st.kind === 'done') {
      stateText = '本月已完成';
      btn = '<button type="button" class="task-btn" data-act="undone" data-id="' + esc(t.id) + '">撤销</button>';
    } else if (st.kind === 'today') {
      stateText = '今天要办';
      btn = '<button type="button" class="task-btn primary-mini" data-act="done" data-id="' + esc(t.id) + '">完成</button>';
    } else if (st.kind === 'overdue') {
      stateText = '逾期 ' + st.diff + ' 天';
      btn = '<button type="button" class="task-btn primary-mini" data-act="done" data-id="' + esc(t.id) + '">完成</button>';
    } else {
      stateText = '还有 ' + st.diff + ' 天';
      btn = '<button type="button" class="task-btn" data-act="done" data-id="' + esc(t.id) + '">完成</button>';
    }

    return '<li class="task-item ' + st.kind + '">' +
        '<span class="task-when">每月 ' + t.day + ' 号</span>' +
        '<span class="task-main"><strong>' + esc(t.title) + '</strong>' +
          (t.note ? '<span class="task-note">' + esc(t.note) + '</span>' : '') +
        '</span>' +
        '<span class="task-state">' + stateText + '</span>' +
        btn +
        '<button type="button" class="task-del" data-act="del" data-id="' + esc(t.id) + '" title="删除">×</button>' +
      '</li>';
  }).join('');
  renderPlanReminder();
}

/* ---------- 渲染：今天 ---------- */
function renderToday() {
  $('#day-date').value = selectedDate;
  $('#day-label').textContent = prettyDate(selectedDate);

  const list = state.entries
    .filter(function (e) { return e.date === selectedDate; })
    .sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });

  const t = summarize(list);
  $('#day-chips').innerHTML = [
    chip('客户拜访', t.visit + ' 次', TYPES.visit.color),
    chip('阅读', t.read + ' 分钟', TYPES.read.color),
    chip('课程', t.course + ' 节', TYPES.course.color),
    chip('运动', t.sport + ' 分钟', TYPES.sport.color),
    chip('其他', t.other + ' 分钟', TYPES.other.color)
  ].join('');

  $('#entry-list').innerHTML = list.length
    ? list.map(entryHTML).join('')
    : '<li class="empty">' + emptyHTML('这一天还没有记录。从上面「记一条」开始。') + '</li>';

  const note = state.notes[selectedDate] || {};
  $('#day-summary').value = note.summary || '';
  renderMoods(note.mood || 0);
}

function chip(label, value, color) {
  return '<span class="chip"><i style="background:' + color + '"></i>' +
    esc(label) + ' ' + esc(value) + '</span>';
}

function entryHTML(e) {
  const t = typeMeta(e.type);
  const parts = [];
  if (e.minutes) parts.push(e.minutes + ' 分钟');
  if (e.type === 'visit') {
    if (e.method) parts.push(e.method);
    if (e.result) parts.push(e.result);
    if (e.next) parts.push('下次 ' + e.next);
  }
  const meta = parts.length ? '<div class="meta">' + esc(parts.join(' · ')) + '</div>' : '';
  const note = e.note ? '<div class="note">' + esc(e.note) + '</div>' : '';
  return '<li class="entry" style="--c:' + t.color + '">' +
      '<div class="entry-main">' +
        '<span class="tag">' + esc(t.label) + '</span>' +
        '<strong>' + esc(e.title) + '</strong>' +
        meta + note +
      '</div>' +
      '<div class="entry-act">' +
        '<button type="button" data-act="edit" data-id="' + esc(e.id) + '">编辑</button>' +
        '<button type="button" class="danger-ghost" data-act="del" data-id="' + esc(e.id) + '">删</button>' +
      '</div>' +
    '</li>';
}

function renderMoods(v) {
  $('#mood-btns').innerHTML = MOODS.map(function (m, i) {
    const n = i + 1;
    return '<button type="button" class="mood' + (v === n ? ' on' : '') +
      '" data-mood="' + n + '" title="' + n + ' 分">' + m + '</button>';
  }).join('');
}

function flashSaved() {
  const el = $('#save-hint');
  el.textContent = '已保存';
  clearTimeout(savedTimer);
  savedTimer = setTimeout(function () { el.textContent = ''; }, 1500);
}

/* ---------- 渲染：日历 ---------- */
function renderCalendar() {
  const y = calCursor.getFullYear();
  const m = calCursor.getMonth();
  $('#cal-title').textContent = y + ' 年 ' + (m + 1) + ' 月';

  const firstWeekday = new Date(y, m, 1).getDay();
  const totalDays = new Date(y, m + 1, 0).getDate();

  const byDate = {};
  state.entries.forEach(function (e) {
    if (!byDate[e.date]) byDate[e.date] = [];
    const t = typeMeta(e.type);
    if (byDate[e.date].indexOf(t.label) === -1) byDate[e.date].push(t.label);
  });

  let html = '';
  for (let i = 0; i < firstWeekday; i++) html += '<div class="cell blank"></div>';

  for (let d = 1; d <= totalDays; d++) {
    const ds = y + '-' + pad2(m + 1) + '-' + pad2(d);
    const labels = byDate[ds] || [];
    const dots = labels.map(function (lab) {
      let color = TYPES.other.color;
      Object.keys(TYPES).forEach(function (k) { if (TYPES[k].label === lab) color = TYPES[k].color; });
      return '<i style="background:' + color + '"></i>';
    }).join('');
    const cls = 'cell' + (ds === todayStr() ? ' today' : '') + (ds === selectedDate ? ' sel' : '');
    html += '<button type="button" class="' + cls + '" data-date="' + ds + '">' +
      '<span class="d">' + d + '</span><span class="dots">' + dots + '</span></button>';
  }

  $('#cal-cells').innerHTML = html;
  $('#cal-legend').innerHTML = Object.keys(TYPES).map(function (k) {
    return '<span><i style="background:' + TYPES[k].color + '"></i>' + TYPES[k].label + '</span>';
  }).join('');
}

/* ---------- 渲染：统计 ---------- */
function renderStats() {
  const monthPrefix = todayStr().slice(0, 7);
  const month = state.entries.filter(function (e) {
    return String(e.date).indexOf(monthPrefix) === 0;
  });
  const t = summarize(month);
  const activeDays = Object.keys(month.reduce(function (acc, e) {
    acc[e.date] = true;
    return acc;
  }, {})).length;

  const read = fmtMinutes(t.read);
  const sport = fmtMinutes(t.sport);

  const cards = [
    ['客户拜访', t.visit, '次'],
    ['阅读时长', read[0], read[1]],
    ['课程', t.course, '节'],
    ['运动时长', sport[0], sport[1]],
    ['记录天数', activeDays, '天'],
    ['连续记录', streak(), '天']
  ];
  $('#stat-cards').innerHTML = cards.map(function (c) {
    return '<div class="card"><div class="num">' + esc(c[1]) +
      '<span class="unit">' + esc(c[2]) + '</span></div>' +
      '<div class="lab">' + esc(c[0]) + '</div></div>';
  }).join('');

  /* 近 7 天柱状图 */
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const ds = todayStr(d);
    const mins = state.entries
      .filter(function (e) { return e.date === ds; })
      .reduce(function (s, e) { return s + (Number(e.minutes) || 0); }, 0);
    days.push({ ds: ds, label: (d.getMonth() + 1) + '/' + d.getDate(), mins: mins });
  }
  const max = Math.max.apply(null, days.map(function (d) { return d.mins; }).concat([1]));
  $('#bars').innerHTML = days.map(function (d) {
    const h = Math.round((d.mins / max) * 100);
    return '<div class="bar-col" title="' + d.ds + '：' + d.mins + ' 分钟">' +
        '<div class="bar-wrap"><div class="bar" style="height:' + h + '%"></div></div>' +
        '<div class="bar-val">' + (d.mins || '') + '</div>' +
        '<div class="bar-lab">' + d.label + '</div>' +
      '</div>';
  }).join('');

  /* 本月构成 */
  const counts = {};
  month.forEach(function (e) {
    const k = (e.type in TYPES) ? e.type : 'other';
    counts[k] = (counts[k] || 0) + 1;
  });
  const total = month.length || 1;
  const rows = Object.keys(TYPES).map(function (k) {
    const n = counts[k] || 0;
    const pct = Math.round((n / total) * 100);
    return '<div class="bd-row">' +
        '<span><i style="display:inline-block;width:7px;height:7px;border-radius:50%;' +
          'background:' + TYPES[k].color + ';margin-right:6px"></i>' + TYPES[k].label + '</span>' +
        '<span class="bd-track"><span class="bd-fill" style="width:' + pct + '%;background:' +
          TYPES[k].color + '"></span></span>' +
        '<span class="bd-num">' + n + '</span>' +
      '</div>';
  });
  $('#breakdown').innerHTML = month.length
    ? rows.join('')
    : '<p class="empty">' + emptyHTML('这个月还没有记录。') + '</p>';
}

function renderAll() {
  renderToday();
  renderPlans();
  renderTasks();
  renderCalendar();
  renderStats();
}

/* ---------- 视图切换 ---------- */
function switchTab(name) {
  $$('#tabs button').forEach(function (b) {
    b.classList.toggle('active', b.dataset.view === name);
  });
  $$('.view').forEach(function (v) {
    v.hidden = v.id !== 'view-' + name;
  });
  if (name === 'calendar') renderCalendar();
  if (name === 'stats') renderStats();
}

function setDate(ds) {
  if (!ds || ds === selectedDate) return;
  clearTimeout(summaryTimer);
  const cur = state.notes[selectedDate] || (state.notes[selectedDate] = {});
  cur.summary = $('#day-summary').value;
  selectedDate = ds;
  save();
  renderToday();
}

/* ---------- 表单 ---------- */
function syncTypeFields() {
  const type = $('#f-type').value;
  const t = typeMeta(type);
  $('#f-title-label').textContent = t.titleLabel;
  $('#f-title').placeholder = t.titlePh;
  /* 有些类型给「项目」配了建议列表（如课程、运动），没配的就清掉 */
  if (t.list) $('#f-title').setAttribute('list', t.list);
  else $('#f-title').removeAttribute('list');
  const isVisit = type === 'visit';
  $$('.visit-only').forEach(function (el) { el.hidden = !isVisit; });
}

function resetForm() {
  editingId = null;
  $('#f-title').value = '';
  $('#f-minutes').value = '';
  $('#f-note').value = '';
  $('#f-next').value = '';
  $('#btn-save').textContent = '保存';
  $('#btn-cancel-edit').hidden = true;
  $('#form-hint').textContent = '换类型会自动切换填写项';
}

function startEdit(id) {
  const e = state.entries.filter(function (x) { return x.id === id; })[0];
  if (!e) return;
  editingId = id;
  $('#f-type').value = e.type || 'other';
  $('#f-title').value = e.title || '';
  $('#f-minutes').value = e.minutes || '';
  $('#f-note').value = e.note || '';
  $('#f-method').value = e.method || '电话';
  $('#f-result').value = e.result || '待跟进';
  $('#f-next').value = e.next || '';
  syncTypeFields();
  $('#btn-save').textContent = '更新';
  $('#btn-cancel-edit').hidden = false;
  $('#form-hint').textContent = '正在编辑已有记录';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ---------- 事件绑定 ---------- */
function bindEvents() {
  /* 标签页 */
  $$('#tabs button').forEach(function (btn) {
    btn.addEventListener('click', function () { switchTab(btn.dataset.view); });
  });

  /* 表单类型切换 */
  $('#f-type').addEventListener('change', syncTypeFields);

  /* 保存 / 更新 */
  $('#entry-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    const type = $('#f-type').value;
    const title = $('#f-title').value.trim();
    if (!title) {
      $('#form-hint').textContent = '先写一句「做了什么」';
      $('#f-title').focus();
      return;
    }

    const data = {
      type: type,
      title: title,
      minutes: Math.max(0, Number($('#f-minutes').value) || 0),
      note: $('#f-note').value.trim()
    };
    if (type === 'visit') {
      data.method = $('#f-method').value;
      data.result = $('#f-result').value;
      data.next = $('#f-next').value || '';
    }

    if (editingId) {
      state.entries = state.entries.map(function (e) {
        return e.id === editingId ? Object.assign({}, e, data) : e;
      });
    } else {
      data.id = uid();
      data.date = selectedDate;
      data.createdAt = Date.now();
      state.entries.push(data);
    }

    save();
    resetForm();
    renderAll();
    flashSaved();
  });

  $('#btn-cancel-edit').addEventListener('click', resetForm);

  /* 记录列表：编辑 / 删除 */
  $('#entry-list').addEventListener('click', function (ev) {
    const btn = ev.target.closest('button[data-act]');
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.dataset.act === 'del') {
      if (!confirm('删除这条记录？')) return;
      state.entries = state.entries.filter(function (e) { return e.id !== id; });
      save();
      renderAll();
    } else {
      startEdit(id);
    }
  });

  /* 日期切换 */
  $('#day-date').addEventListener('change', function (ev) {
    setDate(ev.target.value);
  });

  /* 当日小结 */
  $('#day-summary').addEventListener('input', function () {
    clearTimeout(summaryTimer);
    summaryTimer = setTimeout(function () {
      const note = state.notes[selectedDate] || (state.notes[selectedDate] = {});
      note.summary = $('#day-summary').value;
      save();
      flashSaved();
    }, 300);
  });

  /* 心情 */
  $('#mood-btns').addEventListener('click', function (ev) {
    const btn = ev.target.closest('[data-mood]');
    if (!btn) return;
    const v = Number(btn.dataset.mood);
    const note = state.notes[selectedDate] || (state.notes[selectedDate] = {});
    note.mood = note.mood === v ? 0 : v;
    save();
    renderMoods(note.mood);
    flashSaved();
  });

  /* 待办事项：完成 / 撤销 / 删除 / 展开已完成 */
  $('#plan-list').addEventListener('click', function (ev) {
    const el = ev.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    const id = el.dataset.id;

    if (act === 'toggle-done') {
      showDonePlans = !showDonePlans;
      renderPlans();
      return;
    }
    if (act === 'delp') {
      if (!confirm('删除这条待办？')) return;
      state.plans = state.plans.filter(function (p) { return p.id !== id; });
      save();
      renderPlans();
      return;
    }

    const p = state.plans.filter(function (x) { return x.id === id; })[0];
    if (!p) return;
    if (act === 'donep') {
      p.done = true;
      p.doneAt = todayStr();
    } else if (act === 'undonep') {
      p.done = false;
      delete p.doneAt;
    }
    save();
    renderPlans();
  });

  /* 待办事项：新增 */
  $('#btn-add-plan').addEventListener('click', function () {
    const form = $('#plan-form');
    form.hidden = !form.hidden;
    if (!form.hidden) {
      if (!$('#p-date').value) {
        const t = new Date();
        t.setDate(t.getDate() + 1);          /* 默认明天 */
        $('#p-date').value = todayStr(t);
      }
      $('#p-title').focus();
    }
  });
  $('#btn-cancel-plan').addEventListener('click', function () {
    $('#plan-form').hidden = true;
  });
  $('#plan-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    const title = $('#p-title').value.trim();
    const date = $('#p-date').value;
    if (!title) { $('#p-title').focus(); return; }
    if (!date) { $('#p-date').focus(); return; }

    state.plans.push({
      id: uid(), date: date, title: title, note: '', done: false, createdAt: Date.now()
    });
    save();
    renderPlans();
    $('#p-title').value = '';
    $('#p-date').value = '';
    $('#plan-form').hidden = true;
  });

  /* 固定日程：完成 / 撤销 / 删除 */
  $('#task-list').addEventListener('click', function (ev) {
    const btn = ev.target.closest('button[data-act]');
    if (!btn) return;
    const id = btn.dataset.id;
    const act = btn.dataset.act;

    if (act === 'del') {
      if (!confirm('删除这条固定日程？之后不再提醒。')) return;
      state.tasks = state.tasks.filter(function (t) { return t.id !== id; });
      save();
      renderTasks();
      return;
    }
    if (act === 'done') {
      state.taskDone[doneKey(id)] = todayStr();
    } else if (act === 'undone') {
      delete state.taskDone[doneKey(id)];
    }
    save();
    renderTasks();
  });

  /* 固定日程：新增 */
  $('#btn-add-task').addEventListener('click', function () {
    const form = $('#task-form');
    form.hidden = !form.hidden;
    if (!form.hidden) $('#t-title').focus();
  });
  $('#btn-cancel-task').addEventListener('click', function () {
    $('#task-form').hidden = true;
  });
  $('#task-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    const title = $('#t-title').value.trim();
    const day = Math.round(Number($('#t-day').value));
    if (!title) { $('#t-title').focus(); return; }
    if (!(day >= 1 && day <= 31)) { $('#t-day').focus(); return; }

    state.tasks.push({
      id: uid(), title: title, day: day, note: '', enabled: true, createdAt: Date.now()
    });
    save();
    renderTasks();
    $('#t-title').value = '';
    $('#t-day').value = '';
    $('#task-form').hidden = true;
  });

  /* 日历翻月与选日 */
  $('#cal-prev').addEventListener('click', function () {
    calCursor = new Date(calCursor.getFullYear(), calCursor.getMonth() - 1, 1);
    renderCalendar();
  });
  $('#cal-next').addEventListener('click', function () {
    calCursor = new Date(calCursor.getFullYear(), calCursor.getMonth() + 1, 1);
    renderCalendar();
  });
  $('#cal-cells').addEventListener('click', function (ev) {
    const cell = ev.target.closest('[data-date]');
    if (!cell) return;
    setDate(cell.dataset.date);
    switchTab('today');
  });

  /* 导出 / 导入 / 清空 */
  $('#btn-export').addEventListener('click', function () {
    const payload = {
      app: 'a day',
      version: 1,
      exportedAt: new Date().toISOString(),
      entries: state.entries,
      notes: state.notes,
      tasks: state.tasks,
      taskDone: state.taskDone,
      plans: state.plans
    };
    const json = JSON.stringify(payload, null, 2);
    const filename = 'a-day-' + todayStr() + '.json';

    /* 装成 App（Android WebView）时，交给原生保存到系统「下载」目录；
       浏览器里仍然走浏览器自己的下载 */
    if (typeof window !== 'undefined' && window.AndroidBridge &&
        typeof window.AndroidBridge.exportJson === 'function') {
      window.AndroidBridge.exportJson(filename, json);
      return;
    }

    const blob = new Blob([json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });

  $('#file-import').addEventListener('change', function (ev) {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const obj = JSON.parse(String(reader.result));
        if (!obj || !Array.isArray(obj.entries)) throw new Error('文件里没有 entries 数组');
        if (!confirm('导入会覆盖当前的 ' + state.entries.length + ' 条记录，确定继续？')) return;
        state.entries = obj.entries;
        state.notes = (obj.notes && typeof obj.notes === 'object') ? obj.notes : {};
        if (Array.isArray(obj.tasks)) state.tasks = obj.tasks;
        if (obj.taskDone && typeof obj.taskDone === 'object') state.taskDone = obj.taskDone;
        if (Array.isArray(obj.plans)) state.plans = obj.plans;
        save();
        renderAll();
        alert('导入成功，共 ' + state.entries.length + ' 条记录。');
      } catch (err) {
        alert('导入失败：' + err.message);
      }
    };
    reader.readAsText(file);
    ev.target.value = '';
  });

  $('#btn-clear').addEventListener('click', function () {
    if (!confirm('将删除全部记录、小结与待办（固定日程保留），无法恢复。建议先导出备份，确定继续？')) return;
    state.entries = [];
    state.notes = {};
    state.taskDone = {};
    state.plans = [];
    save();
    renderAll();
  });
}

/* ---------- 启动 ---------- */
function init() {
  storageOK = testStorage();
  if (!storageOK) $('#storage-warn').hidden = false;
  load();
  /* 老数据里没有 tasks 字段，补上默认的两条固定日程 */
  if (!Array.isArray(state.tasks)) state.tasks = DEFAULT_TASKS.slice();
  if (!state.taskDone) state.taskDone = {};
  selectedDate = todayStr();
  syncTypeFields();
  bindEvents();
  renderAll();
}

init();

/* PWA：在 http(s) 下注册 Service Worker，装到主屏后可以离线打开。
   file:// 打开时浏览器不允许注册，直接跳过，不影响使用。 */
if (typeof navigator !== 'undefined' && typeof location !== 'undefined' &&
    'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  });
}
