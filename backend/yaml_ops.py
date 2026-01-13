#!/usr/bin/env python3
"""
YAML операции: загрузка, сохранение, генерация маппинга.
"""

from typing import Dict, Any

# Импортируем глобальные переменные из config
from config import yaml_handler, yaml_path, yaml_data, generate_mermaid, make_node_id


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
    """Генерировать маппинг Mermaid ID → данные узла"""
    import config
    yaml_data = config.yaml_data

    mapping = {}

    if not yaml_data or 'algorithms' not in yaml_data:
        return mapping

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

                # Преобразуем flow в список строк
                flow_list = []
                raw_flow = step_data.get('flow', [])
                if raw_flow:
                    for item in raw_flow:
                        if isinstance(item, dict):
                            # {step-name: "условие"} → "step-name: \"условие\""
                            for k, v in item.items():
                                flow_list.append(f'{k}: "{v}"')
                        else:
                            flow_list.append(str(item))

                # Преобразуем docs в список строк
                docs_list = step_data.get('docs', [])
                if docs_list is None:
                    docs_list = []
                elif isinstance(docs_list, str):
                    # ИСПРАВЛЕНИЕ: если docs — строка, оборачиваем в список
                    docs_list = [docs_list]
                docs_list = [str(d) for d in docs_list]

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
