#!/usr/bin/env python3
"""
Сервер для просмотра и редактирования Mermaid диаграмм с синхронизацией YAML.

Использование:
    python server.py --yaml ../.claude/our/algorithms.yaml --port 8080

Функции:
    - Загрузка и рендеринг диаграммы из YAML
    - Редактирование узлов через WebSocket с автосохранением
    - Отслеживание изменений YAML файла (File Watcher)
    - Сохранение комментариев и форматирования (ruamel.yaml)
"""

import asyncio
import socket
import sys
import webbrowser
from pathlib import Path

import uvicorn


def find_free_port(start_port: int, max_attempts: int = 100) -> int:
    """
    Найти свободный порт, начиная с start_port.
    Если start_port занят, пробует следующие порты.
    """
    for port in range(start_port, start_port + max_attempts):
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
                s.bind(('127.0.0.1', port))
                return port
        except OSError:
            continue
    raise RuntimeError(f"Не удалось найти свободный порт в диапазоне {start_port}-{start_port + max_attempts}")
from fastapi.middleware.cors import CORSMiddleware

# File Watcher
from watchdog.observers import Observer

# Локальные модули
import config
from config import parse_args, app, SCRIPT_DIR
from yaml_ops import load_yaml_file
from watcher import YAMLFileHandler
from routes import setup_routes
from websocket_handler import setup_websocket


# ═══════════════════════════════════════════════════════════════
# ЗАПУСК СЕРВЕРА
# ═══════════════════════════════════════════════════════════════

def main():
    args = parse_args()

    # Проверяем YAML файл
    config.yaml_path = Path(args.yaml).resolve()
    if not config.yaml_path.exists():
        print(f"Ошибка: файл {config.yaml_path} не найден")
        sys.exit(1)

    config.debounce_ms = args.watch_debounce
    config.dev_mode = args.dev

    # CORS для Vite dev server
    if config.dev_mode:
        print("Dev режим: CORS включён для Vite (localhost:5173, localhost:5174)")
        app.add_middleware(
            CORSMiddleware,
            allow_origins=["http://localhost:5173", "http://127.0.0.1:5173",
                           "http://localhost:5174", "http://127.0.0.1:5174"],
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    # Настраиваем маршруты и WebSocket
    setup_routes(app, SCRIPT_DIR)
    setup_websocket(app)

    # Загружаем YAML
    print(f"Загрузка {config.yaml_path}...")
    try:
        load_yaml_file()
        print(f"YAML загружен успешно")
    except Exception as e:
        print(f"Ошибка загрузки YAML: {e}")
        sys.exit(1)

    # Запускаем File Watcher
    loop = asyncio.new_event_loop()
    asyncio.set_event_loop(loop)

    event_handler = YAMLFileHandler(loop)
    config.file_observer = Observer()
    config.file_observer.schedule(event_handler, str(config.yaml_path.parent), recursive=False)
    config.file_observer.start()
    print(f"File Watcher запущен для {config.yaml_path.parent}")

    # Запускаем сервер — находим свободный порт
    actual_port = find_free_port(args.port)
    if actual_port != args.port:
        print(f"⚠️  Порт {args.port} занят, использую порт {actual_port}")

    url = f"http://{args.host}:{actual_port}"
    print(f"API сервер запущен на {url}")

    if config.dev_mode:
        print("Frontend: запустите 'npm run dev' в папке frontend/")
    elif not args.no_browser:
        print(f"Открываю браузер: {url}")
        webbrowser.open(url)

    print("Нажмите Ctrl+C для остановки")

    try:
        uvicorn_config = uvicorn.Config(
            app,
            host=args.host,
            port=actual_port,
            loop="asyncio",
            log_level="info"
        )
        server = uvicorn.Server(uvicorn_config)
        loop.run_until_complete(server.serve())
    except KeyboardInterrupt:
        print("\nОстановка сервера...")
    finally:
        if config.file_observer:
            config.file_observer.stop()
            config.file_observer.join()
        print("Сервер остановлен")


if __name__ == "__main__":
    main()
