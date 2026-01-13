#!/usr/bin/env python3
"""
HTTP endpoints: API маршруты для работы с диаграммой.
"""

from typing import Dict
from pathlib import Path

from fastapi import HTTPException
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles


# ═══════════════════════════════════════════════════════════════
# HTTP ENDPOINTS
# ═══════════════════════════════════════════════════════════════

def setup_routes(app, SCRIPT_DIR: Path):
    """Настроить HTTP маршруты"""

    # Путь к собранному frontend
    dist_path = SCRIPT_DIR.parent / "frontend" / "dist"
    assets_path = dist_path / "assets"

    # Монтируем статические файлы (работает в любом режиме)
    if assets_path.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_path)), name="assets")

    @app.get("/")
    async def get_index():
        """В dev режиме перенаправляем на Vite, в prod отдаём статику"""
        import config

        if config.dev_mode:
            # В dev режиме: если есть собранный фронтенд — отдаём его
            # Это позволяет тестировать без Vite
            if dist_path.exists() and (dist_path / "index.html").exists():
                return FileResponse(dist_path / "index.html")
            # Иначе — сообщение для использования Vite
            return JSONResponse({
                'message': 'Backend API server. Frontend is served by Vite at http://localhost:5173'
            })
        else:
            # Production: отдаём собранный фронтенд
            index_path = dist_path / "index.html"
            if not index_path.exists():
                raise HTTPException(status_code=404, detail="Frontend not built. Run 'npm run build' in frontend/")
            return FileResponse(index_path)


    @app.get("/api/diagram")
    async def get_diagram():
        """Получить данные диаграммы"""
        from yaml_ops import get_diagram_data
        return JSONResponse(get_diagram_data())


    @app.put("/api/node/{algorithm}/{step}")
    async def update_node(algorithm: str, step: str, data: Dict):
        """Обновить данные узла (step)"""
        import config
        from node_update import update_step_data
        from yaml_ops import save_yaml_file, get_diagram_data

        try:
            if not update_step_data(algorithm, step, data):
                return JSONResponse({
                    'success': False,
                    'error': f'Узел {algorithm}/{step} не найден'
                }, status_code=404)

            # Сохраняем YAML
            save_yaml_file()

            # Получаем обновлённые данные
            diagram_data = get_diagram_data()

            # Уведомляем клиентов
            if diagram_data['success']:
                message = {
                    'type': 'node_saved',
                    'path': f'{algorithm}/{step}',
                    'mermaid': diagram_data['mermaid'],
                    'mapping': diagram_data['mapping']
                }
                for client in config.connected_clients:
                    try:
                        await client.send_json(message)
                    except:
                        pass

            return JSONResponse({'success': True, 'message': 'Сохранено'})

        except Exception as e:
            return JSONResponse({
                'success': False,
                'error': str(e),
                'retry': True
            }, status_code=500)


    @app.put("/api/algorithm/{algorithm}")
    async def update_algorithm(algorithm: str, data: Dict):
        """Обновить данные алгоритма (overview, title)"""
        import config
        from node_update import update_algorithm_data
        from yaml_ops import save_yaml_file, get_diagram_data

        try:
            if not update_algorithm_data(algorithm, data):
                return JSONResponse({
                    'success': False,
                    'error': f'Алгоритм {algorithm} не найден'
                }, status_code=404)

            # Сохраняем YAML
            save_yaml_file()

            # Получаем обновлённые данные
            diagram_data = get_diagram_data()

            # Уведомляем клиентов
            if diagram_data['success']:
                message = {
                    'type': 'algorithm_saved',
                    'path': algorithm,
                    'mermaid': diagram_data['mermaid'],
                    'mapping': diagram_data['mapping']
                }
                for client in config.connected_clients:
                    try:
                        await client.send_json(message)
                    except:
                        pass

            return JSONResponse({'success': True, 'message': 'Сохранено'})

        except Exception as e:
            return JSONResponse({
                'success': False,
                'error': str(e),
                'retry': True
            }, status_code=500)
