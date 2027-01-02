const API_BASE = window.location.origin || '';

// --- Тема ---
const themeToggle = document.getElementById('themeToggle');
const htmlEl = document.documentElement;

function applyTheme(theme) {
    if (theme === 'light') {
        htmlEl.setAttribute('data-theme', 'light');
        themeToggle.textContent = '☀️ Тема';
    } else {
        htmlEl.removeAttribute('data-theme');
        themeToggle.textContent = '🌙 Тема';
    }
}

const savedTheme = localStorage.getItem('voicelife-theme') || 'dark';
applyTheme(savedTheme);

themeToggle.addEventListener('click', () => {
    const isLight = htmlEl.hasAttribute('data-theme');
    const next = isLight ? 'dark' : 'light';
    localStorage.setItem('voicelife-theme', next);
    applyTheme(next);
});

// --- Тосты ---
const toastContainer = document.createElement('div');
toastContainer.style.position = 'fixed';
toastContainer.style.bottom = '24px';
toastContainer.style.right = '24px';
toastContainer.style.zIndex = '1000';
toastContainer.style.display = 'flex';
toastContainer.style.flexDirection = 'column';
toastContainer.style.gap = '8px';
document.body.appendChild(toastContainer);

function showToast(text, type = 'info') {
    const toast = document.createElement('div');
    toast.textContent = text;
    toast.style.padding = '12px 16px';
    toast.style.borderRadius = '8px';
    toast.style.color = '#fff';
    toast.style.fontSize = '14px';
    toast.style.fontWeight = '600';
    toast.style.boxShadow = '0 4px 12px rgba(0,0,0,0.3)';
    toast.style.minWidth = '260px';
    toast.style.transform = 'translateY(20px)';
    toast.style.opacity = '0';
    toast.style.transition = 'all 0.3s ease';

    if (type === 'success') toast.style.background = 'var(--success, #22c55e)';
    else if (type === 'error') toast.style.background = 'var(--danger, #ef4444)';
    else toast.style.background = 'var(--accent, #38bdf8)';

    toastContainer.appendChild(toast);

    requestAnimationFrame(() => {
        toast.style.transform = 'translateY(0)';
        toast.style.opacity = '1';
    });

    setTimeout(() => {
        toast.style.transform = 'translateY(20px)';
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}
let daysList = [];
let currentDay = null;
let filteredDays = [];
const statusDot = document.getElementById('statusDot') || document.querySelector('.status-dot');
const statusText = document.getElementById('statusText');

// --- Календарь ---
const WEEKDAYS_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
let currentView = 'list';
let calYear = new Date().getFullYear();
let calMonth = new Date().getMonth();

function daysInMonth(year, month) {
    return new Date(year, month + 1, 0).getDate();
}

function firstDayOfMonth(year, month) {
    const d = new Date(year, month, 1);
    return (d.getDay() + 6) % 7;
}

function formatDateISO(y, m, d) {
    const mm = String(m + 1).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    return `${y}-${mm}-${dd}`;
}
const daysGrid = document.getElementById('daysGrid');
const daysCount = document.getElementById('daysCount');
const emptyState = document.getElementById('emptyState');
const daysListSection = document.getElementById('daysListSection');
const dayEditorSection = document.getElementById('dayEditorSection');
const dayForm = document.getElementById('dayForm');
const saveMessage = document.getElementById('saveMessage');
const searchInput = document.getElementById('searchInput');

async function checkServer() {
    try {
        const res = await fetch(API_BASE + '/health');
        if (res.ok) {
            statusDot.className = 'status-dot online';
            statusText.textContent = 'Сервер подключён';
            loadDays();
        } else { throw new Error('Server error'); }
    } catch (e) {
        statusDot.className = 'status-dot';
        statusText.textContent = 'Сервер недоступен. Запустите uvicorn.';
    }
}

async function loadDays() {
    try {
        const res = await fetch(API_BASE + '/days');
        if (!res.ok) throw new Error('Failed to load days');
        daysList = await res.json();
        daysList = daysList.days || daysList;
        filteredDays = [...daysList];
        renderDays(filteredDays);
        loadProcessLog();
    } catch (e) { daysGrid.innerHTML = '<div class="empty-state"><p>Ошибка загрузки дней.</p></div>'; }
}

function renderDaysList(days) {
    daysGrid.innerHTML = '';
    if (days.length === 0) { emptyState.style.display = 'block'; return; }
    emptyState.style.display = 'none';
    days.forEach(day => {
        const card = document.createElement('div');
        card.className = 'day-card';
        const lowConf = day.low_confidence ? '⚠ Низкая уверенность' : '';
        card.innerHTML = `<div class="day-date">${day.date}</div><span class="day-color-badge" style="background:${getDayColor(day.day_color)}"></span>${day.day_color}<div class="day-summary">${day.micro_summary || '—'}</div>${day.needs_review ? '<div class="day-needs-review">⚠ Требует проверки</div>' : ''}${lowConf ? `<div style="color:var(--warning);font-size:12px;margin-top:4px;">${lowConf}</div>` : ''}`;
        card.onclick = () => openDayEditor(day);
        daysGrid.appendChild(card);
    });
}

function getDaysForMonth(days, year, month) {
    const start = formatDateISO(year, month, 1);
    const end = formatDateISO(year, month, daysInMonth(year, month));
    return days.filter(d => d.date >= start && d.date <= end);
}

function renderCalendar(days) {
    const grid = document.getElementById('calGrid');
    const monthYear = document.getElementById('calMonthYear');
    const weekdaysEl = document.getElementById('calWeekdays');
    const emptyState = document.getElementById('calEmptyState');

    const monthNames = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
        'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
    monthYear.textContent = `${monthNames[calMonth]} ${calYear}`;

    weekdaysEl.innerHTML = WEEKDAYS_RU.map(w => `<div>${w}</div>`).join('');

    const daysInMo = daysInMonth(calYear, calMonth);
    const startOffset = firstDayOfMonth(calYear, calMonth);
    const today = new Date();
    const isToday = (y, m, d) => y === today.getFullYear() && m === today.getMonth() && d === today.getDate();

    const monthDays = getDaysForMonth(days, calYear, calMonth);
    const dayMap = {};
    monthDays.forEach(d => { dayMap[d.date] = d; });

    grid.innerHTML = '';

    for (let i = 0; i < startOffset; i++) {
        const cell = document.createElement('div');
        cell.className = 'cal-day empty';
        grid.appendChild(cell);
    }

    for (let d = 1; d <= daysInMo; d++) {
        const cell = document.createElement('div');
        cell.className = 'cal-day';
        if (isToday(calYear, calMonth, d)) cell.classList.add('today');

        const dateStr = formatDateISO(calYear, calMonth, d);
        const day = dayMap[dateStr];

        cell.innerHTML = `<div class="cal-day-num">${d}</div>`;

        if (day) {
            cell.classList.add('has-day');
            if (day.needs_review) cell.classList.add('needs-review');
            const color = getDayColor(day.day_color);
            // цветная рамка/фон по цвету дня
            cell.style.borderColor = color;
            cell.style.boxShadow = `inset 0 0 0 1px ${color}55`;
            const dot = document.createElement('div');
            dot.className = 'cal-day-dot' + (day.needs_review ? ' needs-review' : '');
            dot.style.background = color;
            cell.appendChild(dot);
            const summary = document.createElement('div');
            summary.className = 'cal-day-summary';
            summary.textContent = day.micro_summary || '';
            cell.appendChild(summary);
            if (day.mood != null || day.energy != null) {
                const meta = document.createElement('div');
                meta.className = 'cal-day-meta';
                meta.style.cssText = 'font-size:10px;color:var(--text-muted,#94a3b8);margin-top:2px;';
                meta.textContent = [
                    day.mood != null ? `★${day.mood}` : null,
                    day.energy != null ? `⚡${day.energy}` : null,
                ].filter(Boolean).join(' ');
                cell.appendChild(meta);
            }
            cell.onclick = () => openDayEditor(day);
        } else {
            cell.onclick = null;
        }

        grid.appendChild(cell);
    }

    const totalCells = startOffset + daysInMo;
    const trailing = (7 - (totalCells % 7)) % 7;
    for (let i = 0; i < trailing; i++) {
        const cell = document.createElement('div');
        cell.className = 'cal-day empty';
        grid.appendChild(cell);
    }

    emptyState.style.display = monthDays.length === 0 ? 'block' : 'none';
}

function renderDays(days) {
    if (currentView === 'calendar') {
        renderCalendar(days);
    } else {
        renderDaysList(days);
    }
    daysCount.textContent = days.length + ' дней';
}

function getDayColor(color) { return { green:'#22c55e',blue:'#38bdf8',yellow:'#fde047',red:'#f87171' }[color] || '#38bdf8'; }

function filterDays() {
    const q = searchInput.value.toLowerCase();
    filteredDays = daysList.filter(d => (d.micro_summary || '').toLowerCase().includes(q) || d.date.toLowerCase().includes(q));
    renderDays(filteredDays);
}

searchInput.addEventListener('input', filterDays);

async function openDayEditor(day) {
    try {
        const res = await fetch(API_BASE + '/days/' + day.date);
        if (!res.ok) throw new Error('Failed');
        currentDay = await res.json();
        populateForm(currentDay);
        await loadDayAudio(day.date);
        await loadDayNotes(day.date);
        await loadDayHistory(day.date);
        daysListSection.style.display = 'none';
        document.getElementById('calendarSection').style.display = 'none';
        const logSection = document.getElementById('processLogSection');
        if (logSection) logSection.style.display = 'none';
        dayEditorSection.style.display = 'block';
        document.getElementById('editorTitle').textContent = 'Редактирование: ' + currentDay.date;
        saveMessage.style.display = 'none';
        showTab('main');
    } catch (e) { showToast('Не удалось загрузить день', 'error'); }
}

async function loadDayNotes(date) {
    const container = document.getElementById('dayNotesContainer');
    if (!container) return;
    container.innerHTML = '<p class="hint">Загрузка заметок...</p>';
    try {
        const res = await fetch(API_BASE + '/notes/' + date);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        const notes = data.notes || [];
        if (notes.length === 0) {
            container.innerHTML = '<p class="hint">Заметок пока нет.</p>';
            return;
        }
        container.innerHTML = '';
        notes.forEach((n) => {
            const box = document.createElement('div');
            box.style.cssText = 'border:1px solid var(--border,#334155);border-radius:8px;padding:10px;margin-bottom:10px;';
            const isText = n.source === 'text';
            const head = document.createElement('div');
            head.style.cssText = 'font-size:12px;color:var(--text-muted,#94a3b8);margin-bottom:6px;display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;';
            head.textContent = `${isText ? '⌨️ текст' : '🎤 аудио'} · ${n.recorded_at || ''}` +
                (n.low_confidence ? ' · ⚠ низкая уверенность' : '') +
                (n.user_corrected ? ' · исправлено' : '');
            box.appendChild(head);

            const ta = document.createElement('textarea');
            ta.rows = 4;
            ta.style.width = '100%';
            ta.value = n.transcript || '';
            box.appendChild(ta);

            const saveBtn = document.createElement('button');
            saveBtn.type = 'button';
            saveBtn.className = 'btn btn-secondary';
            saveBtn.style.marginTop = '6px';
            saveBtn.textContent = '💾 Сохранить заметку';
            saveBtn.onclick = async () => {
                saveBtn.disabled = true;
                try {
                    const r = await fetch(API_BASE + '/note/' + n.id, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ transcript: ta.value, user_corrected: true }),
                    });
                    if (!r.ok) throw new Error('HTTP ' + r.status);
                    showToast('Заметка сохранена', 'success');
                } catch (e) {
                    showToast('Ошибка: ' + e.message, 'error');
                } finally {
                    saveBtn.disabled = false;
                }
            };
            box.appendChild(saveBtn);
            container.appendChild(box);
        });
    } catch (e) {
        container.innerHTML = '<p class="hint">Не удалось загрузить заметки: ' + e.message + '</p>';
    }
}

async function loadDayHistory(date) {
    const container = document.getElementById('dayHistoryContainer');
    if (!container) return;
    container.innerHTML = '<p class="hint">Загрузка истории...</p>';
    try {
        const res = await fetch(API_BASE + '/days/' + date + '/history');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        const revs = data.revisions || [];
        if (revs.length === 0) {
            container.innerHTML = '<p class="hint">История пуста.</p>';
            return;
        }
        container.innerHTML = '';
        revs.forEach((r) => {
            const row = document.createElement('div');
            row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;gap:8px;border-bottom:1px solid var(--border,#334155);padding:6px 0;font-size:13px;';
            const info = document.createElement('span');
            info.textContent = `${r.created_at || ''} · ${r.source || ''} · ${(r.micro_summary || '').slice(0, 60)}`;
            info.style.flex = '1';
            row.appendChild(info);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn btn-secondary';
            btn.textContent = '↩ Откатить';
            btn.onclick = async () => {
                if (!confirm('Откатить день к этой версии?')) return;
                btn.disabled = true;
                try {
                    const rr = await fetch(API_BASE + '/days/' + date + '/revert/' + r.id, { method: 'POST' });
                    if (!rr.ok) throw new Error('HTTP ' + rr.status);
                    showToast('День откатан', 'success');
                    await openDayEditor({ date });
                    await loadDays();
                } catch (e) {
                    showToast('Ошибка отката: ' + e.message, 'error');
                } finally {
                    btn.disabled = false;
                }
            };
            row.appendChild(btn);
            container.appendChild(row);
        });
    } catch (e) {
        container.innerHTML = '<p class="hint">Не удалось загрузить историю: ' + e.message + '</p>';
    }
}

async function loadProcessLog() {
    const container = document.getElementById('processLogContainer');
    if (!container) return;
    try {
        const res = await fetch(API_BASE + '/process/log?limit=10');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        const log = data.log || [];
        if (log.length === 0) {
            container.innerHTML = '<p class="hint">Обработок пока нет.</p>';
            return;
        }
        container.innerHTML = '';
        log.forEach((e) => {
            const row = document.createElement('div');
            const ok = e.status === 'ok';
            row.style.cssText = 'font-size:13px;padding:4px 0;border-bottom:1px solid var(--border,#334155);';
            row.textContent = `${ok ? '✅' : '❌'} ${e.started_at || ''} · ${e.what || ''} · ${e.message || ''}` +
                (e.error ? ` — ${String(e.error).slice(0, 160)}` : '');
            row.style.color = ok ? '' : 'var(--danger, #f87171)';
            container.appendChild(row);
        });
    } catch (e) {
        container.innerHTML = '<p class="hint">Журнал недоступен.</p>';
    }
}

async function loadDayAudio(date) {
    try {
        const res = await fetch(API_BASE + '/days/' + date + '/audio');
        if (!res.ok) return;
        const data = await res.json();
        const audioList = data.audio || [];
        const audioEl = document.getElementById('fieldAudio');
        const tabAudio = document.getElementById('tab-audio');

        // Показываем/скрываем вкладку Аудио в зависимости от наличия файлов
        if (tabAudio) {
            tabAudio.style.display = audioList.length > 0 ? 'block' : 'none';
        }

        if (audioList.length === 0) {
            if (audioEl) audioEl.src = '';
            return;
        }

        // Собираем HTML со всеми аудио-файлами дня
        let html = '<div style="margin-bottom:12px;">';
        audioList.forEach((a, i) => {
            html += `
              <div style="margin-bottom:8px;">
                <div style="font-size:12px;color:var(--text-muted, #94a3b8);margin-bottom:4px;">${a.filename || 'Аудио ' + (i+1)}</div>
                <audio controls src="${a.url}" style="width:100%;"></audio>
              </div>
            `;
        });
        html += '</div>';

        // Вставляем в контейнер аудио (ищем существующий или создаём)
        let audioContainer = document.getElementById('audioContainer');
        if (!audioContainer) {
            audioContainer = document.createElement('div');
            audioContainer.id = 'audioContainer';
            const tabAudioEl = document.getElementById('tab-audio');
            if (tabAudioEl) tabAudioEl.appendChild(audioContainer);
        }
        audioContainer.innerHTML = html;
    } catch (e) {
        // тихо игнорируем ошибки загрузки аудио
    }
}

function populateForm(day) {
    document.getElementById('fieldLogicalDate').value = day.date;
    document.getElementById('fieldDate').value = day.date;
    document.getElementById('fieldDayColor').value = day.day_color || '';
    document.getElementById('fieldNeedsReview').value = day.needs_review ? '1' : '0';
    document.getElementById('fieldMood').value = day.mood != null ? day.mood : '';
    document.getElementById('fieldEnergy').value = day.energy != null ? day.energy : '';
    document.getElementById('fieldMicroSummary').value = day.micro_summary || '';
    document.getElementById('fieldWakeUp').value = typeof day.wake_up === 'string' ? day.wake_up : JSON.stringify(day.wake_up, null, 2);
    document.getElementById('fieldMorning').value = day.morning || '';
    document.getElementById('fieldAfternoon').value = day.afternoon || '';
    document.getElementById('fieldEvening').value = day.evening || '';
    document.getElementById('fieldHygiene').value = Array.isArray(day.hygiene) ? day.hygiene.join(', ') : (day.hygiene || '');
    document.getElementById('fieldLocation').value = day.location || '';
    document.getElementById('fieldStrangers').value = Array.isArray(day.strangers) ? JSON.stringify(day.strangers, null, 2) : (day.strangers || '');
    document.getElementById('fieldMisc').value = day.misc || '';
    document.getElementById('fieldGames').value = Array.isArray(day.games) ? JSON.stringify(day.games, null, 2) : (day.games || '');
    document.getElementById('fieldExpenses').value = Array.isArray(day.expenses) ? JSON.stringify(day.expenses, null, 2) : (day.expenses || '');
    document.getElementById('fieldHealth').value = Array.isArray(day.health) ? JSON.stringify(day.health, null, 2) : (day.health || '');
    document.getElementById('fieldDreams').value = Array.isArray(day.dreams) ? JSON.stringify(day.dreams, null, 2) : (day.dreams || '');
    document.getElementById('fieldFactsToCheck').value = Array.isArray(day.facts_to_check) ? day.facts_to_check.join('\\n') : (day.facts_to_check || '');
    const lowConfFlag = document.getElementById('lowConfFlag');
    if (lowConfFlag) {
        lowConfFlag.textContent = day.low_confidence ? '⚠ Низкая уверенность Whisper' : '';
        lowConfFlag.style.display = day.low_confidence ? 'block' : 'none';
    }
}

function validateJSON(fieldId, errorId) {
    const el = document.getElementById(fieldId);
    const errEl = document.getElementById(errorId);
    const val = el.value.trim();
    if (!val) { errEl.style.display = 'none'; return true; }
    try { JSON.parse(val); errEl.style.display = 'none'; return true; }
    catch (e) { errEl.textContent = 'Некорректный JSON'; errEl.style.display = 'block'; return false; }
}

['fieldWakeUp','fieldGames','fieldExpenses','fieldHealth','fieldDreams','fieldStrangers'].forEach(fid => {
    const el = document.getElementById(fid);
    const errId = 'err' + fid.charAt(0).toUpperCase() + fid.slice(1);
    el.addEventListener('blur', () => validateJSON(fid, errId));
    el.addEventListener('input', () => errId && document.getElementById(errId) && (document.getElementById(errId).style.display = 'none'));
});

dayForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validateJSON('fieldWakeUp','errWakeUp') || !validateJSON('fieldGames','errGames') || !validateJSON('fieldExpenses','errExpenses') || !validateJSON('fieldHealth','errHealth') || !validateJSON('fieldDreams','errDreams') || !validateJSON('fieldStrangers','errStrangers')) {
        showToast('Исправьте ошибки в JSON полях', 'error');
        return;
    }
    const btn = document.getElementById('formSaveBtn');
    const originalText = btn.textContent;
    btn.textContent = 'Сохранение...';
    btn.disabled = true;
    try {
        const payload = {
            date: document.getElementById('fieldLogicalDate').value,
            day_color: document.getElementById('fieldDayColor').value,
            micro_summary: document.getElementById('fieldMicroSummary').value,
            wake_up: JSON.parse(document.getElementById('fieldWakeUp').value || 'null'),
            morning: document.getElementById('fieldMorning').value || null,
            afternoon: document.getElementById('fieldAfternoon').value || null,
            evening: document.getElementById('fieldEvening').value || null,
            hygiene: document.getElementById('fieldHygiene').value.split(',').map(s => s.trim()).filter(s => s),
            location: document.getElementById('fieldLocation').value || null,
            strangers: JSON.parse(document.getElementById('fieldStrangers').value || '[]'),
            games: JSON.parse(document.getElementById('fieldGames').value || '[]'),
            expenses: JSON.parse(document.getElementById('fieldExpenses').value || '[]'),
            health: JSON.parse(document.getElementById('fieldHealth').value || '[]'),
            misc: document.getElementById('fieldMisc').value || null,
            needs_review: document.getElementById('fieldNeedsReview').value === '1',
            mood: document.getElementById('fieldMood').value ? Number(document.getElementById('fieldMood').value) : null,
            energy: document.getElementById('fieldEnergy').value ? Number(document.getElementById('fieldEnergy').value) : null,
            facts_to_check: document.getElementById('fieldFactsToCheck').value.split('\\n').map(s => s.trim()).filter(s => s),
            dreams: JSON.parse(document.getElementById('fieldDreams').value || '[]')
        };
        const res = await fetch(API_BASE + '/days/' + payload.date, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        showSaveMessage('✅ Сохранено успешно', 'success');
        setTimeout(() => { loadDays(); backToList(); }, 800);
    } catch (e) {
        showSaveMessage('❌ ' + e.message, 'error');
    } finally { btn.textContent = originalText; btn.disabled = false; }
});

function showSaveMessage(text, type) {
    saveMessage.textContent = text;
    saveMessage.className = 'save-message ' + type;
    saveMessage.style.display = 'block';
}

function backToList() {
    daysListSection.style.display = 'block';
    dayEditorSection.style.display = 'none';
    dayForm.reset();
    saveMessage.style.display = 'none';
    const logSection = document.getElementById('processLogSection');
    if (logSection) logSection.style.display = '';
    // вернуть текущий вид (список или календарь)
    if (currentView === 'calendar') {
        daysGrid.style.display = 'none';
        emptyState.style.display = 'none';
        document.getElementById('calendarSection').style.display = 'block';
    } else {
        daysGrid.style.display = '';
        emptyState.style.display = '';
        document.getElementById('calendarSection').style.display = 'none';
    }
}

document.getElementById('backToListBtn').onclick = backToList;
document.getElementById('cancelBtn').onclick = backToList;
document.getElementById('refreshBtn').onclick = checkServer;
document.getElementById('exportBtn').onclick = () => { window.open(API_BASE + '/export/excel', '_blank'); };

// Переключатель вида
document.getElementById('viewListBtn').addEventListener('click', () => {
    currentView = 'list';
    document.getElementById('viewListBtn').classList.add('active');
    document.getElementById('viewCalendarBtn').classList.remove('active');
    document.getElementById('daysGrid').style.display = '';
    document.getElementById('emptyState').style.display = '';
    document.getElementById('calendarSection').style.display = 'none';
    const logSection = document.getElementById('processLogSection');
    if (logSection) logSection.style.display = '';
    renderDays(filteredDays);
});

document.getElementById('viewCalendarBtn').addEventListener('click', () => {
    currentView = 'calendar';
    document.getElementById('viewCalendarBtn').classList.add('active');
    document.getElementById('viewListBtn').classList.remove('active');
    document.getElementById('daysGrid').style.display = 'none';
    document.getElementById('emptyState').style.display = 'none';
    document.getElementById('calendarSection').style.display = 'block';
    const logSection = document.getElementById('processLogSection');
    if (logSection) logSection.style.display = 'none';
    renderDays(filteredDays);
});

// Календарь: навигация по месяцам
document.getElementById('calPrevMonth').addEventListener('click', () => {
    calMonth--;
    if (calMonth < 0) { calMonth = 11; calYear--; }
    renderDays(filteredDays);
});

document.getElementById('calNextMonth').addEventListener('click', () => {
    calMonth++;
    if (calMonth > 11) { calMonth = 0; calYear++; }
    renderDays(filteredDays);
});

document.getElementById('calTodayBtn').addEventListener('click', () => {
    const now = new Date();
    calYear = now.getFullYear();
    calMonth = now.getMonth();
    renderDays(filteredDays);
});

// Кнопка обработки inbox
document.getElementById('processBtn').addEventListener('click', async () => {
    if (!confirm('Запустить обработку всех файлов из inbox/? Это может занять время.')) return;
    const btn = document.getElementById('processBtn');
    const orig = btn.textContent;
    btn.textContent = 'Обработка...';
    btn.disabled = true;
    try {
        const res = await fetch(API_BASE + '/process', { method: 'POST' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const result = await res.json();
        showToast(result.message || 'Обработка завершена', 'success');
        await loadDays();
    } catch (e) {
        showToast('Ошибка обработки: ' + e.message, 'error');
    } finally {
        btn.textContent = orig;
        btn.disabled = false;
    }
});

// Текстовая заметка (без голоса)
(function initTextNote() {
    const dateInput = document.getElementById('textNoteDate');
    const textInput = document.getElementById('textNoteText');
    const saveBtn = document.getElementById('textNoteSaveBtn');
    if (!dateInput || !textInput || !saveBtn) return;

    // По умолчанию — текущее время (локальное, до минуты)
    function setNow() {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        dateInput.value = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    setNow();

    saveBtn.addEventListener('click', async () => {
        const text = textInput.value.trim();
        if (!text) { showToast('Введите текст заметки', 'error'); return; }
        const orig = saveBtn.textContent;
        saveBtn.textContent = 'Сохранение...';
        saveBtn.disabled = true;
        try {
            const payload = { text };
            if (dateInput.value) payload.recorded_at = dateInput.value.replace('T', ' ');
            const res = await fetch(API_BASE + '/notes/text', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();
            showToast(`Сохранено (день ${data.logical_date})`, 'success');
            textInput.value = '';
            setNow();
            await loadDays();
        } catch (e) {
            showToast('Ошибка: ' + e.message, 'error');
        } finally {
            saveBtn.textContent = orig;
            saveBtn.disabled = false;
        }
    });
})();

// Кнопка «Перестроить день» (LLM по заметкам дня)
(function initReprocessDay() {
    const btn = document.getElementById('reprocessDayBtn');
    if (!btn) return;
    btn.addEventListener('click', async () => {
        const date = document.getElementById('fieldLogicalDate')?.value || currentDay?.date;
        if (!date) { showToast('День не выбран', 'error'); return; }
        if (!confirm(`Перестроить день ${date} по заметкам (LLM)? Текущее состояние сохранится в истории.`)) return;
        const orig = btn.textContent;
        btn.textContent = '⏳ Перестройка...';
        btn.disabled = true;
        try {
            const res = await fetch(API_BASE + '/process?date=' + encodeURIComponent(date), { method: 'POST' });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();
            showToast(data.message || 'День перестроен', 'success');
            await openDayEditor({ date });
            await loadDays();
        } catch (e) {
            showToast('Ошибка перестройки: ' + e.message, 'error');
        } finally {
            btn.textContent = orig;
            btn.disabled = false;
        }
    });
})();

checkServer();
