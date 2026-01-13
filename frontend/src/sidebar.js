// === SIDEBAR MODULE ===
// Перенесено из index.html (строки 1299-1541)
// АДАПТАЦИЯ: modal → sidebar

import { sendSaveNode, sendSaveAlgorithm, isConnected } from './websocket.js';

// === RESIZE CONSTANTS ===
const MIN_SIDEBAR_WIDTH = 300;
const MAX_SIDEBAR_WIDTH_PERCENT = 0.7; // 70% viewport
const DEFAULT_SIDEBAR_WIDTH = 380;
const SIDEBAR_WIDTH_KEY = 'mermaid-sidebar-width';

// === SAVE MODE CONSTANTS ===
const SAVE_MODE_KEY = 'mermaid-save-mode';

let currentEditNode = null;
let saveDebounceTimer = null;
let currentTab = 'description'; // UI-2: Текущий активный таб (description | impl | docs)
let isResizing = false;
let saveMode = localStorage.getItem(SAVE_MODE_KEY) || 'auto'; // 'auto' | 'manual'
let hasUnsavedChanges = false; // Для ручного режима

// Toggle sidebar: запоминаем последний выбранный узел
let lastSelectedMermaidId = null;
let lastNodeMapping = null;
let onSidebarToggleCallback = null; // callback для обновления кнопки

// DOM элементы (устанавливаются через init)
let sidebarEl = null;
let sidebarIcon = null;
let sidebarTitleText = null;
let sidebarBody = null;
let saveIndicator = null;
let saveStatus = null;
let sidebarCloseBtn = null;
let resizeHandle = null;
let saveModeToggle = null;  // Checkbox для переключения режима
let saveBtn = null;         // Кнопка "Сохранить" для ручного режима

export function initSidebar({
    sidebar,
    icon,
    titleText,
    body,
    indicator,
    status,
    closeBtn,
    resizeHandleEl,
    modeToggle,
    saveBtnEl
}) {
    sidebarEl = sidebar;
    sidebarIcon = icon;
    sidebarTitleText = titleText;
    sidebarBody = body;
    saveIndicator = indicator;
    saveStatus = status;
    sidebarCloseBtn = closeBtn;
    resizeHandle = resizeHandleEl;
    saveModeToggle = modeToggle;
    saveBtn = saveBtnEl;

    // Event listeners
    if (sidebarCloseBtn) {
        sidebarCloseBtn.addEventListener('click', closeSidebar);
    }

    // Escape для закрытия sidebar
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && sidebarEl && sidebarEl.classList.contains('open')) {
            e.preventDefault();
            closeSidebar();
        }
    });

    // === RESIZE HANDLE EVENTS ===
    if (resizeHandle) {
        setupResizeHandle();
    }

    // === SAVE MODE CONTROLS ===
    setupSaveControls();
}

// === RESIZE HANDLE LOGIC ===
function setupResizeHandle() {
    resizeHandle.addEventListener('mousedown', startResize);
}

function startResize(e) {
    e.preventDefault();
    isResizing = true;

    // Добавляем классы для визуального feedback
    resizeHandle.classList.add('active');
    sidebarEl.classList.add('resizing');
    document.body.classList.add('sidebar-resizing');

    // Глобальные события для отслеживания мыши
    document.addEventListener('mousemove', doResize);
    document.addEventListener('mouseup', stopResize);
}

function doResize(e) {
    if (!isResizing) return;

    // Новая ширина = расстояние от правого края до мыши
    const viewportWidth = window.innerWidth;
    const maxWidth = viewportWidth * MAX_SIDEBAR_WIDTH_PERCENT;
    let newWidth = viewportWidth - e.clientX;

    // Применяем ограничения
    newWidth = Math.max(MIN_SIDEBAR_WIDTH, newWidth);
    newWidth = Math.min(maxWidth, newWidth);

    // Применяем ширину
    sidebarEl.style.width = `${newWidth}px`;
}

function stopResize() {
    if (!isResizing) return;
    isResizing = false;

    // Убираем классы
    resizeHandle.classList.remove('active');
    sidebarEl.classList.remove('resizing');
    document.body.classList.remove('sidebar-resizing');

    // Убираем глобальные события
    document.removeEventListener('mousemove', doResize);
    document.removeEventListener('mouseup', stopResize);

    // Сохраняем в localStorage
    const currentWidth = parseInt(sidebarEl.style.width, 10);
    if (currentWidth) {
        localStorage.setItem(SIDEBAR_WIDTH_KEY, currentWidth.toString());
        console.log('Sidebar width saved:', currentWidth);
    }
}

function restoreSidebarWidth() {
    const savedWidth = localStorage.getItem(SIDEBAR_WIDTH_KEY);
    if (savedWidth) {
        const width = parseInt(savedWidth, 10);
        const viewportWidth = window.innerWidth;
        const maxWidth = viewportWidth * MAX_SIDEBAR_WIDTH_PERCENT;

        // Проверяем что сохранённая ширина валидна
        if (width >= MIN_SIDEBAR_WIDTH && width <= maxWidth) {
            sidebarEl.style.width = `${width}px`;
            console.log('Sidebar width restored:', width);
        }
    }
}

// === SAVE MODE CONTROLS ===
function setupSaveControls() {
    // Инициализируем toggle состояние
    if (saveModeToggle) {
        saveModeToggle.checked = (saveMode === 'manual');
        saveModeToggle.addEventListener('change', () => {
            const newMode = saveModeToggle.checked ? 'manual' : 'auto';
            setSaveMode(newMode);
        });
    }

    // Кнопка "Сохранить"
    if (saveBtn) {
        saveBtn.addEventListener('click', () => {
            saveCurrentNode();
        });
    }

    // Применяем начальное состояние UI
    updateSaveModeUI();
}

function setSaveMode(mode) {
    saveMode = mode;
    localStorage.setItem(SAVE_MODE_KEY, mode);
    updateSaveModeUI();
    console.log('Save mode changed to:', mode);

    // Если переключились на авто и есть несохранённые изменения — сохраняем
    if (mode === 'auto' && hasUnsavedChanges) {
        scheduleAutoSave();
    }
}

export function getSaveMode() {
    return saveMode;
}

function updateSaveModeUI() {
    // Показываем/скрываем кнопку "Сохранить"
    if (saveBtn) {
        saveBtn.style.display = (saveMode === 'manual') ? 'inline-flex' : 'none';
    }

    // Обновляем toggle
    if (saveModeToggle) {
        saveModeToggle.checked = (saveMode === 'manual');
    }
}

// Перенесено из index.html (строки 1300-1323)
export function openSidebar(mermaidId, nodeMapping) {
    const nodeInfo = nodeMapping[mermaidId];
    if (!nodeInfo) {
        console.error('Узел не найден в маппинге:', mermaidId);
        return;
    }

    // Сохраняем для toggle
    lastSelectedMermaidId = mermaidId;
    lastNodeMapping = nodeMapping;

    currentEditNode = { mermaidId, ...nodeInfo };
    console.log('Opening sidebar for:', currentEditNode);

    // Восстанавливаем сохранённую ширину
    restoreSidebarWidth();

    // Настраиваем заголовок
    if (nodeInfo.type === 'algorithm') {
        sidebarIcon.textContent = '📋';
        sidebarTitleText.textContent = `${nodeInfo.algorithm} (Algorithm Overview)`;
        renderAlgorithmEditor(nodeInfo);
    } else {
        sidebarIcon.textContent = '📝';
        sidebarTitleText.textContent = `${nodeInfo.algorithm} / ${nodeInfo.step}`;
        renderStepEditor(nodeInfo);
    }

    updateSaveStatus('idle');
    sidebarEl.classList.add('open');
    document.body.classList.add('sidebar-open');

    // Уведомляем о смене состояния
    if (onSidebarToggleCallback) {
        onSidebarToggleCallback(true);
    }
}

// Перенесено из index.html (строки 1325-1329)
export function closeSidebar() {
    if (sidebarEl) {
        sidebarEl.classList.remove('open');
    }
    document.body.classList.remove('sidebar-open');
    currentEditNode = null;
    clearTimeout(saveDebounceTimer);

    // Уведомляем о смене состояния (НЕ сбрасываем lastSelectedMermaidId!)
    if (onSidebarToggleCallback) {
        onSidebarToggleCallback(false);
    }
}

// === TOGGLE SIDEBAR ===
export function toggleSidebar() {
    if (isSidebarOpen()) {
        closeSidebar();
    } else {
        // Открываем с последним выбранным узлом
        if (lastSelectedMermaidId && lastNodeMapping) {
            openSidebar(lastSelectedMermaidId, lastNodeMapping);
        } else {
            console.log('Нет выбранного узла для открытия sidebar');
            return false; // Нет узла для открытия
        }
    }
    return true;
}

export function isSidebarOpen() {
    return sidebarEl && sidebarEl.classList.contains('open');
}

// Callback для обновления кнопки toggle в main.js
export function setOnSidebarToggle(callback) {
    onSidebarToggleCallback = callback;
}

// Обновить маппинг (при обновлении диаграммы)
export function updateNodeMapping(newMapping) {
    lastNodeMapping = newMapping;
}

// UI-1+2: Переделанный layout с табами
function renderStepEditor(nodeInfo) {
    const data = nodeInfo.data || {};
    currentTab = 'description'; // Сброс на description при открытии

    // UI-1: Title сразу наверху, без секции
    // UI-2: Табы [Desc] [Impl] [Docs] для главного textarea
    sidebarBody.innerHTML = `
        <!-- TITLE — сразу видно -->
        <div class="form-group title-top">
            <label class="form-label">Title</label>
            <input type="text" class="form-input" id="edit-title" value="${escapeHtml(data.title || '')}" placeholder="Название узла">
        </div>

        <!-- UI-2: ТАБЫ -->
        <div class="tabs-container">
            <div class="tabs-header">
                <button class="tab-btn active" data-tab="description">Description</button>
                <button class="tab-btn" data-tab="impl">Impl</button>
                <button class="tab-btn" data-tab="docs">Docs</button>
            </div>
            <div class="tab-content">
                <textarea class="form-input form-textarea tab-textarea" id="edit-tab-content" placeholder="Описание..." spellcheck="false" autocomplete="off" autocorrect="off">${escapeHtml(data.description || '')}</textarea>
                <p class="form-hint tab-hint" id="tab-hint">Подробное описание шага</p>
            </div>
        </div>

        <!-- Скрытые поля для хранения данных всех табов -->
        <input type="hidden" id="edit-description-data" value="${escapeHtml(data.description || '')}">
        <input type="hidden" id="edit-impl-data" value="${escapeHtml(data.impl || '')}">
        <input type="hidden" id="edit-docs-data" value="${escapeHtml((data.docs || []).join('\n'))}">

        <!-- МЕТАДАННЫЕ -->
        <div class="sidebar-section">
            <div class="section-header collapsed" data-section="meta">
                <span class="section-toggle">▼</span>
                <span class="section-title">Метаданные</span>
            </div>
            <div class="section-content">
                <div class="form-row">
                    <div class="form-group">
                        <label class="form-label">Task</label>
                        <input type="text" class="form-input" id="edit-task" value="${escapeHtml(data.task || '')}" placeholder="5.1">
                        <p class="form-hint">Формат: X.Y</p>
                    </div>
                    <div class="form-group">
                        <label class="form-label">Type</label>
                        <select class="form-input form-select" id="edit-type">
                            <option value="start" ${data.type === 'start' ? 'selected' : ''}>start</option>
                            <option value="process" ${data.type === 'process' ? 'selected' : ''}>process</option>
                            <option value="decision" ${data.type === 'decision' ? 'selected' : ''}>decision</option>
                            <option value="error" ${data.type === 'error' ? 'selected' : ''}>error</option>
                            <option value="exit" ${data.type === 'exit' ? 'selected' : ''}>exit</option>
                            <option value="warning" ${data.type === 'warning' ? 'selected' : ''}>warning</option>
                        </select>
                    </div>
                </div>
                <div class="form-group">
                    <label class="form-label">Pack</label>
                    <input type="text" class="form-input" id="edit-pack" value="${escapeHtml(data.pack || '')}" placeholder="pack-name">
                </div>
            </div>
        </div>

        <!-- СВЯЗИ -->
        <div class="sidebar-section">
            <div class="section-header collapsed" data-section="flow">
                <span class="section-toggle">▼</span>
                <span class="section-title">Связи (flow)</span>
            </div>
            <div class="section-content">
                <div class="form-group">
                    <label class="form-label">Flow</label>
                    <textarea class="form-input form-textarea small" id="edit-flow" placeholder="step-name&#10;other-step: &quot;условие&quot;" spellcheck="false" autocomplete="off" autocorrect="off">${escapeHtml((data.flow || []).join('\n'))}</textarea>
                    <p class="form-hint">Каждая строка = переход. Формат: step-name или step-name: "условие"</p>
                </div>
            </div>
        </div>
    `;

    setupEditorListeners();
    setupTabListeners();
}

// Перенесено из index.html (строки 1423-1442)
function renderAlgorithmEditor(nodeInfo) {
    const data = nodeInfo.data || {};

    sidebarBody.innerHTML = `
        <div class="sidebar-section">
            <div class="section-content">
                <div class="form-group">
                    <label class="form-label">Title</label>
                    <input type="text" class="form-input" id="edit-title" value="${escapeHtml(data.title || '')}" placeholder="Название алгоритма">
                </div>
                <div class="form-group">
                    <label class="form-label">Overview</label>
                    <textarea class="form-input form-textarea" id="edit-overview" placeholder="Описание алгоритма..." spellcheck="false" autocomplete="off" autocorrect="off">${escapeHtml(data.overview || '')}</textarea>
                </div>
            </div>
        </div>
    `;

    setupEditorListeners();
}

// Перенесено из index.html (строки 1444-1461)
function setupEditorListeners() {
    // Слушатели для секций (коллапс)
    sidebarBody.querySelectorAll('.section-header').forEach(header => {
        header.addEventListener('click', () => {
            header.classList.toggle('collapsed');
        });
    });

    // Слушатели для автосохранения (исключаем скрытые поля)
    sidebarBody.querySelectorAll('input:not([type="hidden"]), textarea, select').forEach(input => {
        input.addEventListener('input', () => {
            scheduleAutoSave();
        });
        input.addEventListener('change', () => {
            scheduleAutoSave();
        });
    });
}

// UI-2: Логика переключения табов
function setupTabListeners() {
    const tabBtns = sidebarBody.querySelectorAll('.tab-btn');
    const textarea = document.getElementById('edit-tab-content');
    const hint = document.getElementById('tab-hint');

    const tabConfig = {
        description: { placeholder: 'Описание...', hint: 'Подробное описание шага' },
        impl: { placeholder: 'Технические детали реализации...', hint: 'Код, алгоритмы, технические заметки' },
        docs: { placeholder: 'doc-name-1\ndoc-name-2', hint: 'Каждая строка = ссылка на документацию' }
    };

    tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const newTab = btn.dataset.tab;
            if (newTab === currentTab) return;

            // Сохраняем текущий текст в скрытое поле
            const currentHidden = document.getElementById(`edit-${currentTab}-data`);
            if (currentHidden && textarea) {
                currentHidden.value = textarea.value;
            }

            // Обновляем активную кнопку
            tabBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            // Загружаем данные нового таба
            const newHidden = document.getElementById(`edit-${newTab}-data`);
            if (textarea && newHidden) {
                textarea.value = newHidden.value;
                textarea.placeholder = tabConfig[newTab].placeholder;
            }
            if (hint) {
                hint.textContent = tabConfig[newTab].hint;
            }

            currentTab = newTab;
            scheduleAutoSave(); // Сохраняем при переключении
        });
    });

    // При вводе в textarea — синхронизируем со скрытым полем
    if (textarea) {
        textarea.addEventListener('input', () => {
            const hidden = document.getElementById(`edit-${currentTab}-data`);
            if (hidden) {
                hidden.value = textarea.value;
            }
        });
    }
}

// Перенесено из index.html (строки 1463-1469)
// Модифицировано: поддержка ручного режима
function scheduleAutoSave() {
    clearTimeout(saveDebounceTimer);

    if (saveMode === 'manual') {
        // Ручной режим: только помечаем как "не сохранено"
        hasUnsavedChanges = true;
        updateSaveStatus('unsaved');
        return;
    }

    // Авто режим: сохраняем через debounce
    updateSaveStatus('saving');
    saveDebounceTimer = setTimeout(() => {
        saveCurrentNode();
    }, 500);
}

// Перенесено из index.html (строки 1471-1514)
// Экспортируется для вызова по Cmd+S
export function saveCurrentNode() {
    if (!currentEditNode || !isConnected()) {
        updateSaveStatus('error');
        return;
    }

    const isAlgorithm = currentEditNode.type === 'algorithm';

    if (isAlgorithm) {
        const data = {
            title: document.getElementById('edit-title')?.value || '',
            overview: document.getElementById('edit-overview')?.value || ''
        };

        const success = sendSaveAlgorithm(currentEditNode.algorithm, data);
        if (!success) {
            updateSaveStatus('error');
        }
    } else {
        const flowText = document.getElementById('edit-flow')?.value || '';
        // UI-2: Берём данные из скрытых полей (для табов)
        const docsText = document.getElementById('edit-docs-data')?.value || '';

        const data = {
            title: document.getElementById('edit-title')?.value || '',
            description: document.getElementById('edit-description-data')?.value || '',
            task: document.getElementById('edit-task')?.value || '',
            pack: document.getElementById('edit-pack')?.value || '',
            type: document.getElementById('edit-type')?.value || 'process',
            impl: document.getElementById('edit-impl-data')?.value || '',
            docs: docsText.split('\n').map(s => s.trim()).filter(s => s),
            flow: flowText.split('\n').map(s => s.trim()).filter(s => s)
        };

        const success = sendSaveNode(currentEditNode.algorithm, currentEditNode.step, data);
        if (!success) {
            updateSaveStatus('error');
        }
    }

    console.log('Save request sent');
}

// Перенесено из index.html (строки 1516-1535)
// Модифицировано: добавлен статус 'unsaved' для ручного режима
export function updateSaveStatus(status) {
    if (!saveIndicator || !saveStatus) return;

    saveIndicator.className = 'save-indicator';

    switch (status) {
        case 'saving':
            saveIndicator.classList.add('saving');
            saveStatus.textContent = 'Сохранение...';
            break;
        case 'saved':
            saveIndicator.classList.add('saved');
            saveStatus.textContent = 'Сохранено ✓';
            hasUnsavedChanges = false;  // Сбрасываем флаг
            break;
        case 'unsaved':
            saveIndicator.classList.add('unsaved');
            saveStatus.textContent = 'Не сохранено';
            break;
        case 'error':
            saveIndicator.classList.add('error');
            saveStatus.textContent = 'Ошибка!';
            break;
        default:
            saveStatus.textContent = '—';
    }
}

// Перенесено из index.html (строки 1537-1541)
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Экспорт для внешнего обновления статуса после WebSocket ответа
export function notifySaved() {
    updateSaveStatus('saved');
}

export function getCurrentEditNode() {
    return currentEditNode;
}
