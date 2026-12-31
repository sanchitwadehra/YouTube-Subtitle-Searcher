class SubtitleSearch {
    constructor() {
        this.panel = new SearchPanel({
            onQuery: () => this.render(),
            onSelectOption: (value) => this.loadSubtitles(value),
            onJump: (seconds, { close }) => {
                navigateToTimestamp(seconds);
                if (close) this.close();
            },
            onCopyLink: (seconds) => this.copy(getMomentUrl(this.videoId, seconds), `Link to ${formatTimestamp(seconds)} copied`),
            onToggleTranscript: () => {
                this.showsTranscript = !this.showsTranscript || Boolean(this.panel.input.value);
                this.panel.input.value = '';
                this.render();
            },
            onCopy: () => this.copy(this.getResultsText(), 'Copied'),
            onExport: () => this.exportResults(),
            onRetry: () => this.loadSubtitles(this.selected),
            onClose: () => this.close(),
        });
        this.results = []; // The lines on screen: matches, or the whole transcript
        this.showsTranscript = false;
        this.resetVideo(null);
    }

    resetVideo(videoId) {
        this.videoId = videoId;
        this.options = null;
        this.lines = null;
        this.error = null;
        this.selected = null;
        this.cache = new Map();
        // Lets slow answers for an earlier video or language be ignored
        this.loadId = (this.loadId ?? 0) + 1;
    }

    toggle() {
        if (this.panel.isVisible) this.close();
        else this.open();
    }

    close() {
        if (!this.panel.isVisible) return;
        this.panel.hide();
        this.showsTranscript = false;
    }

    async open() {
        this.panel.show();
        const videoId = getVideoId();

        if (videoId === this.videoId && this.lines) {
            this.render();
            return;
        }

        this.resetVideo(videoId);
        const { loadId } = this;
        this.panel.setOptions({ tracks: [], translations: [] });
        this.render();
        const options = await loadSubtitleOptions(videoId);
        if (loadId !== this.loadId) return;

        this.options = options;
        this.panel.setOptions(options);
        const loaded = await this.loadSubtitles(options.selected);
        if (loaded || loadId + 1 !== this.loadId) return;

        // The viewer's own captions cannot be loaded right now (such as during an ad):
        // start with a track that can, and show that in the picker
        const { tracks } = options;
        const available = tracks.find((track) => track.value !== options.selected && transcriptMatches(track, tracks));
        if (available) {
            await this.loadSubtitles(available.value);
        }
    }

    // Resolves to whether the subtitles are ready to search
    async loadSubtitles(value) {
        const loadId = ++this.loadId;
        const { tracks, translations } = this.options;
        const option = [...tracks, ...translations].find((candidate) => candidate.value === value);

        this.selected = value;
        this.panel.setSelectedOption(value);
        this.error = null;
        this.lines = this.cache.get(value) ?? null;
        this.render();
        if (this.lines) return true;

        try {
            const lines = await fetchSubtitles(this.videoId, option, tracks);
            if (loadId !== this.loadId) return false;
            this.cache.set(value, lines);
            this.lines = lines;
        } catch (error) {
            if (loadId !== this.loadId) return false;
            this.error = error;
        }
        this.render();
        return Boolean(this.lines);
    }

    render() {
        if (this.panel.isChoosingLanguage) return; // Drawn when the viewer is done

        if (this.error) {
            this.panel.showMessage(this.error.message, { isError: true });
        } else if (!this.lines) {
            this.panel.showMessage('', { isLoading: true });
        } else {
            this.renderResults();
        }
    }

    renderResults() {
        const { query } = this.panel;
        const terms = splitTerms(query);
        this.results = searchLines(this.lines, terms); // No terms match every line
        if (terms.length === 0 && !this.showsTranscript) {
            this.panel.showMessage(''); // Just the search bar
        } else if (terms.length === 0) {
            // Open the transcript at the moment being watched
            const now = getCurrentTime();
            const next = this.lines.findIndex((line) => line.start > now);
            const current = next === -1 ? this.lines.length - 1 : Math.max(0, next - 1);
            this.panel.showResults(this.results, terms, { selectedIndex: current });
        } else if (this.results.length === 0) {
            this.panel.showMessage(`No matches for “${query}”`);
        } else {
            this.panel.showResults(this.results, terms);
        }
    }

    getResultsText() {
        return this.results.map((line) => `${formatTimestamp(line.start)} - ${line.text}`).join('\n');
    }

    async copy(text, notice) {
        try {
            await navigator.clipboard.writeText(text);
            this.panel.showNotice(notice);
        } catch (error) {
            this.panel.showNotice('Could not copy. Click the page and try again.');
        }
    }

    exportResults() {
        const url = URL.createObjectURL(new Blob([this.getResultsText()], { type: 'text/plain' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `youtube-subtitles-${new Date().toISOString().split('T')[0]}.txt`;
        link.click();
        URL.revokeObjectURL(url);
    }
}

const subtitleSearch = new SubtitleSearch();
const collectionSearch = new CollectionSearch();

// What there is to search on this page, if anything
function getSearch() {
    if (getVideoId()) return subtitleSearch;
    return getCollection() ? collectionSearch : null;
}

function closeSearch() {
    subtitleSearch.close();
    collectionSearch.close();
}

document.addEventListener('keydown', (event) => {
    const isShortcut = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey
        && event.key.toLowerCase() === 'k';
    const search = isShortcut && getSearch();
    if (!search) return;
    event.preventDefault();
    event.stopPropagation();
    search.toggle();
}, true);

chrome.runtime.onMessage.addListener((message) => {
    if (message.action === 'toggle-search') getSearch()?.toggle();
});

// Results belong to one page, so close when YouTube moves to another
document.addEventListener('yt-navigate-start', closeSearch);
document.addEventListener('fullscreenchange', closeSearch);
