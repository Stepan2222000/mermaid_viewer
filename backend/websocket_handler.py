#!/usr/bin/env python3
"""
WebSocket handler: двусторонняя синхронизация с клиентами.
"""

from fastapi import WebSocket, WebSocketDisconnect


# ═══════════════════════════════════════════════════════════════
# WEBSOCKET
# ═══════════════════════════════════════════════════════════════

def setup_websocket(app):
    """Настроить WebSocket endpoint"""

    @app.websocket("/ws")
    async def websocket_endpoint(websocket: WebSocket):
        """WebSocket для двусторонней синхронизации"""
        import config
        from yaml_ops import get_diagram_data, save_yaml_file, load_yaml_file
        from node_update import update_step_data, update_algorithm_data

        await websocket.accept()
        config.connected_clients.add(websocket)

        try:
            # ИСПРАВЛЕНИЕ: Перечитываем YAML при подключении нового клиента
            # чтобы он получил актуальные данные (внешние изменения)
            load_yaml_file()

            # Отправляем начальные данные
            diagram_data = get_diagram_data()
            await websocket.send_json({
                'type': 'initial',
                **diagram_data
            })

            # Слушаем сообщения от клиента
            while True:
                data = await websocket.receive_json()
                msg_type = data.get('type')

                if msg_type == 'save_node':
                    algorithm = data.get('algorithm')
                    step = data.get('step')
                    node_data = data.get('data', {})

                    if update_step_data(algorithm, step, node_data):
                        save_yaml_file()
                        diagram_data = get_diagram_data()

                        # Уведомляем ВСЕХ клиентов (включая отправителя)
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
                    else:
                        await websocket.send_json({
                            'type': 'error',
                            'message': f'Узел {algorithm}/{step} не найден'
                        })

                elif msg_type == 'save_algorithm':
                    algorithm = data.get('algorithm')
                    algo_data = data.get('data', {})

                    if update_algorithm_data(algorithm, algo_data):
                        save_yaml_file()
                        diagram_data = get_diagram_data()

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
                    else:
                        await websocket.send_json({
                            'type': 'error',
                            'message': f'Алгоритм {algorithm} не найден'
                        })

                elif msg_type == 'ping':
                    await websocket.send_json({'type': 'pong'})

        except WebSocketDisconnect:
            pass
        finally:
            config.connected_clients.discard(websocket)
