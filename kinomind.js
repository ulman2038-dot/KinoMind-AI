/**
 * KinoMind AI
 * Version: 1.1.0-beta
 * Local Edition
 *
 * Lampa.mx plugin
 * Ollama + BGE-M3 + SQLite
 * KinoMind Bridge support
 *
 * Repository:
 * https://github.com/ulman2038-dot/KinoMind-AI
 */

(function () {
    'use strict';

    if (window.kinomind_plugin_loaded) {
        return;
    }

    window.kinomind_plugin_loaded = true;

    /* ==========================================
       CONFIGURATION
    ========================================== */

    var PLUGIN = {
        name: 'KinoMind AI',
        version: '1.1.0-beta',
        prefix: 'kinomind_',
        server: 'http://192.168.0.27:8090',
        bridgeVersion: '1.1.0',

        repository:
            'https://github.com/ulman2038-dot/KinoMind-AI',

        connection: {
            mode: 'local',
            bridge: true,
            remote: false
        }
    };

    var STATE = {
        initialized: false,
        loading: false,
        currentRequest: null,
        lastQuery: '',
        lastResults: [],
        lastStatus: null,
        lastError: '',
        menuInstalled: false,
        settingsInstalled: false
    };

    /* ==========================================
       LOGGING
    ========================================== */

    function log(message, data) {
        if (!window.console) {
            return;
        }

        if (typeof data !== 'undefined') {
            console.log(
                '[KinoMind AI]',
                message,
                data
            );
        } else {
            console.log(
                '[KinoMind AI]',
                message
            );
        }
    }

    function logError(message, data) {
        if (window.console) {
            console.error(
                '[KinoMind AI]',
                message,
                data || ''
            );
        }
    }

    /* ==========================================
       STORAGE
    ========================================== */

    function get(key, fallback) {
        try {
            return Lampa.Storage.get(
                PLUGIN.prefix + key,
                fallback
            );
        } catch (e) {
            return fallback;
        }
    }

    function set(key, value) {
        try {
            Lampa.Storage.set(
                PLUGIN.prefix + key,
                value
            );
        } catch (e) {
            logError('Ошибка сохранения настроек', e);
        }
    }

    function getArray(key) {
        var value = get(key, []);

        return Array.isArray(value)
            ? value
            : [];
    }

    function enabled(key, fallback) {
        var value = get(key, fallback);

        return (
            value === true ||
            value === 'true' ||
            value === 1 ||
            value === '1'
        );
    }

    /* ==========================================
       HELPERS
    ========================================== */

    function escapeHTML(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function truncate(value, length) {
        value = String(value || '');

        return value.length > length
            ? value.substring(0, length) + '…'
            : value;
    }

    function notify(message) {
        if (
            window.Lampa &&
            Lampa.Noty &&
            Lampa.Noty.show
        ) {
            Lampa.Noty.show(
                escapeHTML(message)
            );
        }

        log(message);
    }

    function controller() {
        try {
            return Lampa.Controller.enabled();
        } catch (e) {
            return 'content';
        }
    }

    function restoreController(name) {
        try {
            Lampa.Controller.toggle(
                name || 'content'
            );
        } catch (e) {
            logError(
                'Ошибка восстановления контроллера',
                e
            );
        }
    }

    function select(title, items, callback, back) {
        var previous = controller();

        if (!items || !items.length) {
            notify('Список пуст');
            return;
        }

        Lampa.Select.show({
            title: title,
            items: items,

            onSelect: function (item) {
                restoreController(previous);

                setTimeout(function () {
                    if (callback) {
                        callback(item);
                    }
                }, 50);
            },

            onBack: function () {
                restoreController(previous);

                if (back) {
                    setTimeout(back, 50);
                }
            }
        });
    }

    function input(title, value, callback) {
        var previous = controller();

        if (
            Lampa.Input &&
            typeof Lampa.Input.edit === 'function'
        ) {
            Lampa.Input.edit({
                title: title,
                value: value || '',
                free: true,
                nosave: true
            }, function (result) {
                restoreController(previous);

                callback(
                    String(result || '').trim()
                );
            });

            return;
        }

        var result = window.prompt(
            title,
            value || ''
        );

        if (result !== null) {
            callback(
                String(result).trim()
            );
        }
    }

    function server() {
        return String(
            get('server', PLUGIN.server)
        ).replace(/\/+$/, '');
    }

    function validLocalServer(value) {
        return /^http:\/\/(?:localhost|127\.0\.0\.1|192\.168\.0\.27):8090$/i
            .test(value);
    }

    function resultLimit() {
        var value = parseInt(
            get('limit', 12),
            10
        );

        if (isNaN(value)) {
            value = 12;
        }

        return Math.max(
            1,
            Math.min(30, value)
        );
    }

    function mediaType() {
        var value = get('media_type', 'all');

        if (
            value !== 'movie' &&
            value !== 'tv'
        ) {
            return 'all';
        }

        return value;
    }

    function mediaName(value) {
        if (value === 'movie') {
            return 'Фильмы';
        }

        if (value === 'tv') {
            return 'Сериалы';
        }

        return 'Фильмы и сериалы';
    }

    /* ==========================================
       STYLES
    ========================================== */

    function installStyles() {
        if ($('#kinomind-styles').length) {
            return;
        }

        var css = [

            '.kinomind-menu .menu__ico {',
            '    color: #a697ff;',
            '}',

            '.kinomind-menu.focus .menu__ico {',
            '    color: inherit;',
            '}',

            '.kinomind-overlay {',
            '    position: fixed;',
            '    inset: 0;',
            '    z-index: 999999;',
            '    display: flex;',
            '    align-items: center;',
            '    justify-content: center;',
            '    background: rgba(5,8,18,.88);',
            '    backdrop-filter: blur(12px);',
            '}',

            '.kinomind-loader {',
            '    width: 29em;',
            '    max-width: 90%;',
            '    padding: 2.5em;',
            '    text-align: center;',
            '    border-radius: 1.4em;',
            '    background: #171d2d;',
            '    border: 1px solid rgba(255,255,255,.12);',
            '    box-shadow: 0 1em 5em rgba(0,0,0,.5);',
            '}',

            '.kinomind-spinner {',
            '    width: 4em;',
            '    height: 4em;',
            '    margin: 0 auto 1.6em;',
            '    border-radius: 50%;',
            '    border: .25em solid #37364f;',
            '    border-top-color: #9b8cff;',
            '    border-right-color: #7165ff;',
            '    animation: kinomind-spin .9s linear infinite;',
            '}',

            '@keyframes kinomind-spin {',
            '    from { transform: rotate(0deg); }',
            '    to { transform: rotate(360deg); }',
            '}',

            '.kinomind-loader-title {',
            '    font-size: 1.7em;',
            '    font-weight: 600;',
            '    margin-bottom: .6em;',
            '    color: #fff;',
            '}',

            '.kinomind-loader-text {',
            '    color: #c8c6e5;',
            '    line-height: 1.5;',
            '}',

            '.kinomind-loader-hint {',
            '    margin-top: 1.5em;',
            '    color: #929ab7;',
            '    font-size: .85em;',
            '}',

            '.kinomind-loader-cancel {',
            '    margin-top: 1.5em;',
            '    padding: .8em 1.4em;',
            '    border-radius: .7em;',
            '    background: #7061ed;',
            '    color: white;',
            '    cursor: pointer;',
            '}',

            '.kinomind-loader-cancel:hover {',
            '    background: #8b7cff;',
            '}',

            '.kinomind-card-button {',
            '    cursor: pointer;',
            '}',

            '.kinomind-card-button svg {',
            '    width: 1.4em;',
            '    height: 1.4em;',
            '}'

        ].join('\n');

        $('<style>')
            .attr('id', 'kinomind-styles')
            .text(css)
            .appendTo('head');
    }

    function icon() {
        return [
            '<svg viewBox="0 0 32 32"',
            ' xmlns="http://www.w3.org/2000/svg"',
            ' fill="none">',
            '<path d="M16 3L19 12L28 15L19 18L16 27',
            'L13 18L4 15L13 12L16 3Z"',
            ' stroke="currentColor"',
            ' stroke-width="2.3"',
            ' stroke-linejoin="round"/>',
            '<path d="M25 2V9M21.5 5.5H28.5"',
            ' stroke="currentColor"',
            ' stroke-width="2"',
            ' stroke-linecap="round"/>',
            '<circle cx="7" cy="25" r="2"',
            ' fill="currentColor"/>',
            '</svg>'
        ].join('');
    }

    /* ==========================================
       KINOMIND BRIDGE
    ========================================== */

    var KinoMindConnection = (function () {

        var connected = false;
        var detected = false;
        var version = '';
        var sequence = 0;
        var requests = Object.create(null);

        var origin = window.location.origin;

        function isLampaWebsite() {
            return origin === 'http://lampa.mx';
        }

        function createId() {
            sequence++;

            return (
                'km_' +
                Date.now() +
                '_' +
                sequence
            );
        }

        function send(message) {
            message.source = 'KINOMIND_PLUGIN';

            window.postMessage(
                message,
                origin
            );
        }

        function ping() {
            if (!isLampaWebsite()) {
                return;
            }

            send({
                type: 'PING'
            });
        }

        function remove(id) {
            if (!requests[id]) {
                return;
            }

            clearTimeout(requests[id].timer);

            delete requests[id];
        }

        function fail(id, message) {
            var request = requests[id];

            if (!request) {
                return;
            }

            remove(id);

            STATE.lastError = String(message);

            if (request.error) {
                request.error(message);
            }
        }

        function complete(id, data) {
            var request = requests[id];

            if (!request) {
                return;
            }

            remove(id);

            STATE.lastError = '';

            if (request.success) {
                request.success(data);
            }
        }

        function request(path, data, success, error) {
            var id = createId();

            var timeout = path === '/api/status'
                ? 20000
                : 600000;

            requests[id] = {
                success: success,
                error: error,
                dispatched: false,

                timer: setTimeout(function () {
                    fail(
                        id,
                        'Превышено время ожидания KinoMind Bridge'
                    );
                }, timeout)
            };

            function dispatch() {
                if (!requests[id]) {
                    return;
                }

                if (!connected) {
                    fail(
                        id,
                        detected
                            ? 'Откройте окно KinoMind Bridge'
                            : 'Расширение KinoMind Bridge не обнаружено'
                    );

                    return;
                }

                requests[id].dispatched = true;

                log('Запрос через Bridge: ' + path);

                send({
                    type: 'REQUEST',
                    id: id,
                    path: path,
                    data: data || null
                });
            }

            if (connected) {
                dispatch();
            } else {
                ping();

                setTimeout(dispatch, 700);
            }

            return {
                abort: function () {
                    remove(id);
                }
            };
        }

        window.addEventListener(
            'message',
            function (event) {

                if (
                    event.source !== window ||
                    event.origin !== origin
                ) {
                    return;
                }

                var message = event.data;

                if (
                    !message ||
                    message.source !== 'KINOMIND_BRIDGE'
                ) {
                    return;
                }

                if (message.type === 'CONNECTION') {
                    detected = true;

                    connected = Boolean(
                        message.connected
                    );

                    version = String(
                        message.version || ''
                    );

                    log(
                        connected
                            ? 'Bridge подключён'
                            : 'Bridge установлен, окно не подключено'
                    );

                    if (!connected) {
                        Object.keys(requests).forEach(
                            function (id) {
                                if (
                                    requests[id] &&
                                    requests[id].dispatched
                                ) {
                                    fail(
                                        id,
                                        'Соединение с Bridge потеряно'
                                    );
                                }
                            }
                        );
                    }

                    return;
                }

                if (
                    message.type !== 'RESPONSE' ||
                    typeof message.id !== 'string' ||
                    !Object.prototype.hasOwnProperty.call(
                        requests,
                        message.id
                    )
                ) {
                    return;
                }

                if (message.ok) {
                    complete(
                        message.id,
                        message.data
                    );
                } else {
                    fail(
                        message.id,
                        String(
                            message.error ||
                            'Ошибка KinoMind Bridge'
                        )
                    );
                }
            }
        );

        return {
            ping: ping,
            request: request,
            isLampaWebsite: isLampaWebsite,

            connected: function () {
                return connected;
            },

            detected: function () {
                return detected;
            },

            version: function () {
                return version;
            }
        };

    })();

    /* ==========================================
       DIRECT LOCAL API
       For compatible local environments
    ========================================== */

    function apiDirect(path, data, success, error) {
        var base = server();

        if (!validLocalServer(base)) {
            error('Недопустимый адрес локального сервера');
            return null;
        }

        var xhr = new XMLHttpRequest();

        var method = data ? 'POST' : 'GET';

        xhr.open(
            method,
            base + path,
            true
        );

        xhr.timeout = data
            ? 480000
            : 15000;

        xhr.setRequestHeader(
            'Accept',
            'application/json'
        );

        if (data) {
            xhr.setRequestHeader(
                'Content-Type',
                'application/json'
            );
        }

        xhr.onload = function () {
            if (
                xhr.status < 200 ||
                xhr.status >= 300
            ) {
                error(
                    'Ошибка сервера HTTP ' +
                    xhr.status
                );

                return;
            }

            var result;

            try {
                result = JSON.parse(
                    xhr.responseText
                );
            } catch (e) {
                error('Некорректный ответ сервера');
                return;
            }

            success(result);
        };

        xhr.onerror = function () {
            error(
                'Нет подключения к локальному серверу'
            );
        };

        xhr.ontimeout = function () {
            error(
                'Превышено время ожидания сервера'
            );
        };

        xhr.send(
            data
                ? JSON.stringify(data)
                : null
        );

        return xhr;
    }

    /* ==========================================
       API ROUTER
    ========================================== */

    function api(path, data, success, error) {

        error = error || function (message) {
            notify(message);
        };

        if (
            path !== '/api/status' &&
            path !== '/api/search'
        ) {
            error('Неизвестный маршрут API');
            return null;
        }

        /*
         * IMPORTANT:
         * Original HTTP Lampa must use Bridge.
         * Never fall back to direct XHR here.
         */

        if (KinoMindConnection.isLampaWebsite()) {
            return KinoMindConnection.request(
                path,
                data,
                success,
                error
            );
        }

        var hostname = window.location.hostname;

        var localEnvironment = (
            hostname === 'localhost' ||
            hostname === '127.0.0.1' ||
            hostname === '192.168.0.27'
        );

        if (localEnvironment) {
            return apiDirect(
                path,
                data,
                success,
                error
            );
        }

        error(
            'Для этой версии Lampa подключение ещё не настроено'
        );

        return null;
    }

    /* ==========================================
       LOADING SCREEN
    ========================================== */

    var loaderElement = null;
    var loaderTimer = null;
    var loaderSeconds = 0;

    function cancelSearch() {
        if (
            STATE.currentRequest &&
            STATE.currentRequest.abort
        ) {
            STATE.currentRequest.abort();
        }

        hideLoader();

        notify('Ожидание поиска отменено');
    }

    function escapeHandler(event) {
        if (
            STATE.loading &&
            (
                event.key === 'Escape' ||
                event.keyCode === 27 ||
                event.keyCode === 8
            )
        ) {
            event.preventDefault();
            event.stopPropagation();

            cancelSearch();
        }
    }

    function showLoader() {
        hideLoader();

        STATE.loading = true;
        loaderSeconds = 0;

        loaderElement = $(
            '<div class="kinomind-overlay">' +
                '<div class="kinomind-loader">' +
                    '<div class="kinomind-spinner"></div>' +

                    '<div class="kinomind-loader-title">' +
                        'KinoMind AI' +
                    '</div>' +

                    '<div class="kinomind-loader-text"></div>' +

                    '<div class="kinomind-loader-hint"></div>' +

                    '<div class="kinomind-loader-cancel">' +
                        'Отменить' +
                    '</div>' +
                '</div>' +
            '</div>'
        );

        loaderElement
            .find('.kinomind-loader-text')
            .text(
                KinoMindConnection.isLampaWebsite()
                    ? 'Подтвердите поиск в окне KinoMind Bridge'
                    : 'Выполняется интеллектуальный поиск'
            );

        loaderElement
            .find('.kinomind-loader-hint')
            .text('Ожидание ответа сервера');

        loaderElement
            .find('.kinomind-loader-cancel')
            .on('click', cancelSearch);

        $('body').append(loaderElement);

        document.addEventListener(
            'keydown',
            escapeHandler,
            true
        );

        loaderTimer = setInterval(function () {
            loaderSeconds++;

            if (!loaderElement) {
                return;
            }

            loaderElement
                .find('.kinomind-loader-hint')
                .text(
                    'Прошло ' +
                    loaderSeconds +
                    ' сек. · ESC — отменить'
                );

            if (loaderSeconds === 15) {
                loaderElement
                    .find('.kinomind-loader-text')
                    .text(
                        'Ожидание подтверждения или ответа нейросети'
                    );
            }
        }, 1000);
    }

    function hideLoader() {
        STATE.loading = false;
        STATE.currentRequest = null;

        clearInterval(loaderTimer);

        document.removeEventListener(
            'keydown',
            escapeHandler,
            true
        );

        if (loaderElement) {
            loaderElement.remove();
            loaderElement = null;
        }
    }

    /* ==========================================
       MOVIE HELPERS
    ========================================== */

    function movieTitle(movie) {
        return String(
            movie.title ||
            movie.name ||
            movie.original_title ||
            movie.original_name ||
            'Без названия'
        );
    }

    function movieYear(movie) {
        return String(
            movie.year ||
            movie.release_date ||
            movie.first_air_date ||
            ''
        ).substring(0, 4);
    }

    function movieUid(movie) {
        if (movie.uid) {
            return String(movie.uid);
        }

        if (movie.imdb_id) {
            return 'imdb:' + movie.imdb_id;
        }

        if (movie.tmdb_id || movie.id) {
            return (
                'tmdb:' +
                (movie.media_type || 'movie') +
                ':' +
                (movie.tmdb_id || movie.id)
            );
        }

        return (
            movieTitle(movie) +
            ':' +
            movieYear(movie)
        );
    }

    function movieRating(movie) {
        var rating = Number(
            movie.vote_average ||
            movie.rating ||
            0
        );

        return rating > 0
            ? rating.toFixed(1)
            : '';
    }

    function movieGenres(movie) {
        if (!Array.isArray(movie.genres)) {
            return '';
        }

        return movie.genres.map(function (genre) {
            return typeof genre === 'string'
                ? genre
                : genre.name || '';
        }).filter(Boolean).join(', ');
    }

    function compactMovie(movie) {
        return {
            uid: movieUid(movie),
            title: movieTitle(movie),
            original_title: movie.original_title || '',
            year: movieYear(movie),
            media_type: movie.media_type || 'movie',
            tmdb_id: movie.tmdb_id || null,
            imdb_id: movie.imdb_id || null,
            poster: movie.poster || '',
            overview: truncate(movie.overview, 1000),
            vote_average: Number(
                movie.vote_average || 0
            ),
            genres: movie.genres || [],
            ai_reason: truncate(movie.ai_reason, 500)
        };
    }

    function movieSubtitle(movie) {
        var parts = [];

        if (movieYear(movie)) {
            parts.push(movieYear(movie));
        }

        parts.push(
            movie.media_type === 'tv'
                ? 'Сериал'
                : 'Фильм'
        );

        if (movieRating(movie)) {
            parts.push(
                '★ ' + movieRating(movie)
            );
        }

        if (movieGenres(movie)) {
            parts.push(
                truncate(movieGenres(movie), 65)
            );
        }

        return parts.join(' · ');
    }

    /* ==========================================
       HISTORY
    ========================================== */

    function saveHistory(query, mode) {
        if (!query || !enabled('save_history', true)) {
            return;
        }

        var history = getArray('history');

        history = history.filter(function (item) {
            var title = typeof item === 'string'
                ? item
                : item.query;

            return title !== query;
        });

        history.unshift({
            query: query,
            mode: mode || 'auto',
            time: Date.now()
        });

        set('history', history.slice(0, 50));
    }

    function showHistory() {
        var history = getArray('history');

        if (!history.length) {
            notify('История поиска пока пуста');
            return;
        }

        var items = history.map(function (entry) {
            var query = typeof entry === 'string'
                ? entry
                : entry.query;

            return {
                title: escapeHTML(query),

                subtitle: entry.time
                    ? new Date(entry.time).toLocaleString('ru-RU')
                    : 'Повторить поиск',

                query: query,
                mode: entry.mode || 'auto'
            };
        });

        items.push({
            title: 'Очистить историю',
            action: 'clear'
        });

        select(
            'История поиска',
            items,
            function (item) {
                if (item.action === 'clear') {
                    set('history', []);

                    notify('История очищена');
                    return;
                }

                runSearch(
                    item.query,
                    item.mode
                );
            },
            mainMenu
        );
    }

    /* ==========================================
       FAVORITES
    ========================================== */

    function isFavorite(movie) {
        return getArray('favorites').some(
            function (item) {
                return movieUid(item) === movieUid(movie);
            }
        );
    }

    function toggleFavorite(movie) {
        var favorites = getArray('favorites');

        var exists = isFavorite(movie);

        favorites = favorites.filter(function (item) {
            return movieUid(item) !== movieUid(movie);
        });

        if (!exists) {
            favorites.unshift(
                compactMovie(movie)
            );
        }

        set(
            'favorites',
            favorites.slice(0, 200)
        );

        notify(
            exists
                ? 'Удалено из избранного KinoMind'
                : 'Добавлено в избранное KinoMind'
        );
    }

    function showFavorites() {
        var favorites = getArray('favorites');

        if (!favorites.length) {
            notify('Избранное KinoMind пока пусто');
            return;
        }

        showResults(
            favorites,
            'Избранное KinoMind',
            mainMenu
        );
    }

    /* ==========================================
       WATCHED
    ========================================== */

    function watchedIds() {
        return getArray('watched').map(
            function (item) {
                return typeof item === 'string'
                    ? item
                    : movieUid(item);
            }
        );
    }

    function isWatched(movie) {
        return watchedIds().indexOf(
            movieUid(movie)
        ) !== -1;
    }

    function toggleWatched(movie) {
        var watched = watchedIds();

        var uid = movieUid(movie);

        var index = watched.indexOf(uid);

        if (index !== -1) {
            watched.splice(index, 1);

            notify('Отметка просмотра удалена');
        } else {
            watched.unshift(uid);

            notify('Отмечено как просмотренное');
        }

        set(
            'watched',
            watched.slice(0, 500)
        );
    }

    /* ==========================================
       NATIVE LAMPA MOVIE CARD
    ========================================== */

    function openNativeSearch(movie) {
        var title = movieTitle(movie);

        try {
            if (
                Lampa.Search &&
                typeof Lampa.Search.open === 'function'
            ) {
                Lampa.Search.open({
                    query: title
                });

                return;
            }

            Lampa.Activity.push({
                component: 'search',
                title: title,
                search: title,
                query: title,
                url: ''
            });
        } catch (error) {
            logError('Не удалось открыть поиск', error);

            notify(
                'Найдите в Lampa: ' + title
            );
        }
    }

    function openMovie(movie) {
        var id = Number(movie.tmdb_id);

        if (!Number.isInteger(id) || id <= 0) {
            openNativeSearch(movie);
            return;
        }

        var type = movie.media_type === 'tv'
            ? 'tv'
            : 'movie';

        try {
            Lampa.Activity.push({
                component: 'full',
                source: 'tmdb',
                id: id,
                method: type,
                url: type + '/' + id,
                title: movieTitle(movie),

                card: {
                    id: id,
                    title: movieTitle(movie),
                    name: movieTitle(movie),
                    media_type: type,

                    original_title:
                        movie.original_title || '',

                    original_name:
                        movie.original_title || '',

                    overview: movie.overview || '',

                    release_date:
                        movie.release_date || '',

                    first_air_date:
                        movie.release_date || '',

                    vote_average:
                        Number(movie.vote_average || 0)
                }
            });
        } catch (error) {
            logError(
                'Ошибка открытия карточки',
                error
            );

            openNativeSearch(movie);
        }
    }

    /* ==========================================
       MOVIE ACTIONS
    ========================================== */

    function showMovieActions(movie, back) {
        var items = [
            {
                title: 'Открыть в Lampa',

                subtitle: movie.tmdb_id
                    ? 'Открыть карточку'
                    : 'Найти по названию',

                action: 'open'
            },

            {
                title: 'Описание',

                subtitle: escapeHTML(
                    truncate(
                        movie.overview ||
                        'Описание отсутствует',
                        240
                    )
                ),

                action: 'overview'
            },

            {
                title: 'Найти похожие',

                subtitle:
                    'Подобрать похожие фильмы и сериалы',

                action: 'similar'
            },

            {
                title: isFavorite(movie)
                    ? 'Удалить из избранного KinoMind'
                    : 'Добавить в избранное KinoMind',

                action: 'favorite'
            },

            {
                title: isWatched(movie)
                    ? 'Снять отметку просмотра'
                    : 'Отметить как просмотренное',

                action: 'watched'
            }
        ];

        if (movie.ai_reason) {
            items.splice(1, 0, {
                title: 'Почему AI выбрал этот фильм?',

                subtitle: escapeHTML(
                    truncate(
                        movie.ai_reason,
                        250
                    )
                ),

                action: 'reason'
            });
        }

        select(
            escapeHTML(movieTitle(movie)) +
                ' ' +
                escapeHTML(movieYear(movie)),

            items,

            function (item) {
                switch (item.action) {
                    case 'open':
                        openMovie(movie);
                        break;

                    case 'similar':
                        searchSimilar(movie);
                        break;

                    case 'favorite':
                        toggleFavorite(movie);
                        showMovieActions(movie, back);
                        break;

                    case 'watched':
                        toggleWatched(movie);
                        showMovieActions(movie, back);
                        break;

                    case 'overview':
                        showMovieText(
                            movie,
                            'Описание',
                            movie.overview,
                            back
                        );
                        break;

                    case 'reason':
                        showMovieText(
                            movie,
                            'Анализ KinoMind AI',
                            movie.ai_reason,
                            back
                        );
                        break;
                }
            },

            back
        );
    }

    function showMovieText(movie, title, text, back) {
        select(
            title,

            [
                {
                    title: escapeHTML(movieTitle(movie)),

                    subtitle: escapeHTML(
                        text || 'Информация отсутствует'
                    )
                },
                {
                    title: 'Назад'
                }
            ],

            function () {
                showMovieActions(movie, back);
            },

            function () {
                showMovieActions(movie, back);
            }
        );
    }

    /* ==========================================
       SEARCH RESULTS
    ========================================== */

    function showResults(results, title, back) {
        if (!Array.isArray(results) || !results.length) {
            notify('Ничего не найдено');
            return;
        }

        var items = results.map(
            function (movie, index) {

                var prefix = '';

                if (isFavorite(movie)) {
                    prefix += '★ ';
                }

                if (isWatched(movie)) {
                    prefix += '✓ ';
                }

                var description = movieSubtitle(movie);

                if (movie.ai_reason) {
                    description +=
                        ' — ' +
                        truncate(movie.ai_reason, 130);
                }

                return {
                    title:
                        prefix +
                        (index + 1) +
                        '. ' +
                        escapeHTML(movieTitle(movie)),

                    subtitle: escapeHTML(description),

                    movie: movie
                };
            }
        );

        select(
            title + ' · ' + results.length,

            items,

            function (item) {
                showMovieActions(
                    item.movie,

                    function () {
                        showResults(
                            results,
                            title,
                            back
                        );
                    }
                );
            },

            back || mainMenu
        );
    }

    /* ==========================================
       AI SEARCH
    ========================================== */

    function searchPayload(query, mode) {
        var favorites = getArray('favorites');

        var payload = {
            query: String(query || '').substring(0, 1500),

            mode: mode || 'auto',

            media_type: mediaType(),

            limit: resultLimit(),

            favorites: [],

            excluded: []
        };

        if (
            enabled('use_favorites', true) ||
            mode === 'personal'
        ) {
            payload.favorites = favorites
                .slice(0, 50)
                .map(function (movie) {
                    return movieTitle(movie)
                        .substring(0, 300);
                });
        }

        if (enabled('exclude_watched', true)) {
            payload.excluded = watchedIds()
                .slice(0, 500);
        }

        var rating = Number(
            get('min_rating', 0)
        );

        var yearFrom = parseInt(
            get('year_from', 0),
            10
        );

        var yearTo = parseInt(
            get('year_to', 0),
            10
        );

        if (rating > 0 && rating <= 10) {
            payload.min_rating = rating;
        }

        if (yearFrom >= 1888) {
            payload.year_from = yearFrom;
        }

        if (yearTo >= 1888) {
            payload.year_to = yearTo;
        }

        return payload;
    }

    function searchTitle(mode) {
        var names = {
            auto: 'Результаты AI-поиска',
            new: 'Новинки',
            trending: 'Популярное',
            upcoming: 'Скоро выйдут',
            random: 'Случайная подборка',
            similar: 'Похожие фильмы',
            personal: 'Рекомендации для вас'
        };

        return names[mode] || names.auto;
    }

    function runSearch(query, mode) {
        if (STATE.loading) {
            notify('Поиск уже выполняется');
            return;
        }

        query = String(query || '').trim();

        mode = mode || 'auto';

        if (!query && mode === 'auto') {
            notify('Введите описание фильма');
            return;
        }

        if (
            mode === 'personal' &&
            !getArray('favorites').length
        ) {
            notify(
                'Сначала добавьте фильмы в избранное KinoMind'
            );

            return;
        }

        var payload = searchPayload(
            query,
            mode
        );

        if (
            payload.year_from &&
            payload.year_to &&
            payload.year_from > payload.year_to
        ) {
            notify('Проверьте диапазон годов');
            return;
        }

        STATE.lastQuery = query;

        if (query) {
            saveHistory(query, mode);
        }

        showLoader();

        log('Запуск поиска. Режим: ' + mode);

        STATE.currentRequest = api(
            '/api/search',

            payload,

            function (response) {
                hideLoader();

                if (
                    !response ||
                    !Array.isArray(response.results)
                ) {
                    notify('Сервер вернул некорректные данные');
                    return;
                }

                var results = response.results.filter(
                    function (item) {
                        return (
                            item &&
                            typeof item === 'object'
                        );
                    }
                );

                STATE.lastResults = results;

                log(
                    'Получено результатов: ' +
                    results.length
                );

                if (
                    response.warnings &&
                    response.warnings.length
                ) {
                    log(
                        'Предупреждения сервера',
                        response.warnings
                    );
                }

                if (!results.length) {
                    if (response.clarification) {
                        showClarification(
                            query,
                            String(response.clarification)
                        );
                    } else {
                        showNoResults(query, mode);
                    }

                    return;
                }

                showResults(
                    results,
                    searchTitle(mode),
                    mainMenu
                );
            },

            function (message) {
                hideLoader();

                STATE.lastError = String(message);

                logError(
                    'Ошибка поиска',
                    message
                );

                showConnectionError(message);
            }
        );
    }

    function searchInput() {
        input(
            'Опишите фильм, сериал или сцену',

            '',

            function (query) {
                if (query) {
                    runSearch(query, 'auto');
                }
            }
        );
    }

    function searchSimilar(movie) {
        var query =
            'Найди фильмы или сериалы, похожие на «' +
            movieTitle(movie) +
            '»';

        if (movieYear(movie)) {
            query += ' ' + movieYear(movie) + ' года';
        }

        if (movie.overview) {
            query +=
                '. Сюжет: ' +
                truncate(movie.overview, 500);
        }

        runSearch(query, 'similar');
    }

    function showClarification(query, question) {
        select(
            'Уточнение KinoMind AI',

            [
                {
                    title: escapeHTML(question),
                    subtitle: 'Дополнить описание',
                    action: 'edit'
                },
                {
                    title: 'Вернуться в меню',
                    action: 'back'
                }
            ],

            function (item) {
                if (item.action === 'edit') {
                    input(
                        'Уточните описание',
                        query,

                        function (value) {
                            if (value) {
                                runSearch(value, 'auto');
                            }
                        }
                    );
                } else {
                    mainMenu();
                }
            },

            mainMenu
        );
    }

    function showNoResults(query, mode) {
        select(
            'Ничего не найдено',

            [
                {
                    title: 'Изменить описание',
                    subtitle: escapeHTML(query),
                    action: 'edit'
                },
                {
                    title: 'Сбросить фильтры и повторить',
                    action: 'reset'
                },
                {
                    title: 'Главное меню',
                    action: 'back'
                }
            ],

            function (item) {
                if (item.action === 'edit') {
                    input(
                        'Описание фильма',

                        query,

                        function (value) {
                            if (value) {
                                runSearch(value, 'auto');
                            }
                        }
                    );
                } else if (item.action === 'reset') {
                    resetFilters();

                    runSearch(query, mode);
                } else {
                    mainMenu();
                }
            },

            mainMenu
        );
    }

    /* ==========================================
       QUICK COLLECTIONS
    ========================================== */

    function quickCollections() {
        var collections = [
            {
                title: 'Фантастика и космос',
                query: 'Научная фантастика о космосе и других планетах'
            },
            {
                title: 'Фильмы с неожиданной концовкой',
                query: 'Фильмы с неожиданной развязкой и сюжетными поворотами'
            },
            {
                title: 'Психологические триллеры',
                query: 'Напряжённые психологические триллеры'
            },
            {
                title: 'Путешествия во времени',
                query: 'Фильмы о путешествиях во времени и временных петлях'
            },
            {
                title: 'Постапокалипсис',
                query: 'Выживание после глобальной катастрофы'
            },
            {
                title: 'Искусственный интеллект',
                query: 'Фильмы про искусственный интеллект и разумных роботов'
            },
            {
                title: 'Детективы',
                query: 'Запутанные детективы с расследованием преступлений'
            },
            {
                title: 'Ужасы',
                query: 'Атмосферные фильмы ужасов с мистикой'
            },
            {
                title: 'Комедии на вечер',
                query: 'Лёгкие смешные комедии для хорошего настроения'
            },
            {
                title: 'Семейный просмотр',
                query: 'Добрые фильмы для всей семьи'
            },
            {
                title: 'На реальных событиях',
                query: 'Фильмы основанные на реальных событиях'
            },
            {
                title: 'Киберпанк',
                query: 'Киберпанк, технологии будущего и антиутопии'
            },
            {
                title: 'Выживание',
                query: 'Фильмы о выживании в экстремальных условиях'
            },
            {
                title: 'Исторические фильмы',
                query: 'Масштабные исторические фильмы и приключения'
            },
            {
                title: 'Аниме',
                query: 'Полнометражное аниме и интересные аниме-сериалы'
            },
            {
                title: 'Малоизвестные фильмы',
                query: 'Недооценённые малоизвестные фильмы с интересным сюжетом'
            }
        ];

        select(
            'Тематические подборки',

            collections,

            function (item) {
                runSearch(item.query, 'auto');
            },

            mainMenu
        );
    }

    /* ==========================================
       FILTERS
    ========================================== */

    function resetFilters() {
        set('media_type', 'all');
        set('min_rating', 0);
        set('year_from', 0);
        set('year_to', 0);
    }

    function selectMediaType(back) {
        select(
            'Тип контента',

            [
                {
                    title: 'Фильмы и сериалы',
                    value: 'all',
                    selected: mediaType() === 'all'
                },
                {
                    title: 'Только фильмы',
                    value: 'movie',
                    selected: mediaType() === 'movie'
                },
                {
                    title: 'Только сериалы',
                    value: 'tv',
                    selected: mediaType() === 'tv'
                }
            ],

            function (item) {
                set('media_type', item.value);

                if (back) {
                    back();
                }
            },

            back
        );
    }

    function selectRating() {
        var ratings = [
            0, 5, 6, 6.5, 7, 7.5, 8, 8.5, 9
        ];

        select(
            'Минимальный рейтинг',

            ratings.map(function (rating) {
                return {
                    title: rating
                        ? 'От ' + rating
                        : 'Любой рейтинг',

                    value: rating,

                    selected:
                        Number(get('min_rating', 0)) === rating
                };
            }),

            function (item) {
                set('min_rating', item.value);

                filtersMenu();
            },

            filtersMenu
        );
    }

    function selectYear(key, title) {
        input(
            title,

            String(get(key, 0) || ''),

            function (value) {
                if (!value || value === '0') {
                    set(key, 0);
                    filtersMenu();
                    return;
                }

                var year = Number(value);

                if (
                    !Number.isInteger(year) ||
                    year < 1888 ||
                    year > new Date().getFullYear() + 20
                ) {
                    notify('Некорректный год');
                    return;
                }

                set(key, year);

                filtersMenu();
            }
        );
    }

    function filtersMenu() {
        select(
            'Фильтры поиска',

            [
                {
                    title: 'Тип контента',
                    subtitle: mediaName(mediaType()),
                    action: 'type'
                },

                {
                    title: 'Минимальный рейтинг',
                    subtitle: String(
                        get('min_rating', 0) || 'Любой'
                    ),
                    action: 'rating'
                },

                {
                    title: 'Год выпуска от',
                    subtitle: String(
                        get('year_from', 0) || 'Любой'
                    ),
                    action: 'from'
                },

                {
                    title: 'Год выпуска до',
                    subtitle: String(
                        get('year_to', 0) || 'Любой'
                    ),
                    action: 'to'
                },

                {
                    title: 'Сбросить фильтры',
                    action: 'reset'
                },

                {
                    title: 'Начать поиск',
                    action: 'search'
                }
            ],

            function (item) {
                switch (item.action) {
                    case 'type':
                        selectMediaType(filtersMenu);
                        break;

                    case 'rating':
                        selectRating();
                        break;

                    case 'from':
                        selectYear(
                            'year_from',
                            'Начальный год'
                        );
                        break;

                    case 'to':
                        selectYear(
                            'year_to',
                            'Конечный год'
                        );
                        break;

                    case 'reset':
                        resetFilters();
                        notify('Фильтры сброшены');
                        filtersMenu();
                        break;

                    case 'search':
                        searchInput();
                        break;
                }
            },

            mainMenu
        );
    }

    /* ==========================================
       CONNECTION SETTINGS
    ========================================== */

    function remotePlaceholder() {
        select(
            'Подключение через интернет',

            [
                {
                    title: 'Функция находится в разработке',

                    subtitle:
                        'Удалённое подключение появится ' +
                        'в следующих версиях KinoMind AI.'
                },
                {
                    title: 'Сейчас доступна домашняя сеть',

                    subtitle:
                        'Обработка запросов выполняется локально'
                },
                {
                    title: 'Назад'
                }
            ],

            connectionMenu,

            connectionMenu
        );
    }

    function connectionMenu() {
        var bridgeStatus = 'Не обнаружен';

        if (KinoMindConnection.connected()) {
            bridgeStatus = 'Подключён';
        } else if (KinoMindConnection.detected()) {
            bridgeStatus = 'Откройте окно расширения';
        }

        select(
            'Подключение KinoMind AI',

            [
                {
                    title: 'Локальная сеть',
                    subtitle: 'Основной режим',
                    selected: true,
                    action: 'local'
                },

                {
                    title: 'KinoMind Bridge',
                    subtitle: bridgeStatus,
                    action: 'bridge'
                },

                {
                    title: 'Адрес локального сервера',

                    subtitle:
                        KinoMindConnection.isLampaWebsite()
                            ? 'Выбирается в окне Bridge'
                            : escapeHTML(server()),

                    action: 'server'
                },

                {
                    title: 'Проверить подключение',
                    subtitle: 'Сервер, Ollama и каталог',
                    action: 'check'
                },

                {
                    title: '🔒 Через интернет',
                    subtitle: 'Скоро · В разработке',
                    action: 'remote'
                }
            ],

            function (item) {
                switch (item.action) {
                    case 'local':
                        notify('Локальный режим активен');
                        break;

                    case 'bridge':
                        KinoMindConnection.ping();

                        setTimeout(function () {
                            notify(
                                KinoMindConnection.connected()
                                    ? 'Bridge подключён'
                                    : 'Нажмите на значок KinoMind Bridge в Chrome'
                            );
                        }, 500);

                        break;

                    case 'server':
                        if (KinoMindConnection.isLampaWebsite()) {
                            notify(
                                'Измените адрес в окне расширения Chrome'
                            );
                        } else {
                            changeServer();
                        }

                        break;

                    case 'check':
                        diagnostics();
                        break;

                    case 'remote':
                        remotePlaceholder();
                        break;
                }
            },

            settingsMenu
        );
    }

    function changeServer() {
        input(
            'Локальный сервер',

            server(),

            function (value) {
                value = value.replace(/\/+$/, '');

                if (!validLocalServer(value)) {
                    notify('Адрес не входит в список локальных серверов');
                    return;
                }

                set('server', value);

                notify('Адрес сохранён');
            }
        );
    }

    function showConnectionError(message) {
        select(
            'Ошибка подключения',

            [
                {
                    title: 'KinoMind AI',

                    subtitle: escapeHTML(
                        String(
                            message ||
                            'Сервер недоступен'
                        )
                    ),

                    action: 'back'
                },

                {
                    title: 'Проверить соединение',
                    action: 'check'
                },

                {
                    title: 'Настройки подключения',
                    action: 'settings'
                },

                {
                    title: 'Вернуться в меню',
                    action: 'back'
                }
            ],

            function (item) {
                if (item.action === 'check') {
                    diagnostics();
                } else if (item.action === 'settings') {
                    connectionMenu();
                } else {
                    mainMenu();
                }
            },

            mainMenu
        );
    }

    /* ==========================================
       DIAGNOSTICS
    ========================================== */

    function diagnostics() {
        notify('Проверка подключения KinoMind AI');

        api(
            '/api/status',

            null,

            function (data) {
                if (
                    !data ||
                    !data.ollama ||
                    !data.catalog
                ) {
                    showConnectionError(
                        'Некорректный ответ /api/status'
                    );

                    return;
                }

                STATE.lastStatus = data;

                var ollama = data.ollama;
                var catalog = data.catalog;
                var background = data.background || {};

                var total = Number(catalog.total || 0);
                var indexed = Number(catalog.indexed || 0);

                var percent = total
                    ? Math.round(indexed / total * 100)
                    : 0;

                var items = [
                    {
                        title: 'Сервер',
                        subtitle: 'Подключён'
                    },

                    {
                        title: 'Способ подключения',

                        subtitle:
                            KinoMindConnection.isLampaWebsite()
                                ? 'KinoMind Bridge'
                                : 'Локальный API'
                    },

                    {
                        title: 'Версия Bridge',

                        subtitle: escapeHTML(
                            KinoMindConnection.version() ||
                            'Не используется'
                        )
                    },

                    {
                        title: 'Ollama',

                        subtitle: ollama.connected
                            ? 'Подключена'
                            : 'Недоступна'
                    },

                    {
                        title: 'Языковая модель',

                        subtitle: escapeHTML(
                            ollama.model ||
                            'Не определена'
                        )
                    },

                    {
                        title: 'Наличие модели',

                        subtitle: ollama.model_available
                            ? 'Установлена'
                            : 'Не найдена'
                    },

                    {
                        title: 'Эмбеддинги',

                        subtitle: escapeHTML(
                            ollama.embedding_model ||
                            'Не определены'
                        )
                    },

                    {
                        title: 'Модель эмбеддингов',

                        subtitle:
                            ollama.embedding_available
                                ? 'Установлена'
                                : 'Не найдена'
                    },

                    {
                        title: 'Семантический поиск',

                        subtitle: data.semantic
                            ? 'Включён'
                            : 'Выключен'
                    },

                    {
                        title: 'Всего карточек',
                        subtitle: String(total)
                    },

                    {
                        title: 'Фильмов',

                        subtitle: String(
                            Number(catalog.movies || 0)
                        )
                    },

                    {
                        title: 'Сериалов',

                        subtitle: String(
                            Number(catalog.series || 0)
                        )
                    },

                    {
                        title: 'Проиндексировано',

                        subtitle:
                            indexed +
                            ' из ' +
                            total +
                            ' · ' +
                            percent +
                            '%'
                    },

                    {
                        title: 'Индексация',

                        subtitle: background.indexing
                            ? 'Выполняется'
                            : 'Ожидание'
                    },

                    {
                        title: 'Обновление каталога',

                        subtitle: background.updating
                            ? 'Выполняется'
                            : 'Ожидание'
                    },

                    {
                        title: 'Автоматическое обновление',

                        subtitle: data.automatic_updates
                            ? 'Включено'
                            : 'Выключено'
                    },

                    {
                        title: 'Последнее обновление',

                        subtitle: data.last_update
                            ? new Date(
                                data.last_update
                            ).toLocaleString('ru-RU')
                            : 'Нет данных'
                    },

                    {
                        title: 'Версия сервера',

                        subtitle: escapeHTML(
                            data.version || '—'
                        )
                    },

                    {
                        title: 'Версия плагина',
                        subtitle: PLUGIN.version
                    },

                    {
                        title: 'Вернуться',
                        action: 'back'
                    }
                ];

                select(
                    'Диагностика KinoMind AI',

                    items,

                    function () {
                        connectionMenu();
                    },

                    connectionMenu
                );
            },

            function (message) {
                logError(
                    'Ошибка диагностики',
                    message
                );

                showConnectionError(message);
            }
        );
    }

    /* ==========================================
       USER SETTINGS
    ========================================== */

    function limitMenu() {
        var values = [5, 8, 10, 12, 15, 20, 25, 30];

        select(
            'Количество результатов',

            values.map(function (value) {
                return {
                    title: String(value),

                    subtitle:
                        'С учётом ограничения сервера',

                    value: value,

                    selected: resultLimit() === value
                };
            }),

            function (item) {
                set('limit', item.value);

                settingsMenu();
            },

            settingsMenu
        );
    }

    function toggleSetting(key, fallback) {
        set(
            key,
            !enabled(key, fallback)
        );

        settingsMenu();
    }

    function settingText(key, fallback) {
        return enabled(key, fallback)
            ? 'Включено'
            : 'Выключено';
    }

    function settingsMenu() {
        select(
            'Настройки KinoMind AI',

            [
                {
                    title: 'Подключение',

                    subtitle:
                        KinoMindConnection.connected()
                            ? 'Локальная сеть · Bridge подключён'
                            : 'Локальная сеть',

                    action: 'connection'
                },

                {
                    title: 'Диагностика',
                    subtitle: 'Состояние сервера и нейросети',
                    action: 'diagnostics'
                },

                {
                    title: 'Тип контента',
                    subtitle: mediaName(mediaType()),
                    action: 'type'
                },

                {
                    title: 'Количество результатов',
                    subtitle: String(resultLimit()),
                    action: 'limit'
                },

                {
                    title: 'Фильтры',
                    subtitle: 'Год, рейтинг и тип контента',
                    action: 'filters'
                },

                {
                    title: 'Исключать просмотренное',

                    subtitle: settingText(
                        'exclude_watched',
                        true
                    ),

                    action: 'watched'
                },

                {
                    title: 'Учитывать избранное',

                    subtitle: settingText(
                        'use_favorites',
                        true
                    ),

                    action: 'favorites'
                },

                {
                    title: 'Сохранять историю поиска',

                    subtitle: settingText(
                        'save_history',
                        true
                    ),

                    action: 'history'
                },

                {
                    title: 'Очистить историю поиска',

                    subtitle:
                        getArray('history').length +
                        ' записей',

                    action: 'clear_history'
                },

                {
                    title: 'Очистить отметки просмотра',

                    subtitle:
                        watchedIds().length +
                        ' записей',

                    action: 'clear_watched'
                },

                {
                    title: '🔒 Подключение через интернет',
                    subtitle: 'В разработке',
                    action: 'remote'
                },

                {
                    title: 'О плагине',
                    subtitle: PLUGIN.version,
                    action: 'about'
                }
            ],

            function (item) {
                switch (item.action) {
                    case 'connection':
                        connectionMenu();
                        break;

                    case 'diagnostics':
                        diagnostics();
                        break;

                    case 'type':
                        selectMediaType(settingsMenu);
                        break;

                    case 'limit':
                        limitMenu();
                        break;

                    case 'filters':
                        filtersMenu();
                        break;

                    case 'watched':
                        toggleSetting(
                            'exclude_watched',
                            true
                        );
                        break;

                    case 'favorites':
                        toggleSetting(
                            'use_favorites',
                            true
                        );
                        break;

                    case 'history':
                        toggleSetting(
                            'save_history',
                            true
                        );
                        break;

                    case 'clear_history':
                        set('history', []);
                        notify('История очищена');
                        settingsMenu();
                        break;

                    case 'clear_watched':
                        set('watched', []);
                        notify('Отметки просмотра удалены');
                        settingsMenu();
                        break;

                    case 'remote':
                        remotePlaceholder();
                        break;

                    case 'about':
                        aboutMenu();
                        break;
                }
            },

            mainMenu
        );
    }

    function aboutMenu() {
        select(
            'О KinoMind AI',

            [
                {
                    title: 'KinoMind AI',
                    subtitle: PLUGIN.version
                },

                {
                    title: 'Редакция',
                    subtitle: 'Local Edition'
                },

                {
                    title: 'Искусственный интеллект',
                    subtitle: 'Ollama · Локальная обработка'
                },

                {
                    title: 'Семантический поиск',
                    subtitle: 'BGE-M3'
                },

                {
                    title: 'База данных',
                    subtitle: 'SQLite · FTS5'
                },

                {
                    title: 'Источники данных',
                    subtitle: 'Cinemeta · TVMaze'
                },

                {
                    title: 'TVMaze',
                    subtitle: 'www.tvmaze.com · CC BY-SA'
                },

                {
                    title: 'Репозиторий',
                    subtitle: PLUGIN.repository
                }
            ],

            settingsMenu,

            settingsMenu
        );
    }

    /* ==========================================
       MAIN MENU
    ========================================== */

    function mainMenu() {
        var items = [
            {
                title: 'Поиск по описанию',

                subtitle:
                    'Опишите сюжет, сцену или вспомните детали фильма',

                action: 'search'
            },

            {
                title: 'Новинки',

                subtitle:
                    'Последние доступные премьеры из каталога',

                action: 'new'
            },

            {
                title: 'Популярное',

                subtitle: 'Что сейчас смотрят',

                action: 'trending'
            },

            {
                title: 'Скоро выйдут',

                subtitle:
                    'Предстоящие премьеры из доступных источников',

                action: 'upcoming'
            },

            {
                title: 'Что посмотреть?',

                subtitle: 'Случайная подборка',

                action: 'random'
            },

            {
                title: 'Рекомендации для вас',

                subtitle:
                    'На основе избранного KinoMind',

                action: 'personal'
            },

            {
                title: 'Найти похожий фильм',

                subtitle:
                    'Введите название понравившегося фильма',

                action: 'similar'
            },

            {
                title: 'Тематические подборки',

                subtitle:
                    'Фантастика, триллеры, детективы и другие темы',

                action: 'collections'
            },

            {
                title: 'Фильтры',

                subtitle: mediaName(mediaType()),

                action: 'filters'
            },

            {
                title: 'История поиска',

                subtitle:
                    getArray('history').length +
                    ' запросов',

                action: 'history'
            },

            {
                title: 'Избранное KinoMind',

                subtitle:
                    getArray('favorites').length +
                    ' карточек',

                action: 'favorites'
            },

            {
                title: 'Настройки',

                subtitle:
                    'Подключение и параметры поиска',

                action: 'settings'
            },

            {
                title: 'Диагностика подключения',

                subtitle:
                    KinoMindConnection.connected()
                        ? 'Bridge подключён'
                        : 'Проверить сервер',

                action: 'diagnostics'
            }
        ];

        if (STATE.lastResults.length) {
            items.splice(1, 0, {
                title: 'Последние результаты',

                subtitle:
                    STATE.lastResults.length +
                    ' карточек',

                action: 'last'
            });
        }

        select(
            'KinoMind AI',

            items,

            function (item) {
                switch (item.action) {
                    case 'search':
                        searchInput();
                        break;

                    case 'new':
                        runSearch('', 'new');
                        break;

                    case 'trending':
                        runSearch('', 'trending');
                        break;

                    case 'upcoming':
                        runSearch('', 'upcoming');
                        break;

                    case 'random':
                        runSearch('', 'random');
                        break;

                    case 'personal':
                        runSearch('', 'personal');
                        break;

                    case 'similar':
                        input(
                            'Название фильма или сериала',

                            '',

                            function (value) {
                                if (value) {
                                    runSearch(
                                        'Похожие фильмы на ' + value,
                                        'similar'
                                    );
                                }
                            }
                        );
                        break;

                    case 'collections':
                        quickCollections();
                        break;

                    case 'filters':
                        filtersMenu();
                        break;

                    case 'history':
                        showHistory();
                        break;

                    case 'favorites':
                        showFavorites();
                        break;

                    case 'settings':
                        settingsMenu();
                        break;

                    case 'diagnostics':
                        diagnostics();
                        break;

                    case 'last':
                        showResults(
                            STATE.lastResults,
                            'Последние результаты',
                            mainMenu
                        );
                        break;
                }
            }
        );
    }

    /* ==========================================
       LAMPA SIDEBAR
    ========================================== */

    function installMenu() {
        if ($('.kinomind-menu').length) {
            STATE.menuInstalled = true;
            return true;
        }

        var list = $('.menu .menu__list').first();

        if (!list.length) {
            list = $('.menu__list').first();
        }

        if (!list.length) {
            return false;
        }

        var menu = $(
            '<li class="menu__item selector kinomind-menu">' +
                '<div class="menu__ico">' +
                    icon() +
                '</div>' +
                '<div class="menu__text">' +
                    'KinoMind AI' +
                '</div>' +
            '</li>'
        );

        menu.on('hover:enter', function () {
            mainMenu();
        });

        var firstItem = list
            .find('.menu__item')
            .first();

        if (firstItem.length) {
            firstItem.after(menu);
        } else {
            list.append(menu);
        }

        STATE.menuInstalled = true;

        log('Пункт меню установлен');

        return true;
    }

    /* ==========================================
       MOVIE CARD INTEGRATION
    ========================================== */

    function installCardButton(event) {
        try {
            if (
                !event ||
                !event.data ||
                !event.data.movie
            ) {
                return;
            }

            var movie = event.data.movie;

            var container;

            if (
                event.object &&
                typeof event.object.activity === 'object' &&
                event.object.activity.render
            ) {
                container = event.object.activity
                    .render()
                    .find(
                        '.full-start-new__buttons,' +
                        '.full-start__buttons'
                    )
                    .first();
            }

            if (!container || !container.length) {
                container = $(
                    '.full-start-new__buttons:visible,' +
                    '.full-start__buttons:visible'
                ).first();
            }

            if (!container.length) {
                return;
            }

            if (container.find('.kinomind-card-button').length) {
                return;
            }

            var button = $(
                '<div class="' +
                    'full-start__button ' +
                    'selector ' +
                    'kinomind-card-button' +
                '">' +

                    icon() +

                    '<span>KinoMind AI</span>' +

                '</div>'
            );

            button.on('hover:enter', function () {
                select(
                    'KinoMind AI',

                    [
                        {
                            title: 'Найти похожие',
                            action: 'similar'
                        },

                        {
                            title: isFavorite(movie)
                                ? 'Удалить из избранного KinoMind'
                                : 'Добавить в избранное KinoMind',

                            action: 'favorite'
                        },

                        {
                            title: isWatched(movie)
                                ? 'Снять отметку просмотра'
                                : 'Отметить просмотренным',

                            action: 'watched'
                        },

                        {
                            title: 'Открыть KinoMind AI',
                            action: 'menu'
                        }
                    ],

                    function (item) {
                        switch (item.action) {
                            case 'similar':
                                searchSimilar(movie);
                                break;

                            case 'favorite':
                                toggleFavorite(movie);
                                break;

                            case 'watched':
                                toggleWatched(movie);
                                break;

                            case 'menu':
                                mainMenu();
                                break;
                        }
                    }
                );
            });

            container.append(button);

            log('Кнопка добавлена в карточку');
        } catch (error) {
            logError(
                'Ошибка интеграции карточки',
                error
            );
        }
    }

    function registerCardListener() {
        if (
            !Lampa.Listener ||
            !Lampa.Listener.follow
        ) {
            return;
        }

        Lampa.Listener.follow(
            'full',

            function (event) {
                if (
                    event &&
                    (
                        event.type === 'complite' ||
                        event.type === 'complete'
                    )
                ) {
                    setTimeout(function () {
                        installCardButton(event);
                    }, 300);
                }
            }
        );
    }

    /* ==========================================
       LAMPA SETTINGS API
    ========================================== */

    function addSettingsButton(
        name,
        title,
        description,
        callback
    ) {
        Lampa.SettingsApi.addParam({
            component: 'kinomind',

            param: {
                name: name,
                type: 'button'
            },

            field: {
                name: title,
                description: description
            },

            onChange: function () {
                callback();
            }
        });
    }

    function registerSettings() {
        if (STATE.settingsInstalled) {
            return;
        }

        if (
            !Lampa.SettingsApi ||
            !Lampa.SettingsApi.addComponent ||
            !Lampa.SettingsApi.addParam
        ) {
            log('SettingsApi недоступен');
            return;
        }

        try {
            Lampa.SettingsApi.addComponent({
                component: 'kinomind',
                name: 'KinoMind AI',
                icon: icon()
            });

            addSettingsButton(
                'kinomind_open',
                'Открыть KinoMind AI',
                'Интеллектуальный поиск фильмов и сериалов',
                mainMenu
            );

            addSettingsButton(
                'kinomind_connection_mode',
                'Режим подключения',
                'Домашняя сеть и KinoMind Bridge',
                connectionMenu
            );

            addSettingsButton(
                'kinomind_diagnostics',
                'Диагностика подключения',
                'Проверить сервер, Ollama и каталог',
                diagnostics
            );

            addSettingsButton(
                'kinomind_preferences',
                'Настройки поиска',
                'Фильтры, история и персонализация',
                settingsMenu
            );

            addSettingsButton(
                'kinomind_filters',
                'Фильтры',
                'Тип контента, год и рейтинг',
                filtersMenu
            );

            addSettingsButton(
                'kinomind_history_open',
                'История поиска',
                'Ранее выполненные запросы',
                showHistory
            );

            addSettingsButton(
                'kinomind_favorites_open',
                'Избранное KinoMind',
                'Сохранённые фильмы и сериалы',
                showFavorites
            );

            addSettingsButton(
                'kinomind_remote_placeholder',
                '🔒 Подключение через интернет',
                'Скоро · Функция находится в разработке',
                remotePlaceholder
            );

            addSettingsButton(
                'kinomind_about',
                'О плагине',
                'KinoMind AI ' + PLUGIN.version,
                aboutMenu
            );

            STATE.settingsInstalled = true;

            log('Настройки зарегистрированы');
        } catch (error) {
            logError(
                'Ошибка регистрации настроек',
                error
            );
        }
    }

    /* ==========================================
       PUBLIC DIAGNOSTICS
    ========================================== */

    window.KinoMindDiagnostics = function () {
        diagnostics();
    };

    window.KinoMindConnectionSettings = function () {
        connectionMenu();
    };

    window.KinoMindAI = {
        version: PLUGIN.version,

        open: function () {
            mainMenu();
        },

        search: function (query) {
            runSearch(
                String(query || ''),
                'auto'
            );
        },

        diagnostics: function () {
            diagnostics();
        },

        settings: function () {
            settingsMenu();
        },

        status: function () {
            return {
                version: PLUGIN.version,
                initialized: STATE.initialized,
                loading: STATE.loading,
                menu: STATE.menuInstalled,
                settings: STATE.settingsInstalled,

                bridgeDetected:
                    KinoMindConnection.detected(),

                bridgeConnected:
                    KinoMindConnection.connected(),

                bridgeVersion:
                    KinoMindConnection.version(),

                origin: window.location.origin,

                lastError: STATE.lastError
            };
        }
    };

    /* ==========================================
       INITIALIZATION
    ========================================== */

    function initialize() {
        if (STATE.initialized) {
            return;
        }

        if (
            !window.Lampa ||
            !window.$ ||
            !Lampa.Storage ||
            !Lampa.Select
        ) {
            setTimeout(initialize, 500);
            return;
        }

        STATE.initialized = true;

        log(
            PLUGIN.version +
            ' Плагин загружен'
        );

        log(
            'Origin: ' +
            window.location.origin
        );

        log(
            'Режим подключения: ' +
            (
                KinoMindConnection.isLampaWebsite()
                    ? 'KinoMind Bridge'
                    : 'Local'
            )
        );

        installStyles();

        registerSettings();

        registerCardListener();

        KinoMindConnection.ping();

        var attempts = 0;

        if (!installMenu()) {
            var menuTimer = setInterval(
                function () {
                    attempts++;

                    if (
                        installMenu() ||
                        attempts >= 40
                    ) {
                        clearInterval(menuTimer);
                    }
                },
                500
            );
        }

        setTimeout(function () {
            KinoMindConnection.ping();
        }, 2000);

        log('Инициализация завершена');
    }

    function boot() {
        if (
            !window.Lampa ||
            !Lampa.Listener
        ) {
            setTimeout(boot, 500);
            return;
        }

        if (window.appready) {
            initialize();
            return;
        }

        Lampa.Listener.follow(
            'app',

            function (event) {
                if (
                    event &&
                    event.type === 'ready'
                ) {
                    initialize();
                }
            }
        );

        setTimeout(initialize, 2000);
    }

    boot();

})();
