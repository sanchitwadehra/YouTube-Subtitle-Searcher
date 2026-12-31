const LINES_PER_VIDEO = 3; // Until the viewer asks for the rest of a video's matches

// The search UI for a channel or playlist: matches grouped by video
class CollectionPanel extends SearchPanel {
    // handlers: onQuery, onOpen, onCopyLink, onAction, onClose
    build() {
        super.build();
        this.languageSelect.hidden = true;
        this.retryButton.replaceWith(this.actionButton = createElement('button', {
            type: 'button', className: 'yss-action', hidden: true,
        }));
        this.actionButton.addEventListener('click', () => {
            this.handlers.onAction();
            this.input.focus();
        });
        // Middle click opens a new tab, like on a link
        this.list.addEventListener('mousedown', (event) => {
            if (event.button === 1) event.preventDefault(); // No scroll cursor
        });
        this.list.addEventListener('auxclick', (event) => {
            const row = event.target.closest('.yss-result');
            if (row && event.button === 1) this.openRow(row, event);
        });
    }

    get rows() {
        return this.list.getElementsByClassName('yss-result');
    }

    show(noun) {
        super.show();
        this.input.placeholder = this.input.placeholder.replace('Search subtitles', `Search this ${noun}`);
        this.clear();
        this.setStatus('');
    }

    clear() {
        this.list.replaceChildren();
        this.pending = [];
        this.selectedIndex = -1;
    }

    // action: the label of the button next to the status, if any.
    // progress: 0 to 1 while loading, otherwise null.
    setStatus(message, { action = '', progress = null, isError = false } = {}) {
        this.footer.hidden = !message;
        if (this.noticeTimer) this.statusBeforeNotice = message;
        else this.status.textContent = message;
        this.status.classList.toggle('yss-error', isError);
        this.actionButton.textContent = action;
        this.actionButton.hidden = !action;
        this.transcriptButton.hidden = true;
        this.element.classList.toggle('yss-progress', progress !== null);
        this.element.style.setProperty('--yss-progress', progress ?? 0);
    }

    // groups: [{ video, lines }]. They are added below what is there, so nothing moves.
    addGroups(groups, terms) {
        this.terms = terms;
        this.pending.push(...groups);
        const { scrollTop, clientHeight, scrollHeight } = this.list;
        if (this.rows.length < ROWS_PER_BATCH || scrollTop + clientHeight > scrollHeight - 400) this.renderMore();
        if (this.selectedIndex === -1) this.select(0);
    }

    renderMore() {
        const target = this.rows.length + ROWS_PER_BATCH;
        while (this.pending.length > 0 && this.rows.length < target) {
            this.list.append(...this.createGroup(this.pending.shift()));
        }
    }

    createGroup({ video, lines }) {
        const title = createElement('div', {
            className: 'yss-title', role: 'presentation', dir: 'auto', textContent: video.title, title: video.title,
        });
        // A lone hidden line would take as much room as the row offering it
        const shown = lines.length <= LINES_PER_VIDEO + 1 ? lines : lines.slice(0, LINES_PER_VIDEO);
        const rows = shown.map((line) => this.createVideoRow(video, line));
        if (shown.length < lines.length) {
            const more = createElement('div', { className: 'yss-result yss-more', role: 'option' },
                createElement('span', { className: 'yss-time' }),
                createElement('span', {
                    className: 'yss-text', textContent: `${(lines.length - shown.length).toLocaleString()} more`,
                }));
            more.expand = () => lines.slice(shown.length).map((line) => this.createVideoRow(video, line));
            rows.push(more);
        }
        return [title, ...rows];
    }

    createVideoRow(video, line) {
        const row = this.createRow(line);
        row.dataset.videoId = video.id;
        return row;
    }

    openRow(row, event) {
        if (row.expand) {
            const index = [...this.rows].indexOf(row);
            row.replaceWith(...row.expand());
            this.selectedIndex = -1; // That row is gone; the first new one took its place
            this.select(index);
            this.input.focus();
            return;
        }
        const inNewTab = event.ctrlKey || event.metaKey || event.button === 1;
        this.handlers.onOpen(row.dataset.videoId, Number(row.dataset.start), { inNewTab });
    }

    copyRowLink(row) {
        if (!row.expand) this.handlers.onCopyLink(row.dataset.videoId, Number(row.dataset.start));
    }
}
