#!/usr/bin/env python3
"""
File Watcher: отслеживание изменений YAML файла.
"""

import asyncio

# File Watcher
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler, FileModifiedEvent, FileMovedEvent
from pathlib import Path


# ═══════════════════════════════════════════════════════════════
# FILE WATCHER
# ═══════════════════════════════════════════════════════════════

class YAMLFileHandler(FileSystemEventHandler):
    """Обработчик изменений YAML файла"""

    def __init__(self, loop: asyncio.AbstractEventLoop):
        self.loop = loop
        self.last_modified = 0

    def on_any_event(self, event):
        """Логируем ВСЕ события для диагностики"""
        print(f"[File Watcher DEBUG] Event: {event.event_type}, path: {event.src_path}")

    def on_modified(self, event):
        import config
        from yaml_ops import load_yaml_file, get_diagram_data

        print(f"[File Watcher] on_modified called: {event.src_path}")

        if not isinstance(event, FileModifiedEvent):
            print(f"[File Watcher] Не FileModifiedEvent, а {type(event)}")
            return

        resolved_event = Path(event.src_path).resolve()
        resolved_config = config.yaml_path.resolve()
        print(f"[File Watcher] Сравнение путей: {resolved_event} vs {resolved_config}")

        if resolved_event != resolved_config:
            print(f"[File Watcher] Путь не совпадает, пропускаем")
            return

        # Debounce: игнорируем события чаще чем debounce_ms
        import time
        now = time.time() * 1000
        if now - self.last_modified < config.debounce_ms:
            return
        self.last_modified = now

        print(f"[File Watcher] Обнаружено изменение: {event.src_path}")

        # Запускаем обновление в event loop
        try:
            future = asyncio.run_coroutine_threadsafe(
                notify_file_changed(),
                self.loop
            )
            # Добавляем callback для отслеживания результата
            future.add_done_callback(
                lambda f: print(f"[File Watcher] Уведомление отправлено: {f.exception() or 'OK'}")
            )
        except Exception as e:
            print(f"[File Watcher] Ошибка: {e}")

    def on_moved(self, event):
        """Обработка перемещения файла (sed -i на macOS создаёт temp файл и переименовывает)"""
        import config

        if not isinstance(event, FileMovedEvent):
            return

        # Проверяем что файл ПЕРЕМЕЩЁН В наш yaml файл
        resolved_dest = Path(event.dest_path).resolve()
        resolved_config = config.yaml_path.resolve()

        print(f"[File Watcher] on_moved: {event.src_path} → {event.dest_path}")

        if resolved_dest != resolved_config:
            return

        # Debounce
        import time
        now = time.time() * 1000
        if now - self.last_modified < config.debounce_ms:
            return
        self.last_modified = now

        print(f"[File Watcher] Файл обновлён через переименование: {event.dest_path}")

        try:
            future = asyncio.run_coroutine_threadsafe(
                notify_file_changed(),
                self.loop
            )
            future.add_done_callback(
                lambda f: print(f"[File Watcher] Уведомление (moved) отправлено: {f.exception() or 'OK'}")
            )
        except Exception as e:
            print(f"[File Watcher] Ошибка (moved): {e}")


async def notify_file_changed():
    """Уведомить клиентов об изменении файла.

    Отправляет ПОЛНУЮ диаграмму (expanded_waves=None).
    Клиенты сами применят свой фильтр при получении.
    """
    import config
    from yaml_ops import load_yaml_file, get_diagram_data

    try:
        # Перезагружаем YAML
        load_yaml_file()

        # Получаем новые данные (полная диаграмма)
        diagram_data = get_diagram_data(expanded_waves=None)

        if diagram_data['success']:
            message = {
                'type': 'file_changed',
                'mermaid': diagram_data['mermaid'],
                'mapping': diagram_data['mapping'],
                'waves': diagram_data['waves'],
                'expanded': []  # Пустой = все expanded
            }
        else:
            message = {
                'type': 'yaml_error',
                'message': diagram_data['error']
            }

        # Отправляем всем клиентам
        disconnected = set()
        for client in config.connected_clients:
            try:
                await client.send_json(message)
            except:
                disconnected.add(client)

        # Удаляем отключённых клиентов
        for client in disconnected:
            config.connected_clients.discard(client)

    except Exception as e:
        # Ошибка парсинга YAML
        message = {
            'type': 'yaml_error',
            'message': str(e)
        }
        for client in config.connected_clients:
            try:
                await client.send_json(message)
            except:
                pass
