// Lists the videos of a channel or playlist and downloads their transcripts.
// Every channel has built-in playlists of its uploads, so playlists are all there is to list.
const COLLECTION_LIMIT = 1000; // Videos per search, to keep the load on YouTube reasonable
const PARALLEL_DOWNLOADS = 4;
const RETRY_DELAYS_MS = [1000, 3000];
const FAILURES_BEFORE_STOPPING = 5; // In a row, each after its retries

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

// YouTube now and then rejects a request that works a moment later. Being told to slow
// down is different: that is never retried.
async function withRetries(request) {
    for (const delay of RETRY_DELAYS_MS) {
        try {
            return await request();
        } catch (error) {
            if (isRateLimit(error)) throw error;
            await wait(delay);
        }
    }
    return request();
}

const isRateLimit = (error) => error.status === 429 || error.status === 403;

function findAll(node, key, found = []) {
    if (!node || typeof node !== 'object') return found;
    Object.entries(node).forEach(([name, child]) => {
        if (name === key) found.push(child);
        else findAll(child, key, found);
    });
    return found;
}

async function resolveListId({ listId, channelUrl, prefix }) {
    if (listId) return listId;
    const { endpoint } = await requestYouTube('navigation/resolve_url', { url: channelUrl });
    const channelId = endpoint?.browseEndpoint?.browseId;
    if (!channelId?.startsWith('UC')) throw new Error('Channel not found');
    return prefix + channelId.slice(2);
}

// Returns up to 100 videos, and the token for the next page if there is one
async function listVideos(request) {
    const response = await requestYouTube('browse', request);
    const videos = findAll(response, 'lockupViewModel')
        .filter((item) => item.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO')
        .map((item) => ({ id: item.contentId, title: item.metadata?.lockupMetadataViewModel?.title?.content ?? '' }));
    const [next] = findAll(findAll(response, 'continuationItemViewModel'), 'token');
    return { videos, next };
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
        this.isRunning = false;
        this.error = null;
        this.runId = 0;
    }

    // Videos before the first one still to come. Results are shown in this order, so
    // that nothing moves while the viewer is reading.
    get readyCount() {
        const index = this.videos.findIndex((video) => !video.lines && !video.hasFailed);
        return index === -1 ? this.videos.length : index;
    }

    get isComplete() {
        return this.isListed && this.videos.every((video) => video.lines);
    }

    stop() {
        this.runId++;
        this.isRunning = false;
    }

    async start() {
        if (this.isRunning || this.isComplete) return;
        const runId = ++this.runId;
        this.isRunning = true;
        this.error = null;
        this.failuresInARow = 0;
        this.videos.forEach((video) => { video.hasFailed = false; });

        const isCurrent = () => runId === this.runId;
        const queue = this.videos.filter((video) => !video.lines);
        try {
            // Start downloading while the rest of the videos are still being listed
            const downloads = Array.from({ length: PARALLEL_DOWNLOADS }, () => this.downloadAll(queue, isCurrent));
            await Promise.all([this.listAll(queue, isCurrent), ...downloads]);
        } catch (error) {
            if (!isCurrent()) return;
            console.warn('YouTube Subtitle Searcher:', error);
            this.error = error;
        }
        if (!isCurrent()) return;
        this.stop();
        this.onProgress();
    }

    async listAll(queue, isCurrent) {
        while (!this.isListed && isCurrent()) {
            this.nextRequest ??= { browseId: `VL${await withRetries(() => resolveListId(this.collection))}` };
            const { videos, next } = await withRetries(() => listVideos(this.nextRequest));
            if (!isCurrent()) return;

            const known = new Set(this.videos.map((video) => video.id));
            const added = videos.filter(({ id }) => !known.has(id) && known.add(id));
            const room = COLLECTION_LIMIT - this.videos.length;
            this.isLimited = added.length > room || (added.length === room && Boolean(next));
            this.videos.push(...added.slice(0, room));
            queue.push(...added.slice(0, room));
            this.nextRequest = { continuation: next };
            this.isListed = !next || this.isLimited;
            this.onProgress();
        }
    }

    async downloadAll(queue, isCurrent) {
        while (isCurrent()) {
            const video = queue.shift();
            if (!video) {
                if (this.isListed) return;
                await wait(50);
                continue;
            }
            try {
                video.lines = await withRetries(() => downloadTranscript(video.id, getPageLanguage()));
                this.failuresInARow = 0;
            } catch (error) {
                if (!isCurrent()) return;
                video.hasFailed = true;
                this.failuresInARow++;
                if (isRateLimit(error) || this.failuresInARow >= FAILURES_BEFORE_STOPPING) throw error;
            }
            if (isCurrent()) this.onProgress();
        }
    }
}
