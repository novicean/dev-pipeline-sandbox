'use strict';

(() => {
  const STORAGE_KEY = 'subscriptions.v1';
  const CYCLES = { monthly: '매월', yearly: '매년', weekly: '매주' };
  const DAY_MS = 86400000;
  const MAX_IMPORT_BYTES = 1024 * 1024;

  const $ = (sel) => document.querySelector(sel);
  const form = $('#sub-form');
  const message = $('#message');

  // ---------- 날짜 유틸 (모두 UTC 자정 기준 Date 로 다룸) ----------
  function parseYMD(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof s === 'string' ? s : '');
    if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3];
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return dt;
  }
  const fmtYMD = (dt) => dt.toISOString().slice(0, 10);
  const fmtCompact = (dt) => fmtYMD(dt).replace(/-/g, '');
  function today() {
    const n = new Date();
    return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()));
  }
  function addMonthsClamped(dt, months) {
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + months;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(dt.getUTCDate(), last)));
  }
  function occurrence(start, cycle, k) {
    if (cycle === 'weekly') return new Date(start.getTime() + k * 7 * DAY_MS);
    return addMonthsClamped(start, cycle === 'yearly' ? 12 * k : k);
  }
  // 등록된 결제일이 지났으면 주기에 맞춰 오늘 이후 첫 결제일로 이동 (체험은 이동하지 않음)
  function nextDue(sub, now) {
    const start = parseYMD(sub.nextDate);
    if (!start || sub.trial) return start;
    let d = start;
    for (let k = 1; d < now && k < 100000; k++) d = occurrence(start, sub.cycle, k);
    return d;
  }
  const daysBetween = (a, b) => Math.round((b - a) / DAY_MS);

  // ---------- 금액 ----------
  function monthlyCost(sub) {
    if (sub.cycle === 'yearly') return sub.amount / 12;
    if (sub.cycle === 'weekly') return (sub.amount * 52) / 12;
    return sub.amount;
  }
  const won = (n) => Math.round(n).toLocaleString('ko-KR') + '원';

  // ---------- 저장소 ----------
  function newId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function sanitize(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 100) : '';
    const amount = Number(raw.amount);
    const cycle = Object.prototype.hasOwnProperty.call(CYCLES, raw.cycle) ? raw.cycle : null;
    const nextDate = parseYMD(raw.nextDate) ? raw.nextDate : null;
    let remindDays = raw.remindDays === undefined || raw.remindDays === '' ? 3 : Number(raw.remindDays);
    if (!name || !Number.isFinite(amount) || amount < 0 || amount > 1e10 || !cycle || !nextDate) return null;
    if (!Number.isInteger(remindDays) || remindDays < 0 || remindDays > 60) remindDays = 3;
    const id = typeof raw.id === 'string' && /^[A-Za-z0-9-]{1,64}$/.test(raw.id) ? raw.id : newId();
    return {
      id,
      name,
      amount,
      cycle,
      nextDate,
      remindDays,
      trial: raw.trial === true,
      memo: typeof raw.memo === 'string' ? raw.memo.slice(0, 500) : '',
    };
  }
  function load() {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(data) ? data.map(sanitize).filter(Boolean) : [];
    } catch {
      return [];
    }
  }
  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(subs));
    } catch {
      notify('브라우저 저장에 실패했습니다. JSON 백업을 받아 두세요.');
    }
  }

  let subs = load();

  function notify(text) {
    message.textContent = text;
  }

  // ---------- 렌더링 ----------
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function render() {
    const now = today();
    const rows = subs
      .map((s) => ({ s, due: nextDue(s, now) }))
      .sort((a, b) => a.due - b.due || a.s.name.localeCompare(b.s.name, 'ko'));

    const monthly = subs.reduce((sum, s) => sum + monthlyCost(s), 0);
    $('#stat-monthly').textContent = won(monthly);
    $('#stat-yearly').textContent = won(monthly * 12);
    $('#stat-count').textContent = subs.length + '개';
    $('#stat-soon').textContent =
      rows.filter(({ due }) => { const d = daysBetween(now, due); return d >= 0 && d <= 7; }).length + '건';

    const box = $('#cards');
    box.replaceChildren();
    $('#empty').classList.toggle('hidden', rows.length > 0);

    for (const { s, due } of rows) {
      const diff = daysBetween(now, due);
      const card = el('div', 'card');
      if (diff >= 0 && diff <= 7) card.classList.add('soon');
      if (diff < 0) card.classList.add('past');

      card.append(el('div', 'dday', diff === 0 ? 'D-Day' : diff > 0 ? 'D-' + diff : 'D+' + -diff));

      const info = el('div');
      const title = el('div', 'name', s.name);
      if (s.trial) title.append(el('span', 'badge', diff < 0 ? '체험 종료됨' : '무료 체험'));
      info.append(title);
      info.append(el('div', 'meta',
        `${CYCLES[s.cycle]} ${won(s.amount)} · ${s.trial ? '체험 종료' : '다음 결제'} ${fmtYMD(due)} · 월 환산 ${won(monthlyCost(s))}`));
      if (s.memo) info.append(el('div', 'memo', s.memo));
      card.append(info);

      const btns = el('div', 'btns');
      const edit = el('button', '', '수정');
      edit.type = 'button';
      edit.addEventListener('click', () => startEdit(s.id));
      const del = el('button', 'danger', '삭제');
      del.type = 'button';
      del.addEventListener('click', () => remove(s.id));
      btns.append(edit, del);
      card.append(btns);

      box.append(card);
    }
  }

  // ---------- 폼 ----------
  function resetForm() {
    form.reset();
    form.elements.id.value = '';
    $('#submit-btn').textContent = '등록';
    $('#form-title').textContent = '구독 등록';
    $('#cancel-edit').classList.add('hidden');
  }

  function startEdit(id) {
    const s = subs.find((x) => x.id === id);
    if (!s) return;
    const f = form.elements;
    f.id.value = s.id;
    f.name.value = s.name;
    f.amount.value = s.amount;
    f.cycle.value = s.cycle;
    f.nextDate.value = s.nextDate;
    f.remindDays.value = s.remindDays;
    f.memo.value = s.memo;
    f.trial.checked = s.trial;
    $('#submit-btn').textContent = '수정 저장';
    $('#form-title').textContent = '구독 수정';
    $('#cancel-edit').classList.remove('hidden');
    form.scrollIntoView({ behavior: 'smooth' });
    f.name.focus();
  }

  function remove(id) {
    const s = subs.find((x) => x.id === id);
    if (!s || !confirm(`'${s.name}' 구독을 삭제할까요?`)) return;
    subs = subs.filter((x) => x.id !== id);
    if (form.elements.id.value === id) resetForm();
    save();
    render();
    notify('삭제했습니다.');
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = form.elements;
    const editingId = f.id.value;
    const sub = sanitize({
      id: editingId || undefined,
      name: f.name.value,
      amount: f.amount.value === '' ? NaN : f.amount.value,
      cycle: f.cycle.value,
      nextDate: f.nextDate.value,
      remindDays: f.remindDays.value === '' ? undefined : Number(f.remindDays.value),
      memo: f.memo.value,
      trial: f.trial.checked,
    });
    if (!sub) {
      notify('입력값을 확인하세요. (서비스명, 0 이상 금액, 결제 주기, 올바른 날짜 필요)');
      return;
    }
    const idx = editingId ? subs.findIndex((x) => x.id === editingId) : -1;
    if (idx >= 0) subs[idx] = sub;
    else subs.push(sub);
    save();
    resetForm();
    render();
    notify(idx >= 0 ? '수정했습니다.' : '등록했습니다.');
  });

  $('#cancel-edit').addEventListener('click', resetForm);

  // ---------- 다운로드 ----------
  function download(filename, content, type) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------- ICS 내보내기 ----------
  const icsEscape = (s) =>
    String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

  function foldLine(line) {
    // RFC 5545: 75 옥텟 초과 시 CRLF + 공백으로 접기 (UTF-8 기준)
    const enc = new TextEncoder();
    const out = [];
    let cur = '';
    let bytes = 0;
    for (const ch of line) {
      const b = enc.encode(ch).length;
      if (bytes + b > 75) {
        out.push(cur);
        cur = ' ' + ch;
        bytes = 1 + b;
      } else {
        cur += ch;
        bytes += b;
      }
    }
    out.push(cur);
    return out.join('\r\n');
  }

  function rrule(sub) {
    const anchor = parseYMD(sub.nextDate);
    const day = anchor.getUTCDate();
    if (sub.cycle === 'weekly') return 'RRULE:FREQ=WEEKLY';
    if (sub.cycle === 'monthly') {
      if (day <= 28) return 'RRULE:FREQ=MONTHLY';
      // 29~31일: 해당 일이 없는 달은 말일로 (예: 31일 → 2월 28/29일)
      const days = [];
      for (let d = 28; d <= day; d++) days.push(d);
      return `RRULE:FREQ=MONTHLY;BYMONTHDAY=${days.join(',')};BYSETPOS=-1`;
    }
    if (anchor.getUTCMonth() === 1 && day === 29) return 'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1';
    return 'RRULE:FREQ=YEARLY';
  }

  function buildIcs() {
    const now = today();
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//subscription-reminder//MVP//KO',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
    ];
    for (const s of subs) {
      const due = nextDue(s, now);
      if (!due) continue;
      const summary = s.trial
        ? `[체험 종료] ${s.name} - 해지하지 않으면 ${won(s.amount)} 결제`
        : `[결제] ${s.name} ${won(s.amount)}`;
      const desc = [
        `${CYCLES[s.cycle]} ${won(s.amount)} (월 환산 ${won(monthlyCost(s))})`,
        '필요 없다면 결제일 전에 해지하세요.',
        s.memo ? '메모: ' + s.memo : '',
      ].filter(Boolean).join('\n');
      const trigger = s.remindDays > 0 ? `-P${s.remindDays - 1}DT15H` : 'PT9H'; // N일 전 오전 9시
      lines.push(
        'BEGIN:VEVENT',
        `UID:${s.id}@subscription-reminder`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${fmtCompact(due)}`,
        `DTEND;VALUE=DATE:${fmtCompact(new Date(due.getTime() + DAY_MS))}`,
        `SUMMARY:${icsEscape(summary)}`,
        `DESCRIPTION:${icsEscape(desc)}`,
        'TRANSP:TRANSPARENT',
      );
      if (!s.trial) lines.push(rrule(s));
      lines.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${icsEscape(`${s.name} ${s.trial ? '체험 종료' : '결제'} ${s.remindDays}일 전 - 해지 여부를 확인하세요`)}`,
        `TRIGGER:${trigger}`,
        'END:VALARM',
        'END:VEVENT',
      );
    }
    lines.push('END:VCALENDAR');
    return lines.map(foldLine).join('\r\n') + '\r\n';
  }

  $('#export-ics').addEventListener('click', () => {
    if (!subs.length) return notify('내보낼 구독이 없습니다.');
    download(`subscription-reminders-${fmtYMD(today())}.ics`, buildIcs(), 'text/calendar;charset=utf-8');
    notify('.ics 파일을 내보냈습니다. 캘린더 앱에서 가져오기 하세요.');
  });

  // ---------- JSON 백업 / 복원 ----------
  $('#export-json').addEventListener('click', () => {
    const data = { app: 'subscription-reminder', version: 1, exportedAt: new Date().toISOString(), subscriptions: subs };
    download(`subscriptions-backup-${fmtYMD(today())}.json`, JSON.stringify(data, null, 2), 'application/json');
    notify('JSON 백업 파일을 내려받았습니다.');
  });

  const fileInput = $('#import-file');
  $('#import-json').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) return notify('파일이 너무 큽니다. (최대 1MB)');
    const reader = new FileReader();
    reader.onload = () => {
      let parsed;
      try {
        parsed = JSON.parse(String(reader.result));
      } catch {
        return notify('JSON 형식이 올바르지 않습니다.');
      }
      const list = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.subscriptions) ? parsed.subscriptions : null;
      if (!list) return notify('구독 목록을 찾을 수 없습니다.');
      const seen = new Set();
      const restored = [];
      for (const item of list.slice(0, 1000)) {
        const s = sanitize(item);
        if (!s) continue;
        if (seen.has(s.id)) s.id = newId();
        seen.add(s.id);
        restored.push(s);
      }
      const skipped = list.length - restored.length;
      if (!confirm(`${restored.length}개 구독으로 현재 목록(${subs.length}개)을 교체할까요?`)) return;
      subs = restored;
      save();
      resetForm();
      render();
      notify(`복원 완료: ${restored.length}개${skipped > 0 ? `, 건너뜀 ${skipped}개` : ''}`);
    };
    reader.onerror = () => notify('파일을 읽지 못했습니다.');
    reader.readAsText(file);
  });

  render();
})();
