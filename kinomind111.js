(function () {
    'use strict';

    if (window.kinomind_plugin_loaded) return;

    window.kinomind_plugin_loaded = true;

    function detectServer() {
        var location = window.location;

        if (
            location.port === '8090' &&
            location.pathname.indexOf('/lampa') === 0
        ) {
            return location.origin;
        }

        return 'http://127.0.0.1:8090';
    }

    var PLUGIN = {
        name: 'KinoMind AI',
        version: '1.1.1-beta',
        server: 'http://192.168.0.27:8090',
        prefix: 'kinomind_',

        connection: {
            mode: 'local',
            bridge: true,
            remote: false
        }
    };

    var started = false;
    var loading = false;
    var activeRequest = null;
    var requestId = 0;
    var lastQuery = '';
    var lastResults = null;

    var ICON =
        '<svg xmlns="http://www.w3.org/2000/svg" ' +
        'viewBox="0 0 48 48" fill="none">' +
        '<path d="M22 3L27 17L41 22L27 27L22 41L17 27L3 22L17 17Z" ' +
        'stroke="currentColor" stroke-width="3" ' +
        'stroke-linecap="round" stroke-linejoin="round"/>' +
        '<path d="M38 2L40 8L46 10L40 12L38 18L36 12L30 10L36 8Z" ' +
        'fill="currentColor"/>' +
        '<path d="M38 30L40 36L46 38L40 40L38 46L36 40L30 38L36 36Z" ' +
        'fill="currentColor"/>' +
        '</svg>';

    var STYLE =
        '.kinomind-menu .menu__ico svg{' +
            'width:100%;' +
            'height:100%;' +
        '}' +

        '.kinomind-menu .menu__ico{' +
            'color:#a78bfa;' +
        '}' +

        '.kinomind-menu.focus .menu__ico{' +
            'color:inherit;' +
        '}' +

        '.kinomind-loader{' +
            'position:fixed;' +
            'top:0;' +
            'left:0;' +
            'right:0;' +
            'bottom:0;' +
            'z-index:99999;' +
            'display:flex;' +
            'align-items:center;' +
            'justify-content:center;' +
            'flex-direction:column;' +
            'background:rgba(10,10,20,.88);' +
            'pointer-events:none;' +
        '}' +

        '.kinomind-loader__icon{' +
            'width:5em;' +
            'height:5em;' +
            'color:#a78bfa;' +
            'animation:kinomind-pulse 1.8s ease-in-out infinite;' +
        '}' +

        '.kinomind-loader__title{' +
            'margin-top:1em;' +
            'font-size:1.6em;' +
            'font-weight:600;' +
            'color:#fff;' +
        '}' +

        '.kinomind-loader__text{' +
            'margin-top:.7em;' +
            'font-size:1em;' +
            'color:rgba(255,255,255,.7);' +
        '}' +

        '.kinomind-loader__line{' +
            'width:18em;' +
            'height:.25em;' +
            'background:rgba(255,255,255,.15);' +
            'border-radius:1em;' +
            'overflow:hidden;' +
            'margin-top:1.5em;' +
        '}' +

        '.kinomind-loader__progress{' +
            'width:35%;' +
            'height:100%;' +
            'background:#a78bfa;' +
            'border-radius:1em;' +
            'animation:kinomind-progress 1.5s ease-in-out infinite;' +
        '}' +

        '@keyframes kinomind-pulse{' +
            '0%,100%{transform:scale(1);opacity:.65;}' +
            '50%{transform:scale(1.2);opacity:1;}' +
        '}' +

        '@keyframes kinomind-progress{' +
            '0%{transform:translateX(-100%);}' +
            '100%{transform:translateX(300%);}' +
        '}' +

        '.kinomind-ai-button{' +
            'display:inline-flex;' +
            'align-items:center;' +
            'justify-content:center;' +
        '}' +

        '.kinomind-ai-button svg{' +
            'width:1.4em;' +
            'height:1.4em;' +
            'margin-right:.4em;' +
        '}';

    /* ==============================
       ХРАНИЛИЩЕ
    ============================== */

    function get(key, fallback) {
        return Lampa.Storage.get(
            PLUGIN.prefix + key,
            fallback
        );
    }

    function set(key, value) {
        Lampa.Storage.set(
            PLUGIN.prefix + key,
            value
        );
    }

    function getList(key) {
        var value = get(key, []);

        return Array.isArray(value) ? value : [];
    }

    function addToList(key, value, limit) {
        var items = getList(key).filter(function (item) {
            return item !== value;
        });

        items.unshift(value);

        set(key, items.slice(0, limit || 100));
    }

    function removeFromList(key, value) {
        var items = getList(key).filter(function (item) {
            return item !== value;
        });

        set(key, items);
    }

    function clearList(key) {
        set(key, []);
    }

    function server() {
        var location = window.location;

        if (
            location.port === '8090' &&
            location.pathname.indexOf('/lampa') === 0
        ) {
            return location.origin;
        }

        return String(
            get('server', PLUGIN.server)
        ).replace(/\/+$/, '');
    }

    /* ==============================
       ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
    ============================== */

    function escapeText(value) {
        return $('<div>')
            .text(String(value || ''))
            .html();
    }

    function notify(message) {
        Lampa.Noty.show(escapeText(message));
    }

    function toggleLabel(value) {
        return value ? 'Включено' : 'Выключено';
    }

    function backToMenu() {
        Lampa.Controller.toggle('menu');
    }

    function movieTitle(movie) {
        return movie.title ||
            movie.name ||
            movie.original_title ||
            movie.original_name ||
            'Без названия';
    }

    function movieYear(movie) {
        if (movie.year) return String(movie.year);

        var date = movie.release_date ||
            movie.first_air_date ||
            '';

        return date.substring(0, 4);
    }

    function movieDescription(movie) {
        var title = movieTitle(movie);
        var year = movieYear(movie);

        return title + (year ? ' (' + year + ')' : '');
    }

    function movieType(movie) {
        return movie.media_type === 'tv'
            ? 'Сериал'
            : 'Фильм';
    }

    function movieRating(movie) {
        var rating = Number(movie.vote_average || 0);

        return rating > 0
            ? '★ ' + rating.toFixed(1)
            : 'Нет рейтинга';
    }

    function select(title, items, callback, onBack) {
        Lampa.Select.show({
            title: escapeText(title),
            items: items,
            onSelect: callback,
            onBack: onBack || mainMenu
        });
    }

    function input(title, value, callback, cancel) {
        Lampa.Input.edit({
            title: title,
            value: value || '',
            free: true,
            nosave: true
        }, function (text) {
            text = String(text || '')
                .replace(/^\s+|\s+$/g, '');

            if (text) {
                callback(text);
            } else if (cancel) {
                cancel();
            }
        });
    }

    /* ==============================
       ИНДИКАТОР ЗАГРУЗКИ
    ============================== */

    var loaderTimer = null;

    function showLoader(message) {
        hideLoader();

        if (!get('animations', true)) {
            notify(message);
            return;
        }

        var loader = $(
            '<div class="kinomind-loader">' +
                '<div class="kinomind-loader__icon">' +
                    ICON +
                '</div>' +
                '<div class="kinomind-loader__title">' +
                    'KinoMind AI' +
                '</div>' +
                '<div class="kinomind-loader__text"></div>' +
                '<div class="kinomind-loader__line">' +
                    '<div class="kinomind-loader__progress"></div>' +
                '</div>' +
            '</div>'
        );

        loader.find('.kinomind-loader__text').text(message);

        $('body').append(loader);

        var messages = [
            'Выполняется поиск…',
            'Ожидаем ответ сервера…',
            'Обрабатываем результаты…'
        ];

        var index = 0;

        loaderTimer = setInterval(function () {
            loader.find('.kinomind-loader__text')
                .text(messages[index]);

            index++;

            if (index >= messages.length) {
                index = 0;
            }
        }, 4500);
    }

    function hideLoader() {
        if (loaderTimer) {
            clearInterval(loaderTimer);
            loaderTimer = null;
        }

        $('.kinomind-loader').remove();
    }

    /* ==============================
       API СЕРВЕРА
    ============================== */

    /* ==========================================
       KinoMind AI 1.1.0
       Local Connection Manager
    ========================================== */

    var KinoMindConnection = (function () {

        var requests = {};

        var bridgeConnected = false;

        var sequence = 0;

        var origin = window.location.origin;

        function log(message) {
            console.log(
                '[KinoMind Connection] ' + message
            );
        }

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

        function removeRequest(id) {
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

            removeRequest(id);

            if (typeof request.error === 'function') {
                request.error(message);
            }
        }

        function complete(id, data) {
            var request = requests[id];

            if (!request) {
                return;
            }

            removeRequest(id);

            if (typeof request.success === 'function') {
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

                timer: setTimeout(function () {
                    fail(
                        id,
                        'Нет ответа от KinoMind Bridge. ' +
                        'Проверьте расширение и сервер.'
                    );
                }, timeout)
            };

            function dispatch() {
                if (!requests[id]) {
                    return;
                }

                if (!bridgeConnected) {
                    fail(
                        id,
                        'Откройте расширение KinoMind Bridge ' +
                        'на вкладке Lampa.'
                    );

                    return;
                }

                log('Запрос через Bridge: ' + path);

                send({
                    type: 'REQUEST',
                    id: id,
                    path: path,
                    data: data || null
                });

                if (path === '/api/search') {
                    if (
                        window.Lampa &&
                        Lampa.Noty &&
                        Lampa.Noty.show
                    ) {
                        Lampa.Noty.show(
                            'Подтвердите поиск в KinoMind Bridge'
                        );
                    }
                }
            }

            if (bridgeConnected) {
                dispatch();
            } else {
                ping();

                setTimeout(dispatch, 500);
            }

            return {
                abort: function () {
                    removeRequest(id);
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
                    bridgeConnected = Boolean(
                        message.connected
                    );

                    log(
                        bridgeConnected
                            ? 'Bridge подключён'
                            : 'Bridge не подключён'
                    );

                    if (!bridgeConnected) {
                        Object.keys(requests).forEach(
                            function (id) {
                                fail(
                                    id,
                                    'KinoMind Bridge отключён'
                                );
                            }
                        );
                    }

                    return;
                }

                if (
                    message.type !== 'RESPONSE' ||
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
                        message.error ||
                        'Ошибка KinoMind Bridge'
                    );
                }
            }
        );

        function remotePlaceholder() {
            Lampa.Noty.show(
                'Подключение через интернет ' +
                'появится в следующих обновлениях'
            );
        }

        function showModes() {
            var controller = Lampa.Controller.enabled();

            Lampa.Select.show({
                title: 'KinoMind AI — Подключение',

                items: [
                    {
                        title: 'Локальная сеть',
                        subtitle:
                            'Домашний сервер · ' +
                            PLUGIN.server,

                        selected: true,
                        mode: 'local'
                    },
                    {
                        title: 'Через интернет',
                        subtitle:
                            'Скоро · Функция в разработке',

                        mode: 'remote'
                    },
                    {
                        title: 'Диагностика',
                        subtitle: bridgeConnected
                            ? 'KinoMind Bridge подключён'
                            : 'Проверить соединение',

                        mode: 'diagnostics'
                    }
                ],

                onSelect: function (item) {
                    Lampa.Controller.toggle(controller);

                    if (item.mode === 'remote') {
                        remotePlaceholder();

                        return;
                    }

                    if (item.mode === 'local') {
                        Lampa.Noty.show(
                            'Локальный режим активен'
                        );

                        return;
                    }

                    if (item.mode === 'diagnostics') {
                        diagnostics();
                    }
                },

                onBack: function () {
                    Lampa.Controller.toggle(controller);
                }
            });
        }

        function diagnostics() {
            api(
                '/api/status',
                null,

                function (data) {
                    var catalog = data.catalog || {};

                    var ollama = data.ollama || {};

                    var controller =
                        Lampa.Controller.enabled();

                    Lampa.Select.show({
                        title: 'Диагностика KinoMind AI',

                        items: [
                            {
                                title: 'Сервер',
                                subtitle: 'Подключён'
                            },
                            {
                                title: 'Режим подключения',
                                subtitle: bridgeConnected
                                    ? 'KinoMind Bridge'
                                    : 'Прямое подключение'
                            },
                            {
                                title: 'Ollama',
                                subtitle: ollama.connected
                                    ? 'Подключена'
                                    : 'Недоступна'
                            },
                            {
                                title: 'Модель',
                                subtitle:
                                    ollama.model ||
                                    'Не определена'
                            },
                            {
                                title: 'Эмбеддинги',
                                subtitle:
                                    ollama.embedding_model ||
                                    'Не определены'
                            },
                            {
                                title: 'Фильмов',
                                subtitle: String(
                                    catalog.movies || 0
                                )
                            },
                            {
                                title: 'Сериалов',
                                subtitle: String(
                                    catalog.series || 0
                                )
                            },
                            {
                                title: 'Проиндексировано',
                                subtitle: String(
                                    catalog.indexed || 0
                                )
                            },
                            {
                                title: 'Всего карточек',
                                subtitle: String(
                                    catalog.total || 0
                                )
                            },
                            {
                                title: 'Версия сервера',
                                subtitle:
                                    data.version || '—'
                            },
                            {
                                title: 'Версия плагина',
                                subtitle: PLUGIN.version
                            }
                        ],

                        onSelect: function () {
                            Lampa.Controller.toggle(
                                controller
                            );
                        },

                        onBack: function () {
                            Lampa.Controller.toggle(
                                controller
                            );
                        }
                    });
                },

                function (message) {
                    Lampa.Noty.show(
                        String(
                            message ||
                            'Сервер недоступен'
                        )
                    );
                }
            );
        }

        ping();

        return {
            request: request,

            connected: function () {
                return bridgeConnected;
            },

            isLampaWebsite: isLampaWebsite,

            diagnostics: diagnostics,

            showModes: showModes,

            remotePlaceholder: remotePlaceholder
        };

    })();


    /* ==========================================
       API Routing
    ========================================== */

    function api(path, data, success, error) {

        if (
            path !== '/api/search' &&
            path !== '/api/status'
        ) {
            if (typeof error === 'function') {
                error('Неизвестный маршрут KinoMind');
            }

            return null;
        }

        if (KinoMindConnection.isLampaWebsite()) {

            return KinoMindConnection.request(
                path,
                data,
                success,
                error
            );
        }

        return apiDirect(
            path,
            data,
            success,
            error
        );
    }


    /* ==========================================
       Diagnostics
    ========================================== */

    window.KinoMindDiagnostics = function () {
        KinoMindConnection.diagnostics();
    };

    window.KinoMindConnectionSettings = function () {
        KinoMindConnection.showModes();
    };

    function apiDirect(path, data, success, error) {
        var xhr = new XMLHttpRequest();
        var completed = false;

        function fail(message) {
            if (completed) return;

            completed = true;

            error(message);
        }

        try {
            xhr.open(
                data ? 'POST' : 'GET',
                server() + path,
                true
            );

            xhr.timeout = 480000;

            if (data) {
                xhr.setRequestHeader(
                    'Content-Type',
                    'application/json'
                );
            }

            xhr.onload = function () {
                if (completed) return;

                var response;

                try {
                    response = JSON.parse(xhr.responseText);
                } catch (e) {
                    fail('Некорректный ответ KinoMind');
                    return;
                }

                if (xhr.status >= 200 && xhr.status < 300) {
                    completed = true;

                    success(response);
                } else {
                    fail(
                        typeof response.detail === 'string'
                            ? response.detail
                            : 'Ошибка сервера: ' + xhr.status
                    );
                }
            };

            xhr.onerror = function () {
                fail('Сервер KinoMind недоступен');
            };

            xhr.ontimeout = function () {
                fail('Превышено время ожидания');
            };

            xhr.send(
                data ? JSON.stringify(data) : null
            );

        } catch (e) {
            fail('Проверьте адрес сервера');
        }

        return xhr;
    }

    /* ==============================
       ПОИСК
    ============================== */

    function cancelSearch() {
        requestId++;

        if (activeRequest) {
            activeRequest.abort();
        }

        activeRequest = null;
        loading = false;

        hideLoader();

        notify('Поиск отменён');

        mainMenu();
    }

    function search(query, mode) {
        if (loading) {
            notify('Поиск уже выполняется');
            return;
        }

        mode = mode || 'auto';

        query = String(query || '')
            .replace(/^\s+|\s+$/g, '');

        if (
            (mode === 'auto' || mode === 'similar') &&
            query.length < 2
        ) {
            notify('Введите описание фильма');
            mainMenu();
            return;
        }

        if (
            mode === 'personal' &&
            !getList('favorites').length
        ) {
            notify('Добавьте фильмы в избранное KinoMind');
            mainMenu();
            return;
        }

        lastQuery = query;

        if (query && get('save_history', true)) {
            addToList('history', query, 100);
        }

        var data = {
            query: query,
            mode: mode,
            media_type: get('media_type', 'all'),
            limit: Number(get('limit', 12)),
            min_rating: Number(get('min_rating', 0))
        };

        var yearFrom = Number(get('year_from', 0));
        var yearTo = Number(get('year_to', 0));

        if (yearFrom) data.year_from = yearFrom;
        if (yearTo) data.year_to = yearTo;

        if (yearFrom && yearTo && yearFrom > yearTo) {
            notify('Проверьте диапазон годов');
            filtersMenu();
            return;
        }

        if (mode === 'personal') {
            data.favorites = getList('favorites').slice(0, 50);
        }

        if (get('hide_watched', false)) {
            data.excluded = getList('watched').slice(0, 500);
        }

        loading = true;

        var id = ++requestId;

        showLoader('Ищем подходящие фильмы…');

        activeRequest = api(
            '/api/search',
            data,

            function (response) {
                if (id !== requestId) return;

                loading = false;
                activeRequest = null;

                hideLoader();

                lastResults = response;

                if (
                    response.warnings &&
                    response.warnings.length
                ) {
                    notify(response.warnings[0]);
                }

                showResults(response);
            },

            function (message) {
                if (id !== requestId) return;

                loading = false;
                activeRequest = null;

                hideLoader();

                select(
                    'Ошибка поиска',

                    [
                        {
                            title: escapeText(message),
                            subtitle: escapeText(server()),
                            action: 'settings'
                        },
                        {
                            title: 'Повторить запрос',
                            action: 'retry'
                        },
                        {
                            title: 'Настройки сервера',
                            action: 'settings'
                        }
                    ],

                    function (item) {
                        if (item.action === 'retry') {
                            search(query, mode);
                        } else {
                            settingsMenu();
                        }
                    }
                );
            }
        );
    }

    function searchInput(value) {
        input(
            'Опишите фильм или сериал',
            value || '',

            function (text) {
                search(text, 'auto');
            },

            mainMenu
        );
    }

    function clarifySearch(question) {
        input(
            question || 'Уточните описание',
            '',

            function (text) {
                search(
                    lastQuery + '. Дополнение: ' + text,
                    'auto'
                );
            },

            function () {
                if (lastResults) {
                    showResults(lastResults);
                } else {
                    mainMenu();
                }
            }
        );
    }

    /* ==========================================
       NATIVE LAMPA MOVIE CARD
       KinoMind AI 1.1.1-beta
       TMDB Resolver
    ========================================== */

    var KinoMindResolver = (function () {

        var cache = Object.create(null);
        var resolving = false;

        function log(message) {
            if (window.console) {
                console.log(
                    '[TMDB Resolver]',
                    message
                );
            }
        }

        function logError(message, data) {
            if (window.console) {
                console.error(
                    '[TMDB Resolver]',
                    message,
                    data || ''
                );
            }
        }

        function normalize(value) {
            return String(value || '')
                .toLowerCase()
                .replace(/ё/g, 'е')
                .replace(/[^a-zа-я0-9\u00c0-\u024f\u3040-\u30ff\u3400-\u9fff]+/gi, ' ')
                .replace(/\s+/g, ' ')
                .trim();
        }

        function getType(movie) {
            if (
                movie.media_type === 'tv' ||
                movie.media_type === 'series' ||
                movie.type === 'series'
            ) {
                return 'tv';
            }

            return 'movie';
        }

        function getYear(movie) {
            var value = String(
                movie.year ||
                movie.release_date ||
                movie.first_air_date ||
                ''
            );

            var match = value.match(/\d{4}/);

            return match
                ? parseInt(match[0], 10)
                : 0;
        }

        function getTitles(movie) {
            var values = [
                movie.title,
                movie.name,
                movie.original_title,
                movie.original_name
            ];

            var result = [];

            values.forEach(function (value) {
                value = String(value || '').trim();

                if (
                    value &&
                    result.indexOf(value) === -1
                ) {
                    result.push(value);
                }
            });

            return result;
        }

        function getImdb(movie) {
            var id = String(
                movie.imdb_id ||
                movie.imdb ||
                movie.uid ||
                ''
            );

            var match = id.match(/tt\d{5,12}/i);

            return match
                ? match[0].toLowerCase()
                : '';
        }

        function getTmdbId(movie) {
            var id = Number(movie.tmdb_id);

            if (
                Number.isInteger(id) &&
                id > 0
            ) {
                return id;
            }

            var uid = String(movie.uid || '');

            var match = uid.match(
                /^tmdb:(?:movie|tv):(\d+)$/
            );

            if (match) {
                return Number(match[1]);
            }

            if (
                movie.source === 'tmdb' &&
                Number(movie.id) > 0
            ) {
                return Number(movie.id);
            }

            return 0;
        }

        function movieUid(movie) {
            if (!movie) {
                return '';
            }

            if (movie.uid) {
                return String(movie.uid);
            }

            if (movie.imdb_id) {
                return 'imdb:' + movie.imdb_id;
            }

            var tmdbId = getTmdbId(movie);

            if (tmdbId > 0) {
                return (
                    'tmdb:' +
                    getType(movie) +
                    ':' +
                    tmdbId
                );
            }

            return (
                movieTitle(movie) +
                ':' +
                String(getYear(movie))
            );
        }

        function request(path, success, error) {
            if (
                !Lampa.TMDB ||
                typeof Lampa.TMDB.api !== 'function'
            ) {
                error(
                    'Встроенный TMDB API Lampa недоступен'
                );

                return;
            }

            if (
                typeof Lampa.Network !== 'function'
            ) {
                error(
                    'Сетевой модуль Lampa недоступен'
                );

                return;
            }

            var finished = false;

            var network;
            var url;
            var timer;

            function finishError(message) {
                if (finished) {
                    return;
                }

                finished = true;

                clearTimeout(timer);

                error(message);
            }

            function finishSuccess(data) {
                if (finished) {
                    return;
                }

                finished = true;

                clearTimeout(timer);

                success(data);
            }

            try {
                network = new Lampa.Network();

                url = Lampa.TMDB.api(path);

                if (!url || typeof url !== 'string') {
                    finishError(
                        'Lampa не сформировала адрес TMDB'
                    );

                    return;
                }

                if (
                    typeof network.silent !== 'function'
                ) {
                    finishError(
                        'Метод Lampa.Network.silent недоступен'
                    );

                    return;
                }

                log(
                    'запрос ' +
                    path.split('?')[0]
                );

                if (typeof network.timeout === 'function') {
                    network.timeout(15000);
                }

                timer = setTimeout(function () {
                    finishError(
                        'TMDB не ответил за 20 секунд'
                    );
                }, 20000);

                network.silent(
                    url,

                    function (data) {
                        if (!data) {
                            finishError(
                                'Пустой ответ TMDB'
                            );

                            return;
                        }

                        if (
                            data.success === false
                        ) {
                            finishError(
                                data.status_message ||
                                'Ошибка TMDB'
                            );

                            return;
                        }

                        finishSuccess(data);
                    },

                    function (errorData) {
                        var status =
                            errorData &&
                            errorData.status
                                ? ' HTTP ' + errorData.status
                                : '';

                        logError(
                            'ошибка' + status
                        );

                        finishError(
                            'Ошибка подключения к TMDB' +
                            status
                        );
                    }
                );
            } catch (errorData) {
                finishError(
                    errorData.message ||
                    'Ошибка запроса к TMDB'
                );
            }
        }

        function openCard(card, type) {
            if (
                !card ||
                !Number.isInteger(Number(card.id)) ||
                Number(card.id) <= 0
            ) {
                notify(
                    'Не удалось определить ID карточки'
                );

                return;
            }

            var id = Number(card.id);

            type = type === 'tv'
                ? 'tv'
                : 'movie';

            var title = String(
                card.title ||
                card.name ||
                card.original_title ||
                card.original_name ||
                ''
            );

            card.media_type = type;

            log(
                'открытие карточки TMDB: ' +
                type +
                '/' +
                id
            );

            try {
                Lampa.Activity.push({
                    component: 'full',

                    source: 'tmdb',

                    url: '',

                    id: id,

                    method: type,

                    title: title,

                    card: card
                });
            } catch (error) {
                logError(
                    'ошибка открытия карточки',
                    error
                );

                notify(
                    'Не удалось открыть карточку Lampa'
                );
            }
        }

        function saveCache(movie, card, type) {
            var key = movieUid(movie);

            cache[key] = {
                card: card,
                type: type
            };
        }

        function finish(movie, card, type) {
            resolving = false;

            saveCache(movie, card, type);

            openCard(card, type);
        }

        function scoreCandidate(movie, candidate) {
            var score = 0;

            var sourceTitles = getTitles(movie)
                .map(normalize)
                .filter(Boolean);

            var candidateTitles = getTitles(candidate)
                .map(normalize)
                .filter(Boolean);

            var exact = false;
            var partial = false;

            sourceTitles.forEach(function (source) {
                candidateTitles.forEach(function (target) {
                    if (source === target) {
                        exact = true;
                    } else if (
                        source.length >= 5 &&
                        target.length >= 5 &&
                        (
                            target.indexOf(source) !== -1 ||
                            source.indexOf(target) !== -1
                        )
                    ) {
                        partial = true;
                    }
                });
            });

            if (exact) {
                score += 100;
            } else if (partial) {
                score += 35;
            }

            var sourceYear = getYear(movie);
            var targetYear = getYear(candidate);

            if (sourceYear && targetYear) {
                var difference = Math.abs(
                    sourceYear - targetYear
                );

                if (difference === 0) {
                    score += 40;
                } else if (difference === 1) {
                    score += 15;
                } else if (difference > 2) {
                    score -= 40;
                }
            }

            return score;
        }

        function showCandidates(movie, candidates, type) {
            resolving = false;

            var items = candidates
                .slice(0, 12)
                .map(function (candidate) {
                    var card = candidate.card;

                    var subtitle = [];

                    var year = getYear(card);

                    if (year) {
                        subtitle.push(String(year));
                    }

                    subtitle.push(
                        type === 'tv'
                            ? 'Сериал'
                            : 'Фильм'
                    );

                    if (card.vote_average) {
                        subtitle.push(
                            '★ ' +
                            Number(
                                card.vote_average
                            ).toFixed(1)
                        );
                    }

                    return {
                        title: escapeText(
                            movieTitle(card)
                        ),

                        subtitle: escapeText(
                            subtitle.join(' · ')
                        ),

                        candidate: card
                    };
                });

            select(
                'Выберите нужный фильм',

                items,

                function (item) {
                    finish(
                        movie,
                        item.candidate,
                        type
                    );
                }
            );
        }

        function showNotFound(movie, message) {
            resolving = false;

            logError(message);

            select(
                'Карточка не найдена',

                [
                    {
                        title: escapeText(
                            movieTitle(movie)
                        ),

                        subtitle: escapeText(
                            message
                        ),

                        action: 'info'
                    },

                    {
                        title: 'Повторить поиск',
                        action: 'retry'
                    },

                    {
                        title: 'Изменить название',
                        action: 'edit'
                    },

                    {
                        title: 'Вернуться к результатам',
                        action: 'back'
                    }
                ],

                function (item) {
                    if (item.action === 'retry') {
                        resolve(movie);
                        return;
                    }

                    if (item.action === 'edit') {
                        input(
                            'Название фильма или сериала',

                            movieTitle(movie),

                            function (value) {
                                if (!value) {
                                    return;
                                }

                                resolve({
                                    title: value,

                                    year: getYear(movie),

                                    media_type: getType(movie),

                                    uid:
                                        'manual:' +
                                        getType(movie) +
                                        ':' +
                                        value +
                                        ':' +
                                        getYear(movie)
                                });
                            }
                        );

                        return;
                    }

                    if (
                        lastResults &&
                        Array.isArray(lastResults.results) &&
                        lastResults.results.length
                    ) {
                        showResults(lastResults);
                    } else {
                        mainMenu();
                    }
                }
            );
        }

        function searchByTitle(movie, type) {
            var titles = getTitles(movie);

            if (!titles.length) {
                showNotFound(
                    movie,
                    'Название отсутствует'
                );

                return;
            }

            var index = 0;

            var candidates = [];

            var usedIds = Object.create(null);

            var lastError = '';

            function finishSearch() {
                candidates.sort(function (a, b) {
                    return b.score - a.score;
                });

                if (!candidates.length) {
                    showNotFound(
                        movie,

                        lastError ||
                        'TMDB не нашёл совпадений'
                    );

                    return;
                }

                var best = candidates[0];

                var second = candidates[1];

                log(
                    'найдено совпадений ' +
                    candidates.length
                );

                /*
                 * Автоматическое открытие только при
                 * уверенном совпадении названия и года.
                 */

                if (
                    best.score >= 140 &&
                    (
                        !second ||
                        best.score - second.score >= 20
                    )
                ) {
                    finish(
                        movie,
                        best.card,
                        type
                    );

                    return;
                }

                /*
                 * При неоднозначном результате
                 * пользователь выбирает карточку.
                 */

                showCandidates(
                    movie,
                    candidates,
                    type
                );
            }

            function next() {
                if (index >= titles.length) {
                    finishSearch();
                    return;
                }

                var title = titles[index++];

                var path =
                    'search/' +
                    type +
                    '?query=' +
                    encodeURIComponent(title) +
                    '&language=ru-RU' +
                    '&include_adult=false' +
                    '&page=1';

                request(
                    path,

                    function (data) {
                        var results = Array.isArray(
                            data.results
                        )
                            ? data.results
                            : [];

                        results.forEach(function (card) {
                            if (
                                !card ||
                                !card.id ||
                                usedIds[card.id]
                            ) {
                                return;
                            }

                            usedIds[card.id] = true;

                            card.media_type = type;

                            candidates.push({
                                card: card,

                                score: scoreCandidate(
                                    movie,
                                    card
                                )
                            });
                        });

                        var exactMatches = candidates.filter(
                            function (item) {
                                return item.score >= 140;
                            }
                        );

                        if (exactMatches.length === 1) {
                            finishSearch();
                            return;
                        }

                        next();
                    },

                    function (message) {
                        lastError = message;

                        next();
                    }
                );
            }

            next();
        }

        function searchByImdb(movie, imdbId, type) {
            var path =
                'find/' +
                encodeURIComponent(imdbId) +
                '?external_source=imdb_id' +
                '&language=ru-RU';

            log(
                'поиск по IMDb ID'
            );

            request(
                path,

                function (data) {
                    var results = type === 'tv'
                        ? data.tv_results
                        : data.movie_results;

                    if (
                        Array.isArray(results) &&
                        results.length &&
                        results[0].id
                    ) {
                        log(
                            'найдено по IMDb ID'
                        );

                        results[0].media_type = type;

                        finish(
                            movie,
                            results[0],
                            type
                        );

                        return;
                    }

                    searchByTitle(movie, type);
                },

                function (message) {
                    log(
                        'IMDb не сработал, пробуем название. ' +
                        message
                    );

                    searchByTitle(movie, type);
                }
            );
        }

        function resolve(movie) {
            if (!movie) {
                notify('Отсутствуют данные фильма');
                return;
            }

            if (resolving) {
                notify('Карточка уже загружается');
                return;
            }

            var key = movieUid(movie);

            var type = getType(movie);

            var tmdbId = getTmdbId(movie);

            var imdbId = getImdb(movie);

            if (cache[key]) {
                log('карточка из кеша');

                openCard(
                    cache[key].card,
                    cache[key].type
                );

                return;
            }

            if (tmdbId) {
                var nativeCard = {
                    id: tmdbId,

                    media_type: type,

                    title: movieTitle(movie),

                    name: movieTitle(movie),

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
                };

                finish(
                    movie,
                    nativeCard,
                    type
                );

                return;
            }

            resolving = true;

            notify('Ищу карточку фильма в Lampa…');

            if (imdbId) {
                searchByImdb(
                    movie,
                    imdbId,
                    type
                );

                return;
            }

            searchByTitle(movie, type);
        }

        return {
            resolve: resolve,

            clearCache: function () {
                cache = Object.create(null);
            }
        };

    })();


    function openMovie(movie) {
        KinoMindResolver.resolve(movie);
    }

    /* ==============================
       РЕЗУЛЬТАТЫ ПОИСКА
    ============================== */

    function showResults(response) {
        var movies = response.results || [];

        var items = [];

        movies.forEach(function (movie, index) {
            var subtitle = [
                movieType(movie),
                movieRating(movie)
            ];

            if (
                get('show_reason', true) &&
                movie.ai_reason
            ) {
                subtitle.push(movie.ai_reason);
            }

            if (
                get('show_genres', true) &&
                movie.genres &&
                movie.genres.length
            ) {
                subtitle.push(
                    movie.genres.slice(0, 3).join(', ')
                );
            }

            var favorite = getList('favorites')
                .indexOf(movieTitle(movie)) >= 0;

            items.push({
                title: escapeText(
                    (favorite ? '♥ ' : '') +
                    movieDescription(movie)
                ),

                subtitle: escapeText(
                    subtitle.join(' • ')
                ),

                movie: movie,

                index: index
            });
        });

        if (response.clarification) {
            items.push({
                title: 'Уточняющий вопрос',
                subtitle: escapeText(response.clarification),
                action: 'clarify'
            });
        }

        if (lastQuery) {
            items.push({
                title: 'Уточнить запрос',
                subtitle: escapeText(lastQuery),
                action: 'edit'
            });
        }

        items.push({
            title: 'Новый поиск',
            action: 'search'
        });

        items.push({
            title: 'Фильтры',
            action: 'filters'
        });

        var heading = movies.length
            ? 'KinoMind • Найдено: ' + movies.length
            : 'Ничего не найдено';

        if (response.mode === 'identify' && movies.length) {
            heading = 'Возможно, вы искали';
        }

        if (response.mode === 'new') {
            heading = 'Новинки';
        }

        if (response.mode === 'trending') {
            heading = 'Популярное';
        }

        if (response.mode === 'upcoming') {
            heading = 'Скоро выйдут';
        }

        select(
            heading,
            items,

            function (item) {
                if (item.movie) {
                    if (get('quick_open', false)) {
                        openMovie(item.movie);
                    } else {
                        movieMenu(item.movie, response);
                    }

                    return;
                }

                switch (item.action) {
                    case 'clarify':
                        clarifySearch(response.clarification);
                        break;

                    case 'edit':
                        searchInput(lastQuery);
                        break;

                    case 'search':
                        searchInput('');
                        break;

                    case 'filters':
                        filtersMenu();
                        break;
                }
            }
        );
    }

    /* ==============================
       МЕНЮ ФИЛЬМА
    ============================== */

    function movieMenu(movie, response) {
        var name = movieTitle(movie);

        var favorite = getList('favorites')
            .indexOf(name) >= 0;

        var watched = getList('watched')
            .indexOf(name) >= 0;

        select(
            movieDescription(movie),

            [
                {
                    title: 'Открыть в Lampa',

                    subtitle:
                        'Перейти к карточке фильма или сериала',

                    action: 'open'
                },
                {
                    title: 'Информация о фильме',
                    action: 'info'
                },
                {
                    title: 'Почему AI выбрал этот фильм',
                    subtitle: escapeText(
                        movie.ai_reason ||
                        'Объяснение отсутствует'
                    ),
                    action: 'info'
                },
                {
                    title: 'Найти похожие',
                    action: 'similar'
                },
                {
                    title: 'Похожие по сюжету',
                    action: 'story'
                },
                {
                    title: 'Похожие по атмосфере',
                    action: 'atmosphere'
                },
                {
                    title: 'Малоизвестные аналоги',
                    action: 'hidden'
                },
                {
                    title: 'Подобрать похожий сериал',
                    action: 'series'
                },
                {
                    title: favorite
                        ? 'Удалить из избранного KinoMind'
                        : 'Добавить в избранное KinoMind',

                    action: 'favorite'
                },
                {
                    title: watched
                        ? 'Убрать отметку о просмотре'
                        : 'Отметить просмотренным',

                    action: 'watched'
                }
            ],

            function (item) {
                switch (item.action) {
                    case 'open':
                        openMovie(movie);
                        break;

                    case 'info':
                        movieInfo(movie, response);
                        break;

                    case 'similar':
                        similarSearch(movie, 'similar');
                        break;

                    case 'story':
                        similarSearch(movie, 'story');
                        break;

                    case 'atmosphere':
                        similarSearch(movie, 'atmosphere');
                        break;

                    case 'hidden':
                        similarSearch(movie, 'hidden');
                        break;

                    case 'series':
                        similarSearch(movie, 'series');
                        break;

                    case 'favorite':
                        if (favorite) {
                            removeFromList('favorites', name);
                            notify('Удалено из избранного');
                        } else {
                            addToList('favorites', name, 50);
                            notify('Добавлено в избранное');
                        }

                        movieMenu(movie, response);
                        break;

                    case 'watched':
                        if (watched) {
                            removeFromList('watched', name);
                            notify('Отметка удалена');
                        } else {
                            addToList('watched', name, 500);
                            notify('Отмечено просмотренным');
                        }

                        movieMenu(movie, response);
                        break;
                }
            },

            function () {
                showResults(response);
            }
        );
    }

    function movieInfo(movie, response) {
        var items = [];

        items.push({
            title: escapeText(movieDescription(movie)),

            subtitle: escapeText(
                movieType(movie) +
                ' • ' +
                movieRating(movie)
            )
        });

        if (movie.original_title) {
            items.push({
                title: 'Оригинальное название',
                subtitle: escapeText(movie.original_title)
            });
        }

        items.push({
            title: 'Описание',

            subtitle: escapeText(
                movie.overview ||
                'Описание отсутствует'
            )
        });

        if (movie.ai_reason) {
            items.push({
                title: 'Объяснение KinoMind AI',
                subtitle: escapeText(movie.ai_reason)
            });
        }

        if (movie.genres && movie.genres.length) {
            items.push({
                title: 'Жанры',
                subtitle: escapeText(movie.genres.join(', '))
            });
        }

        if (movie.release_date) {
            items.push({
                title: 'Дата выхода',
                subtitle: escapeText(movie.release_date)
            });
        }

        if (movie.imdb_id) {
            items.push({
                title: 'IMDb',
                subtitle: escapeText(movie.imdb_id)
            });
        }

        if (movie.tmdb_id) {
            items.push({
                title: 'TMDB',
                subtitle: escapeText(movie.tmdb_id)
            });
        }

        if (movie.source) {
            items.push({
                title: 'Источник информации',
                subtitle: escapeText(movie.source)
            });
        }

        function close() {
            movieMenu(movie, response);
        }

        select(
            'Информация',
            items,
            close,
            close
        );
    }

    /* ==============================
       ПОХОЖИЕ ФИЛЬМЫ
    ============================== */

    function similarSearch(movie, type) {
        var name = movieDescription(movie);

        var prompts = {
            similar:
                'Подбери фильмы и сериалы похожие на ' +
                name + '.',

            story:
                'Подбери произведения с максимально похожим сюжетом на ' +
                name + '.',

            atmosphere:
                'Подбери фильмы с похожей атмосферой, настроением ' +
                'и визуальным стилем как у ' + name + '.',

            hidden:
                'Найди качественные малоизвестные аналоги ' +
                name + '.',

            series:
                'Подбери только сериалы, похожие на ' +
                name + '.'
        };

        var query = prompts[type] || prompts.similar;

        query += ' Исключи оригинал из результатов.';

        if (movie.overview) {
            query += ' Описание оригинала: ' +
                movie.overview.substring(0, 700);
        }

        search(query.substring(0, 1500), 'similar');
    }

    /* ==============================
       БЫСТРЫЕ ПОДБОРКИ
    ============================== */

    function quickMenu() {
        var categories = [
            {
                title: 'На вечер',
                query: 'Увлекательные фильмы для вечернего просмотра'
            },
            {
                title: 'Для всей семьи',
                query: 'Добрые фильмы для семейного просмотра с детьми'
            },
            {
                title: 'Для двоих',
                query: 'Романтические фильмы для просмотра вдвоём'
            },
            {
                title: 'Комедии',
                query: 'Действительно смешные и лёгкие комедии'
            },
            {
                title: 'Научная фантастика',
                query: 'Интеллектуальная научная фантастика'
            },
            {
                title: 'Космос',
                query: 'Исследование космоса и неизвестных планет'
            },
            {
                title: 'Путешествия во времени',
                query: 'Временные петли и путешествия во времени'
            },
            {
                title: 'Искусственный интеллект',
                query: 'Искусственный интеллект, роботы и технологии будущего'
            },
            {
                title: 'Параллельные миры',
                query: 'Параллельные вселенные и альтернативные реальности'
            },
            {
                title: 'Постапокалипсис',
                query: 'Выживание после глобальной катастрофы'
            },
            {
                title: 'Выживание',
                query: 'Выживание людей в экстремальных условиях'
            },
            {
                title: 'Ужасы',
                query: 'Страшные атмосферные фильмы ужасов'
            },
            {
                title: 'Мистика',
                query: 'Мистические фильмы с необъяснимыми событиями'
            },
            {
                title: 'Детективы',
                query: 'Запутанные детективы с неожиданной развязкой'
            },
            {
                title: 'Психологические триллеры',
                query: 'Напряжённые психологические триллеры'
            },
            {
                title: 'Неожиданная концовка',
                query: 'Фильмы с непредсказуемой концовкой без спойлеров'
            },
            {
                title: 'Фильмы со смыслом',
                query: 'Глубокие философские фильмы'
            },
            {
                title: 'Реальные события',
                query: 'Интересные фильмы на основе реальных событий'
            },
            {
                title: 'Исторические',
                query: 'Качественные исторические фильмы'
            },
            {
                title: 'Военные',
                query: 'Военные драмы'
            },
            {
                title: 'Боевики',
                query: 'Динамичные боевики с интересным сюжетом'
            },
            {
                title: 'Приключения',
                query: 'Увлекательные приключения и экспедиции'
            },
            {
                title: 'Советское кино',
                query: 'Лучшие советские фильмы'
            },
            {
                title: 'Российское кино',
                query: 'Качественные российские фильмы'
            },
            {
                title: 'Аниме',
                query: 'Полнометражные японские аниме с сильным сюжетом'
            },
            {
                title: 'Мультфильмы',
                query: 'Интересные мультфильмы для всей семьи'
            },
            {
                title: 'Документальные',
                query: 'Увлекательные документальные фильмы'
            },
            {
                title: 'Скрытые жемчужины',
                query: 'Отличные малоизвестные фильмы с интересным сюжетом'
            }
        ];

        select(
            'Быстрый подбор',

            categories,

            function (item) {
                search(item.query, 'auto');
            }
        );
    }

    /* ==============================
       ИСТОРИЯ И ИЗБРАННОЕ
    ============================== */

    function collectionMenu(key, heading) {
        var values = getList(key);

        if (!values.length) {
            notify('Список пока пуст');
            mainMenu();
            return;
        }

        var items = values.map(function (value) {
            return {
                title: escapeText(value),
                value: value
            };
        });

        items.push({
            title: 'Очистить список',
            action: 'clear'
        });

        select(
            heading,

            items,

            function (item) {
                if (item.action === 'clear') {
                    confirmClear(
                        key,
                        heading,
                        mainMenu
                    );

                    return;
                }

                if (key === 'history') {
                    search(item.value, 'auto');
                    return;
                }

                select(
                    item.value,

                    [
                        {
                            title: 'Найти фильм',
                            action: 'find'
                        },
                        {
                            title: 'Найти похожие',
                            action: 'similar'
                        },
                        {
                            title: 'Удалить из списка',
                            action: 'remove'
                        }
                    ],

                    function (action) {
                        if (action.action === 'find') {
                            search(item.value, 'auto');
                        }

                        if (action.action === 'similar') {
                            search(
                                'Подбери похожие на ' + item.value,
                                'similar'
                            );
                        }

                        if (action.action === 'remove') {
                            removeFromList(key, item.value);

                            collectionMenu(key, heading);
                        }
                    },

                    function () {
                        collectionMenu(key, heading);
                    }
                );
            }
        );
    }

    function confirmClear(key, heading, callback) {
        select(
            'Очистить список?',

            [
                {
                    title: 'Нет',
                    value: false
                },
                {
                    title: 'Да, очистить',
                    subtitle: escapeText(heading),
                    value: true
                }
            ],

            function (item) {
                if (item.value) {
                    clearList(key);

                    notify('Список очищен');
                }

                callback();
            },

            callback
        );
    }

    /* ==============================
       ФИЛЬТРЫ
    ============================== */

    function mediaLabel() {
        var labels = {
            all: 'Фильмы и сериалы',
            movie: 'Только фильмы',
            tv: 'Только сериалы'
        };

        return labels[get('media_type', 'all')] ||
            labels.all;
    }

    function choose(title, key, options, callback) {
        var current = get(key, null);

        var items = options.map(function (option) {
            return {
                title: String(option[0]),
                value: option[1],
                selected: current === option[1]
            };
        });

        select(
            title,

            items,

            function (item) {
                set(key, item.value);

                callback();
            },

            callback
        );
    }

    function yearOptions() {
        var years = [
            ['Без ограничений', 0]
        ];

        var current = new Date().getFullYear();

        for (var year = current + 3; year >= 1900; year--) {
            years.push([year, year]);
        }

        return years;
    }

    function filtersMenu() {
        select(
            'Фильтры поиска',

            [
                {
                    title: 'Тип контента',
                    subtitle: mediaLabel(),
                    action: 'type'
                },
                {
                    title: 'Год выпуска от',
                    subtitle: String(
                        get('year_from', 0) || 'Без ограничений'
                    ),
                    action: 'from'
                },
                {
                    title: 'Год выпуска до',
                    subtitle: String(
                        get('year_to', 0) || 'Без ограничений'
                    ),
                    action: 'to'
                },
                {
                    title: 'Минимальный рейтинг',
                    subtitle: String(
                        get('min_rating', 0) || 'Без ограничений'
                    ),
                    action: 'rating'
                },
                {
                    title: 'Исключать просмотренные',
                    subtitle: toggleLabel(
                        get('hide_watched', false)
                    ),
                    action: 'watched'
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
                        choose(
                            'Тип контента',
                            'media_type',

                            [
                                ['Фильмы и сериалы', 'all'],
                                ['Только фильмы', 'movie'],
                                ['Только сериалы', 'tv']
                            ],

                            filtersMenu
                        );
                        break;

                    case 'from':
                        choose(
                            'Год выпуска от',
                            'year_from',
                            yearOptions(),
                            filtersMenu
                        );
                        break;

                    case 'to':
                        choose(
                            'Год выпуска до',
                            'year_to',
                            yearOptions(),
                            filtersMenu
                        );
                        break;

                    case 'rating':
                        choose(
                            'Минимальный рейтинг',
                            'min_rating',

                            [
                                ['Без ограничений', 0],
                                ['4.0', 4],
                                ['5.0', 5],
                                ['5.5', 5.5],
                                ['6.0', 6],
                                ['6.5', 6.5],
                                ['7.0', 7],
                                ['7.5', 7.5],
                                ['8.0', 8],
                                ['8.5', 8.5],
                                ['9.0', 9]
                            ],

                            filtersMenu
                        );
                        break;

                    case 'watched':
                        set(
                            'hide_watched',
                            !get('hide_watched', false)
                        );

                        filtersMenu();
                        break;

                    case 'reset':
                        set('media_type', 'all');
                        set('year_from', 0);
                        set('year_to', 0);
                        set('min_rating', 0);
                        set('hide_watched', false);

                        notify('Фильтры сброшены');

                        filtersMenu();
                        break;

                    case 'search':
                        searchInput(lastQuery);
                        break;
                }
            }
        );
    }

    /* ==============================
       ДИАГНОСТИКА СЕРВЕРА
    ============================== */

    function checkServer() {
        showLoader('Проверяем соединение…');

        api(
            '/api/status',
            null,

            function (data) {
                hideLoader();

                var ollama = data.ollama || {};
                var catalog = data.catalog || {};
                var background = data.background || {};
                var sources = data.sources || {};

                var total = Number(catalog.total || 0);
                var indexed = Number(catalog.indexed || 0);

                var progress = total > 0
                    ? Math.round(indexed / total * 100)
                    : 0;

                select(
                    'Состояние KinoMind',

                    [
                        {
                            title: 'Сервер',
                            subtitle: 'Подключён'
                        },
                        {
                            title: 'Версия сервера',
                            subtitle: escapeText(data.version)
                        },
                        {
                            title: 'Ollama',
                            subtitle: ollama.connected
                                ? 'Подключена'
                                : 'Недоступна'
                        },
                        {
                            title: 'Основная модель',
                            subtitle: escapeText(
                                (ollama.model || 'Неизвестно') +
                                (ollama.model_available
                                    ? ' • Установлена'
                                    : ' • Не установлена')
                            )
                        },
                        {
                            title: 'Модель эмбеддингов',
                            subtitle: escapeText(
                                (ollama.embedding_model || 'Неизвестно') +
                                (ollama.embedding_available
                                    ? ' • Установлена'
                                    : ' • Не установлена')
                            )
                        },
                        {
                            title: 'Всего карточек',
                            subtitle: String(total)
                        },
                        {
                            title: 'Фильмов',
                            subtitle: String(catalog.movies || 0)
                        },
                        {
                            title: 'Сериалов',
                            subtitle: String(catalog.series || 0)
                        },
                        {
                            title: 'Векторная индексация',
                            subtitle: indexed + ' / ' +
                                total + ' • ' + progress + '%'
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
                            title: 'Последнее обновление',
                            subtitle: escapeText(
                                data.last_update || 'Нет данных'
                            )
                        },
                        {
                            title: 'Cinemeta',
                            subtitle: toggleLabel(sources.cinemeta)
                        },
                        {
                            title: 'TVMaze',
                            subtitle: toggleLabel(sources.tvmaze)
                        },
                        {
                            title: 'TMDB',
                            subtitle: toggleLabel(sources.tmdb)
                        },
                        {
                            title: 'Автоматическое обновление',
                            subtitle: toggleLabel(
                                data.automatic_updates
                            )
                        },
                        {
                            title: 'Последняя фоновая ошибка',
                            subtitle: escapeText(
                                background.last_error || 'Нет'
                            )
                        }
                    ],

                    settingsMenu,
                    settingsMenu
                );
            },

            function (message) {
                hideLoader();

                notify(message);

                settingsMenu();
            }
        );
    }

    /* ==============================
       НАСТРОЙКИ
    ============================== */

    function editServer() {
        input(
            'Адрес сервера KinoMind',

            server(),

            function (value) {
                value = value.replace(/\/+$/, '');

                if (
                    !/^https?:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(value)
                ) {
                    notify('Некорректный адрес сервера');

                    settingsMenu();

                    return;
                }

                set('server', value);

                notify('Адрес сервера сохранён');

                settingsMenu();
            },

            settingsMenu
        );
    }

    function resetSettings() {
        set('server', PLUGIN.server);
        set('limit', 12);
        set('media_type', 'all');
        set('year_from', 0);
        set('year_to', 0);
        set('min_rating', 0);
        set('show_reason', true);
        set('show_genres', true);
        set('save_history', true);
        set('hide_watched', false);
        set('quick_open', false);
        set('animations', true);
        set('card_button', true);

        notify('Настройки сброшены');

        settingsMenu();
    }

    function settingsMenu() {
        select(
            'KinoMind AI • Настройки',

            [
                {
                    title: 'Адрес сервера',
                    subtitle: escapeText(server()),
                    action: 'server'
                },
                {
                    title: 'Проверить соединение',
                    subtitle: 'Ollama, модели и состояние каталога',
                    action: 'status'
                },
                {
                    title: 'Количество результатов',
                    subtitle: String(get('limit', 12)),
                    action: 'limit'
                },
                {
                    title: 'Показывать объяснения AI',
                    subtitle: toggleLabel(
                        get('show_reason', true)
                    ),
                    action: 'reason'
                },
                {
                    title: 'Показывать жанры',
                    subtitle: toggleLabel(
                        get('show_genres', true)
                    ),
                    action: 'genres'
                },
                {
                    title: 'Сразу открывать карточку',
                    subtitle: toggleLabel(
                        get('quick_open', false)
                    ),
                    action: 'quick'
                },
                {
                    title: 'Кнопка AI в карточке фильма',
                    subtitle: toggleLabel(
                        get('card_button', true)
                    ),
                    action: 'button'
                },
                {
                    title: 'Анимация загрузки',
                    subtitle: toggleLabel(
                        get('animations', true)
                    ),
                    action: 'animations'
                },
                {
                    title: 'Сохранять историю',
                    subtitle: toggleLabel(
                        get('save_history', true)
                    ),
                    action: 'history'
                },
                {
                    title: 'Исключать просмотренные',
                    subtitle: toggleLabel(
                        get('hide_watched', false)
                    ),
                    action: 'watched'
                },
                {
                    title: 'Очистить историю запросов',
                    action: 'clear_history'
                },
                {
                    title: 'Очистить избранное KinoMind',
                    action: 'clear_favorites'
                },
                {
                    title: 'Очистить просмотренные',
                    action: 'clear_watched'
                },
                {
                    title: 'Сбросить настройки',
                    action: 'reset'
                },
                {
                    title: 'О плагине',
                    subtitle: 'KinoMind AI • ' + PLUGIN.version,
                    action: 'about'
                }
            ],

            function (item) {
                switch (item.action) {
                    case 'server':
                        editServer();
                        return;

                    case 'status':
                        checkServer();
                        return;

                    case 'limit':
                        choose(
                            'Количество результатов',
                            'limit',

                            [
                                ['5', 5],
                                ['8', 8],
                                ['10', 10],
                                ['12', 12],
                                ['15', 15],
                                ['20', 20],
                                ['25', 25],
                                ['30', 30]
                            ],

                            settingsMenu
                        );
                        return;

                    case 'reason':
                        set(
                            'show_reason',
                            !get('show_reason', true)
                        );
                        break;

                    case 'genres':
                        set(
                            'show_genres',
                            !get('show_genres', true)
                        );
                        break;

                    case 'quick':
                        set(
                            'quick_open',
                            !get('quick_open', false)
                        );
                        break;

                    case 'button':
                        set(
                            'card_button',
                            !get('card_button', true)
                        );

                        notify(
                            'Изменение применится при открытии карточки'
                        );
                        break;

                    case 'animations':
                        set(
                            'animations',
                            !get('animations', true)
                        );
                        break;

                    case 'history':
                        set(
                            'save_history',
                            !get('save_history', true)
                        );
                        break;

                    case 'watched':
                        set(
                            'hide_watched',
                            !get('hide_watched', false)
                        );
                        break;

                    case 'clear_history':
                        confirmClear(
                            'history',
                            'История запросов',
                            settingsMenu
                        );
                        return;

                    case 'clear_favorites':
                        confirmClear(
                            'favorites',
                            'Избранное KinoMind',
                            settingsMenu
                        );
                        return;

                    case 'clear_watched':
                        confirmClear(
                            'watched',
                            'Просмотренные',
                            settingsMenu
                        );
                        return;

                    case 'reset':
                        resetSettings();
                        return;

                    case 'about':
                        aboutMenu();
                        return;
                }

                settingsMenu();
            }
        );
    }

    function aboutMenu() {
        select(
            'KinoMind AI',

            [
                {
                    title: 'Версия плагина',
                    subtitle: PLUGIN.version
                },
                {
                    title: 'Искусственный интеллект',
                    subtitle: 'Локальная Ollama'
                },
                {
                    title: 'Поисковый движок',
                    subtitle: 'Hybrid Search • FTS5 • Embeddings'
                },
                {
                    title: 'Источники',
                    subtitle: 'Cinemeta • TVMaze • TMDB'
                },
                {
                    title: 'TVMaze',
                    subtitle: 'www.tvmaze.com • CC BY-SA'
                },
                {
                    title: 'TMDB',
                    subtitle:
                        'This product uses the TMDB API but is not ' +
                        'endorsed or certified by TMDB.'
                }
            ],

            settingsMenu,
            settingsMenu
        );
    }

    /* ==============================
       ГЛАВНОЕ МЕНЮ
    ============================== */

    function mainMenu() {
        if (loading) {
            select(
                'Выполняется поиск',

                [
                    {
                        title: 'Отменить поиск',
                        action: 'cancel'
                    }
                ],

                cancelSearch,
                backToMenu
            );

            return;
        }

        select(
            '✦ KinoMind AI',

            [
                {
                    title: 'Поиск по описанию',
                    subtitle: 'Опишите фильм, сериал или отдельную сцену',
                    action: 'search'
                },
                {
                    title: 'Новинки',
                    subtitle: 'Последние релизы из доступного каталога',
                    action: 'new'
                },
                {
                    title: 'Сейчас популярно',
                    subtitle: 'Актуальные подборки',
                    action: 'trending'
                },
                {
                    title: 'Скоро выйдут',
                    subtitle: 'Предстоящие премьеры',
                    action: 'upcoming'
                },
                {
                    title: 'Специально для вас',
                    subtitle: 'Рекомендации по избранному KinoMind',
                    action: 'personal'
                },
                {
                    title: 'Быстрый подбор',
                    subtitle: 'Жанры, настроение и тематика',
                    action: 'quick'
                },
                {
                    title: 'Удиви меня',
                    subtitle: 'Случайная подборка из каталога',
                    action: 'random'
                },
                {
                    title: 'Фильтры',
                    subtitle: mediaLabel(),
                    action: 'filters'
                },
                {
                    title: 'Избранное KinoMind',
                    subtitle: 'Сохранено: ' +
                        getList('favorites').length,
                    action: 'favorites'
                },
                {
                    title: 'Просмотренные',
                    subtitle: 'Отмечено: ' +
                        getList('watched').length,
                    action: 'watched'
                },
                {
                    title: 'История запросов',
                    subtitle: 'Запросов: ' +
                        getList('history').length,
                    action: 'history'
                },
                {
                    title: 'Последние результаты',
                    subtitle: lastResults
                        ? 'Найдено: ' + lastResults.total_results
                        : 'Нет результатов',
                    action: 'last'
                },
                {
                    title: 'Настройки',
                    subtitle: 'KinoMind AI ' + PLUGIN.version,
                    action: 'settings'
                }
            ],

            function (item) {
                switch (item.action) {
                    case 'search':
                        searchInput('');
                        break;

                    case 'new':
                    case 'trending':
                    case 'upcoming':
                    case 'random':
                    case 'personal':
                        search('', item.action);
                        break;

                    case 'quick':
                        quickMenu();
                        break;

                    case 'filters':
                        filtersMenu();
                        break;

                    case 'favorites':
                        collectionMenu(
                            'favorites',
                            'Избранное KinoMind'
                        );
                        break;

                    case 'watched':
                        collectionMenu(
                            'watched',
                            'Просмотренные'
                        );
                        break;

                    case 'history':
                        collectionMenu(
                            'history',
                            'История запросов'
                        );
                        break;

                    case 'last':
                        if (lastResults) {
                            showResults(lastResults);
                        } else {
                            notify('Поиск ещё не выполнялся');
                            mainMenu();
                        }
                        break;

                    case 'settings':
                        settingsMenu();
                        break;
                }
            },

            backToMenu
        );
    }

    /* ==============================
       ИНТЕГРАЦИЯ В КАРТОЧКУ LAMPA
       Зависит от версии Lampa
    ============================== */

    function cardMenu(movie) {
        select(
            'KinoMind • ' + movieDescription(movie),

            [
                {
                    title: 'Найти похожие фильмы',
                    action: 'similar'
                },
                {
                    title: 'Похожие по сюжету',
                    action: 'story'
                },
                {
                    title: 'Похожие по атмосфере',
                    action: 'atmosphere'
                },
                {
                    title: 'Малоизвестные аналоги',
                    action: 'hidden'
                },
                {
                    title: 'Похожие сериалы',
                    action: 'series'
                },
                {
                    title: 'Собственное пожелание',
                    action: 'custom'
                },
                {
                    title: 'Добавить в избранное KinoMind',
                    action: 'favorite'
                },
                {
                    title: 'Отметить просмотренным',
                    action: 'watched'
                }
            ],

            function (item) {
                if (item.action === 'custom') {
                    input(
                        'Что именно подобрать?',
                        '',

                        function (text) {
                            search(
                                'На основе фильма ' +
                                movieDescription(movie) +
                                '. ' + text,
                                'similar'
                            );
                        },

                        function () {
                            cardMenu(movie);
                        }
                    );

                    return;
                }

                if (item.action === 'favorite') {
                    addToList(
                        'favorites',
                        movieTitle(movie),
                        50
                    );

                    notify('Добавлено в избранное KinoMind');

                    cardMenu(movie);

                    return;
                }

                if (item.action === 'watched') {
                    addToList(
                        'watched',
                        movieTitle(movie),
                        500
                    );

                    notify('Отмечено просмотренным');

                    cardMenu(movie);

                    return;
                }

                similarSearch(movie, item.action);
            },

            function () {
                Lampa.Controller.toggle('full_start');
            }
        );
    }

    function registerCardButton() {
        Lampa.Listener.follow('full', function (event) {
            if (event.type !== 'complite' &&
                event.type !== 'complete') {
                return;
            }

            if (!get('card_button', true)) return;

            try {
                var movie = event.data && event.data.movie
                    ? event.data.movie
                    : null;

                if (!movie) return;

                var activity = Lampa.Activity.active();

                if (!activity || !activity.activity) return;

                var root = activity.activity.render();

                if (!root || !root.find) return;

                if (root.find('.kinomind-ai-button').length) {
                    return;
                }

                var target = root.find(
                    '.full-start-new__buttons,' +
                    '.full-start__buttons'
                ).first();

                if (!target.length) return;

                var button = $(
                    '<div class="full-start__button ' +
                        'selector kinomind-ai-button">' +
                        ICON +
                        '<span>AI</span>' +
                    '</div>'
                );

                button.on('hover:enter', function () {
                    cardMenu(movie);
                });

                target.append(button);

            } catch (error) {
                console.log(
                    'KinoMind: ошибка интеграции карточки',
                    error
                );
            }
        });
    }

    /* ==============================
       НАТИВНЫЕ НАСТРОЙКИ LAMPA
    ============================== */

    function registerSettings() {
        if (!Lampa.SettingsApi) return;

        try {
            Lampa.SettingsApi.addComponent({
                component: 'kinomind',
                name: 'KinoMind AI',
                icon: ICON
            });

            Lampa.SettingsApi.addParam({
                component: 'kinomind',

                param: {
                    name: 'kinomind_connection_mode',
                    type: 'button'
                },

                field: {
                    name: 'Режим подключения',

                    description:
                        'Локальная сеть или подключение через интернет'
                },

                onChange: function () {
                    KinoMindConnection.showModes();
                }
            });

            Lampa.SettingsApi.addParam({
                component: 'kinomind',

                param: {
                    name: 'kinomind_diagnostics',
                    type: 'button'
                },

                field: {
                    name: 'Диагностика подключения',

                    description:
                        'Проверить сервер, Ollama и каталог'
                },

                onChange: function () {
                    KinoMindConnection.diagnostics();
                }
            });

            Lampa.SettingsApi.addParam({
                component: 'kinomind',

                param: {
                    name: 'kinomind_remote_placeholder',
                    type: 'button'
                },

                field: {
                    name: '🔒 Подключение через интернет',

                    description:
                        'Скоро · Функция находится в разработке'
                },

                onChange: function () {
                    KinoMindConnection.remotePlaceholder();
                }
            });

            Lampa.SettingsApi.addParam({
                component: 'kinomind',

                param: {
                    name: 'kinomind_server',
                    type: 'input',
                    values: '',
                    default: PLUGIN.server
                },

                field: {
                    name: 'Адрес сервера KinoMind',
                    description: 'Например: http://192.168.1.100:8090'
                }
            });

            Lampa.SettingsApi.addParam({
                component: 'kinomind',

                param: {
                    name: 'kinomind_limit',
                    type: 'select',

                    values: {
                        '5': '5',
                        '8': '8',
                        '10': '10',
                        '12': '12',
                        '15': '15',
                        '20': '20',
                        '30': '30'
                    },

                    default: '12'
                },

                field: {
                    name: 'Количество результатов',
                    description: 'Максимальное количество фильмов'
                }
            });

            Lampa.SettingsApi.addParam({
                component: 'kinomind',

                param: {
                    name: 'kinomind_media_type',
                    type: 'select',

                    values: {
                        all: 'Фильмы и сериалы',
                        movie: 'Фильмы',
                        tv: 'Сериалы'
                    },

                    default: 'all'
                },

                field: {
                    name: 'Тип контента'
                }
            });

        } catch (error) {
            console.log(
                'KinoMind: ошибка регистрации настроек',
                error
            );
        }
    }

    /* ==============================
       ИНИЦИАЛИЗАЦИЯ
    ============================== */

    function addMenuButton() {
        if ($('.kinomind-menu').length) return true;

        var menu = $('.menu .menu__list').first();

        if (!menu.length) return false;

        var button = $(
            '<li class="menu__item selector kinomind-menu">' +
                '<div class="menu__ico">' +
                    ICON +
                '</div>' +
                '<div class="menu__text">' +
                    'KinoMind AI' +
                '</div>' +
            '</li>'
        );

        button.on('hover:enter', function () {
            mainMenu();
        });

        var searchButton = menu.find(
            '[data-action="search"]'
        ).first();

        if (searchButton.length) {
            searchButton.after(button);
        } else {
            var first = menu.children().first();

            if (first.length) {
                first.after(button);
            } else {
                menu.append(button);
            }
        }

        return true;
    }

    function startPlugin() {
        if (started) return;

        started = true;

        if (!$('#kinomind-style').length) {
            $('head').append(
                '<style id="kinomind-style">' +
                    STYLE +
                '</style>'
            );
        }

        if (!addMenuButton()) {
            var attempts = 0;

            var timer = setInterval(function () {
                attempts++;

                if (addMenuButton() || attempts >= 30) {
                    clearInterval(timer);
                }
            }, 500);
        }

        registerSettings();
        registerCardButton();

        document.addEventListener(
            'keydown',

            function (event) {
                if (!loading) return;

                var code = event.keyCode || event.which;

                if (
                    code === 27 ||
                    code === 10009 ||
                    code === 461 ||
                    code === 8
                ) {
                    event.preventDefault();
                    event.stopImmediatePropagation();

                    cancelSearch();
                }
            },

            true
        );

        console.log(
            '[KinoMind AI]',
            PLUGIN.version,
            'Плагин загружен'
        );
    }

    if (window.appready) {
        startPlugin();
    } else {
        Lampa.Listener.follow('app', function (event) {
            if (event.type === 'ready') {
                startPlugin();
            }
        });
    }

})();
