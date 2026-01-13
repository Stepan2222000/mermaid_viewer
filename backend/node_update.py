#!/usr/bin/env python3
"""
Обновление узлов: функции для изменения данных step и algorithm в YAML.
"""

from typing import Dict

# YAML с сохранением комментариев
from ruamel.yaml.scalarstring import LiteralScalarString


# ═══════════════════════════════════════════════════════════════
# ОБНОВЛЕНИЕ УЗЛОВ
# ═══════════════════════════════════════════════════════════════

def update_step_data(algorithm: str, step: str, data: Dict) -> bool:
    """Обновить данные шага в YAML"""
    import config
    yaml_data = config.yaml_data

    if 'algorithms' not in yaml_data:
        return False

    if algorithm not in yaml_data['algorithms']:
        return False

    algo_data = yaml_data['algorithms'][algorithm]
    if 'steps' not in algo_data or step not in algo_data['steps']:
        return False

    step_data = algo_data['steps'][step]

    # Обновляем поля
    if 'title' in data:
        step_data['title'] = data['title']

    if 'description' in data:
        # Для многострочного текста используем LiteralScalarString
        desc = data['description']
        if desc and '\n' in desc:
            step_data['description'] = LiteralScalarString(desc)
        else:
            step_data['description'] = desc

    if 'task' in data:
        step_data['task'] = data['task']

    if 'pack' in data:
        step_data['pack'] = data['pack']

    if 'type' in data:
        step_data['type'] = data['type']

    if 'impl' in data:
        impl = data['impl']
        if impl and '\n' in impl:
            step_data['impl'] = LiteralScalarString(impl)
        elif impl:
            step_data['impl'] = impl
        else:
            # Удаляем пустое поле
            if 'impl' in step_data:
                del step_data['impl']

    if 'docs' in data:
        docs = data['docs']
        if docs and len(docs) > 0:
            step_data['docs'] = docs
        else:
            if 'docs' in step_data:
                del step_data['docs']

    if 'flow' in data:
        # Преобразуем строки обратно в формат YAML
        flow_list = []
        for item in data['flow']:
            item = item.strip()
            if not item:
                continue
            # Парсим формат "step-name: \"условие\""
            if ': "' in item and item.endswith('"'):
                # Это условный переход
                colon_idx = item.index(': "')
                step_name = item[:colon_idx]
                condition = item[colon_idx + 3:-1]  # Убираем ': "' и '"'
                flow_list.append({step_name: condition})
            else:
                flow_list.append(item)
        step_data['flow'] = flow_list

    return True


def update_algorithm_data(algorithm: str, data: Dict) -> bool:
    """Обновить данные алгоритма (overview) в YAML"""
    import config
    yaml_data = config.yaml_data

    if 'algorithms' not in yaml_data:
        return False

    if algorithm not in yaml_data['algorithms']:
        return False

    algo_data = yaml_data['algorithms'][algorithm]

    if 'title' in data:
        algo_data['title'] = data['title']

    if 'overview' in data:
        overview = data['overview']
        if overview and '\n' in overview:
            algo_data['overview'] = LiteralScalarString(overview)
        else:
            algo_data['overview'] = overview

    return True
