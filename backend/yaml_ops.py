#!/usr/bin/env python3
"""
YAML операции: загрузка, сохранение, генерация маппинга.

Поддерживает два формата YAML:

1. Иерархический (старый):
   algorithms:
     orchestrator:
       steps:
         start: {...}

2. Плоский (новый):
   steps:
     orchestrator-start: {...}
"""

from typing import Dict, Any

# Импортируем глобальные переменные из config
from config import yaml_handler, yaml_path, yaml_data, generate_mermaid, make_node_id


# ═══════════════════════════════════════════════════════════════
# ДЕТЕКЦИЯ ФОРМАТА YAML
# ═══════════════════════════════════════════════════════════════

def is_flat_structure(yaml_data: dict) -> bool:
    """Определить формат YAML: плоский (steps:) или иерархический (algorithms:).

    Плоский формат: steps: на верхнем уровне, без algorithms:
    Иерархический формат: algorithms: содержит вложенные steps:
    """
    if not yaml_data:
        return False
    # Если есть steps на верхнем уровне и нет algorithms — это плоский формат
    return 'steps' in yaml_data and 'algorithms' not in yaml_data


# ═══════════════════════════════════════════════════════════════
# YAML ОПЕРАЦИИ
# ═══════════════════════════════════════════════════════════════

def load_yaml_file() -> Dict:
    """Загрузить YAML файл с сохранением структуры"""
    global yaml_data
    # Импортируем здесь чтобы получить актуальное значение
    from config import yaml_path, yaml_data as _yaml_data
    import config

    with open(config.yaml_path, 'r', encoding='utf-8') as f:
        config.yaml_data = yaml_handler.load(f)
    return config.yaml_data


def save_yaml_file() -> None:
    """Сохранить YAML файл с сохранением комментариев и форматирования"""
    import config
    with open(config.yaml_path, 'w', encoding='utf-8') as f:
        yaml_handler.dump(config.yaml_data, f)


def generate_mapping() -> Dict[str, Any]:
    """Генерировать маппинг Mermaid ID → данные узла.

    Автоматически определяет формат YAML и генерирует маппинг.
    """
    import config
    yaml_data = config.yaml_data

    if not yaml_data:
        return {}

    # Определяем формат и делегируем соответствующей функции
    if is_flat_structure(yaml_data):
        return _generate_mapping_flat(yaml_data)
    elif 'algorithms' in yaml_data:
        return _generate_mapping_hierarchical(yaml_data)
    else:
        return {}


def _generate_mapping_flat(yaml_data: dict) -> Dict[str, Any]:
    """Генерация маппинга для ПЛОСКОГО формата (steps: на верхнем уровне)."""
    mapping = {}
    steps = yaml_data.get('steps', {})

    for step_name, step_data in steps.items():
        if step_data is None:
            continue

        # ID узла: полное имя шага → верхний регистр, дефисы → подчёркивания
        node_id = make_node_id(step_name)

        # Преобразуем flow в список строк
        flow_list = _convert_flow_to_list(step_data.get('flow', []))

        # Преобразуем docs в список строк
        docs_list = _convert_docs_to_list(step_data.get('docs', []))

        mapping[node_id] = {
            'type': 'step',
            'algorithm': '',  # В плоском формате нет отдельного algorithm
            'step': step_name,  # Полное имя шага (orchestrator-start)
            'path': step_name,
            'data': {
                'title': step_data.get('title', ''),
                'description': str(step_data.get('description', '')) if step_data.get('description') else '',
                'task': step_data.get('task', ''),
                'pack': step_data.get('pack', ''),
                'type': step_data.get('type', 'process'),
                'impl': str(step_data.get('impl', '')) if step_data.get('impl') else '',
                'docs': docs_list,
                'flow': flow_list,
            }
        }

    return mapping


def _generate_mapping_hierarchical(yaml_data: dict) -> Dict[str, Any]:
    """Генерация маппинга для ИЕРАРХИЧЕСКОГО формата (algorithms: → steps:)."""
    mapping = {}
    algorithms = yaml_data.get('algorithms', {})

    for algo_name, algo_data in algorithms.items():
        if algo_data is None:
            continue

        # Overview узел алгоритма
        overview_id = make_node_id(algo_name, 'OVERVIEW')
        mapping[overview_id] = {
            'type': 'algorithm',
            'algorithm': algo_name,
            'path': algo_name,
            'data': {
                'title': algo_data.get('title', ''),
                'overview': str(algo_data.get('overview', '')) if algo_data.get('overview') else '',
            }
        }

        # Step узлы
        steps = algo_data.get('steps', {})
        if steps:
            for step_name, step_data in steps.items():
                if step_data is None:
                    continue

                node_id = make_node_id(algo_name, step_name)

                # Преобразуем flow и docs
                flow_list = _convert_flow_to_list(step_data.get('flow', []))
                docs_list = _convert_docs_to_list(step_data.get('docs', []))

                mapping[node_id] = {
                    'type': 'step',
                    'algorithm': algo_name,
                    'step': step_name,
                    'path': f'{algo_name}/{step_name}',
                    'data': {
                        'title': step_data.get('title', ''),
                        'description': str(step_data.get('description', '')) if step_data.get('description') else '',
                        'task': step_data.get('task', ''),
                        'pack': step_data.get('pack', ''),
                        'type': step_data.get('type', 'process'),
                        'impl': str(step_data.get('impl', '')) if step_data.get('impl') else '',
                        'docs': docs_list,
                        'flow': flow_list,
                    }
                }

    return mapping


def _convert_flow_to_list(raw_flow) -> list:
    """Преобразовать flow в список строк."""
    flow_list = []
    if not raw_flow:
        return flow_list

    for item in raw_flow:
        if isinstance(item, dict):
            # {step-name: "условие"} → "step-name: \"условие\""
            for k, v in item.items():
                flow_list.append(f'{k}: "{v}"')
        else:
            flow_list.append(str(item))

    return flow_list


def _convert_docs_to_list(docs) -> list:
    """Преобразовать docs в список строк."""
    if docs is None:
        return []
    elif isinstance(docs, str):
        return [docs]
    else:
        return [str(d) for d in docs]


def get_diagram_data() -> Dict[str, Any]:
    """Получить данные диаграммы для клиента"""
    import config

    try:
        # Генерируем Mermaid код
        mermaid_code = generate_mermaid(config.yaml_data, show_all=True)

        # Убираем markdown обёртку если есть
        lines = mermaid_code.strip().split('\n')
        # Ищем начало mermaid блока
        start_idx = 0
        end_idx = len(lines)
        for i, line in enumerate(lines):
            if line.strip().startswith('```mermaid'):
                start_idx = i + 1
            elif line.strip() == '```' and i > start_idx:
                end_idx = i
                break

        mermaid_only = '\n'.join(lines[start_idx:end_idx])

        # Генерируем маппинг
        mapping = generate_mapping()

        return {
            'success': True,
            'mermaid': mermaid_only,
            'mapping': mapping,
            'yaml_path': str(config.yaml_path)
        }
    except Exception as e:
        return {
            'success': False,
            'error': str(e),
            'mermaid': '',
            'mapping': {}
        }
