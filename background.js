'use strict';

const LAMPA_ORIGIN = 'http://lampa.mx';

chrome.action.onClicked.addListener(async function (tab) {
    if (!tab || typeof tab.id !== 'number') {
        return;
    }

    try {
        const url = new URL(tab.url);

        if (url.origin !== LAMPA_ORIGIN) {
            throw new Error('Откройте Lampa.mx');
        }

        const bridgeUrl = chrome.runtime.getURL(
            'bridge.html?tab=' + tab.id
        );

        const windows = await chrome.windows.getAll({
            populate: true,
            windowTypes: ['popup']
        });

        for (const item of windows) {
            if (
                item.tabs &&
                item.tabs.some(function (currentTab) {
                    return currentTab.url === bridgeUrl;
                })
            ) {
                await chrome.windows.update(item.id, {
                    focused: true
                });

                return;
            }
        }

        await chrome.windows.create({
            url: bridgeUrl,
            type: 'popup',
            width: 440,
            height: 720,
            focused: true
        });

        await chrome.action.setBadgeText({
            tabId: tab.id,
            text: ''
        });
    } catch (error) {
        console.error('[KinoMind Bridge]', error);

        await chrome.action.setBadgeBackgroundColor({
            color: '#dc3545',
            tabId: tab.id
        });

        await chrome.action.setBadgeText({
            text: '!',
            tabId: tab.id
        });
    }
});
