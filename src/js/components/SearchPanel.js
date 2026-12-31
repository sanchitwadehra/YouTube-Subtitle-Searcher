const ROWS_PER_BATCH = 100;

function createElement(tag, props = {}, ...children) {
    const element = Object.assign(document.createElement(tag), props);
    element.append(...children);
    return element;
}

const ICONS = {
    search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.5 15.5 20 20',
    transcript: 'M5 7h14M5 12h14M5 17h8',
    check: 'm5 12.5 4.5 4.5L19 7.5',
    chevron: 'm7 10 5 5 5-5',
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

// "Hindi" can also be found as "हिन्दी"
function getNativeLanguageName(code) {
    try {
        return new Intl.DisplayNames([code], { type: 'language' }).of(code);
    } catch {
        return '';
    }
}

// Shortcuts use Ctrl on a Mac, where Option types letters such as ł, and Alt elsewhere
const isMac = navigator.platform.startsWith('Mac');
const SHORTCUTS = { KeyL: 'language', KeyT: 'transcript', KeyC: 'copy', KeyS: 'export' };
const describeShortcut = (letter) => (isMac ? `⌃${letter}` : `Alt+${letter}`);

function getShortcut(event) {
    if (event.shiftKey || event.metaKey || event.getModifierState('AltGraph')) return undefined;
    const usesModifier = isMac ? event.ctrlKey && !event.altKey : event.altKey && !event.ctrlKey;
    return usesModifier ? SHORTCUTS[event.code] : undefined;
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
        this.options = [];
        this.isChoosingLanguage = false;
        this.savedQuery = '';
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
        this.languageLabel = createElement('span');
        this.languageButton = createElement('button', {
            type: 'button',
            className: 'yss-language',
            title: `Subtitles to search (${describeShortcut('L')})`,
            ariaHasPopup: 'listbox',
            ariaExpanded: 'false',
            hidden: true,
        }, this.languageLabel, createIcon('chevron'));
        this.closeButton = createElement('button', {
            type: 'button', className: 'yss-round', title: 'Close (Esc)', ariaLabel: 'Close',
        }, createIcon('close'));
        this.transcriptButton = createElement('button', {
            type: 'button', className: 'yss-round', title: `Transcript (${describeShortcut('T')})`, ariaLabel: 'Transcript', hidden: true,
        }, createIcon('transcript'));
        this.status = createElement('span', { className: 'yss-status', role: 'status' });
        const createAction = (textContent, onClick, title = '') => {
            const button = createElement('button', { type: 'button', className: 'yss-action', textContent, title, hidden: true });
            button.addEventListener('click', () => {
                onClick();
                this.input.focus();
            });
            return button;
        };
        this.copyButton = createAction('Copy', () => this.handlers.onCopy(), describeShortcut('C'));
        this.exportButton = createAction('Export', () => this.handlers.onExport(), describeShortcut('S'));
        this.retryButton = createAction('Try again', () => this.handlers.onRetry());
        this.list = createElement('div', { className: 'yss-results', role: 'listbox', ariaLabel: 'Search results' });
        this.footer = createElement('div', { className: 'yss-footer' },
            this.status, this.copyButton, this.exportButton, this.retryButton);
        this.element = createElement('div', { id: 'yss-panel', role: 'dialog', ariaLabel: 'Subtitle search', dir: 'ltr' },
            createElement('div', { className: 'yss-header' },
                createIcon('search'), this.input, this.languageButton, this.transcriptButton, this.closeButton),
            this.list,
            this.footer);

        this.input.addEventListener('input', () => {
            if (this.isChoosingLanguage) this.showLanguages();
            else this.handlers.onQuery();
        });
        this.languageButton.addEventListener('click', () => this.toggleLanguages());
        this.transcriptButton.addEventListener('click', () => {
            this.leaveLanguages();
            this.handlers.onToggleTranscript();
            this.input.focus();
        });
        this.closeButton.addEventListener('click', () => this.handlers.onClose());
        this.list.addEventListener('click', (event) => {
            const row = event.target.closest('.yss-result');
            if (!row) return;
            if (this.isChoosingLanguage) {
                this.chooseLanguage(row);
                this.input.focus();
                return;
            }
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

        // YouTube's player takes the focus when a video starts. Take it back, so that
        // typing stays in the panel, unless the viewer clicked elsewhere themselves.
        document.addEventListener('pointerdown', (event) => {
            this.hasClickedOutside = !this.element.contains(event.target);
        }, true);
        document.addEventListener('focusin', (event) => {
            if (this.isVisible && !this.hasClickedOutside && !this.element.contains(event.target)) this.input.focus();
        }, true);
    }

    handleKeydown(event) {
        if (event.isComposing) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            if (this.isChoosingLanguage) this.closeLanguages();
            else this.handlers.onClose();
            return;
        }

        const button = {
            language: this.languageButton,
            transcript: this.transcriptButton,
            copy: this.copyButton,
            export: this.exportButton,
        }[getShortcut(event)];
        if (button) {
            event.preventDefault();
            if (!button.hidden) button.click();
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
            if (this.isChoosingLanguage) this.chooseLanguage(row);
            else if (event.shiftKey) this.copyRowLink(row);
            else this.openRow(row, event);
        } else if (event.key === 'Tab' && !event.shiftKey && !this.input.value && SearchPanel.lastQuery
            && !this.isChoosingLanguage) {
            event.preventDefault();
            this.input.value = SearchPanel.lastQuery;
            this.handlers.onQuery();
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
        this.hasClickedOutside = false;
        this.input.value = '';
        this.input.placeholder = SearchPanel.lastQuery
            ? `Search subtitles (Tab for “${SearchPanel.lastQuery}”)`
            : 'Search subtitles';
        this.input.focus();
    }

    hide() {
        SearchPanel.lastQuery = this.query || SearchPanel.lastQuery;
        this.leaveLanguages();
        this.element.remove();
        this.isVisible = false;
    }

    // What the viewer searched for, also while they are choosing a language
    get query() {
        return (this.isChoosingLanguage ? this.savedQuery : this.input.value).trim();
    }

    setOptions({ tracks, translations }) {
        this.options = [...tracks, ...translations].map((option) => ({
            ...option,
            folded: foldText(`${option.name} ${getNativeLanguageName(option.translateTo ?? option.languageCode)}`),
        }));
        this.languageButton.hidden = this.options.length < 2;
    }

    setSelectedOption(value) {
        this.selectedValue = value;
        this.languageLabel.textContent = this.options.find((option) => option.value === value)?.name ?? '';
    }

    toggleLanguages() {
        if (this.isChoosingLanguage) {
            this.closeLanguages();
        } else if (!this.languageButton.hidden) {
            this.savedQuery = this.input.value;
            this.isChoosingLanguage = true;
            this.languageButton.ariaExpanded = 'true';
            this.input.value = '';
            this.input.placeholder = 'Search languages';
            this.showLanguages();
        }
        this.input.focus();
    }

    // Back to searching subtitles, with the query as it was
    closeLanguages() {
        this.leaveLanguages();
        this.handlers.onQuery();
    }

    leaveLanguages() {
        if (!this.isChoosingLanguage) return;
        this.isChoosingLanguage = false;
        this.languageButton.ariaExpanded = 'false';
        this.input.value = this.savedQuery;
        this.input.placeholder = 'Search subtitles';
    }

    chooseLanguage(row) {
        this.leaveLanguages();
        this.handlers.onSelectOption(row.dataset.value);
    }

    showLanguages() {
        const query = foldText(this.input.value.trim());
        const terms = splitTerms(query);
        // Names starting with the query come first: "en" is English before Armenian
        const startsWithQuery = (option) => option.folded.startsWith(query);
        const matches = this.options
            .filter((option) => terms.every((term) => option.folded.includes(term)))
            .sort((a, b) => startsWithQuery(b) - startsWithQuery(a));

        this.showMessage(matches.length > 0 ? '' : `No language matches “${this.input.value.trim()}”`);
        this.list.append(...matches.map((option) => {
            const row = createElement('div', { className: 'yss-result yss-option', role: 'option' }, option.name);
            row.dataset.value = option.value;
            if (option.value === this.selectedValue) row.append(createIcon('check'));
            return row;
        }));
        const current = terms.length > 0 ? 0 : matches.findIndex((option) => option.value === this.selectedValue);
        this.select(Math.max(0, current), { block: 'center' });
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
