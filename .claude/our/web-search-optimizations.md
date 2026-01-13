# Web Search: Оптимизации и архитектурные решения

**Дата:** 2026-01-12
**Статус:** Проектирование (до реализации)
**Волна:** 3 (Web Search)

---

## Содержание

1. [Контекст и цели](#контекст-и-цели)
2. [Оптимизация 1: Извлечение веса из snippet](#оптимизация-1-извлечение-веса-из-snippet)
3. [Оптимизация 2: Фильтрация aftermarket результатов](#оптимизация-2-фильтрация-aftermarket-результатов)
4. [Архитектура flow](#архитектура-flow)
5. [Структура БД](#структура-бд)
6. [Паттерны и домены](#паттерны-и-домены)
7. [Принятые решения](#принятые-решения)

---

## Контекст и цели

### Текущая проблема

Web Search модуль использует два платных API:
- **Serper.dev** — Google Search API (возвращает URL + title + snippet)
- **Scrapfly** — AI extraction из HTML страниц (платные credits)

Текущий flow отправляет ВСЕ URL из Serper в Scrapfly, что:
- Тратит credits на бесполезные страницы (aftermarket, китайский опт)
- Тратит credits когда данные уже есть в snippet

### Цели оптимизации

1. **Экономия credits Scrapfly** — не отправлять URL если данные уже извлечены из snippet
2. **Качество данных** — отсеивать заведомо неподходящие результаты (aftermarket, б/у)
3. **Аудит и аналитика** — сохранять информацию об отфильтрованных результатах для анализа

---

## Оптимизация 1: Извлечение веса из snippet

### Суть

Serper возвращает `title` и `snippet` для каждого результата поиска. Если в этом тексте уже содержится вес (например "Weight: 4.5 kg"), то нет смысла тратить credits Scrapfly на скрейпинг этой страницы ради веса.

### Функция extract_weight

Существующая функция `extract_weight(text: str)` извлекает вес из текста:

**Поддерживаемые форматы:**
- "Weight: 4.5 kg", "Weight, 31 kg", "Weight [kg]: 0.048"
- "Gross/Net/Shipping/Product/Item/Empty Weight"
- "Weight of 0.229 kg"
- Контекстный вес: "; 8.61 kg"
- Просто число + единица: "4.5 kg", "10 lbs"

**Исключения (ложные срабатывания):**
- "weight class" — весовая категория
- "light weight" — лёгкий (прилагательное)
- "tongue weight" — вес дышла прицепа
- "trailer weight" — вес прицепа
- "curb weight" — снаряжённая масса автомобиля
- "tensile strength" — предел прочности

**Конвертация единиц:**
- lb (фунты) → kg: × 0.453592
- oz (унции) → kg: × 0.0283495
- g (граммы) → kg: ÷ 1000
- kg: без изменений

**Валидация:**
- Минимум: 0.001 кг (1 грамм)
- Максимум: 500 кг
- Значения вне границ отбрасываются

### Вопросы и решения

**Вопрос 1:** Применять ли эту логику к ЦЕНЕ тоже?

**Решение:** НЕТ, только к весу.

**Обоснование:**
- Цена в snippet менее надёжна (нужен контекст: OEM/aftermarket, состояние, валюта)
- Вес для артикула универсален — деталь весит одинаково везде
- Цена контекстно-зависима — OEM vs replica, new vs used, USA vs другие страны

---

**Вопрос 2:** Куда вставить новый шаг в flow?

**Решение:** После `search-weight-serper`, перед `check-search-errors`.

**Обоснование:**
- Извлечение веса логически относится к обработке результатов weight поиска
- Сначала пытаемся извлечь из snippet, потом проверяем ошибки

---

**Вопрос 3:** Что делать с URL, если вес найден в snippet?

**Решение:** URL исключается из Scrapfly ТОЛЬКО для веса, но остаётся для цены если нужен.

**Обоснование:**
- Если URL пришёл из обоих поисков (price и weight), он всё равно скрейпится для цены
- Экономим только на weight extraction

---

**Вопрос 4:** Что если вес найден в НЕСКОЛЬКИХ snippets?

**Решение:** Собрать ВСЕ найденные значения, потом применить IQR фильтр и взять медиану.

**Обоснование:**
- Несколько источников повышают надёжность
- IQR фильтр отсекает выбросы
- Медиана устойчива к экстремальным значениям

---

**Вопрос 5:** Достаточно ли надёжен snippet?

**Решение:** ДА, функция extract_weight уже обрабатывает edge cases.

**Обоснование:**
- Обрезанный текст ("Weight: 4.5...") — паттерн не сматчится, вернётся None
- Shipping weight vs item weight — оба подходят для оценки доставки
- Валидация 0.001-500 кг отсекает мусорные значения

---

## Оптимизация 2: Фильтрация aftermarket результатов

### Суть

Многие результаты Google Search ведут на страницы с aftermarket запчастями, китайским оптом или б/у деталями. Эти страницы бесполезны для нашей цели (найти минимальную цену OEM в США).

Если в `title` или `snippet` результата Serper найден aftermarket паттерн — URL не отправляется в Scrapfly.

### Категории паттернов

**Прямое указание на aftermarket:**
- `aftermarket` — явно не OEM
- `non-oem`, `non oem` — явно не OEM

**Замена OEM (aftermarket совместимый):**
- `compatible with` — совместимый с OEM
- `replaces oem` — заменяет OEM
- `oem replacement` — замена для OEM

**Китай и оптовые поставки:**
- `china factory` — китайская фабрика
- `factory direct` — напрямую с завода (обычно Китай)
- `fob price` — FOB цена (термин международной торговли, часто Китай)
- `wholesale` — оптом
- `moq` — minimum order quantity (минимальный заказ, опт)

**Б/у и восстановленные:**
- `used part`, `used oem`, `used genuine` — б/у запчасти
- `refurbished` — восстановленный
- `reconditioned` — восстановленный

**Известные aftermarket бренды:**
- `febi`, `febi bilstein` — немецкий aftermarket
- `meyle` — немецкий aftermarket
- `swag` — aftermarket
- `topran` — aftermarket
- `vaico` — aftermarket

### Гибкая фильтрация доменов

Система поддерживает два независимых списка доменов:
- **Blocklist** — домены для блокировки (aftermarket, китайский опт)
- **Allowlist** — домены для разрешения (надёжные OEM магазины)

**Настройки в конфиге:**
```python
DOMAIN_FILTER_USE_BLOCKLIST = true   # По умолчанию
DOMAIN_FILTER_USE_ALLOWLIST = false  # По умолчанию
```

**Логика фильтрации:**
1. Если `use_allowlist=true` И allowlist не пуст:
   - Домен НЕ в allowlist → ОТФИЛЬТРОВАТЬ
2. Если `use_blocklist=true`:
   - Домен в blocklist → ОТФИЛЬТРОВАТЬ
3. Иначе → ПРОПУСТИТЬ

**Комбинации режимов:**
| blocklist | allowlist | Поведение |
|-----------|-----------|-----------|
| true | false | Блокируем плохие (по умолчанию) |
| false | true | Только из белого списка (строгий режим) |
| true | true | Комбинированный (allowlist + blocklist) |
| false | false | Без фильтрации по доменам |

**Blocklist (DOMAIN_BLOCKLIST):**
- `alibaba.com` — китайский B2B маркетплейс
- `aliexpress.com` — китайский B2C маркетплейс
- `made-in-china.com` — каталог китайских производителей
- `dhgate.com` — китайский опт
- `wish.com` — дешёвые товары из Китая
- `banggood.com` — китайский маркетплейс

**Allowlist (DOMAIN_ALLOWLIST):**
По умолчанию пуст. Примеры для строгого режима:
- `rockauto.com` — крупнейший магазин автозапчастей США
- `amazon.com` — маркетплейс с OEM запчастями
- `ebay.com` — аукцион с OEM запчастями
- `partzilla.com` — OEM запчасти
- `boats.net` — OEM запчасти для лодок/мото

**Важно:** Allowlist и приоритетные домены — разные концепции:
- Приоритетные домены → влияют на ПОРЯДОК скрейпинга
- Allowlist → влияет на ФИЛЬТРАЦИЮ (пропустить/отсеять)

### Вопросы и решения

**Вопрос 1:** Применять ли aftermarket фильтр к поиску ВЕСА тоже, или только к ЦЕНЕ?

**Решение:** Применять ко ВСЕМУ (и к цене, и к весу).

**Обоснование пользователя:** Консистентность и качество данных. Aftermarket страницы могут содержать неточную информацию.

**Важный нюанс:** Если вес УЖЕ извлечён из snippet на предыдущем шаге — он СОХРАНЯЕТСЯ. Aftermarket фильтр отсеивает URL от отправки в Scrapfly, но не удаляет уже извлечённые данные.

---

**Вопрос 2:** Один шаг фильтрации или два (для price и weight отдельно)?

**Решение:** ОДИН общий шаг `filter-aftermarket-results`.

**Обоснование:** Логика фильтрации одинаковая для обоих типов поиска, разделять нет смысла.

---

**Вопрос 3:** Что делать если ВСЕ результаты отфильтрованы?

**Решение:** Продолжать без данных. Статус = "not_found".

**Обоснование:** Это нормальная ситуация для редких OEM деталей. Лучше честный "not_found" чем aftermarket цена выданная за OEM.

---

**Вопрос 4:** Логировать ли отфильтрованные URL?

**Решение:** ДА, сохранять в БД для аудита и улучшения паттернов.

**Формат:** Отдельная таблица `web_search_audit_log` (см. раздел "Структура БД").

---

**Вопрос 5:** Что если паттерн в URL/домене, но не в title/snippet?

**Решение:** Проверять И домен (список заблокированных), И контент (title + snippet).

**Обоснование:** Некоторые домены (alibaba.com) заведомо aftermarket, даже если в snippet нет явных маркеров.

---

**Вопрос 6:** Порядок операций для weight результатов?

**Решение:** Сначала извлечение веса из snippet, ПОТОМ aftermarket фильтр.

**Обоснование:** Вес aftermarket детали = вес OEM детали (физически та же деталь). Если в snippet aftermarket страницы написано "Weight: 4.5 kg" — это валидный вес. Извлекаем его, а URL потом отфильтровываем от Scrapfly.

---

**Вопрос 7:** Что делать с уже извлечённым весом из aftermarket snippet?

**Решение:** ОСТАВИТЬ извлечённый вес.

**Обоснование:** Вес детали не зависит от того, OEM это или aftermarket. Физически деталь весит одинаково. Aftermarket фильтр отсеивает URL, но не удаляет уже извлечённые данные.

---

## Архитектура flow

### Итоговый flow после всех оптимизаций

```
                    PRICE PATH                         WEIGHT PATH
                        │                                   │
            search-price-serper (3.5)         search-weight-serper (3.6)
                        │                                   │
                        │                                   │
                        └─────────────┬─────────────────────┘
                                      │
                          check-search-errors (3.7)
                              (проверка ошибок API)
                                      │
                          try-extract-weight-from-snippets (3.9)
                              (извлечение веса из snippet)
                                      │
                          filter-aftermarket-results (3.10)
                              (отсеивание aftermarket URL + гибкая фильтрация доменов)
                                      │
                          merge-prioritize-urls (3.11)
                              (объединение и приоритизация)
                                      │
                          scrape-with-scrapfly (3.12)
                              (скрейпинг ТОЛЬКО оставшихся URL)
                                      │
                          check-scrapfly-status (3.13)
                                      │
                          extract-validate-data (3.15)
                                      │
                          check-exchange-status (3.16)
                                      │
                          aggregate-results (3.18)
                              (объединение: snippet weights + scrapfly data)
                                      │
                          save-results (3.19)
                                      │
                          exit-done (3.20)
```

### Логика обработки

1. **Параллельные поиски** — price и weight запросы к Serper выполняются одновременно

2. **Извлечение веса из snippet** — для weight результатов пытаемся извлечь вес напрямую из title+snippet. Если успешно — URL помечается "вес уже извлечён"

3. **Проверка ошибок** — если оба поиска с ошибкой → exit. Если хотя бы один успешен → продолжаем

4. **Aftermarket фильтр** — проверяем title+snippet+домен каждого URL:
   - Найден aftermarket паттерн → URL отфильтрован (не идёт в Scrapfly)
   - Домен в блоклисте → URL отфильтрован
   - Отфильтрованные URL сохраняются в audit_log

5. **Merge и приоритизация** — объединяем оставшиеся URL:
   - Дедупликация по домену+path
   - Приоритетные домены первыми (rockauto, amazon, partzilla)
   - URL с извлечённым весом НЕ отправляются в Scrapfly для weight

6. **Scrapfly** — скрейпим только нужные URL:
   - Для price: все оставшиеся URL
   - Для weight: только URL БЕЗ извлечённого веса из snippet

7. **Агрегация** — объединяем данные из всех источников:
   - Веса из snippet + веса из Scrapfly
   - Применяем IQR фильтр, берём медиану

---

## Структура БД

### Анализ существующей структуры

**Базы данных проекта:**
- `validation_info` (порт 5401) — основная БД валидации, схема image_scraper
- `zamer_sys` (порт 5419) — БД объявлений Avito, agent1_results
- `parts_info` (порт 5404) — справочник артикулов
- `ebay_the_newestt` (порт 5431) — БД товаров eBay

**Web Search таблицы:** НЕ СОЗДАНЫ (модуль ещё не реализован)

**Паттерн agent1_results:** Хороший пример структуры — статус + счётчики filtered_* + jsonb details

### Вопрос: JSONB vs отдельная таблица для аудита

**Проблемы JSONB для аналитики:**
- Сложные запросы (`jsonb_array_elements`, `->>` операторы)
- Менее эффективная индексация (GIN vs B-tree)
- Сложные агрегации (через подзапросы)
- Трудности с JOIN
- Нужна трансформация для экспорта в BI

**Преимущества отдельной таблицы:**
- Простой SQL для анализа
- Эффективные индексы на колонках
- Прямые GROUP BY / COUNT
- Лёгкий экспорт в аналитику

### Решение: Гибридный подход

**Основная таблица `web_search_results`:**
```sql
CREATE TABLE web_search_results (
  id SERIAL PRIMARY KEY,
  smart_article VARCHAR(100) UNIQUE NOT NULL,

  -- Результаты поиска цены
  min_price_usa DECIMAL(10,2),
  min_price_source_url TEXT,
  min_price_brand VARCHAR(100),
  all_prices JSONB,  -- [{price, currency, url, brand, is_oem, validation_status}, ...]

  -- Результаты поиска веса
  weight_kg DECIMAL(8,4),
  weight_source VARCHAR(50),  -- 'snippet', 'scrapfly', 'smart_table'
  volume_cm3 DECIMAL(10,2),
  dimensions JSONB,  -- {length, width, height, unit}

  -- Статус и статистика
  status VARCHAR(20) NOT NULL,  -- 'found', 'not_found', 'error'
  search_stats JSONB,  -- {serper_requests, scrapfly_credits, duration_sec, ...}

  -- Счётчики для быстрых отчётов
  filtered_aftermarket_count INTEGER DEFAULT 0,
  filtered_domain_count INTEGER DEFAULT 0,
  snippet_weights_extracted INTEGER DEFAULT 0,
  errors_count INTEGER DEFAULT 0,

  -- Временные метки
  search_timestamp TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_wsr_smart_article ON web_search_results(smart_article);
CREATE INDEX idx_wsr_status ON web_search_results(status);
CREATE INDEX idx_wsr_created_at ON web_search_results(created_at);
```

**Таблица аудита `web_search_audit_log`:**
```sql
CREATE TABLE web_search_audit_log (
  id SERIAL PRIMARY KEY,
  smart_article VARCHAR(100) NOT NULL,

  -- Тип события
  event_type VARCHAR(50) NOT NULL,     -- 'filtered', 'error', 'invalid_price', 'invalid_weight', 'snippet_extracted'
  event_subtype VARCHAR(100),          -- 'aftermarket_brand:febi', 'blocked_domain:alibaba.com', 'api_timeout', ...

  -- Данные события
  search_type VARCHAR(20),             -- 'price', 'weight'
  url TEXT,
  domain VARCHAR(255),
  title TEXT,
  snippet TEXT,

  -- Дополнительные детали (зависят от типа события)
  details JSONB,                       -- {matched_pattern, price, currency, weight, error_message, ...}

  -- Временная метка
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_wsal_smart_article ON web_search_audit_log(smart_article);
CREATE INDEX idx_wsal_event_type ON web_search_audit_log(event_type);
CREATE INDEX idx_wsal_event_subtype ON web_search_audit_log(event_subtype);
CREATE INDEX idx_wsal_domain ON web_search_audit_log(domain);
CREATE INDEX idx_wsal_created_at ON web_search_audit_log(created_at);
```

### Типы событий в audit_log

| event_type | event_subtype примеры | Описание |
|------------|----------------------|----------|
| `filtered` | `aftermarket_keyword:aftermarket` | URL отфильтрован по ключевому слову |
| `filtered` | `aftermarket_brand:febi` | URL отфильтрован по aftermarket бренду |
| `filtered` | `blocked_domain:alibaba.com` | URL отфильтрован по домену |
| `snippet_extracted` | `weight` | Вес успешно извлечён из snippet |
| `error` | `serper_api:rate_limit` | Ошибка Serper API |
| `error` | `serper_api:auth_error` | Ошибка авторизации Serper |
| `error` | `scrapfly:credits_exhausted` | Лимит credits Scrapfly |
| `error` | `scrapfly:page_unavailable` | Страница недоступна |
| `error` | `exchange_api:timeout` | Таймаут API курсов валют |
| `invalid_price` | `out_of_bounds` | Цена вне допустимых границ |
| `invalid_price` | `not_oem` | Цена не для OEM запчасти |
| `invalid_price` | `article_mismatch` | Артикул не совпадает |
| `invalid_weight` | `out_of_bounds` | Вес вне границ 0.001-500 кг |

### Примеры аналитических запросов

**Дашборд (из основной таблицы):**
```sql
SELECT
  COUNT(*) as total_searches,
  SUM(filtered_aftermarket_count) as total_aftermarket_filtered,
  SUM(filtered_domain_count) as total_domain_filtered,
  SUM(snippet_weights_extracted) as total_snippet_weights,
  SUM(errors_count) as total_errors
FROM web_search_results
WHERE created_at > NOW() - INTERVAL '7 days';
```

**Топ aftermarket брендов (из audit_log):**
```sql
SELECT
  event_subtype,
  COUNT(*) as count
FROM web_search_audit_log
WHERE event_type = 'filtered'
  AND event_subtype LIKE 'aftermarket_brand:%'
GROUP BY event_subtype
ORDER BY count DESC
LIMIT 10;
```

**Эффективность snippet extraction:**
```sql
SELECT
  DATE(created_at) as date,
  COUNT(*) FILTER (WHERE event_type = 'snippet_extracted') as extracted,
  COUNT(*) FILTER (WHERE event_type = 'filtered') as filtered
FROM web_search_audit_log
GROUP BY DATE(created_at)
ORDER BY date DESC;
```

---

## Паттерны и домены

### Aftermarket паттерны (regex)

```python
aftermarket_patterns = [
    # Прямое указание на aftermarket
    r'\baftermarket\b',
    r'\bnon[-\s]?oem\b',

    # Замена OEM (aftermarket совместимый)
    r'\bcompatible\s+with\b',
    r'\breplaces\s+oem\b',
    r'\boem\s+replacement\b',

    # Китай и оптовые поставки
    r'\bwholesale\b',
    r'\bmoq\b',
    r'\bfob\s+price\b',
    r'\bfactory\s+direct\b',
    r'\bchina\s+factory\b',

    # Б/у и восстановленные
    r'\bused\s+(part|oem|genuine)\b',
    r'\brefurbished\b',
    r'\breconditioned\b',

    # Aftermarket бренды
    r'\bfebi\s*bilstein\b',
    r'\bmeyle\b',
    r'\bswag\b',
    r'\btopran\b',
    r'\bvaico\b',
]
```

### Заблокированные домены

```python
blocked_domains = [
    'alibaba.com',
    'aliexpress.com',
    'made-in-china.com',
    'dhgate.com',
    'wish.com',
    'banggood.com',
]
```

### Приоритетные домены (для OEM цен)

```python
priority_domains = [
    'rockauto.com',      # Крупнейший магазин автозапчастей США
    'amazon.com',        # Маркетплейс с OEM запчастями
    'partzilla.com',     # OEM запчасти
    'boats.net',         # OEM запчасти для лодок/мото
]
```

---

## Принятые решения

### Сводная таблица решений

| # | Вопрос | Решение | Обоснование |
|---|--------|---------|-------------|
| 1 | Извлечение веса из snippet — применять к цене тоже? | НЕТ, только к весу | Цена контекстно-зависима, вес универсален |
| 2 | Куда вставить try-extract-weight-from-snippets? | После search-weight-serper, перед check-search-errors | Логически относится к обработке weight результатов |
| 3 | Что делать с URL если вес найден в snippet? | Исключить из Scrapfly только для веса | Экономия credits, URL может быть нужен для цены |
| 4 | Несколько весов из разных snippets? | Собрать все → IQR фильтр → медиана | Повышает надёжность данных |
| 5 | Aftermarket фильтр — применять к весу тоже? | ДА, ко всему | Консистентность и качество данных |
| 6 | Один шаг фильтрации или два? | Один общий шаг | Логика одинаковая для price и weight |
| 7 | Все результаты отфильтрованы — что делать? | Продолжать, статус = "not_found" | Лучше честный not_found чем aftermarket данные |
| 8 | Логировать отфильтрованные URL? | ДА, в отдельную таблицу | Аудит и улучшение паттернов |
| 9 | Порядок: фильтр или извлечение сначала? | Сначала извлечение, потом фильтр | Вес aftermarket = вес OEM (физически тот же) |
| 10 | Что с извлечённым весом из aftermarket snippet? | ОСТАВИТЬ | Вес не зависит от OEM/aftermarket |
| 11 | JSONB или отдельная таблица для аудита? | Гибрид: счётчики в основной + детали в отдельной | Простота запросов + полнота данных |

### Нумерация шагов после изменений

| task | Шаг | Статус |
|------|-----|--------|
| 3.1 | start | существует |
| 3.2 | check-search-flags | существует |
| 3.3 | exit-no-search-flags | существует |
| 3.4 | run-searches | существует |
| 3.5 | search-price-serper | существует |
| 3.6 | search-weight-serper | существует |
| 3.7 | try-extract-weight-from-snippets | **НОВЫЙ** |
| 3.8 | check-search-errors | существует (было 3.7) |
| 3.9 | filter-aftermarket-results | **НОВЫЙ** |
| 3.10 | merge-prioritize-urls | существует (было 3.9) |
| 3.11 | scrape-with-scrapfly | существует (было 3.10) |
| 3.12 | check-scrapfly-status | существует (было 3.11) |
| 3.13 | exit-credits-exhausted | существует (было 3.12) |
| 3.14 | extract-validate-data | существует (было 3.13) |
| 3.15 | check-exchange-status | существует (было 3.14) |
| 3.16 | exit-exchange-rate-failed | существует (было 3.15) |
| 3.17 | aggregate-results | существует (было 3.16) |
| 3.18 | save-results | существует (было 3.17) |
| 3.19 | exit-done | существует (было 3.18) |

---

## TODO: Изменения в algorithms.yaml

После утверждения этого документа нужно:

1. [ ] Добавить шаг `try-extract-weight-from-snippets` (3.7)
2. [ ] Добавить шаг `filter-aftermarket-results` (3.9)
3. [ ] Перенумеровать существующие шаги (3.7-3.18 → 3.8-3.19)
4. [ ] Обновить flow связи
5. [ ] Добавить docs для паттернов и доменов
6. [ ] Перегенерировать flowchart

---

## Ссылки

- **algorithms.yaml:** `.claude/our/algorithms.yaml` (секция web-search)
- **Flowchart:** `.claude/our/FLOWCHART.md`
- **Функция extract_weight:** показана на скриншоте в обсуждении
- **Aftermarket паттерны:** показаны на скриншоте в обсуждении
