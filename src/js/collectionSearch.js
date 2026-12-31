const pluralize = (count, one, many) => `${count.toLocaleString()} ${count === 1 ? one : many}`;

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
        this.terms = splitTerms(this.panel.input.value);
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

    // Search the videos that arrived since the last time
    update() {
        if (!this.panel.isVisible) return;
        if (this.terms.length === 0) {
            this.panel.setStatus('');
            return;
        }

        const { videos, readyCount } = this.loader;
        const groups = videos.slice(this.searchedCount, readyCount)
            .map((video) => ({ video, lines: searchLines(video.lines ?? [], this.terms) }))
            .filter(({ lines }) => lines.length > 0);
        this.searchedCount = readyCount;
        this.matchCount += groups.reduce((total, { lines }) => total + lines.length, 0);
        this.videoCount += groups.length;
        if (groups.length > 0) this.panel.addGroups(groups, this.terms);
        this.showStatus();
    }

    showStatus() {
        const { videos, isRunning, isListed, isLimited, isComplete, error, collection } = this.loader;
        const loadedCount = videos.filter((video) => video.lines).length;
        const matches = this.matchCount > 0
            ? `${pluralize(this.matchCount, 'match', 'matches')} in ${this.videoCount.toLocaleString()} of `
            : 'No matches in ';

        if (isRunning) {
            const total = isListed ? videos.length : Math.max(videos.length, 1);
            this.panel.setStatus(
                this.matchCount > 0 ? `${matches}${pluralize(loadedCount, 'video', 'videos')}` : `${pluralize(loadedCount, 'video', 'videos')} searched`,
                { action: 'Stop', progress: loadedCount / total },
            );
        } else if (error && loadedCount === 0) {
            this.panel.setStatus('Could not load the videos from YouTube.', { action: 'Try again', isError: true });
        } else if (error) {
            this.panel.setStatus(`${matches}${pluralize(loadedCount, 'video', 'videos')}. YouTube stopped answering.`,
                { action: 'Try again', isError: true });
        } else if (isListed && videos.length === 0) {
            this.panel.setStatus(`No public videos in this ${collection.noun}`);
        } else if (isComplete) {
            const scope = isLimited ? `the ${collection.noun === 'channel' ? 'latest' : 'first'} ` : '';
            this.panel.setStatus(`${matches}${scope}${pluralize(loadedCount, 'video', 'videos')}`);
        } else {
            // Stopped by the viewer, or finished without some videos
            this.panel.setStatus(`${matches}${pluralize(loadedCount, 'video', 'videos')}`,
                { action: this.isStopped ? 'Continue' : 'Try again' });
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
