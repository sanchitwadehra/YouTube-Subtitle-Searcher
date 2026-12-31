// Subtitles come from one of two places:
//  1. The player's caption download (see playerBridge.js). It covers every option:
//     uploaded, auto-generated and auto-translated subtitles.
//  2. The data behind YouTube's "Show transcript" panel. It needs no token, but only
//     offers one track per language, so it is the fallback.
const API_URL = 'https://www.youtube.com/youtubei/v1';
const TRANSCRIPT_PANEL_ID = 'PAmodern_transcript_view';
// Older versions keep working, so this does not need to track YouTube's releases.
const CLIENT_VERSION = '2.20261222.00.00';

const baseLanguage = (code) => code.split('-')[0].toLowerCase();
const getPageLanguage = () => document.documentElement.lang || 'en';

let bridgeRequestId = 0;

function askPlayer(method, args) {
    return new Promise((resolve) => {
        const id = ++bridgeRequestId;
        const finish = (result) => {
            clearTimeout(timer);
            document.removeEventListener('subtitle-search:response', onResponse);
            resolve(result);
        };
        const onResponse = (event) => {
            const response = JSON.parse(event.detail);
            if (response.id === id) finish(response.result);
        };
        const timer = setTimeout(() => finish(null), 15000);
        document.addEventListener('subtitle-search:response', onResponse);
        document.dispatchEvent(new CustomEvent('subtitle-search:request', {
            detail: JSON.stringify({ id, method, args }),
        }));
    });
}

// Returns { tracks, translations, selected }. Every entry has a unique `value`.
async function loadSubtitleOptions(videoId) {
    const info = await askPlayer('getSubtitleOptions', { videoId });
    const tracks = (info?.tracks ?? []).map((track) => ({ ...track, value: `track:${track.id}` }));

    if (tracks.length === 0) {
        const fallback = { value: 'default', name: 'Default subtitles', languageCode: getPageLanguage() };
        return { tracks: [fallback], translations: [], selected: fallback.value };
    }

    const active = tracks.find((track) => track.id === info.activeTrackId);
    const defaultTrack = tracks.find((track) => track.id === info.defaultTrackId) ?? tracks[0];
    const source = [active, defaultTrack, ...tracks].find((track) => track?.isTranslatable);
    const translations = !source ? [] : info.translationLanguages.map((language) => ({
        value: `translate:${language.code}`,
        id: source.id,
        name: `${language.name} (auto-translated)`,
        translateTo: language.code,
    }));

    // Start with what the viewer is watching, then their language, then the video's default
    const language = getPageLanguage();
    const inViewerLanguage = tracks.filter((track) => baseLanguage(track.languageCode) === baseLanguage(language));
    const selected = (active && translations.find((option) => option.translateTo === info.activeTranslation))
        ?? active
        ?? inViewerLanguage.find((track) => track.languageCode === language && !track.isAuto)
        ?? inViewerLanguage.find((track) => !track.isAuto)
        ?? inViewerLanguage[0]
        ?? defaultTrack;

    return { tracks, translations, selected: selected.value };
}

// The panel's params are a small protobuf message wrapping the 11-character video ID.
function buildTranscriptParams(videoId) {
    return btoa(`\xaa\x09\x0f\x0a\x0b${videoId}\x18\x04`);
}

// Collect transcript lines wherever they sit in the response (chapters nest them differently).
function extractTranscriptLines(node, lines = []) {
    if (!node || typeof node !== 'object') return lines;

    const item = node.macroMarkersPanelItemViewModel;
    const segments = item?.item?.timelineItemViewModel?.contentItems;
    if (segments) {
        const exactStart = item.onTap?.innertubeCommand?.watchEndpoint?.startTimeSeconds;
        segments.forEach(({ transcriptSegmentViewModel: segment }) => {
            if (!segment?.simpleText) return;
            lines.push({
                start: exactStart ?? parseTimestamp(segment.timestamp),
                text: segment.simpleText,
            });
        });
        return lines;
    }

    Object.values(node).forEach((child) => extractTranscriptLines(child, lines));
    return lines;
}

// Sent without cookies, so the answer never depends on the viewer's account
async function requestYouTube(endpoint, body, { languageCode = getPageLanguage(), signal } = {}) {
    const response = await fetch(`${API_URL}/${endpoint}?prettyPrint=false`, {
        method: 'POST',
        credentials: 'omit',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            context: { client: { clientName: 'WEB', clientVersion: CLIENT_VERSION, hl: languageCode } },
            ...body,
        }),
    });
    if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
    return response.json();
}

const requestTranscript = (videoId, options) => requestYouTube('get_panel', {
    panelId: TRANSCRIPT_PANEL_ID,
    params: buildTranscriptParams(videoId),
}, options);

async function downloadTranscript(videoId, languageCode) {
    return extractTranscriptLines((await requestTranscript(videoId, { languageCode })).content);
}

// The transcript is picked by language only, so it is usable when that leaves no
// doubt about which track comes back: YouTube prefers uploaded over auto-generated
// subtitles, and has auto-generated ones only for the original audio, not for dubs.
function transcriptMatches(option, tracks) {
    if (option.translateTo) return false;
    const rivals = tracks.filter((track) => track !== option && (option.isAuto
        ? track.isAuto || baseLanguage(track.languageCode) === baseLanguage(option.languageCode)
        : !track.isAuto && baseLanguage(track.languageCode) === baseLanguage(option.languageCode)));
    return rivals.length === 0;
}

// YouTube answers with another language when it has no transcript in the requested one
async function isInLanguage(lines, languageCode) {
    const sample = lines.map((line) => line.text).join(' ').slice(0, 5000);
    const { isReliable, languages } = await chrome.i18n.detectLanguage(sample);
    const aliases = { he: 'iw', nb: 'no', nn: 'no', tl: 'fil', in: 'id' };
    const normalize = (code) => aliases[baseLanguage(code)] ?? baseLanguage(code);
    return !isReliable || languages.some(({ language }) => normalize(language) === normalize(languageCode));
}

// Returns [{ start, text }]. Throws an Error with a user-facing message on failure.
async function fetchSubtitles(videoId, option, tracks) {
    const hasTranscript = transcriptMatches(option, tracks);

    if (option.id) {
        const lines = await askPlayer('downloadTrack', {
            videoId,
            trackId: option.id,
            translateTo: option.translateTo,
            maxWaitMs: hasTranscript ? 2500 : 10000,
        });
        if (lines) return lines;
    }

    const unavailable = `${option.name} subtitles are not available right now. If an ad is playing, try again after it.`;
    if (!hasTranscript) throw new Error(unavailable);

    let lines;
    try {
        // YouTube now and then rejects a request that works a moment later
        lines = await downloadTranscript(videoId, option.languageCode)
            .catch(() => downloadTranscript(videoId, option.languageCode));
    } catch (error) {
        console.warn('YouTube Subtitle Searcher:', error);
        throw new Error('Could not load subtitles from YouTube. Please try again.');
    }
    if (lines.length === 0) throw new Error('No subtitles available for this video.');
    if (option.id && !(await isInLanguage(lines, option.languageCode))) throw new Error(unavailable);
    return lines;
}
