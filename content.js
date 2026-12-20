'use strict';

(function () {
    const ORIGIN = 'http://lampa.mx';

    if (
        window.location.origin !== ORIGIN ||
        window.top !== window
    ) {
        return;
    }

    let bridge = null;

    function sendToPage(message) {
        window.postMessage(
            Object.assign({
                source: 'KINOMIND_BRIDGE'
            }, message),
            ORIGIN
        );
    }

    function connectionStatus() {
        sendToPage({
            type: 'CONNECTION',
            connected: Boolean(bridge),
            version: '1.1.0'
        });
    }

    chrome.runtime.onConnect.addListener(function (port) {
        if (port.name !== 'kinomind-local') {
            return;
        }

        if (
            !port.sender ||
            port.sender.id !== chrome.runtime.id ||
            !port.sender.url ||
            !port.sender.url.startsWith(
                chrome.runtime.getURL('bridge.html')
            )
        ) {
            port.disconnect();
            return;
        }

        if (bridge) {
            try {
                bridge.disconnect();
            } catch (error) {
                console.warn(error);
            }
        }

        bridge = port;

        port.onMessage.addListener(function (message) {
            if (bridge !== port) {
                return;
            }

            if (
                message &&
                message.type === 'RESPONSE'
            ) {
                sendToPage({
                    type: 'RESPONSE',
                    id: message.id,
                    ok: Boolean(message.ok),
                    data: message.data || null,
                    error: message.error || null
                });
            }
        });

        port.onDisconnect.addListener(function () {
            if (bridge === port) {
                bridge = null;
                connectionStatus();
            }
        });

        connectionStatus();

        console.log(
            '[KinoMind Bridge] Подключение установлено'
        );
    });

    window.addEventListener('message', function (event) {
        if (
            event.source !== window ||
            event.origin !== ORIGIN
        ) {
            return;
        }

        const message = event.data;

        if (
            !message ||
            message.source !== 'KINOMIND_PLUGIN'
        ) {
            return;
        }

        if (message.type === 'PING') {
            connectionStatus();
            return;
        }

        if (
            message.type !== 'REQUEST' ||
            typeof message.id !== 'string' ||
            !/^[a-zA-Z0-9_-]{1,80}$/.test(message.id)
        ) {
            return;
        }

        if (
            message.path !== '/api/status' &&
            message.path !== '/api/search'
        ) {
            return;
        }

        if (!bridge) {
            sendToPage({
                type: 'RESPONSE',
                id: message.id,
                ok: false,
                error: 'Откройте расширение KinoMind Bridge'
            });

            return;
        }

        try {
            bridge.postMessage({
                type: 'REQUEST',
                id: message.id,
                path: message.path,
                data: message.data || null
            });
        } catch (error) {
            sendToPage({
                type: 'RESPONSE',
                id: message.id,
                ok: false,
                error: 'Соединение с Bridge потеряно'
            });
        }
    });

    console.log(
        '[KinoMind Bridge] Версия 1.1.0 загружена'
    );
})();
