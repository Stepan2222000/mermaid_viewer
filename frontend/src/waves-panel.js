// === WAVES PANEL MODULE ===
// Управление панелью выбора волн для collapsed/expanded отображения
// Один чекбокс = одна волна целиком

// Состояние
let expandedWaves = new Set();        // Выбранные (expanded) волны: Set<number>
let wavesList = [];                    // Список всех волн [{wave, count}]
let onWavesChange = null;              // Callback при изменении выбора

// DOM элементы
let panelEl = null;
let bodyEl = null;
let wavesBtn = null;

// Константы
const STORAGE_KEY = 'mermaid-expanded-waves';
const DEFAULT_EXPANDED = [7, 6];  // По умолчанию волны 7 и 6

/**
 * Инициализация панели волн
 */
export function initWavesPanel({
    panel,
    body,
    closeBtn,
    selectAllBtn,
    selectNoneBtn,
    selectDefaultBtn,
    toggleBtn
}) {
    panelEl = panel;
    bodyEl = body;
    wavesBtn = toggleBtn;

    // Загружаем сохранённое состояние
    loadExpandedState();

    // Обработчики кнопок
    closeBtn.addEventListener('click', closeWavesPanel);
    selectAllBtn.addEventListener('click', selectAllWaves);
    selectNoneBtn.addEventListener('click', selectNoWaves);
    selectDefaultBtn.addEventListener('click', selectDefaultWaves);
    toggleBtn.addEventListener('click', toggleWavesPanel);

    // Закрытие по клику вне панели
    document.addEventListener('click', (e) => {
        if (panelEl.classList.contains('show') &&
            !panelEl.contains(e.target) &&
            !toggleBtn.contains(e.target)) {
            closeWavesPanel();
        }
    });

    // Закрытие по Escape
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && panelEl.classList.contains('show')) {
            closeWavesPanel();
        }
    });

    // Синхронизация между вкладками
    window.addEventListener('storage', (e) => {
        if (e.key === STORAGE_KEY) {
            loadExpandedState();
            renderWavesList();
            // Не вызываем notifyChange() чтобы избежать зацикливания
        }
    });
}

/**
 * Установить callback для изменения выбора
 */
export function setOnWavesChange(callback) {
    onWavesChange = callback;
}

/**
 * Обновить список волн (приходит с сервера)
 * @param {Array<{wave: number, count: number}>} waves
 */
export function updateWavesList(waves) {
    wavesList = waves || [];
    renderWavesList();
}

/**
 * Получить текущий список expanded волн
 * @returns {number[]|null} Список expanded волн или null для показа всех
 */
export function getExpandedWaves() {
    // Если ничего не выбрано — возвращаем null (показать все)
    if (expandedWaves.size === 0) {
        return null;
    }
    return Array.from(expandedWaves);
}

/**
 * Установить expanded волны (например, из сервера)
 * @param {number[]} waves
 */
export function setExpandedWaves(waves) {
    expandedWaves = new Set(waves || []);
    saveExpandedState();
    renderWavesList();
}

/**
 * Добавить волну в expanded (при клике на collapsed узел)
 * @param {number} waveNum
 */
export function addExpandedWave(waveNum) {
    expandedWaves.add(waveNum);
    saveExpandedState();
    renderWavesList();
    notifyChange();
}

/**
 * Проверить есть ли сохранённое состояние
 */
export function hasSavedExpandedState() {
    try {
        return localStorage.getItem(STORAGE_KEY) !== null;
    } catch (e) {
        return false;
    }
}

// === ПРИВАТНЫЕ ФУНКЦИИ ===

function toggleWavesPanel() {
    const isOpen = panelEl.classList.toggle('show');
    wavesBtn.classList.toggle('active', isOpen);
}

function closeWavesPanel() {
    panelEl.classList.remove('show');
    wavesBtn.classList.remove('active');
}

function openWavesPanel() {
    panelEl.classList.add('show');
    wavesBtn.classList.add('active');
}

/**
 * Рендеринг списка волн в панели
 * Каждая волна — один чекбокс
 */
function renderWavesList() {
    if (!bodyEl || wavesList.length === 0) return;

    let html = '';

    // wavesList уже отсортирован по убыванию с сервера
    for (const waveInfo of wavesList) {
        const wave = waveInfo.wave;
        const count = waveInfo.count;
        const checked = expandedWaves.has(wave) ? 'checked' : '';

        html += `
            <label class="wave-item">
                <input type="checkbox" class="wave-checkbox"
                       data-wave="${wave}" ${checked}>
                <span class="wave-name">Волна ${wave}</span>
                <span class="wave-count">(${count} узлов)</span>
            </label>
        `;
    }

    bodyEl.innerHTML = html;

    // Добавляем обработчики чекбоксов
    bodyEl.querySelectorAll('.wave-checkbox').forEach(checkbox => {
        checkbox.addEventListener('change', (e) => {
            const waveNum = parseInt(e.target.dataset.wave, 10);
            if (e.target.checked) {
                expandedWaves.add(waveNum);
            } else {
                expandedWaves.delete(waveNum);
            }
            saveExpandedState();
            notifyChange();
        });
    });
}

function selectAllWaves() {
    for (const waveInfo of wavesList) {
        expandedWaves.add(waveInfo.wave);
    }
    saveExpandedState();
    renderWavesList();
    notifyChange();
}

function selectNoWaves() {
    expandedWaves.clear();
    saveExpandedState();
    renderWavesList();
    notifyChange();
}

function selectDefaultWaves() {
    expandedWaves = new Set(DEFAULT_EXPANDED);
    saveExpandedState();
    renderWavesList();
    notifyChange();
}

function saveExpandedState() {
    try {
        const data = Array.from(expandedWaves);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
        console.warn('Failed to save expanded waves:', e);
    }
}

function loadExpandedState() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
            const data = JSON.parse(saved);
            // Преобразуем в числа (на случай если были строки)
            expandedWaves = new Set(data.map(w => Number(w)));
        } else {
            // Первый запуск — устанавливаем defaults
            expandedWaves = new Set(DEFAULT_EXPANDED);
        }
    } catch (e) {
        console.warn('Failed to load expanded waves:', e);
        expandedWaves = new Set(DEFAULT_EXPANDED);
    }
}

function notifyChange() {
    if (onWavesChange) {
        onWavesChange(getExpandedWaves());
    }
}
