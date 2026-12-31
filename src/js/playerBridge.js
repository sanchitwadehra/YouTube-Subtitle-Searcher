// Runs in the page itself (world: MAIN) because only page scripts can talk to
// YouTube's player. The rest of the extension reaches it through DOM events.
(() => {
    // Caption downloads come back empty unless they carry a per-video token that
    // the player creates, so remember the player's own caption request per video.
    const playerRequests = new Map();
    new PerformanceObserver((list) => {
        list.getEntries().forEach(({ name }) => {
            if (!name.includes('/api/timedtext')) return;
            const { searchParams } = new URL(name);
            if (searchParams.get('pot')) playerRequests.set(searchParams.get('v'), searchParams);
        });
    }).observe({ type: 'resource', buffered: true });

    const getPlayer = () => document.querySelector('#movie_player');
    const getCaptionButton = () => document.querySelector('#movie_player .ytp-subtitles-button');
    const captionsAreOn = () => getCaptionButton()?.getAttribute('aria-pressed') === 'true';
    const adIsPlaying = () => Boolean(getPlayer()?.classList.contains('ad-showing'));
    const readText = (value) => value?.simpleText ?? value?.runs?.map((run) => run.text).join('') ?? '';

    async function waitFor(check, timeoutMs) {
        const deadline = Date.now() + timeoutMs;
        while (!check() && Date.now() < deadline) {
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
        return check();
    }

    function getCaptions(videoId) {
        const response = getPlayer()?.getPlayerResponse?.();
        if (response?.videoDetails?.videoId !== videoId) return null;
        return response.captions?.playerCaptionsTracklistRenderer ?? {};
    }

    async function getSubtitleOptions({ videoId }) {
        await waitFor(() => getCaptions(videoId), 1500);
        const captions = getCaptions(videoId) ?? {};
        const audioTrack = captions.audioTracks?.[captions.defaultAudioTrackIndex ?? 0];
        const active = captionsAreOn() ? getPlayer().getOption?.('captions', 'track') : null;

        return {
            tracks: (captions.captionTracks ?? []).map((track) => ({
                id: track.vssId,
                languageCode: track.languageCode,
                name: readText(track.name),
                isAuto: track.kind === 'asr',
                isTranslatable: Boolean(track.isTranslatable),
            })),
            translationLanguages: (captions.translationLanguages ?? []).map((language) => ({
                code: language.languageCode,
                name: readText(language.languageName),
            })),
            defaultTrackId: captions.captionTracks?.[audioTrack?.defaultCaptionTrackIndex]?.vssId ?? null,
            activeTrackId: active?.vss_id ?? null,
            activeTranslation: active?.translationLanguage?.languageCode ?? null,
        };
    }

    // With captions off the player has made no request yet: switch them on just
    // long enough for it to make one, then restore the viewer's setting.
    async function getPlayerRequest(videoId, maxWaitMs) {
        // During an ad the player only handles the ad's captions
        if (!playerRequests.has(videoId) && !adIsPlaying()) {
            const button = getCaptionButton();
            const turnedOn = Boolean(button) && !captionsAreOn();
            if (turnedOn) button.click();
            await waitFor(() => playerRequests.has(videoId), maxWaitMs);
            if (turnedOn && captionsAreOn()) button.click();
        }
        return playerRequests.get(videoId);
    }

    // Returns [{ start, text }], or null when YouTube does not hand the track over.
    async function downloadTrack({ videoId, trackId, translateTo, maxWaitMs }) {
        const track = getCaptions(videoId)?.captionTracks?.find(({ vssId }) => vssId === trackId);
        const playerRequest = track && await getPlayerRequest(videoId, maxWaitMs);
        if (!playerRequest) return null;

        const url = new URL(track.baseUrl, window.location.origin);
        const trackParams = ['lang', 'kind', 'name', 'tlang'];
        playerRequest.forEach((value, key) => {
            if (!trackParams.includes(key) && !url.searchParams.has(key)) url.searchParams.set(key, value);
        });
        url.searchParams.set('fmt', 'json3');
        if (translateTo) url.searchParams.set('tlang', translateTo);

        const response = await fetch(url);
        const body = await response.text();
        if (!response.ok || !body) return null;

        const lines = (JSON.parse(body).events ?? [])
            .map((event) => ({
                start: event.tStartMs / 1000,
                text: (event.segs ?? []).map((segment) => segment.utf8).join('').replace(/\s+/g, ' ').trim(),
            }))
            .filter((line) => line.text);
        return lines.length > 0 ? lines : null;
    }

    // Go to a video the way YouTube's own links do, without reloading the page.
    // Returns whether YouTube took it.
    async function openVideo({ videoId, seconds, url }) {
        let hasStarted = false;
        const onStart = () => { hasStarted = true; };
        document.addEventListener('yt-navigate-start', onStart, { once: true });
        document.querySelector('ytd-app')?.dispatchEvent(new CustomEvent('yt-navigate', {
            detail: {
                endpoint: {
                    commandMetadata: { webCommandMetadata: { url, webPageType: 'WEB_PAGE_TYPE_WATCH', rootVe: 3832 } },
                    watchEndpoint: { videoId, startTimeSeconds: seconds },
                },
            },
        }));
        await waitFor(() => hasStarted, 1000);
        document.removeEventListener('yt-navigate-start', onStart);
        return hasStarted;
    }

    const methods = { getSubtitleOptions, downloadTrack, openVideo };

    document.addEventListener('subtitle-search:request', async (event) => {
        const { id, method, args } = JSON.parse(event.detail);
        let result = null;
        try {
            result = await methods[method](args);
        } catch (error) {
            console.warn('YouTube Subtitle Searcher:', error);
        }
        document.dispatchEvent(new CustomEvent('subtitle-search:response', {
            detail: JSON.stringify({ id, result }),
        }));
    });
})();
