#!/usr/bin/env python3
"""
Конфигурация и глобальные переменные сервера.
"""

import argparse
import sys
from pathlib import Path
from typing import Dict, Any, Optional, Set

# FastAPI и WebSocket
from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware

# YAML с сохранением комментариев
from ruamel.yaml import YAML

# Импорт генератора Mermaid (путь относительно backend/)
SCRIPT_DIR = Path(__file__).parent
sys.path.insert(0, str(SCRIPT_DIR.parent / ".claude" / "our"))

# Теперь можно импортировать
from generate_flowchart import generate_mermaid, make_node_id, escape_mermaid_text, NODE_SHAPES, DEFAULT_STYLES


# ═══════════════════════════════════════════════════════════════
# КОНФИГУРАЦИЯ
# ═══════════════════════════════════════════════════════════════

def parse_args():
    parser = argparse.ArgumentParser(description='Mermaid Diagram Editor Server')
    parser.add_argument('--yaml', '-y', type=str, required=True,
                        help='Путь к YAML файлу (обязательный)')
    parser.add_argument('--port', '-p', type=int, default=8080,
                        help='Порт сервера (по умолчанию: 8080)')
    parser.add_argument('--host', type=str, default='127.0.0.1',
                        help='Хост сервера (по умолчанию: 127.0.0.1)')
    parser.add_argument('--no-browser', action='store_true',
                        help='Не открывать браузер автоматически')
    parser.add_argument('--watch-debounce', type=int, default=500,
                        help='Debounce для File Watcher в мс (по умолчанию: 500)')
    parser.add_argument('--dev', action='store_true',
                        help='Dev режим: включить CORS для Vite (localhost:5173)')
    return parser.parse_args()


# ═══════════════════════════════════════════════════════════════
# ГЛОБАЛЬНЫЕ ПЕРЕМЕННЫЕ
# ═══════════════════════════════════════════════════════════════

app = FastAPI(title="Mermaid Diagram Editor")
yaml_handler = YAML()
yaml_handler.preserve_quotes = True
yaml_handler.default_flow_style = False
yaml_handler.width = 4096  # Не переносить длинные строки

# Состояние сервера
yaml_path: Optional[Path] = None
yaml_data: Optional[Dict] = None
connected_clients: Set[WebSocket] = set()
file_observer = None
last_file_change: float = 0
debounce_ms: int = 500
dev_mode: bool = False
