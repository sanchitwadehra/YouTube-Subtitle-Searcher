const pluralize = (count, one, many) => `${count.toLocaleString()} ${count === 1 ? one : many}`;

const SEARCH_SLICE_MS = 12;

// Searches the subtitles of all videos of a channel or playlist
class CollectionSearch {
    constructor() {
        this.panel = new CollectionPanel({
            onQuery: () => this.search(),
            onOpen: (videoId, seconds, options) => this.openVideo(videoId, seconds, options),
            onCopyLink: (videoId, seconds) => this.copyLink(videoId, seconds),
            onAction: () => this.toggleLoading(),
            onClose: () => this.close(),
        });
        this.loader = null; // Kept after closing, so that coming back to the page is instant
        this.isStopped = false; // By the viewer
    }

    toggle() {
        if (this.panel.isVisible) this.close();
        else this.open();
    }

    open() {
        const collection = getCollection();
        if (this.loader?.collection.key !== collection.key) {
            this.loader = new CollectionLoader(collection, () => this.update());
        }
        this.isStopped = false;
        this.terms = [];
        this.panel.show(collection.noun);
    }

    close() {
        if (!this.panel.isVisible) return;
        this.panel.hide();
        this.loader.stop();
    }

    search() {
        this.terms = splitTerms(this.panel.query);
        this.restart();
        // Loading begins with the first search: opening the bar alone asks nothing of YouTube
        const needsAsking = this.isStopped || this.loader.error || this.loader.videos.some((video) => video.hasFailed);
        if (this.terms.length > 0 && !needsAsking) this.loader.start();
        this.update();
    }

    restart() {
        this.searchedCount = 0;
        this.matchCount = 0;
        this.videoCount = 0;
        this.panel.clear();
    }

    toggleLoading() {
        this.isStopped = this.loader.isRunning;
        if (this.isStopped) this.loader.stop();
        else this.loader.start();
        // Videos that failed before are tried again, and their results belong further up
        if (this.loader.readyCount < this.searchedCount) this.restart();
        this.update();
    }

    // Search the videos that arrived since the last time, a little at a time so that typing
    // stays smooth when there are a thousand of them
    update() {
        clearTimeout(this.updateTimer);
        if (!this.panel.isVisible) return;
        if (this.terms.length === 0) {
            this.panel.setStatus('');
            return;
        }

        const { videos, readyCount } = this.loader;
        const deadline = performance.now() + SEARCH_SLICE_MS;
        const groups = [];
        while (this.searchedCount < readyCount && performance.now() < deadline) {
            const video = videos[this.searchedCount++];
            const lines = searchLines(video.lines ?? [], this.terms);
            if (lines.length === 0) continue;
            groups.push({ video, lines });
            this.matchCount += lines.length;
            this.videoCount++;
        }
        if (groups.length > 0) this.panel.addGroups(groups, this.terms);
        if (this.searchedCount < readyCount) this.updateTimer = setTimeout(() => this.update());
        else this.showStatus();
    }

    showStatus() {
        const { loader } = this;
        const { videos, loadedCount, failedCount, error } = loader;
        const videosLabel = pluralize(loadedCount, 'video', 'videos');
        const found = (scope = '') => (this.matchCount > 0
            ? `${pluralize(this.matchCount, 'match', 'matches')} in ${this.videoCount.toLocaleString()} of ${scope}${videosLabel}`
            : `No matches in ${scope}${videosLabel}`);
        const isMostlyEmpty = loadedCount >= 10 && loader.subtitledCount <= loadedCount * 0.1;

        if (loader.isRunning) {
            this.panel.setStatus(this.matchCount > 0 ? found() : `${videosLabel} searched`,
                { action: 'Stop', progress: loadedCount / Math.max(videos.length, 1) });
        } else if (error) {
            const reason = error instanceof UnreadableError
                ? 'Could not read YouTube’s data. YouTube may have changed something.'
                : 'YouTube stopped answering.';
            const isWorthTelling = loadedCount > 0 && !isMostlyEmpty;
            this.panel.setStatus(isWorthTelling ? `${found()}. ${reason}` : reason, { action: 'Try again', isError: true });
        } else if (loader.isListed && videos.length === 0) {
            this.panel.setStatus(`No public videos in this ${loader.collection.noun}`);
        } else if (failedCount > 0 && !this.isStopped) {
            this.panel.setStatus(`${found()}. ${failedCount.toLocaleString()} could not be loaded.`, { action: 'Try again' });
        } else if (!loader.isComplete) {
            this.panel.setStatus(found(), { action: this.isStopped ? 'Continue' : 'Try again' });
        } else if (isMostlyEmpty) {
            const emptyCount = loadedCount - loader.subtitledCount;
            this.panel.setStatus(`${this.matchCount > 0 ? `${found()}. ` : ''}Found no subtitles in ${emptyCount.toLocaleString()} of ${videosLabel}.`,
                { isError: true });
        } else if (loader.isCutOff) {
            this.panel.setStatus(`${found()}. Could not list the rest: YouTube may have changed something.`, { isError: true });
        } else {
            const order = loader.collection.noun === 'channel' ? 'latest' : 'first';
            this.panel.setStatus(found(loader.isLimited ? `the ${order} ` : ''));
        }
    }

    async openVideo(videoId, seconds, { inNewTab }) {
        const start = Math.floor(seconds);
        const url = `/watch?v=${videoId}&t=${start}s`;
        if (inNewTab) {
            window.open(url, '_blank');
            return;
        }
        this.close();
        const hasOpened = await askPlayer('openVideo', { videoId, seconds: start, url });
        if (!hasOpened) window.location.assign(url);
    }

    async copyLink(videoId, seconds) {
        try {
            await navigator.clipboard.writeText(getMomentUrl(videoId, seconds));
            this.panel.showNotice(`Link to ${formatTimestamp(seconds)} copied`);
        } catch (error) {
            this.panel.showNotice('Could not copy. Click the page and try again.');
        }
    }
}
