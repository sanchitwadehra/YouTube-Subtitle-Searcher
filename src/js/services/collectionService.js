// Lists the videos of a channel or playlist and downloads their transcripts.
// Every channel has built-in playlists of its uploads, so playlists are all there is to list.
const COLLECTION_LIMIT = 1000; // Videos per search, to keep the load on YouTube reasonable
const PARALLEL_DOWNLOADS = 4;
const RETRY_DELAYS_MS = [1000, 3000];
const FAILURES_BEFORE_STOPPING = 5; // In a row, each after its retries
const EMPTY_BEFORE_STOPPING = 50; // Videos without subtitles, when no video had any
const TIMEOUT_MS = 20000;

const UPLOADS_PREFIX = { videos: 'UULF', streams: 'UULV' }; // By channel tab
const ALL_UPLOADS_PREFIX = 'UU';

// The channel or playlist this page is about: { key, noun, listId } or { key, noun, channelUrl, prefix }
function getCollection() {
    const { pathname, searchParams, origin } = new URL(window.location.href);
    if (pathname === '/playlist') {
        const listId = searchParams.get('list');
        return listId ? { key: listId, noun: 'playlist', listId } : null;
    }
    const [, channelPath, tab] = pathname.match(/^\/(@[^/]+|(?:channel|c|user)\/[^/]+)(?:\/([^/]+))?/) ?? [];
    if (!channelPath) return null;
    const prefix = UPLOADS_PREFIX[tab] ?? ALL_UPLOADS_PREFIX;
    return { key: `${prefix} ${channelPath}`, noun: 'channel', channelUrl: `${origin}/${channelPath}`, prefix };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// YouTube answered, but not in a form this extension knows: it may have changed something.
// Always said out loud, because it would otherwise look like a search without matches.
class UnreadableError extends Error {}

const isRateLimit = (error) => error.status === 429 || error.status === 403;

// Runs request(signal), giving up when it takes too long or loading is stopped
async function withTimeout(request, stopSignal) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    const timer = setTimeout(abort, TIMEOUT_MS);
    stopSignal.addEventListener('abort', abort);
    try {
        stopSignal.throwIfAborted();
        return await request(controller.signal);
    } catch (error) {
        throw error instanceof SyntaxError ? new UnreadableError('Not JSON') : error;
    } finally {
        clearTimeout(timer);
        stopSignal.removeEventListener('abort', abort);
    }
}

// YouTube now and then rejects a request that works a moment later. Being told to slow
// down is different: that is never retried. Nor is a request that got no answer at all,
// because the viewer has waited long enough.
async function withRetries(request, stopSignal) {
    for (const delay of RETRY_DELAYS_MS) {
        try {
            return await withTimeout(request, stopSignal);
        } catch (error) {
            if (isRateLimit(error) || error instanceof UnreadableError || error.name === 'AbortError') throw error;
            await wait(delay);
        }
    }
    return withTimeout(request, stopSignal);
}

function findAll(node, key, found = []) {
    if (!node || typeof node !== 'object') return found;
    Object.entries(node).forEach(([name, child]) => {
        if (name === key) found.push(child);
        else findAll(child, key, found);
    });
    return found;
}

// The first array with an item that passes the test
function findList(node, test) {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node) && node.some(test)) return node;
    for (const child of Object.values(node)) {
        const list = findList(child, test);
        if (list) return list;
    }
    return null;
}

async function resolveListId({ listId, channelUrl, prefix }, signal) {
    if (listId) return listId;
    const { endpoint } = await requestYouTube('navigation/resolve_url', { url: channelUrl }, { signal });
    const channelId = endpoint?.browseEndpoint?.browseId;
    if (!channelId?.startsWith('UC')) throw new UnreadableError('No channel ID');
    return prefix + channelId.slice(2);
}

const isVideo = (item) => item?.lockupViewModel?.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO';

// Returns up to 100 videos, the token for the next page if there is one, and how many
// videos the list has if YouTube says so. Only the first page says so, therefore knownTotal.
// knownCount: how many were listed before.
async function listVideos(request, knownCount, knownTotal, signal) {
    const response = await requestYouTube('browse', request, { signal });
    const countText = findAll(response.header, 'numVideosText')[0]?.runs?.map((run) => run.text).join('');
    const count = countText === undefined ? knownTotal : Number(countText.replace(/\D/g, ''));

    // The next page belongs to the list with the videos: other parts of the page, such as
    // suggested playlists, can have more to load too
    const items = findList(response, isVideo);
    if (!items) {
        const isEmpty = request.continuation
            ? findAll(response, 'continuationItems').some((list) => list.length === 0)
            : count === 0 || findAll(response, 'alertRenderer').length > 0;
        if (!isEmpty) throw new UnreadableError('No videos found in the answer');
        return { videos: [], next: null, count };
    }

    const videos = items.filter(isVideo).map(({ lockupViewModel: item }) => ({
        id: item.contentId,
        title: item.metadata?.lockupMetadataViewModel?.title?.content || item.contentId,
    }));
    const [next] = findAll(items.filter((item) => !isVideo(item)), 'token');
    // A full page, more videos to come, but no way to get them
    const isCutOff = !next && (items.some((item) => item.continuationItemViewModel)
        || (videos.length >= 100 && count > knownCount + videos.length));
    return { videos, next, count, isCutOff };
}

// A video without subtitles has no content in its answer. Content without lines means that
// the lines are there, but not where they used to be.
async function downloadVideoLines(videoId, signal) {
    const response = await requestTranscript(videoId, { signal });
    if (!response?.content) {
        if (response?.responseContext) return [];
        throw new UnreadableError('Empty answer');
    }
    let lines = [];
    try {
        lines = extractTranscriptLines(response.content);
    } catch { /* Reported below */ }
    if (lines.length === 0 || lines.some((line) => !Number.isFinite(line.start))) {
        throw new UnreadableError('No lines found in the transcript');
    }
    return lines;
}

// Loads one collection. It can be stopped and started again, and keeps what it has.
class CollectionLoader {
    // onProgress is called whenever there is something new to show
    constructor(collection, onProgress) {
        this.collection = collection;
        this.onProgress = onProgress;
        this.videos = []; // { id, title, lines, hasFailed }, lines once downloaded
        this.nextRequest = null; // For the next page of videos
        this.isListed = false;
        this.isLimited = false; // Has more videos than the limit
        this.isCutOff = false; // Has more videos, but YouTube's way to list them is unknown
        this.count = null; // How many videos YouTube says there are
        this.isRunning = false;
        this.error = null;
        this.stopper = null; // Aborts what is being loaded
    }

    // Videos before the first one still to come. Results are shown in this order, so
    // that nothing moves while the viewer is reading.
    get readyCount() {
        const index = this.videos.findIndex((video) => !video.lines && !video.hasFailed);
        return index === -1 ? this.videos.length : index;
    }

    get loadedCount() {
        return this.videos.filter((video) => video.lines).length;
    }

    get failedCount() {
        return this.videos.filter((video) => video.hasFailed).length;
    }

    get subtitledCount() {
        return this.videos.filter((video) => video.lines?.length > 0).length;
    }

    get isComplete() {
        return this.isListed && this.videos.every((video) => video.lines);
    }

    stop() {
        this.stopper?.abort();
        this.isRunning = false;
    }

    async start() {
        if (this.isRunning || this.isComplete) return;
        const stopper = new AbortController();
        const { signal } = stopper;
        this.stopper = stopper;
        this.isRunning = true;
        this.error = null;
        this.failuresInARow = 0;
        this.emptyInARow = 0;
        this.videos.forEach((video) => { video.hasFailed = false; });

        const queue = this.videos.filter((video) => !video.lines);
        try {
            // Start downloading while the rest of the videos are still being listed
            const downloads = Array.from({ length: PARALLEL_DOWNLOADS }, () => this.downloadAll(queue, signal));
            await Promise.all([this.listAll(queue, signal), ...downloads]);
        } catch (error) {
            if (signal.aborted) return;
            console.warn('YouTube Subtitle Searcher:', error);
            this.error = error;
        }
        if (signal.aborted) return;
        this.stop();
        this.onProgress();
    }

    async listAll(queue, signal) {
        while (!this.isListed && !signal.aborted) {
            this.nextRequest ??= {
                browseId: `VL${await withRetries((requestSignal) => resolveListId(this.collection, requestSignal), signal)}`,
            };
            const { videos, next, count, isCutOff } = await withRetries(
                (requestSignal) => listVideos(this.nextRequest, this.videos.length, this.count, requestSignal), signal)
                .catch((error) => {
                    // The videos listed so far can still be searched
                    if (!(error instanceof UnreadableError) || this.videos.length === 0) throw error;
                    return { videos: [], next: null, count: this.count, isCutOff: true };
                });
            if (signal.aborted) return;

            const known = new Set(this.videos.map((video) => video.id));
            const added = videos.filter(({ id }) => !known.has(id) && known.add(id));
            const room = COLLECTION_LIMIT - this.videos.length;
            this.isLimited = added.length > room || (added.length === room && Boolean(next));
            this.videos.push(...added.slice(0, room));
            queue.push(...added.slice(0, room));
            this.count = count;
            this.isCutOff = isCutOff && !this.isLimited;
            this.isListed = !next || this.isLimited || added.length === 0; // Never go round in circles
            this.onProgress();
            this.nextRequest = { continuation: next };
        }
    }

    async downloadAll(queue, signal) {
        while (!signal.aborted) {
            const video = queue.shift();
            if (!video) {
                if (this.isListed) return;
                await wait(50);
                continue;
            }
            try {
                video.lines = await withRetries((requestSignal) => downloadVideoLines(video.id, requestSignal), signal);
                this.countEmpty(video);
            } catch (error) {
                if (signal.aborted) return;
                if (video.lines) throw error;
                video.hasFailed = true;
                this.failuresInARow++;
                if (isRateLimit(error) || this.failuresInARow >= FAILURES_BEFORE_STOPPING) throw error;
            }
            if (!signal.aborted) this.onProgress();
        }
    }

    // Some videos have no subtitles, but when none has any, asking for more is pointless
    countEmpty(video) {
        if (video.lines.length > 0) {
            this.failuresInARow = 0;
            this.emptyInARow = 0;
        } else if (++this.emptyInARow >= EMPTY_BEFORE_STOPPING && this.subtitledCount === 0) {
            throw new UnreadableError('No video had subtitles');
        }
    }
}
