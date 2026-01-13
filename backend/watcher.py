#!/usr/bin/env python3
"""
File Watcher: отслеживание изменений YAML файла.
"""

import asyncio

# File Watcher
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler, FileModifiedEvent
from pathlib import Path


# ═══════════════════════════════════════════════════════════════
# FILE WATCHER
# ═══════════════════════════════════════════════════════════════

class YAMLFileHandler(FileSystemEventHandler):
    """Обработчик изменений YAML файла"""

    def __init__(self, loop: asyncio.AbstractEventLoop):
        self.loop = loop
        self.last_modified = 0

    def on_modified(self, event):
        import config
        from yaml_ops import load_yaml_file, get_diagram_data

        if not isinstance(event, FileModifiedEvent):
            return

        if Path(event.src_path).resolve() != config.yaml_path.resolve():
            return

        # Debounce: игнорируем события чаще чем debounce_ms
        import time
        now = time.time() * 1000
        if now - self.last_modified < config.debounce_ms:
            return
        self.last_modified = now

        # Запускаем обновление в event loop
        asyncio.run_coroutine_threadsafe(
            notify_file_changed(),
            self.loop
        )


async def notify_file_changed():
    """Уведомить клиентов об изменении файла"""
    import config
    from yaml_ops import load_yaml_file, get_diagram_data

    try:
        # Перезагружаем YAML
        load_yaml_file()

        # Получаем новые данные
        diagram_data = get_diagram_data()

        if diagram_data['success']:
            message = {
                'type': 'file_changed',
                'mermaid': diagram_data['mermaid'],
                'mapping': diagram_data['mapping']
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
