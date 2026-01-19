// === MAIN MODULE ===
// Перенесено из index.html (строки 956-1000, 1703-2138)
// ИЗМЕНЕНО: убран loadScreen, добавлен sidebar

import './styles/main.css';
import './styles/diagram.css';
import './styles/sidebar.css';

import {
    renderDiagramFromServer,
    rerenderDiagram,
    setupPanZoom,
    setOnNodeClick,
    getPanZoomInstance,
    updateZoomIndicator,
    zoomIn,
    zoomOut,
    fitToScreen,
    resetZoom,
    resize,
    centerOnNode,  // ИСПРАВЛЕНИЕ BUG-2
    openSearch,
    closeSearch,
    searchInDiagram,
    nextSearchResult,
    prevSearchResult
} from './diagram.js';

import {
    connectWebSocket,
    setCallbacks,
    sendSetWaves
} from './websocket.js';

import {
    initWavesPanel,
    setOnWavesChange,
    updateWavesList,
    getExpandedWaves,
    setExpandedWaves,
    addExpandedWave,
    hasSavedExpandedState
} from './waves-panel.js';

import {
    initSidebar,
    openSidebar,
    closeSidebar,
    updateSaveStatus,
    notifySaved,
    getCurrentEditNode,  // ИСПРАВЛЕНИЕ BUG-2
    toggleSidebar,
    isSidebarOpen,
    setOnSidebarToggle,
    updateNodeMapping,
    saveCurrentNode,     // Для Cmd+S
    getSaveMode          // Для проверки режима
} from './sidebar.js';

// === ГЛОБАЛЬНОЕ СОСТОЯНИЕ ===
let mermaid = null;
let mermaidCode = null;
let nodeMapping = {};

// ИСПРАВЛЕНИЕ BUG-2 v3: Защита от двойного rerender и race conditions
let lastSaveTime = 0;
const FILE_CHANGED_DEBOUNCE_MS = 2000; // игнорировать file_changed 2 сек после save
let lastProcessedMermaidCode = null;  // для проверки дубликатов кода
let rerenderInProgress = false;        // блокировка параллельных rerenderов

// === DOM ЭЛЕМЕНТЫ ===
// Перенесено из index.html (строки 959-1001)
const viewScreen = document.getElementById('viewScreen');
const diagramContainer = document.getElementById('diagramContainer');
const toast = document.getElementById('toast');
const loadingOverlay = document.getElementById('loadingOverlay');
const connectionStatus = document.getElementById('connectionStatus');
const zoomIndicator = document.getElementById('zoomIndicator');

// Zoom controls
const zoomInBtn = document.getElementById('zoomInBtn');
const zoomOutBtn = document.getElementById('zoomOutBtn');
const fitBtn = document.getElementById('fitBtn');
const resetBtn = document.getElementById('resetBtn');
const fullscreenBtn = document.getElementById('fullscreenBtn');
const searchBtn = document.getElementById('searchBtn');
const sidebarToggleBtn = document.getElementById('sidebarToggleBtn');

// Search panel
const searchPanel = document.getElementById('searchPanel');
const searchInput = document.getElementById('searchInput');
const searchCounter = document.getElementById('searchCounter');
const searchPrevBtn = document.getElementById('searchPrevBtn');
const searchNextBtn = document.getElementById('searchNextBtn');
const searchCloseBtn = document.getElementById('searchCloseBtn');

// Sidebar (НОВОЕ вместо modal)
const sidebar = document.getElementById('sidebar');
const sidebarIcon = document.getElementById('sidebarIcon');
const sidebarTitleText = document.getElementById('sidebarTitleText');
const sidebarBody = document.getElementById('sidebarBody');
const sidebarCloseBtn = document.getElementById('sidebarCloseBtn');
const saveIndicator = document.getElementById('saveIndicator');
const saveStatus = document.getElementById('saveStatus');
const sidebarResizeHandle = document.getElementById('sidebarResizeHandle');

// Save mode controls (НОВОЕ: режим сохранения)
const saveModeToggle = document.getElementById('saveModeToggle');
const saveBtn = document.getElementById('saveBtn');

// Waves panel (НОВОЕ: панель выбора волн)
const wavesPanel = document.getElementById('wavesPanel');
const wavesPanelBody = document.getElementById('wavesPanelBody');
const wavesPanelClose = document.getElementById('wavesPanelClose');
const wavesSelectAll = document.getElementById('wavesSelectAll');
const wavesSelectNone = document.getElementById('wavesSelectNone');
const wavesSelectDefault = document.getElementById('wavesSelectDefault');
const wavesBtn = document.getElementById('wavesBtn');

// === УТИЛИТЫ ===
// Перенесено из index.html (строки 1543-1558)
function showToast(message, type = 'info') {
    toast.textContent = message;
    toast.className = 'toast ' + type;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 5000);
}

function showLoading(show) {
    loadingOverlay.classList.toggle('show', show);
}

// === ИНИЦИАЛИЗАЦИЯ ===
(async function init() {
    console.log('Mermaid Diagram Editor v2: Starting...');

    // Инициализация sidebar
    initSidebar({
        sidebar,
        icon: sidebarIcon,
        titleText: sidebarTitleText,
        body: sidebarBody,
        indicator: saveIndicator,
        status: saveStatus,
        closeBtn: sidebarCloseBtn,
        resizeHandleEl: sidebarResizeHandle,
        modeToggle: saveModeToggle,    // НОВОЕ: toggle режима сохранения
        saveBtnEl: saveBtn              // НОВОЕ: кнопка ручного сохранения
    });

    // Инициализация панели волн (НОВОЕ: Wave Focus View)
    initWavesPanel({
        panel: wavesPanel,
        body: wavesPanelBody,
        closeBtn: wavesPanelClose,
        selectAllBtn: wavesSelectAll,
        selectNoneBtn: wavesSelectNone,
        selectDefaultBtn: wavesSelectDefault,
        toggleBtn: wavesBtn
    });

    // При изменении выбора волн — отправляем на сервер
    setOnWavesChange((expandedList) => {
        console.log('Waves changed:', expandedList);
        showLoading(true);
        sendSetWaves(expandedList);
    });

    // Callback для клика на узлы диаграммы
    // ИЗМЕНЕНО: single-click открывает sidebar (было dblclick → modal)
    setOnNodeClick((mermaidId) => {
        // Проверяем, это collapsed узел волны?
        if (mermaidId.startsWith('COLLAPSED_WAVE_')) {
            // Извлекаем номер волны: COLLAPSED_WAVE_7 → 7
            const waveNum = parseInt(mermaidId.replace('COLLAPSED_WAVE_', ''), 10);
            console.log('Clicked collapsed wave:', waveNum);
            addExpandedWave(waveNum);
            return;
        }
        openSidebar(mermaidId, nodeMapping);
    });

    // === ЗАГРУЗКА MERMAID ===
    // Перенесено из index.html (строки 1704-1781)
    try {
        console.log('Loading Mermaid...');
        showLoading(true);

        const mermaidModule = await import('https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs');
        mermaid = mermaidModule.default;
        console.log('Mermaid loaded successfully');

        // Попытка загрузить ELK layout
        try {
            console.log('Loading ELK layout...');
            const elkModule = await import('https://cdn.jsdelivr.net/npm/@mermaid-js/layout-elk@0.1.4/dist/mermaid-layout-elk.esm.min.mjs');
            mermaid.registerLayoutLoaders(elkModule.default);
            console.log('ELK layout loaded successfully');
        } catch (e) {
            console.warn('ELK layout not available, using dagre:', e.message);
        }

        // Инициализация Mermaid
        // Перенесено из index.html (строки 1722-1774)
        mermaid.initialize({
            startOnLoad: false,
            theme: 'base',
            securityLevel: 'loose',
            maxTextSize: 5000000,
            flowchart: {
                useMaxWidth: false,
                htmlLabels: true,
                curve: 'basis',
                nodeSpacing: 50,
                rankSpacing: 80,
                padding: 20
            },
            themeVariables: {
                // Стиль как в Obsidian
                fontSize: '16px',
                fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',

                // Фон диаграммы
                background: 'transparent',

                // Прямоугольные узлы (основные)
                primaryColor: '#d4edfc',
                primaryBorderColor: '#f89c2b',
                primaryTextColor: '#1a1a1a',

                // Вторичные узлы
                secondaryColor: '#ffe6cc',
                secondaryBorderColor: '#f89c2b',
                secondaryTextColor: '#1a1a1a',

                // Третичные узлы (ромбы/decision)
                tertiaryColor: '#cce5ff',
                tertiaryBorderColor: '#f89c2b',
                tertiaryTextColor: '#1a1a1a',

                // Линии и стрелки
                lineColor: '#666666',

                // Текст на линиях
                edgeLabelBackground: '#e8f4fc',

                // Узлы
                nodeBorder: '#f89c2b',
                nodeTextColor: '#1a1a1a',

                // Кластеры/subgraph
                clusterBkg: 'rgba(255,255,255,0.05)',
                clusterBorder: '#555555'
            }
        });
        console.log('Mermaid initialized');

    } catch (error) {
        console.error('Failed to load Mermaid:', error);
        showToast('Ошибка загрузки Mermaid. Проверьте интернет-соединение.', 'error');
        showLoading(false);
        return;
    }

    // === НАСТРОЙКА WEBSOCKET CALLBACKS ===
    setCallbacks({
        onInitial: async (code, mapping, waves, expanded) => {
            console.log('Received initial data from server');
            mermaidCode = code;
            nodeMapping = mapping;
            updateNodeMapping(mapping); // Для toggle sidebar

            // Обновляем список волн в панели
            if (waves) {
                updateWavesList(waves);
            }

            // Если есть сохранённое состояние expanded — отправляем запрос на фильтрацию
            const savedExpanded = getExpandedWaves();
            if (savedExpanded && savedExpanded.length > 0) {
                console.log('Applying saved wave filter:', savedExpanded);
                // Отправляем запрос на filtered диаграмму
                sendSetWaves(savedExpanded);
                // Диаграмма будет обновлена через onUpdate когда сервер ответит
            } else {
                // Показываем полную диаграмму
                try {
                    await renderDiagramFromServer(mermaid, mermaidCode, diagramContainer, nodeMapping);
                    showLoading(false);
                    showToast('Диаграмма загружена', 'success');
                } catch (error) {
                    console.error('Render error:', error);
                    showToast('Ошибка рендеринга: ' + error.message, 'error');
                    showLoading(false);
                }
            }
        },
        onUpdate: async (code, mapping, type, waves, expanded) => {
            console.log('BUG-2 v3: Diagram update:', type);

            // === ЗАЩИТА 1: Блокировка параллельных rerenderов ===
            // Если rerender уже идёт — просто обновляем данные без перерисовки
            if (rerenderInProgress) {
                console.log('BUG-2 v3: Skipping, rerender already in progress');
                mermaidCode = code;
                nodeMapping = mapping;
                return;
            }

            // === ЗАЩИТА 2: Игнорирование file_changed с тем же кодом ===
            // Это происходит когда File Watcher срабатывает сразу после нашего сохранения
            if (type === 'file_changed') {
                // Debounce: игнорировать file_changed сразу после save
                const timeSinceLastSave = Date.now() - lastSaveTime;
                if (timeSinceLastSave < FILE_CHANGED_DEBOUNCE_MS) {
                    console.log('BUG-2 v3: Debounce active, ignoring file_changed. ms:', timeSinceLastSave);
                    mermaidCode = code;
                    nodeMapping = mapping;
                    return;
                }

                // Пропускаем если код не изменился (дубликат события)
                if (code === lastProcessedMermaidCode) {
                    console.log('BUG-2 v3: Duplicate code, skipping rerender');
                    return;
                }
            }

            // === ЗАЩИТА 3: Установить lastSaveTime ДО rerender ===
            // Чтобы file_changed, который придёт ПОЗЖЕ, был проигнорирован
            if (type === 'node_saved' || type === 'algorithm_saved') {
                lastSaveTime = Date.now();
                console.log('BUG-2 v3: Set lastSaveTime BEFORE rerender:', lastSaveTime);
            }

            // НОВОЕ: Обновляем список волн если пришёл
            if (waves) {
                updateWavesList(waves);
            }

            // НОВОЕ: Синхронизируем expanded состояние если пришло с сервера
            // (только для diagram_filtered чтобы не перезаписывать локальное состояние при других типах)
            if (type === 'diagram_filtered' && expanded) {
                setExpandedWaves(expanded);
            }

            // Обновляем глобальное состояние
            mermaidCode = code;
            nodeMapping = mapping;
            lastProcessedMermaidCode = code;
            updateNodeMapping(mapping);

            // Получаем текущий редактируемый узел для сохранения позиции
            const editNode = getCurrentEditNode();
            const focusNodeId = editNode ? editNode.mermaidId : null;

            try {
                // === ГЛАВНЫЙ RERENDER С БЛОКИРОВКОЙ ===
                rerenderInProgress = true;
                await rerenderDiagram(mermaid, mermaidCode, diagramContainer, nodeMapping, focusNodeId);

                if (type === 'node_saved' || type === 'algorithm_saved') {
                    notifySaved();
                }

                // НОВОЕ: Скрываем loading после diagram_filtered
                if (type === 'diagram_filtered') {
                    showLoading(false);
                }
            } catch (error) {
                console.error('Re-render error:', error);
                showLoading(false);
            } finally {
                // Снимаем блокировку в любом случае
                rerenderInProgress = false;
            }
        },
        onErr: (message) => {
            showToast(message, 'error');
            updateSaveStatus('error');
        }
    });

    // Подключаемся к WebSocket
    connectWebSocket(connectionStatus);

    // === EVENT LISTENERS ===
    // Перенесено из index.html (строки 1972-2099)

    // Zoom controls
    zoomInBtn.addEventListener('click', () => {
        zoomIn();
        updateZoomIndicator(zoomIndicator);
    });

    zoomOutBtn.addEventListener('click', () => {
        zoomOut();
        updateZoomIndicator(zoomIndicator);
    });

    fitBtn.addEventListener('click', () => {
        fitToScreen();
        updateZoomIndicator(zoomIndicator);
    });

    resetBtn.addEventListener('click', () => {
        resetZoom();
        updateZoomIndicator(zoomIndicator);
    });

    // Fullscreen
    fullscreenBtn.addEventListener('click', () => {
        if (!document.fullscreenElement) {
            viewScreen.requestFullscreen().catch(() => {
                showToast('Не удалось войти в полноэкранный режим', 'error');
            });
        } else {
            document.exitFullscreen();
        }
    });

    document.addEventListener('fullscreenchange', () => {
        const instance = getPanZoomInstance();
        if (instance) {
            setTimeout(() => {
                resize();
                fitToScreen();
                updateZoomIndicator(zoomIndicator);
            }, 100);
        }
    });

    // Search button
    searchBtn.addEventListener('click', () => {
        openSearch(searchPanel, searchInput);
    });

    // Sidebar toggle button
    sidebarToggleBtn.addEventListener('click', () => {
        const success = toggleSidebar();
        if (!success) {
            showToast('Сначала выберите узел на диаграмме', 'info');
        }
    });

    // Callback для обновления состояния кнопки toggle
    setOnSidebarToggle((isOpen) => {
        sidebarToggleBtn.classList.toggle('active', isOpen);
    });

    // Search input
    let searchDebounceTimer = null;
    searchInput.addEventListener('input', (e) => {
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = setTimeout(() => {
            searchInDiagram(e.target.value, diagramContainer, searchCounter, searchPrevBtn, searchNextBtn);
        }, 150);
    });

    searchNextBtn.addEventListener('click', () => {
        nextSearchResult(diagramContainer, searchCounter, searchPrevBtn, searchNextBtn);
    });

    searchPrevBtn.addEventListener('click', () => {
        prevSearchResult(diagramContainer, searchCounter, searchPrevBtn, searchNextBtn);
    });

    searchCloseBtn.addEventListener('click', () => {
        closeSearch(searchPanel, searchInput, searchCounter);
    });

    searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            e.preventDefault();
            if (e.shiftKey) {
                prevSearchResult(diagramContainer, searchCounter, searchPrevBtn, searchNextBtn);
            } else {
                nextSearchResult(diagramContainer, searchCounter, searchPrevBtn, searchNextBtn);
            }
        } else if (e.key === 'Escape') {
            closeSearch(searchPanel, searchInput, searchCounter);
        }
    });

    // Keyboard shortcuts
    // Перенесено из index.html (строки 2070-2091)
    document.addEventListener('keydown', (e) => {
        // Cmd+F — открыть поиск
        if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
            e.preventDefault();
            openSearch(searchPanel, searchInput);
        }

        // Cmd+S — сохранить (в ручном режиме)
        if ((e.ctrlKey || e.metaKey) && e.key === 's') {
            e.preventDefault();
            if (getSaveMode() === 'manual' && isSidebarOpen()) {
                saveCurrentNode();
                showToast('Сохранено', 'success');
            }
        }

        // Escape — закрыть поиск (sidebar обрабатывается в sidebar.js)
        if (e.key === 'Escape' && searchPanel.classList.contains('show')) {
            closeSearch(searchPanel, searchInput, searchCounter);
        }
    });

    // Window resize
    // Перенесено из index.html (строки 2093-2099)
    window.addEventListener('resize', () => {
        resize();
        updateZoomIndicator(zoomIndicator);
    });

    console.log('Mermaid Diagram Editor v2: Ready!');
})();
