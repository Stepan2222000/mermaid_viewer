// === DIAGRAM MODULE ===
// Перенесено из index.html (строки 1107-1266, 1567-1702)

let panZoomInstance = null;
let renderCount = 0;

// Состояние поиска (перенесено из строк 1003-1006)
let searchResults = [];
let currentSearchIndex = -1;
let highlightedElements = [];

// ИСПРАВЛЕНИЕ: Сохраняем ссылки на DOM элементы для поиска
let searchDiagramContainer = null;
let searchCounterEl = null;
let searchPrevBtnEl = null;
let searchNextBtnEl = null;

// Callbacks
let onNodeClick = null;

export function setOnNodeClick(callback) {
    onNodeClick = callback;
}

export function getPanZoomInstance() {
    return panZoomInstance;
}

// === РЕНДЕРИНГ ДИАГРАММЫ ===
// Перенесено из index.html (строки 1127-1173)
export async function renderDiagramFromServer(mermaid, mermaidCode, diagramContainer, nodeMapping) {
    if (!mermaid) {
        throw new Error('Mermaid не загружен');
    }

    try {
        if (panZoomInstance) {
            panZoomInstance.destroy();
            panZoomInstance = null;
        }

        diagramContainer.innerHTML = '';
        const id = 'mermaid-' + (++renderCount);

        // Используем код напрямую (он уже от сервера)
        let codeToRender = mermaidCode;

        console.log('Rendering server diagram...');
        const { svg } = await mermaid.render(id, codeToRender);
        diagramContainer.innerHTML = svg;

        await new Promise(resolve => setTimeout(resolve, 100));
        setupPanZoom(diagramContainer);
        setupNodeClickHandlers(diagramContainer, nodeMapping);

        console.log('Server diagram rendered successfully');
        return true;

    } catch (error) {
        console.error('Render error:', error);
        throw error;
    }
}

// Перенесено из index.html (строки 1175-1211)
export async function rerenderDiagram(mermaid, mermaidCode, diagramContainer, nodeMapping) {
    if (!mermaid || !mermaidCode) return;

    // Сохраняем текущий зум и позицию
    let savedZoom = 1;
    let savedPan = { x: 0, y: 0 };
    if (panZoomInstance) {
        savedZoom = panZoomInstance.getZoom();
        savedPan = panZoomInstance.getPan();
        panZoomInstance.destroy();
        panZoomInstance = null;
    }

    try {
        diagramContainer.innerHTML = '';
        const id = 'mermaid-' + (++renderCount);

        const { svg } = await mermaid.render(id, mermaidCode);
        diagramContainer.innerHTML = svg;

        await new Promise(resolve => setTimeout(resolve, 50));
        setupPanZoom(diagramContainer);

        // Восстанавливаем зум и позицию
        if (panZoomInstance) {
            panZoomInstance.zoom(savedZoom);
            panZoomInstance.pan(savedPan);
        }

        setupNodeClickHandlers(diagramContainer, nodeMapping);
        console.log('Diagram re-rendered with preserved position');

    } catch (error) {
        console.error('Re-render error:', error);
    }
}

// Перенесено из index.html (строки 1213-1266)
// ИСПРАВЛЕНО: упрощена логика инициализации, добавлен автоматический fit
export function setupPanZoom(diagramContainer, zoomIndicatorEl = null) {
    const svgElement = diagramContainer.querySelector('svg');
    if (!svgElement) return;

    svgElement.style.width = '100%';
    svgElement.style.height = '100%';

    panZoomInstance = svgPanZoom(svgElement, {
        zoomEnabled: true,
        controlIconsEnabled: false,
        fit: false,  // Отключаем автоматический fit - сделаем вручную
        center: false,
        minZoom: 0.001,  // Уменьшено для огромных диаграмм
        maxZoom: 100,
        zoomScaleSensitivity: 0.3,
        mouseWheelZoomEnabled: false,
        preventMouseEventsDefault: true,
        onZoom: () => updateZoomIndicator(zoomIndicatorEl),
        onPan: () => updateZoomIndicator(zoomIndicatorEl)
    });

    // Custom wheel handler (перенесено из строк 1234-1248)
    svgElement.addEventListener('wheel', (e) => {
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) {
            const zoomFactor = e.deltaY > 0 ? 0.95 : 1.05;
            panZoomInstance.zoomBy(zoomFactor);
        } else {
            const pan = panZoomInstance.getPan();
            panZoomInstance.pan({
                x: pan.x - e.deltaX,
                y: pan.y - e.deltaY
            });
        }
        updateZoomIndicator(zoomIndicatorEl);
    }, { passive: false });

    // ИСПРАВЛЕНО: Простой fit + center для начального отображения
    // Вместо сложной логики "умного зума" - просто вписываем диаграмму
    panZoomInstance.fit();
    panZoomInstance.center();

    // Для очень больших диаграмм немного увеличиваем масштаб
    // чтобы узлы были видны
    const sizes = panZoomInstance.getSizes();
    const realZoom = sizes.realZoom;
    const MIN_VISIBLE_ZOOM = 0.05;  // Минимальный зум чтобы было хоть что-то видно

    if (realZoom < MIN_VISIBLE_ZOOM) {
        // Увеличиваем до минимального видимого уровня
        const targetZoom = MIN_VISIBLE_ZOOM / realZoom;
        panZoomInstance.zoom(targetZoom);
        panZoomInstance.center();
    }

    updateZoomIndicator(zoomIndicatorEl);
    console.log('Pan-zoom initialized, realZoom:', realZoom);
}

// === ОБРАБОТЧИКИ КЛИКОВ НА УЗЛАХ ===
// Перенесено из index.html (строки 1268-1297)
// ИЗМЕНЕНИЕ: dblclick → click (по требованию пользователя)
export function setupNodeClickHandlers(diagramContainer, nodeMapping) {
    const svgElement = diagramContainer.querySelector('svg');
    if (!svgElement) return;

    // Находим все узлы
    const nodes = svgElement.querySelectorAll('g.node');
    nodes.forEach(node => {
        // Извлекаем Mermaid ID из id элемента
        // Формат: "flowchart-ALGORITHM_STEP-0"
        const fullId = node.id || '';
        const mermaidId = fullId.replace(/^flowchart-/, '').replace(/-\d+$/, '');

        if (mermaidId && nodeMapping[mermaidId]) {
            node.classList.add('node-editable');
            node.dataset.mermaidId = mermaidId;

            // ИЗМЕНЕНО: Single-click для редактирования (было dblclick)
            node.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (onNodeClick) {
                    onNodeClick(mermaidId);
                }
            });
        }
    });

    console.log('Node click handlers set up for', Object.keys(nodeMapping).length, 'nodes');
}

// === ZOOM CONTROLS ===
export function updateZoomIndicator(zoomIndicatorEl) {
    if (panZoomInstance && zoomIndicatorEl) {
        const zoom = panZoomInstance.getZoom();
        zoomIndicatorEl.textContent = Math.round(zoom * 100) + '%';
    }
}

export function zoomIn() {
    if (panZoomInstance) {
        panZoomInstance.zoomIn();
    }
}

export function zoomOut() {
    if (panZoomInstance) {
        panZoomInstance.zoomOut();
    }
}

export function fitToScreen() {
    if (panZoomInstance) {
        panZoomInstance.fit();
        panZoomInstance.center();
    }
}

export function resetZoom() {
    if (panZoomInstance) {
        panZoomInstance.resetZoom();
        panZoomInstance.center();
    }
}

export function resize() {
    if (panZoomInstance) {
        panZoomInstance.resize();
    }
}

// === ФУНКЦИИ ПОИСКА ===
// Перенесено из index.html (строки 1567-1702)

export function openSearch(searchPanelEl, searchInputEl) {
    searchPanelEl.classList.add('show');
    searchInputEl.focus();
    searchInputEl.select();
}

export function closeSearch(searchPanelEl, searchInputEl, searchCounterEl) {
    searchPanelEl.classList.remove('show');
    clearSearchHighlights();
    searchInputEl.value = '';
    searchResults = [];
    currentSearchIndex = -1;
    updateSearchCounter(searchCounterEl);
}

function clearSearchHighlights() {
    highlightedElements.forEach(el => {
        el.classList.remove('search-highlight', 'search-highlight-current');
    });
    highlightedElements = [];
}

export function updateSearchCounter(searchCounterEl, searchPrevBtn = null, searchNextBtn = null) {
    if (searchResults.length === 0) {
        searchCounterEl.textContent = '0/0';
    } else {
        searchCounterEl.textContent = `${currentSearchIndex + 1}/${searchResults.length}`;
    }
    if (searchPrevBtn) searchPrevBtn.disabled = searchResults.length === 0;
    if (searchNextBtn) searchNextBtn.disabled = searchResults.length === 0;
}

export function searchInDiagram(query, diagramContainer, counterEl, prevBtn, nextBtn) {
    // ИСПРАВЛЕНИЕ: Сохраняем ссылки на DOM элементы в модульных переменных
    searchDiagramContainer = diagramContainer;
    searchCounterEl = counterEl;
    searchPrevBtnEl = prevBtn;
    searchNextBtnEl = nextBtn;

    clearSearchHighlights();
    searchResults = [];
    currentSearchIndex = -1;

    if (!query || query.trim().length === 0) {
        updateSearchCounterInternal();
        return;
    }

    const lowerQuery = query.toLowerCase();
    const svg = diagramContainer.querySelector('svg');
    if (!svg) return;

    // Ищем во всех текстовых элементах
    const textElements = svg.querySelectorAll('text, tspan, foreignObject span, foreignObject div');
    textElements.forEach(el => {
        const text = el.textContent || '';
        if (text.toLowerCase().includes(lowerQuery)) {
            // Находим родительский узел (rect, polygon, circle и т.д.)
            let node = el.closest('g.node, g.cluster, g.edgeLabel');
            if (node) {
                // Проверяем, не добавлен ли уже этот узел
                if (!searchResults.includes(node)) {
                    searchResults.push(node);
                }
            }
        }
    });

    if (searchResults.length > 0) {
        currentSearchIndex = 0;
        highlightResults();
        navigateToResultInternal(0);
    }

    updateSearchCounterInternal();
}

function highlightResults() {
    clearSearchHighlights();
    searchResults.forEach((node, index) => {
        // Подсвечиваем shape элементы внутри узла
        const shapes = node.querySelectorAll('rect, polygon, circle, ellipse, path');
        shapes.forEach(shape => {
            if (index === currentSearchIndex) {
                shape.classList.add('search-highlight-current');
            } else {
                shape.classList.add('search-highlight');
            }
            highlightedElements.push(shape);
        });
    });
}

// ИСПРАВЛЕНИЕ: Внутренняя функция обновления счётчика (использует сохранённые ссылки)
function updateSearchCounterInternal() {
    if (searchResults.length === 0) {
        if (searchCounterEl) searchCounterEl.textContent = '0/0';
    } else {
        if (searchCounterEl) searchCounterEl.textContent = `${currentSearchIndex + 1}/${searchResults.length}`;
    }
    if (searchPrevBtnEl) searchPrevBtnEl.disabled = searchResults.length === 0;
    if (searchNextBtnEl) searchNextBtnEl.disabled = searchResults.length === 0;
}

// ИСПРАВЛЕНИЕ: Внутренняя функция навигации (использует сохранённые ссылки)
function navigateToResultInternal(index) {
    if (searchResults.length === 0) return;

    // Обновляем индекс с циклическим переходом
    if (index < 0) index = searchResults.length - 1;
    if (index >= searchResults.length) index = 0;
    currentSearchIndex = index;

    highlightResults();
    updateSearchCounterInternal();

    // Центрируем вид на найденном элементе
    const node = searchResults[currentSearchIndex];
    if (!node || !panZoomInstance || !searchDiagramContainer) return;

    // Используем getBoundingClientRect для надёжного определения позиции
    const nodeRect = node.getBoundingClientRect();
    const containerRect = searchDiagramContainer.getBoundingClientRect();

    // Центр элемента на экране
    const nodeCenterX = nodeRect.left + nodeRect.width / 2;
    const nodeCenterY = nodeRect.top + nodeRect.height / 2;

    // Центр контейнера на экране
    const containerCenterX = containerRect.left + containerRect.width / 2;
    const containerCenterY = containerRect.top + containerRect.height / 2;

    // Разница - насколько нужно сдвинуть pan
    const deltaX = containerCenterX - nodeCenterX;
    const deltaY = containerCenterY - nodeCenterY;

    // Текущий pan
    const currentPan = panZoomInstance.getPan();

    // Применяем pan
    panZoomInstance.pan({
        x: currentPan.x + deltaX,
        y: currentPan.y + deltaY
    });
}

// Публичные функции для совместимости (делегируют к внутренним)
export function navigateToResult(index, diagramContainer, counterEl, prevBtn, nextBtn) {
    // Если переданы аргументы - сохраняем их
    if (diagramContainer) searchDiagramContainer = diagramContainer;
    if (counterEl) searchCounterEl = counterEl;
    if (prevBtn) searchPrevBtnEl = prevBtn;
    if (nextBtn) searchNextBtnEl = nextBtn;
    navigateToResultInternal(index);
}

export function nextSearchResult(diagramContainer, searchCounterEl, searchPrevBtn, searchNextBtn) {
    navigateToResultInternal(currentSearchIndex + 1);
}

export function prevSearchResult(diagramContainer, searchCounterEl, searchPrevBtn, searchNextBtn) {
    navigateToResultInternal(currentSearchIndex - 1);
}
