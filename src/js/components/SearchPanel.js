const ROWS_PER_BATCH = 100;

function createElement(tag, props = {}, ...children) {
    const element = Object.assign(document.createElement(tag), props);
    element.append(...children);
    return element;
}

const ICONS = {
    search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.5 15.5 20 20',
    transcript: 'M5 7h14M5 12h14M5 17h8',
    close: 'M7 7l10 10M17 7 7 17',
    link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1-1',
};

function createIcon(name) {
    const namespace = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(namespace, 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('class', 'yss-icon');
    icon.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(namespace, 'path');
    path.setAttribute('d', ICONS[name]);
    icon.append(path);
    return icon;
}

// The search UI. It only draws and reports what the user does; content.js decides.
class SearchPanel {
    static lastQuery = ''; // Shared, so a search of a channel can be repeated in one of its videos

    // handlers: onQuery, onSelectOption, onJump, onCopyLink, onToggleTranscript, onCopy,
    // onExport, onRetry, onClose
    constructor(handlers) {
        this.handlers = handlers;
        this.isVisible = false;
        this.selectedIndex = -1;
        this.pending = []; // Results not drawn yet
        this.build();
    }

    build() {
        this.input = createElement('input', {
            type: 'text',
            className: 'yss-input',
            spellcheck: false,
            autocomplete: 'off',
            ariaLabel: 'Search subtitles',
        });
        this.languageSelect = createElement('select', { className: 'yss-language', ariaLabel: 'Subtitles to search' });
        this.closeButton = createElement('button', {
            type: 'button', className: 'yss-round', title: 'Close (Esc)', ariaLabel: 'Close',
        }, createIcon('close'));
        this.transcriptButton = createElement('button', {
            type: 'button', className: 'yss-round', title: 'Transcript', ariaLabel: 'Transcript', hidden: true,
        }, createIcon('transcript'));
        this.status = createElement('span', { className: 'yss-status', role: 'status' });
        const createAction = (textContent, onClick) => {
            const button = createElement('button', { type: 'button', className: 'yss-action', textContent, hidden: true });
            button.addEventListener('click', () => {
                onClick();
                this.input.focus();
            });
            return button;
        };
        this.copyButton = createAction('Copy', () => this.handlers.onCopy());
        this.exportButton = createAction('Export', () => this.handlers.onExport());
        this.retryButton = createAction('Try again', () => this.handlers.onRetry());
        this.list = createElement('div', { className: 'yss-results', role: 'listbox', ariaLabel: 'Search results' });
        this.footer = createElement('div', { className: 'yss-footer' },
            this.status, this.copyButton, this.exportButton, this.retryButton);
        this.element = createElement('div', { id: 'yss-panel', role: 'dialog', ariaLabel: 'Subtitle search', dir: 'ltr' },
            createElement('div', { className: 'yss-header' },
                createIcon('search'), this.input, this.languageSelect, this.transcriptButton, this.closeButton),
            this.list,
            this.footer);

        this.input.addEventListener('input', () => this.handlers.onQuery(this.input.value));
        // Typing a language's name changes the value with every letter: wait for the
        // viewer to finish, and only return to the search box once they are done
        let selectTimer;
        this.languageSelect.addEventListener('change', () => {
            clearTimeout(selectTimer);
            selectTimer = setTimeout(() => {
                if (this.isVisible) this.handlers.onSelectOption(this.languageSelect.value);
            }, 400);
        });
        this.languageSelect.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            this.input.focus();
        });
        this.transcriptButton.addEventListener('click', () => {
            this.handlers.onToggleTranscript();
            this.input.focus();
        });
        this.closeButton.addEventListener('click', () => this.handlers.onClose());
        this.list.addEventListener('click', (event) => {
            const row = event.target.closest('.yss-result');
            if (!row) return;
            this.select([...this.rows].indexOf(row));
            if (event.target.closest('.yss-link')) {
                this.copyRowLink(row);
                this.input.focus();
                return;
            }
            this.openRow(row, event);
        });
        this.list.addEventListener('scroll', () => {
            const { scrollTop, clientHeight, scrollHeight } = this.list;
            if (this.pending.length > 0 && scrollTop + clientHeight > scrollHeight - 400) this.renderMore();
        });
        // Keep typing in the panel from triggering YouTube's own shortcuts
        ['keydown', 'keyup', 'keypress'].forEach((type) =>
            this.element.addEventListener(type, (event) => event.stopPropagation()));
        this.element.addEventListener('keydown', (event) => this.handleKeydown(event));
    }

    handleKeydown(event) {
        if (event.isComposing) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            this.handlers.onClose();
            return;
        }
        if (event.target !== this.input) return;

        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            this.select(this.selectedIndex + (event.key === 'ArrowDown' ? 1 : -1));
        } else if (event.key === 'Enter') {
            event.preventDefault();
            const row = this.rows[this.selectedIndex];
            if (!row) return;
            if (event.shiftKey) this.copyRowLink(row);
            else this.openRow(row, event);
        } else if (event.key === 'Tab' && !event.shiftKey && !this.input.value && SearchPanel.lastQuery) {
            event.preventDefault();
            this.input.value = SearchPanel.lastQuery;
            this.handlers.onQuery(SearchPanel.lastQuery);
        }
    }

    // The rows that can be chosen. Live: grows when more rows are drawn
    get rows() {
        return this.list.children;
    }

    openRow(row, event) {
        this.handlers.onJump(Number(row.dataset.start), { close: event.type === 'keydown' });
    }

    copyRowLink(row) {
        this.handlers.onCopyLink(Number(row.dataset.start));
    }

    show() {
        // In full screen only the full-screen element's children are visible
        (document.fullscreenElement ?? document.body).append(this.element);
        this.isVisible = true;
        this.input.value = '';
        this.input.placeholder = SearchPanel.lastQuery
            ? `Search subtitles (Tab for “${SearchPanel.lastQuery}”)`
            : 'Search subtitles';
        this.input.focus();
    }

    hide() {
        SearchPanel.lastQuery = this.input.value.trim() || SearchPanel.lastQuery;
        this.element.remove();
        this.isVisible = false;
    }

    setOptions({ tracks, translations, selected }) {
        const toOption = ({ value, name }) => createElement('option', { value, textContent: name });
        const groups = [createElement('optgroup', { label: 'Subtitles' }, ...tracks.map(toOption))];
        if (translations.length > 0) {
            groups.push(createElement('optgroup', { label: 'Auto-translate to' }, ...translations.map(toOption)));
        }
        this.languageSelect.replaceChildren(...groups);
        this.languageSelect.value = selected;
        this.languageSelect.hidden = tracks.length + translations.length < 2;
    }

    showMessage(message, { isError = false, isLoading = false } = {}) {
        clearTimeout(this.noticeTimer);
        this.noticeTimer = null;
        this.status.textContent = message;
        this.status.classList.toggle('yss-error', isError);
        this.element.classList.toggle('yss-loading', isLoading);
        this.footer.hidden = !message;
        this.transcriptButton.hidden = isLoading || isError;
        this.transcriptButton.ariaPressed = 'false';
        this.copyButton.hidden = true;
        this.exportButton.hidden = true;
        this.retryButton.hidden = !isError;
        this.list.replaceChildren();
        this.pending = [];
        this.selectedIndex = -1;
    }

    // Briefly replace the status, for example to confirm a copy
    showNotice(notice) {
        if (!this.noticeTimer) this.statusBeforeNotice = this.status.textContent;
        clearTimeout(this.noticeTimer);
        this.status.textContent = notice;
        this.noticeTimer = setTimeout(() => {
            this.noticeTimer = null;
            this.status.textContent = this.statusBeforeNotice;
        }, 1800);
    }

    // Without terms this is the full transcript
    showResults(results, terms, { selectedIndex = 0 } = {}) {
        const noun = terms.length > 0 ? ['match', 'matches'] : ['line', 'lines'];
        this.showMessage(`${results.length.toLocaleString()} ${noun[results.length === 1 ? 0 : 1]}`);
        this.copyButton.hidden = false;
        this.exportButton.hidden = false;
        this.transcriptButton.ariaPressed = String(terms.length === 0);
        this.pending = results;
        this.terms = terms;
        this.renderMore(selectedIndex + ROWS_PER_BATCH);
        this.list.scrollTop = 0;
        this.select(selectedIndex, { block: selectedIndex > 0 ? 'center' : 'nearest' });
    }

    // Long videos can have thousands of matches: draw them in batches while scrolling
    renderMore(count = ROWS_PER_BATCH) {
        const batch = this.pending.slice(0, count);
        this.pending = this.pending.slice(count);
        this.list.append(...batch.map((result) => this.createRow(result)));
    }

    createRow(result) {
        const text = splitByMatches(result.text, this.terms).map((part) =>
            (part.isMatch ? createElement('mark', { textContent: part.text }) : part.text));
        const row = createElement('div', { className: 'yss-result', role: 'option' },
            createElement('span', { className: 'yss-time', textContent: formatTimestamp(result.start) }),
            createElement('span', { className: 'yss-text', dir: 'auto' }, ...text),
            createElement('button', {
                type: 'button',
                className: 'yss-link',
                tabIndex: -1,
                title: 'Copy link to this moment (Shift+Enter)',
                ariaLabel: 'Copy link to this moment',
            }, createIcon('link')));
        row.dataset.start = result.start;
        return row;
    }

    select(index, { block = 'nearest' } = {}) {
        const { rows } = this;
        if (rows.length === 0) return;
        if (index >= rows.length && this.pending.length > 0) this.renderMore();
        rows[this.selectedIndex]?.removeAttribute('aria-selected');
        this.selectedIndex = Math.max(0, Math.min(index, rows.length - 1));
        rows[this.selectedIndex].setAttribute('aria-selected', 'true');
        rows[this.selectedIndex].scrollIntoView({ block });
    }
}
