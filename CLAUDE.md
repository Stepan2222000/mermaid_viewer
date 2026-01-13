# Mermaid Diagram Editor v2

Интерактивный редактор Mermaid диаграмм с двусторонней синхронизацией YAML.

---

## Архитектура

```
┌─────────────────────────────────────────────────────────────────┐
│                    backend/ (FastAPI)                            │
│                                                                  │
│  algorithms.yaml ──▶ generate_flowchart.py ──▶ Mermaid + маппинг│
│        ▲                                              │          │
│        │ ruamel.yaml                                  │          │
│        │                                              ▼          │
│        └──────────── WebSocket ◀──────────────────────┘          │
│                         ▲                                        │
│  File Watcher ──────────┘                                        │
└─────────────────────────────────────────────────────────────────┘
                              ▲
                              │ HTTP + WebSocket
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    frontend/ (Vite)                              │
│                                                                  │
│  Диаграмма ──▶ Клик на узел ──▶ Sidebar редактор               │
│       ▲                              │                           │
│       │ (можно скроллить)            ▼                           │
│       └──────── Автосохранение на сервер ────────────────────────│
└─────────────────────────────────────────────────────────────────┘
```

---

## Структура проекта

```
mermaid/
├── backend/                     # Python FastAPI сервер
│   ├── server.py                # Точка входа, main()
│   ├── config.py                # Конфигурация и глобальные переменные
│   ├── yaml_ops.py              # YAML операции (load/save/mapping)
│   ├── node_update.py           # Обновление узлов в YAML
│   ├── watcher.py               # File Watcher для изменений YAML
│   ├── routes.py                # HTTP endpoints (API)
│   ├── websocket_handler.py     # WebSocket синхронизация
│   └── requirements.txt         # Python зависимости
│
├── frontend/                    # Vite frontend
│   ├── index.html               # Основной HTML
│   ├── package.json             # npm зависимости
│   ├── vite.config.js           # Конфигурация Vite (proxy)
│   └── src/
│       ├── main.js              # Точка входа, инициализация
│       ├── diagram.js           # Pan/zoom/search диаграммы
│       ├── sidebar.js           # Sidebar редактор узлов
│       ├── websocket.js         # WebSocket клиент
│       └── styles/
│           ├── main.css         # Базовые стили, переменные
│           ├── diagram.css      # Стили диаграммы
│           └── sidebar.css      # Стили sidebar
│
└── .claude/our/                 # Данные и генератор
    ├── algorithms.yaml          # Источник данных (редактируемый)
    └── generate_flowchart.py    # Генератор Mermaid кода
```

---

## Backend (Python FastAPI)

### `backend/server.py` — Точка входа
**Размер:** ~120 строк | **Зависимости:** config, yaml_ops, watcher, routes, websocket_handler

**Функции:**
- `main()` — запуск сервера, инициализация компонентов

**Что делает:**
1. Парсит аргументы командной строки
2. Настраивает CORS для dev-режима (Vite на :5173)
3. Загружает YAML файл
4. Запускает File Watcher
5. Запускает uvicorn сервер

**Запуск:**
```bash
cd backend
python server.py --yaml ../.claude/our/algorithms.yaml --port 8080 --dev
```

---

### `backend/config.py` — Конфигурация
**Размер:** ~65 строк

**Экспорты:**
- `app` — FastAPI instance
- `yaml_handler` — ruamel.yaml с сохранением комментариев
- `yaml_path`, `yaml_data` — текущий путь и данные YAML
- `connected_clients` — Set WebSocket клиентов
- `file_observer` — watchdog Observer
- `dev_mode`, `debounce_ms` — настройки
- `parse_args()` — парсер CLI аргументов
- `generate_mermaid`, `make_node_id` — импорты из generate_flowchart.py

**Аргументы CLI:**
| Аргумент | По умолчанию | Описание |
|----------|--------------|----------|
| `--yaml`, `-y` | (required) | Путь к YAML файлу |
| `--port`, `-p` | 8080 | Порт сервера |
| `--host` | 127.0.0.1 | Хост сервера |
| `--dev` | false | Dev режим (CORS для Vite) |
| `--no-browser` | false | Не открывать браузер |
| `--watch-debounce` | 500 | Debounce для File Watcher (мс) |

---

### `backend/yaml_ops.py` — YAML операции
**Размер:** ~150 строк

**Функции:**
- `load_yaml_file()` → загрузить YAML с сохранением структуры
- `save_yaml_file()` → сохранить YAML с комментариями
- `generate_mapping()` → Dict[mermaid_id → node_data]
- `get_diagram_data()` → {success, mermaid, mapping, yaml_path}

**Формат маппинга:**
```python
{
    "ALGORITHM_STEP": {
        "type": "step" | "algorithm",
        "algorithm": "algorithm-name",
        "step": "step-name",  # только для type=step
        "path": "algorithm/step",
        "data": {
            "title": "...",
            "description": "...",
            "task": "2.3",
            "pack": "pack-name",
            "type": "process",
            "impl": "...",
            "docs": [...],
            "flow": [...]
        }
    }
}
```

---

### `backend/node_update.py` — Обновление узлов
**Размер:** ~120 строк

**Функции:**
- `update_step_data(algorithm, step, data)` → bool
- `update_algorithm_data(algorithm, data)` → bool

**Особенности:**
- Использует `LiteralScalarString` для многострочного текста (сохраняет `|` в YAML)
- Парсит flow обратно в формат YAML: `"step: \"условие\""` → `{step: condition}`
- Удаляет пустые поля (impl, docs) вместо сохранения пустых значений

---

### `backend/watcher.py` — File Watcher
**Размер:** ~100 строк

**Классы:**
- `YAMLFileHandler(FileSystemEventHandler)` — обработчик изменений файла

**Функции:**
- `notify_file_changed()` — async, уведомляет всех WebSocket клиентов

**Особенности:**
- Debounce: игнорирует события чаще чем `debounce_ms`
- При изменении YAML: перезагружает данные и отправляет `file_changed` всем клиентам
- При ошибке парсинга: отправляет `yaml_error`

---

### `backend/routes.py` — HTTP endpoints
**Размер:** ~130 строк

**Функция:** `setup_routes(app, SCRIPT_DIR)`

**Endpoints:**
| Метод | URL | Описание |
|-------|-----|----------|
| GET | `/` | В dev: JSON сообщение, в prod: index.html |
| GET | `/api/diagram` | Данные диаграммы (mermaid + mapping) |
| PUT | `/api/node/{algorithm}/{step}` | Обновить step узел |
| PUT | `/api/algorithm/{algorithm}` | Обновить algorithm overview |

**Формат ответа `/api/diagram`:**
```json
{
    "success": true,
    "mermaid": "flowchart TD\n...",
    "mapping": {...},
    "yaml_path": "/path/to/algorithms.yaml"
}
```

---

### `backend/websocket_handler.py` — WebSocket
**Размер:** ~100 строк

**Функция:** `setup_websocket(app)`

**WebSocket endpoint:** `/ws`

**Сообщения от сервера:**
| type | Когда | Данные |
|------|-------|--------|
| `initial` | При подключении | mermaid, mapping |
| `node_saved` | После save_node | mermaid, mapping, path |
| `algorithm_saved` | После save_algorithm | mermaid, mapping, path |
| `file_changed` | Изменение YAML | mermaid, mapping |
| `yaml_error` | Ошибка парсинга | message |
| `error` | Ошибка операции | message |
| `pong` | Ответ на ping | — |

**Сообщения от клиента:**
| type | Данные |
|------|--------|
| `save_node` | algorithm, step, data |
| `save_algorithm` | algorithm, data |
| `ping` | — |

---

### `backend/requirements.txt` — Зависимости
```
fastapi>=0.100.0      # Web framework
uvicorn>=0.23.0       # ASGI сервер
websockets>=11.0      # WebSocket поддержка
ruamel.yaml>=0.17.0   # YAML с сохранением комментариев
watchdog>=3.0.0       # File Watcher
pyyaml>=6.0           # Совместимость с generate_flowchart.py
```

---

## Frontend (Vite)

### `frontend/index.html` — HTML структура
**Размер:** ~115 строк

**Структура DOM:**
```
body
├── #viewScreen              # Контейнер диаграммы
│   ├── #diagramContainer    # SVG диаграмма
│   ├── .controls-panel      # Кнопки зума
│   └── .search-panel        # Панель поиска
├── #sidebar                 # Sidebar редактор
│   ├── .sidebar-header      # Заголовок + кнопка закрытия
│   ├── .sidebar-body        # Контент формы
│   └── .sidebar-footer      # Индикатор сохранения
├── #toast                   # Уведомления
├── #loadingOverlay          # Спиннер загрузки
└── #connectionStatus        # Статус WebSocket
```

**Внешние зависимости:**
- JetBrains Mono (Google Fonts)
- svg-pan-zoom (CDN)
- Mermaid (динамически из CDN)

---

### `frontend/vite.config.js` — Конфигурация Vite
**Размер:** ~25 строк

**Прокси:**
```javascript
proxy: {
    '/api': { target: 'http://127.0.0.1:8080' },
    '/ws':  { target: 'ws://127.0.0.1:8080', ws: true }
}
```

---

### `frontend/src/main.js` — Точка входа
**Размер:** ~350 строк

**Импорты:**
- CSS модули (main, diagram, sidebar)
- Функции из diagram.js, websocket.js, sidebar.js

**Инициализация:**
1. Загрузка Mermaid + ELK layout
2. Настройка WebSocket callbacks
3. Подключение к серверу
4. Event listeners для кнопок и клавиш

**Keyboard shortcuts:**
| Клавиши | Действие |
|---------|----------|
| Cmd+F | Открыть поиск |
| Escape | Закрыть поиск/sidebar |
| Enter | Следующий результат |
| Shift+Enter | Предыдущий результат |

---

### `frontend/src/diagram.js` — Логика диаграммы
**Размер:** ~365 строк

**Экспорты:**
- `renderDiagramFromServer(mermaid, code, container, mapping)` — первичный рендер
- `rerenderDiagram(mermaid, code, container, mapping)` — перерендер с сохранением позиции
- `setupPanZoom(container)` — настройка svg-pan-zoom
- `setupNodeClickHandlers(container, mapping)` — клики на узлы
- `setOnNodeClick(callback)` — callback для клика
- Zoom: `zoomIn()`, `zoomOut()`, `fitToScreen()`, `resetZoom()`, `resize()`
- Search: `openSearch()`, `closeSearch()`, `searchInDiagram()`, `nextSearchResult()`, `prevSearchResult()`

**Особенности Pan/Zoom:**
- Ctrl/Cmd+Wheel = зум
- Wheel = pan
- Умный начальный зум для больших диаграмм (min 12%)

**Поиск:**
- Ищет во всех текстовых элементах SVG
- Подсвечивает найденные узлы (stroke + fill)
- Центрирует вид на текущем результате

---

### `frontend/src/sidebar.js` — Редактор узлов
**Размер:** ~315 строк

**Экспорты:**
- `initSidebar({sidebar, icon, titleText, body, indicator, status, closeBtn})`
- `openSidebar(mermaidId, nodeMapping)` — открыть для узла
- `closeSidebar()` — закрыть
- `updateSaveStatus(status)` — 'idle' | 'saving' | 'saved' | 'error'
- `notifySaved()` — вызывается после успешного сохранения
- `getCurrentEditNode()` — текущий редактируемый узел

**Поля редактирования Step:**
| Секция | Поля |
|--------|------|
| Основное | title, description |
| Метаданные | task, type, pack |
| Связи | flow (список переходов) |
| Техническое | impl, docs |

**Поля редактирования Algorithm:**
| Поля |
|------|
| title, overview |

**Автосохранение:**
- Debounce 500ms после последнего ввода
- Отправка через WebSocket
- Индикатор: "Сохранение..." → "Сохранено ✓"

---

### `frontend/src/websocket.js` — WebSocket клиент
**Размер:** ~145 строк

**Экспорты:**
- `connectWebSocket(connectionStatusEl)` — подключиться
- `setCallbacks({onInitial, onUpdate, onErr})` — установить callbacks
- `sendSaveNode(algorithm, step, data)` → bool
- `sendSaveAlgorithm(algorithm, data)` → bool
- `isConnected()` → bool

**Авто-переподключение:**
- При disconnect: переподключение через 3 секунды
- Индикатор статуса: красный/желтый/зелёный

---

### CSS Модули

#### `frontend/src/styles/main.css` — Базовые стили
**Размер:** ~180 строк

**CSS Variables:**
```css
--bg-primary: #0d0f12       /* Фон */
--bg-secondary: #14171c     /* Sidebar фон */
--bg-tertiary: #1a1d23      /* Секции */
--text-primary: #e4e4e7     /* Основной текст */
--text-secondary: #a1a1aa   /* Вторичный текст */
--accent: #3b82f6           /* Синий акцент */
--border: #27272a           /* Границы */
--error: #ef4444            /* Красный */
--success: #22c55e          /* Зелёный */
```

**Компоненты:**
- `.btn`, `.btn-primary`, `.btn-secondary`
- `.toast`, `.toast.error`, `.toast.success`
- `.loading-overlay`, `.loading-spinner`
- `.connection-status`

#### `frontend/src/styles/diagram.css` — Стили диаграммы
**Размер:** ~185 строк

**Компоненты:**
- `#viewScreen`, `#diagramContainer`
- `.controls-panel`, `.control-btn`
- `.search-panel`, `.search-input`
- `.zoom-indicator`
- `.search-highlight`, `.search-highlight-current`
- `.node-editable` (hover эффект)

#### `frontend/src/styles/sidebar.css` — Стили sidebar
**Размер:** ~255 строк

**Компоненты:**
- `.sidebar`, `.sidebar.open`
- `.sidebar-header`, `.sidebar-body`, `.sidebar-footer`
- `.sidebar-section`, `.section-header`, `.section-content`
- `.form-group`, `.form-label`, `.form-input`
- `.save-indicator`

---

## Генератор Mermaid

### `.claude/our/generate_flowchart.py`
**Размер:** ~2000 строк

**CLI использование:**
```bash
python generate_flowchart.py                    # Полная диаграмма
python generate_flowchart.py --wave 3           # Только волна 3
python generate_flowchart.py --pack pack-name   # Только PACK
python generate_flowchart.py --validate         # Проверка связности
python generate_flowchart.py --all              # Включая hidden
```

**Экспорты (при импорте как модуль):**
- `generate_mermaid(data, show_all, wave_filter, pack_filter)` → str
- `make_node_id(algorithm, step)` → str
- `escape_mermaid_text(text)` → str
- `NODE_SHAPES` — dict форм узлов
- `DEFAULT_STYLES` — dict стилей

**Типы узлов:**
| type | Форма | Стиль |
|------|-------|-------|
| start | `[["text"]]` | stadium, тёмный |
| process | `["text"]` | rectangle |
| decision | `{{"text"}}` | rhombus |
| error | `["text"]` | rectangle, красный |
| exit | `(["text"])` | stadium |
| warning | `["text"]` | жёлтый |
| overview | `(["text"])` | stadium, синий пунктир |

**Валидация:**
- Проверка связности (изолированные узлы)
- Проверка закрытости волн
- Проверка порядка task
- Проверка пропусков в нумерации

---

## Запуск проекта

### Development
```bash
# Terminal 1: Backend
cd backend
pip install -r requirements.txt
python server.py --yaml ../.claude/our/algorithms.yaml --dev

# Terminal 2: Frontend
cd frontend
npm install
npm run dev

# Открыть http://localhost:5173
```

### Production
```bash
# Собрать frontend
cd frontend
npm run build

# Запустить backend (обслуживает статику)
cd backend
python server.py --yaml ../.claude/our/algorithms.yaml
```

---

## Поток данных

### Загрузка диаграммы
```
1. Frontend: connectWebSocket()
2. Backend: websocket_endpoint() → get_diagram_data()
3. Backend → Frontend: {type: 'initial', mermaid, mapping}
4. Frontend: renderDiagramFromServer() + setupNodeClickHandlers()
```

### Редактирование узла
```
1. User: Клик на узел
2. Frontend: openSidebar(mermaidId)
3. User: Изменение поля
4. Frontend: scheduleAutoSave() → sendSaveNode()
5. Backend: update_step_data() → save_yaml_file()
6. Backend → All Clients: {type: 'node_saved', mermaid, mapping}
7. Frontend: rerenderDiagram() + notifySaved()
```

### Изменение YAML в IDE
```
1. IDE: Сохранение algorithms.yaml
2. Backend: YAMLFileHandler.on_modified()
3. Backend: notify_file_changed() → load_yaml_file()
4. Backend → All Clients: {type: 'file_changed', mermaid, mapping}
5. Frontend: rerenderDiagram()
```

---

## Важные особенности

### Сохранение позиции при перерендере
`rerenderDiagram()` сохраняет zoom и pan перед уничтожением svg-pan-zoom и восстанавливает после.

### Сохранение комментариев YAML
`ruamel.yaml` сохраняет комментарии, порядок ключей и форматирование при сохранении.

### Многострочный текст
`LiteralScalarString` используется для полей с `\n` — сохраняется как `|` в YAML.

### Hover эффект на узлах
CSS класс `.node-editable` добавляется к узлам с маппингом. При наведении: `stroke-width: 3px, brightness(1.1)`.
