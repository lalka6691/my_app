const API_BASE = window.location.origin || '';
let daysList = [];
let currentDay = null;
let filteredDays = [];
const statusDot = document.getElementById('statusDot') || document.querySelector('.status-dot');
const statusText = document.getElementById('statusText');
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
    } catch (e) { daysGrid.innerHTML = '<div class="empty-state"><p>Ошибка загрузки дней.</p></div>'; }
}

function renderDays(days) {
    daysGrid.innerHTML = '';
    daysCount.textContent = days.length + ' дней';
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
        daysListSection.style.display = 'none';
        dayEditorSection.style.display = 'block';
        document.getElementById('editorTitle').textContent = 'Редактирование: ' + currentDay.date;
        saveMessage.style.display = 'none';
        showTab('main');
    } catch (e) { alert('Не удалось загрузить день'); }
}

function populateForm(day) {
    document.getElementById('fieldLogicalDate').value = day.date;
    document.getElementById('fieldDate').value = day.date;
    document.getElementById('fieldDayColor').value = day.day_color || '';
    document.getElementById('fieldNeedsReview').value = day.needs_review ? '1' : '0';
    document.getElementById('fieldMicroSummary').value = day.micro_summary || '';
    document.getElementById('fieldWakeUp').value = typeof day.wake_up === 'string' ? day.wake_up : JSON.stringify(day.wake_up, null, 2);
    document.getElementById('fieldMorning').value = day.morning || '';
    document.getElementById('fieldAfternoon').value = day.afternoon || '';
    document.getElementById('fieldEvening').value = day.evening || '';
    document.getElementById('fieldHygiene').value = Array.isArray(day.hygiene) ? day.hygiene.join(', ') : (day.hygiene || '');
    document.getElementById('fieldLocation').value = day.location || '';
    document.getElementById('fieldMisc').value = day.misc || '';
    document.getElementById('fieldGames').value = Array.isArray(day.games) ? JSON.stringify(day.games, null, 2) : (day.games || '');
    document.getElementById('fieldExpenses').value = Array.isArray(day.expenses) ? JSON.stringify(day.expenses, null, 2) : (day.expenses || '');
    document.getElementById('fieldHealth').value = Array.isArray(day.health) ? JSON.stringify(day.health, null, 2) : (day.health || '');
    document.getElementById('fieldDreams').value = Array.isArray(day.dreams) ? JSON.stringify(day.dreams, null, 2) : (day.dreams || '');
    document.getElementById('fieldFactsToCheck').value = Array.isArray(day.facts_to_check) ? day.facts_to_check.join('\\n') : (day.facts_to_check || '');
    document.getElementById('fieldOriginalTranscript').value = day.original_transcript || '';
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

['fieldWakeUp','fieldGames','fieldExpenses','fieldHealth','fieldDreams'].forEach(fid => {
    const el = document.getElementById(fid);
    const errId = 'err' + fid.charAt(0).toUpperCase() + fid.slice(1);
    el.addEventListener('blur', () => validateJSON(fid, errId));
    el.addEventListener('input', () => errId && document.getElementById(errId) && (document.getElementById(errId).style.display = 'none'));
});

dayForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!validateJSON('fieldWakeUp','errWakeUp') || !validateJSON('fieldGames','errGames') || !validateJSON('fieldExpenses','errExpenses') || !validateJSON('fieldHealth','errHealth') || !validateJSON('fieldDreams','errDreams')) {
        alert('Исправьте ошибки в JSON полях');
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
            games: JSON.parse(document.getElementById('fieldGames').value || '[]'),
            expenses: JSON.parse(document.getElementById('fieldExpenses').value || '[]'),
            health: JSON.parse(document.getElementById('fieldHealth').value || '[]'),
            misc: document.getElementById('fieldMisc').value || null,
            needs_review: document.getElementById('fieldNeedsReview').value === '1',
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
}

document.getElementById('backToListBtn').onclick = backToList;
document.getElementById('cancelBtn').onclick = backToList;
document.getElementById('refreshBtn').onclick = checkServer;
document.getElementById('exportBtn').onclick = () => { window.open(API_BASE + '/export/excel', '_blank'); };

checkServer();
