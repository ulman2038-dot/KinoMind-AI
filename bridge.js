'use strict';

const ALLOWED_SERVERS = [
    'http://192.168.0.27:8090',
    'http://127.0.0.1:8090',
    'http://localhost:8090'
];

const SEARCH_MODES = [
    'auto',
    'new',
    'trending',
    'upcoming',
    'random',
    'similar',
    'personal'
];

const MEDIA_TYPES = [
    'all',
    'movie',
    'tv'
];

const tabId = Number(
    new URLSearchParams(location.search).get('tab')
);

const element = function (id) {
    return document.getElementById(id);
};

let port = null;
let pendingRequest = null;
let approvalTimer = null;
let busy = false;

let lastStatusRequest = 0;

const savedServer = localStorage.getItem(
    'kinomind_local_server'
);

if (ALLOWED_SERVERS.includes(savedServer)) {
    element('server').value = savedServer;
}

function getServer() {
    const value = element('server').value;

    if (!ALLOWED_SERVERS.includes(value)) {
        throw new Error('Недопустимый адрес сервера');
    }

    return value;
}

function log(message) {
    const time = new Date().toLocaleTimeString('ru-RU');

    const logElement = element('log');

    const entries = logElement.textContent
        .split('\n')
        .slice(-30);

    entries.push('[' + time + '] ' + message);

    logElement.textContent = entries.join('\n');

    logElement.scrollTop = logElement.scrollHeight;
}

function badge(id, text, state) {
    const target = element(id);

    target.textContent = text;
    target.className = 'badge ' + state;
}

function respond(id, ok, data, error) {
    if (!port) {
        return;
    }

    try {
        port.postMessage({
            type: 'RESPONSE',
            id: id,
            ok: ok,
            data: data || null,
            error: error || null
        });
    } catch (e) {
        log('Не удалось передать ответ в Lampa');
    }
}

async function request(path, data, timeout) {
    if (
        path !== '/api/status' &&
        path !== '/api/search'
    ) {
        throw new Error('Запрещённый маршрут API');
    }

    const controller = new AbortController();

    const timer = setTimeout(function () {
        controller.abort();
    }, timeout);

    const options = {
        method: data ? 'POST' : 'GET',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: controller.signal,
        headers: {
            'Accept': 'application/json'
        }
    };

    if (data) {
        options.headers['Content-Type'] =
            'application/json';

        options.body = JSON.stringify(data);
    }

    try {
        const response = await fetch(
            getServer() + path,
            options
        );

        if (!response.ok) {
            throw new Error(
                'HTTP ' + response.status
            );
        }

        return await response.json();
    } catch (error) {
        if (error.name === 'AbortError') {
            throw new Error(
                'Превышено время ожидания сервера'
            );
        }

        throw error;
    } finally {
        clearTimeout(timer);
    }
}

function safeStatus(data) {
    const ollama = data.ollama || {};
    const catalog = data.catalog || {};
    const background = data.background || {};

    return {
        version: String(data.version || ''),

        ollama: {
            connected: Boolean(ollama.connected),
            model_available: Boolean(
                ollama.model_available
            ),
            embedding_available: Boolean(
                ollama.embedding_available
            ),
            model: String(ollama.model || ''),
            embedding_model: String(
                ollama.embedding_model || ''
            )
        },

        catalog: {
            total: Number(catalog.total) || 0,
            movies: Number(catalog.movies) || 0,
            series: Number(catalog.series) || 0,
            indexed: Number(catalog.indexed) || 0
        },

        background: {
            updating: Boolean(background.updating),
            indexing: Boolean(background.indexing)
        },

        semantic: Boolean(data.semantic),
        automatic_updates: Boolean(
            data.automatic_updates
        ),

        last_update: data.last_update || null
    };
}

async function checkStatus() {
    badge(
        'server-status',
        'Проверка',
        'waiting'
    );

    try {
        const result = safeStatus(
            await request('/api/status', null, 15000)
        );

        badge(
            'server-status',
            'Онлайн',
            'online'
        );

        badge(
            'ollama-status',
            result.ollama.connected
                ? 'Онлайн'
                : 'Недоступна',
            result.ollama.connected
                ? 'online'
                : 'offline'
        );

        element('movies').textContent =
            result.catalog.movies;

        element('series').textContent =
            result.catalog.series;

        element('indexed').textContent =
            result.catalog.indexed;

        log('Сервер подключён: ' + getServer());

        log(
            'Каталог: ' +
            result.catalog.total +
            ' карточек'
        );

        return result;
    } catch (error) {
        badge(
            'server-status',
            'Недоступен',
            'offline'
        );

        badge(
            'ollama-status',
            'Нет данных',
            'offline'
        );

        log('Ошибка: ' + error.message);

        throw error;
    }
}

function validateSearch(data) {
    if (!data || typeof data !== 'object') {
        throw new Error('Некорректный запрос');
    }

    const query = String(data.query || '');

    if (query.length > 1500) {
        throw new Error('Слишком длинный запрос');
    }

    const result = {
        query: query,

        mode: SEARCH_MODES.includes(data.mode)
            ? data.mode
            : 'auto',

        media_type: MEDIA_TYPES.includes(
            data.media_type
        )
            ? data.media_type
            : 'all',

        limit: Math.min(
            30,
            Math.max(
                1,
                Math.floor(Number(data.limit) || 12)
            )
        )
    };

    if (Number.isInteger(data.year_from)) {
        result.year_from = data.year_from;
    }

    if (Number.isInteger(data.year_to)) {
        result.year_to = data.year_to;
    }

    if (
        typeof data.min_rating === 'number' &&
        data.min_rating >= 0 &&
        data.min_rating <= 10
    ) {
        result.min_rating = data.min_rating;
    }

    if (Array.isArray(data.excluded)) {
        result.excluded = data.excluded
            .filter(function (item) {
                return (
                    typeof item === 'string' &&
                    item.length <= 150
                );
            })
            .slice(0, 500);
    }

    if (Array.isArray(data.favorites)) {
        result.favorites = data.favorites
            .filter(function (item) {
                return (
                    typeof item === 'string' &&
                    item.length <= 300
                );
            })
            .slice(0, 50);
    }

    return result;
}

function clearApproval() {
    clearTimeout(approvalTimer);

    pendingRequest = null;

    element('approval').hidden = true;

    element('request-text').textContent = '';

    element('server').disabled = busy;
}

function rejectSearch(reason) {
    if (!pendingRequest) {
        return;
    }

    respond(
        pendingRequest.id,
        false,
        null,
        reason || 'Запрос отклонён'
    );

    clearApproval();

    log('Запрос отклонён');
}

function prepareSearch(message) {
    if (busy || pendingRequest) {
        respond(
            message.id,
            false,
            null,
            'Другой запрос уже выполняется'
        );

        return;
    }

    try {
        const data = validateSearch(message.data);

        pendingRequest = {
            id: message.id,
            data: data
        };

        element('server').disabled = true;

        element('request-text').textContent =
            (data.query || 'Поиск без описания') +
            '\n\nРежим: ' + data.mode +
            '\nТип: ' + data.media_type +
            '\nРезультатов: ' + data.limit +
            '\nИзбранное: ' +
            (data.favorites || []).length +
            '\nИсключения: ' +
            (data.excluded || []).length;

        element('approval').hidden = false;

        element('approval').scrollIntoView({
            behavior: 'smooth'
        });

        log('Получен запрос из Lampa');

        approvalTimer = setTimeout(function () {
            rejectSearch(
                'Истекло время подтверждения'
            );
        }, 90000);
    } catch (error) {
        respond(
            message.id,
            false,
            null,
            error.message
        );
    }
}

async function executeSearch() {
    if (!pendingRequest || busy) {
        return;
    }

    const current = pendingRequest;

    busy = true;

    clearApproval();

    element('server').disabled = true;

    log('Запуск AI-поиска...');

    try {
        const result = await request(
            '/api/search',
            current.data,
            480000
        );

        const count = Array.isArray(result.results)
            ? result.results.length
            : 0;

        log('Найдено результатов: ' + count);

        respond(
            current.id,
            true,
            result,
            null
        );
    } catch (error) {
        log('Ошибка поиска: ' + error.message);

        respond(
            current.id,
            false,
            null,
            error.message
        );
    } finally {
        busy = false;

        element('server').disabled = false;
    }
}

async function handleMessage(message) {
    if (
        !message ||
        message.type !== 'REQUEST' ||
        typeof message.id !== 'string'
    ) {
        return;
    }

    if (message.path === '/api/status') {
        const now = Date.now();

        if (now - lastStatusRequest < 2000) {
            respond(
                message.id,
                false,
                null,
                'Повторите проверку через 2 секунды'
            );

            return;
        }

        lastStatusRequest = now;

        try {
            const status = await checkStatus();

            respond(
                message.id,
                true,
                status,
                null
            );
        } catch (error) {
            respond(
                message.id,
                false,
                null,
                error.message
            );
        }

        return;
    }

    if (message.path === '/api/search') {
        prepareSearch(message);
    }
}

async function connectLampa() {
    if (!Number.isInteger(tabId) || tabId <= 0) {
        throw new Error('Не определена вкладка Lampa');
    }

    const currentPort = chrome.tabs.connect(
        tabId,
        {
            name: 'kinomind-local',
            frameId: 0
        }
    );

    port = currentPort;

    currentPort.onMessage.addListener(
        handleMessage
    );

    currentPort.onDisconnect.addListener(
        function () {
            if (port !== currentPort) {
                return;
            }

            const error = chrome.runtime.lastError;

            port = null;

            clearApproval();

            badge(
                'lampa-status',
                'Отключена',
                'offline'
            );

            log(
                error
                    ? error.message
                    : 'Вкладка Lampa отключена'
            );
        }
    );

    badge(
        'lampa-status',
        'Подключена',
        'online'
    );

    log('Вкладка Lampa подключена');
}

element('check').addEventListener(
    'click',
    function () {
        checkStatus().catch(function () {});
    }
);

element('server').addEventListener(
    'change',
    function () {
        localStorage.setItem(
            'kinomind_local_server',
            getServer()
        );

        checkStatus().catch(function () {});
    }
);

element('approve').addEventListener(
    'click',
    executeSearch
);

element('reject').addEventListener(
    'click',
    function () {
        rejectSearch('Поиск отменён пользователем');
    }
);

connectLampa().catch(function (error) {
    badge(
        'lampa-status',
        'Ошибка',
        'offline'
    );

    log(error.message);
});

checkStatus().catch(function () {});
