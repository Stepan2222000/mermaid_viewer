// === WEBSOCKET MODULE ===
// Перенесено из index.html (строки 1016-1105)

let ws = null;
let wsReconnectTimer = null;

// Callbacks для внешних модулей
let onInitialData = null;
let onDiagramUpdate = null;
let onError = null;

export function setCallbacks({ onInitial, onUpdate, onErr }) {
    onInitialData = onInitial;
    onDiagramUpdate = onUpdate;
    onError = onErr;
}

export function connectWebSocket(connectionStatusEl) {
    if (ws && ws.readyState === WebSocket.OPEN) return;

    const wsUrl = `ws://${window.location.host}/ws`;
    console.log('WebSocket: Connecting to', wsUrl);

    updateConnectionStatus(connectionStatusEl, 'connecting');
    ws = new WebSocket(wsUrl);

    ws.onopen = () => {
        console.log('WebSocket: Connected');
        updateConnectionStatus(connectionStatusEl, 'connected');
        clearTimeout(wsReconnectTimer);
    };

    ws.onmessage = (event) => {
        try {
            const data = JSON.parse(event.data);
            handleWebSocketMessage(data);
        } catch (e) {
            console.error('WebSocket: Parse error', e);
        }
    };

    ws.onclose = () => {
        console.log('WebSocket: Disconnected');
        updateConnectionStatus(connectionStatusEl, 'disconnected');
        // Переподключение через 3 секунды
        wsReconnectTimer = setTimeout(() => connectWebSocket(connectionStatusEl), 3000);
    };

    ws.onerror = (error) => {
        console.error('WebSocket: Error', error);
    };
}

export function updateConnectionStatus(connectionStatusEl, status) {
    if (!connectionStatusEl) return;

    connectionStatusEl.style.display = 'flex';
    connectionStatusEl.className = 'connection-status';
    const textEl = connectionStatusEl.querySelector('.connection-text');

    if (status === 'connected') {
        connectionStatusEl.classList.add('connected');
        textEl.textContent = 'Подключено';
    } else if (status === 'connecting') {
        connectionStatusEl.classList.add('connecting');
        textEl.textContent = 'Подключение...';
    } else {
        textEl.textContent = 'Отключено';
    }
}

function handleWebSocketMessage(data) {
    console.log('WebSocket message:', data.type);

    switch (data.type) {
        case 'initial':
            if (data.success) {
                if (onInitialData) {
                    // Передаём waves и expanded для панели волн
                    onInitialData(data.mermaid, data.mapping, data.waves, data.expanded);
                }
            } else {
                if (onError) {
                    onError('Ошибка загрузки: ' + (data.error || 'Неизвестная ошибка'));
                }
            }
            break;

        case 'diagram_filtered':
        case 'file_changed':
        case 'node_saved':
            if (onDiagramUpdate) {
                // Передаём waves и expanded для обновления панели волн
                onDiagramUpdate(data.mermaid, data.mapping, data.type, data.waves, data.expanded);
            }
            break;

        case 'yaml_error':
            if (onError) {
                onError('Ошибка YAML: ' + data.message);
            }
            break;

        case 'error':
            if (onError) {
                onError('Ошибка: ' + data.message);
            }
            break;
    }
}

export function sendSaveNode(algorithm, step, nodeData) {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        console.error('WebSocket not connected');
        return false;
    }

    ws.send(JSON.stringify({
        type: 'save_node',
        algorithm: algorithm,
        step: step,
        data: nodeData
    }));
    return true;
}

/**
 * Отправить запрос на изменение expanded волн
 * @param {number[]|null} waves - Список expanded волн или null для всех
 */
export function sendSetWaves(waves) {
    if (!ws || ws.readyState !== WebSocket.OPEN) {
        console.error('WebSocket not connected');
        return false;
    }

    ws.send(JSON.stringify({
        type: 'set_waves',
        waves: waves
    }));
    return true;
}

export function isConnected() {
    return ws && ws.readyState === WebSocket.OPEN;
}
