#!/usr/bin/env python3
"""
WebSocket handler: двусторонняя синхронизация с клиентами.
Поддерживает Wave Focus View — фильтрацию диаграммы по expanded волнам.
"""

from fastapi import WebSocket, WebSocketDisconnect


# ═══════════════════════════════════════════════════════════════
# WEBSOCKET
# ═══════════════════════════════════════════════════════════════

def setup_websocket(app):
    """Настроить WebSocket endpoint"""

    @app.websocket("/ws")
    async def websocket_endpoint(websocket: WebSocket):
        """WebSocket для двусторонней синхронизации.

        Поддерживает Wave Focus View:
        - Клиент отправляет set_waves для изменения видимости волн
        - Сервер запоминает expanded-состояние клиента (список номеров волн)
        - При сохранении узла фильтр сохраняется
        """
        import config
        from yaml_ops import get_diagram_data, save_yaml_file, load_yaml_file
        from node_update import update_step_data

        await websocket.accept()
        config.connected_clients.add(websocket)

        # Состояние expanded для этого клиента
        # None = все волны expanded (полная диаграмма)
        # List[int] = список номеров волн для отображения
        client_expanded_waves = None

        try:
            # Перечитываем YAML при подключении
            load_yaml_file()

            # Отправляем начальные данные (полная диаграмма)
            diagram_data = get_diagram_data(expanded_waves=None)
            await websocket.send_json({
                'type': 'initial',
                **diagram_data
            })

            # Слушаем сообщения от клиента
            while True:
                data = await websocket.receive_json()
                msg_type = data.get('type')

                # === WAVE FOCUS VIEW: Изменение expanded волн ===
                if msg_type == 'set_waves':
                    # Клиент изменил список expanded волн
                    client_expanded_waves = data.get('waves')  # List[int] или None

                    # Генерируем диаграмму с новыми параметрами
                    diagram_data = get_diagram_data(expanded_waves=client_expanded_waves)

                    await websocket.send_json({
                        'type': 'diagram_filtered',
                        'mermaid': diagram_data['mermaid'],
                        'mapping': diagram_data['mapping'],
                        'waves': diagram_data['waves'],
                        'expanded': diagram_data['expanded']
                    })

                elif msg_type == 'save_node':
                    algorithm = data.get('algorithm')
                    step = data.get('step')
                    node_data = data.get('data', {})

                    if update_step_data(algorithm, step, node_data):
                        save_yaml_file()

                        # Генерируем диаграмму с учётом текущего фильтра ЭТОГО клиента
                        diagram_data = get_diagram_data(expanded_waves=client_expanded_waves)

                        # Отправляем обновление этому клиенту (с его фильтром)
                        await websocket.send_json({
                            'type': 'node_saved',
                            'path': f'{algorithm}/{step}',
                            'mermaid': diagram_data['mermaid'],
                            'mapping': diagram_data['mapping'],
                            'waves': diagram_data['waves'],
                            'expanded': diagram_data['expanded']
                        })

                        # Другим клиентам отправляем ПОЛНУЮ диаграмму
                        # (они применят свой фильтр при получении)
                        full_diagram = get_diagram_data(expanded_waves=None)
                        for client in config.connected_clients:
                            if client != websocket:
                                try:
                                    await client.send_json({
                                        'type': 'node_saved',
                                        'path': f'{algorithm}/{step}',
                                        'mermaid': full_diagram['mermaid'],
                                        'mapping': full_diagram['mapping'],
                                        'waves': full_diagram['waves'],
                                        'expanded': full_diagram['expanded']
                                    })
                                except:
                                    pass
                    else:
                        await websocket.send_json({
                            'type': 'error',
                            'message': f'Узел {algorithm}/{step} не найден'
                        })

                elif msg_type == 'ping':
                    await websocket.send_json({'type': 'pong'})

        except WebSocketDisconnect:
            pass
        finally:
            config.connected_clients.discard(websocket)
