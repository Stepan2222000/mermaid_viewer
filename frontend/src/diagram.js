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

// === BUG-2 v3: Вспомогательные функции для надёжного восстановления позиции ===

/**
 * Ждёт пока SVG будет полностью готова (layout рассчитан, элементы доступны)
 * Использует requestAnimationFrame вместо фиксированного timeout
 */
function waitForSVGReady(svgElement, maxWait = 2000) {
    // Упрощённая версия: просто ждём 100ms для стабилизации layout
    // requestAnimationFrame может не работать корректно в некоторых контекстах
    return new Promise((resolve) => {
        console.log('BUG-2 v3: waitForSVGReady - using simple 100ms delay');
        setTimeout(() => {
            const rect = svgElement.getBoundingClientRect();
            const nodeCount = svgElement.querySelectorAll('g.node').length;
            console.log('BUG-2 v3: SVG ready after 100ms. Size:', rect.width + 'x' + rect.height, ', nodeCount:', nodeCount);
            resolve(true);
        }, 100);
    });
}

/**
 * Надёжный поиск узла по mermaidId с несколькими стратегиями
 */
function findNodeByMermaidId(svgElement, mermaidId) {
    if (!svgElement || !mermaidId) return null;
    const nodes = svgElement.querySelectorAll('g.node');

    for (const node of nodes) {
        const fullId = node.id || '';

        // Стратегия 1: data-атрибут (если был установлен в setupNodeClickHandlers)
        if (node.dataset.mermaidId === mermaidId) {
            return node;
        }

        // Стратегия 2: Точное совпадение паттерна flowchart-{ID}-{N}
        const match = fullId.match(/^flowchart-(.+)-(\d+)$/);
        if (match && match[1] === mermaidId) {
            return node;
        }

        // Стратегия 3: ID как подстрока (fallback)
        if (fullId.includes(mermaidId)) {
            return node;
        }
    }
    return null;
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
// BUG-2 FIX v3: Полностью переписанный алгоритм с надёжным восстановлением позиции
export async function rerenderDiagram(mermaid, mermaidCode, diagramContainer, nodeMapping, focusNodeId = null) {
    if (!mermaid || !mermaidCode) return;

    // === ШАГ 1: Сохраняем состояние ===
    let savedState = null;

    if (panZoomInstance) {
        savedState = {
            zoom: panZoomInstance.getZoom(),
            pan: panZoomInstance.getPan(),  // fallback на абсолютную позицию
            nodeScreenPos: null
        };

        // Node-relative позиционирование (приоритет)
        if (focusNodeId) {
            const svgElement = diagramContainer.querySelector('svg');
            const node = findNodeByMermaidId(svgElement, focusNodeId);
            if (node) {
                const rect = node.getBoundingClientRect();
                savedState.nodeScreenPos = {
                    id: focusNodeId,
                    x: rect.left + rect.width / 2,
                    y: rect.top + rect.height / 2
                };
                console.log('BUG-2 v3: Saved node screen pos:', JSON.stringify(savedState.nodeScreenPos));
            } else {
                console.log('BUG-2 v3: Node not found for save, will use absolute pan fallback');
            }
        }
    }

    // === ШАГ 2: Уничтожаем старый panZoom ===
    if (panZoomInstance) {
        panZoomInstance.destroy();
        panZoomInstance = null;
    }

    // === ШАГ 3: Рендерим новую SVG ===
    try {
        diagramContainer.innerHTML = '';
        const id = 'mermaid-' + (++renderCount);

        console.log('BUG-2 v3: Starting mermaid.render...');
        const { svg } = await mermaid.render(id, mermaidCode);
        console.log('BUG-2 v3: mermaid.render DONE, svg length:', svg ? svg.length : 0);

        diagramContainer.innerHTML = svg;

        const svgElement = diagramContainer.querySelector('svg');
        console.log('BUG-2 v3: svgElement found:', !!svgElement);

        // === ШАГ 4: Ждём готовности SVG (вместо setTimeout 50ms) ===
        console.log('BUG-2 v3: Waiting for SVG ready...');
        await waitForSVGReady(svgElement);
        console.log('BUG-2 v3: SVG ready DONE');

        // === ШАГ 5: Инициализируем panZoom ===
        const skipFit = savedState !== null;
        setupPanZoom(diagramContainer, null, skipFit);

        // === ШАГ 6: Восстанавливаем позицию ===
        if (savedState && panZoomInstance) {
            console.log('BUG-2 v3: === RESTORE START ===');
            console.log('BUG-2 v3: savedState.zoom:', savedState.zoom);
            console.log('BUG-2 v3: savedState.pan:', JSON.stringify(savedState.pan));
            console.log('BUG-2 v3: savedState.nodeScreenPos:', JSON.stringify(savedState.nodeScreenPos));

            // ШАГ 1: Применяем zoom и СРАЗУ восстанавливаем savedPan
            // zoom() меняет pan автоматически, поэтому нужно восстановить его
            panZoomInstance.zoom(savedState.zoom);
            console.log('BUG-2 v3: After zoom, pan changed to:', JSON.stringify(panZoomInstance.getPan()));

            panZoomInstance.pan(savedState.pan);
            console.log('BUG-2 v3: Restored savedPan:', JSON.stringify(savedState.pan));

            // КРИТИЧНО: Ждём 2 frame чтобы браузер применил pan перед измерением позиции
            await new Promise(resolve => {
                requestAnimationFrame(() => {
                    requestAnimationFrame(resolve);
                });
            });
            console.log('BUG-2 v3: Waited for 2 frames after pan');

            let restored = false;

            // ШАГ 2: Node-relative коррекция (для компенсации изменения layout)
            if (savedState.nodeScreenPos) {
                const newNode = findNodeByMermaidId(svgElement, savedState.nodeScreenPos.id);
                console.log('BUG-2 v3: Found node:', newNode ? newNode.id : 'NOT FOUND');

                if (newNode) {
                    const newRect = newNode.getBoundingClientRect();
                    console.log('BUG-2 v3: newRect:', JSON.stringify({ left: newRect.left, top: newRect.top, width: newRect.width, height: newRect.height }));

                    const newNodeCenterX = newRect.left + newRect.width / 2;
                    const newNodeCenterY = newRect.top + newRect.height / 2;
                    console.log('BUG-2 v3: newNodeCenter:', JSON.stringify({ x: newNodeCenterX, y: newNodeCenterY }));
                    console.log('BUG-2 v3: savedNodeCenter:', JSON.stringify({ x: savedState.nodeScreenPos.x, y: savedState.nodeScreenPos.y }));

                    // delta = где должен быть - где сейчас
                    const deltaX = savedState.nodeScreenPos.x - newNodeCenterX;
                    const deltaY = savedState.nodeScreenPos.y - newNodeCenterY;
                    console.log('BUG-2 v3: screenDelta:', JSON.stringify({ deltaX, deltaY }));

                    // Конвертируем экранные координаты в SVG координаты
                    const zoom = savedState.zoom;
                    const svgDeltaX = deltaX / zoom;
                    const svgDeltaY = deltaY / zoom;
                    console.log('BUG-2 v3: svgDelta (screenDelta/zoom):', JSON.stringify({ svgDeltaX, svgDeltaY }));

                    // Применяем коррекцию к savedPan (не к текущему!)
                    // ИСПРАВЛЕНИЕ: минус вместо плюс!
                    // Если узел сдвинулся вправо (delta < 0), нужно увеличить pan (сдвинуть SVG вправо)
                    const newPan = {
                        x: savedState.pan.x - svgDeltaX,
                        y: savedState.pan.y - svgDeltaY
                    };
                    console.log('BUG-2 v3: newPan = savedPan - svgDelta:', JSON.stringify(newPan));

                    panZoomInstance.pan(newPan);
                    console.log('BUG-2 v3: Final pan:', JSON.stringify(panZoomInstance.getPan()));

                    restored = true;
                    console.log('BUG-2 v3: Node-relative restore OK');
                }
            }

            // Fallback: если узел не найден, savedPan уже восстановлен выше
            if (!restored) {
                console.log('BUG-2 v3: Node not found, using savedPan only');
            }
            console.log('BUG-2 v3: === RESTORE END ===');
        }

        setupNodeClickHandlers(diagramContainer, nodeMapping);
        console.log('Diagram re-rendered', focusNodeId ? 'with focus on ' + focusNodeId : '');

    } catch (error) {
        console.error('Re-render error:', error);
    }
}

// Перенесено из index.html (строки 1213-1266)
// ИСПРАВЛЕНО: упрощена логика инициализации, добавлен автоматический fit
// ИСПРАВЛЕНИЕ BUG-2: добавлен параметр skipInitialFit для сохранения позиции при перерендере
export function setupPanZoom(diagramContainer, zoomIndicatorEl = null, skipInitialFit = false) {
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
    // UI-3: Коэффициент для замедления pan (0.5 = в 2 раза медленнее)
    const SCROLL_SENSITIVITY = 0.5;

    svgElement.addEventListener('wheel', (e) => {
        e.preventDefault();
        if (e.ctrlKey || e.metaKey) {
            const zoomFactor = e.deltaY > 0 ? 0.95 : 1.05;
            panZoomInstance.zoomBy(zoomFactor);
        } else {
            const pan = panZoomInstance.getPan();
            panZoomInstance.pan({
                x: pan.x - e.deltaX * SCROLL_SENSITIVITY,
                y: pan.y - e.deltaY * SCROLL_SENSITIVITY
            });
        }
        updateZoomIndicator(zoomIndicatorEl);
    }, { passive: false });

    // ИСПРАВЛЕНО: Простой fit + center для начального отображения
    // ИСПРАВЛЕНИЕ BUG-2: пропускаем fit/center при перерендере для сохранения позиции
    if (!skipInitialFit) {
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
        console.log('Pan-zoom initialized with fit, realZoom:', realZoom);
    } else {
        console.log('Pan-zoom initialized, skipped fit (preserving position)');
    }

    updateZoomIndicator(zoomIndicatorEl);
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

// ИСПРАВЛЕНИЕ BUG-2: Центрирование на конкретном узле по mermaidId
export function centerOnNode(mermaidId, diagramContainer) {
    if (!panZoomInstance || !mermaidId || !diagramContainer) return false;

    const svgElement = diagramContainer.querySelector('svg');
    if (!svgElement) return false;

    // Находим узел по mermaidId
    const nodes = svgElement.querySelectorAll('g.node');
    let targetNode = null;

    for (const node of nodes) {
        const fullId = node.id || '';
        const nodeId = fullId.replace(/^flowchart-/, '').replace(/-\d+$/, '');
        if (nodeId === mermaidId) {
            targetNode = node;
            break;
        }
    }

    if (!targetNode) return false;

    // Получаем позицию узла и контейнера
    const nodeRect = targetNode.getBoundingClientRect();
    const containerRect = diagramContainer.getBoundingClientRect();

    // Центр узла на экране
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

    console.log('Centered on node:', mermaidId);
    return true;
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
