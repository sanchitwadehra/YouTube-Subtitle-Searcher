const ROWS_PER_BATCH = 100;

function createElement(tag, props = {}, ...children) {
    const element = Object.assign(document.createElement(tag), props);
    element.append(...children);
    return element;
}

// The search UI. It only draws and reports what the user does; content.js decides.
class SearchPanel {
    constructor({ onQuery, onSelectOption, onJump, onExport, onRetry, onClose }) {
        this.handlers = { onQuery, onSelectOption, onJump, onExport, onRetry, onClose };
        this.isVisible = false;
        this.lastQuery = '';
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
            type: 'button', className: 'yss-close', title: 'Close (Esc)', ariaLabel: 'Close', textContent: '×',
        });
        this.status = createElement('span', { className: 'yss-status', role: 'status' });
        this.exportButton = createElement('button', {
            type: 'button', className: 'yss-action', textContent: 'Export results', hidden: true,
        });
        this.retryButton = createElement('button', {
            type: 'button', className: 'yss-action', textContent: 'Try again', hidden: true,
        });
        this.list = createElement('div', { className: 'yss-results', role: 'listbox', ariaLabel: 'Search results' });
        this.element = createElement('div', { id: 'yss-panel', role: 'dialog', ariaLabel: 'Subtitle search', dir: 'ltr' },
            createElement('div', { className: 'yss-header' }, this.input, this.languageSelect, this.closeButton),
            createElement('div', { className: 'yss-toolbar' }, this.status, this.exportButton, this.retryButton),
            this.list);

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
        this.closeButton.addEventListener('click', () => this.handlers.onClose());
        this.exportButton.addEventListener('click', () => this.handlers.onExport());
        this.retryButton.addEventListener('click', () => {
            this.handlers.onRetry();
            this.input.focus();
        });
        this.list.addEventListener('click', (event) => {
            const row = event.target.closest('.yss-result');
            if (!row) return;
            this.select([...this.list.children].indexOf(row));
            this.handlers.onJump(Number(row.dataset.start), { close: false });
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
            const row = this.list.children[this.selectedIndex];
            if (row) this.handlers.onJump(Number(row.dataset.start), { close: true });
        } else if (event.key === 'Tab' && !event.shiftKey && !this.input.value && this.lastQuery) {
            event.preventDefault();
            this.input.value = this.lastQuery;
            this.handlers.onQuery(this.lastQuery);
        }
    }

    show() {
        // In full screen only the full-screen element's children are visible
        (document.fullscreenElement ?? document.body).append(this.element);
        this.isVisible = true;
        this.input.value = '';
        this.input.placeholder = this.lastQuery
            ? `Search subtitles (Tab for “${this.lastQuery}”)`
            : 'Search subtitles';
        this.input.focus();
    }

    hide() {
        this.lastQuery = this.input.value.trim() || this.lastQuery;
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

    showMessage(message, { isError = false } = {}) {
        this.status.textContent = message;
        this.status.classList.toggle('yss-error', isError);
        this.exportButton.hidden = true;
        this.retryButton.hidden = !isError;
        this.list.replaceChildren();
        this.pending = [];
        this.selectedIndex = -1;
    }

    showResults(results, terms) {
        this.showMessage(`${results.length} ${results.length === 1 ? 'match' : 'matches'}`);
        this.exportButton.hidden = false;
        this.pending = results;
        this.terms = terms;
        this.renderMore();
        this.list.scrollTop = 0;
        this.select(0);
    }

    // Long videos can have thousands of matches: draw them in batches while scrolling
    renderMore() {
        const batch = this.pending.slice(0, ROWS_PER_BATCH);
        this.pending = this.pending.slice(ROWS_PER_BATCH);
        this.list.append(...batch.map((result) => this.createRow(result)));
    }

    createRow(result) {
        const text = splitByMatches(result.text, this.terms).map((part) =>
            (part.isMatch ? createElement('mark', { textContent: part.text }) : part.text));
        const row = createElement('div', { className: 'yss-result', role: 'option' },
            createElement('span', { className: 'yss-time', textContent: formatTimestamp(result.start) }),
            createElement('span', { className: 'yss-text', dir: 'auto' }, ...text));
        row.dataset.start = result.start;
        return row;
    }

    select(index) {
        const rows = this.list.children; // Live: grows when more rows are drawn
        if (rows.length === 0) return;
        if (index >= rows.length && this.pending.length > 0) this.renderMore();
        rows[this.selectedIndex]?.removeAttribute('aria-selected');
        this.selectedIndex = Math.max(0, Math.min(index, rows.length - 1));
        rows[this.selectedIndex].setAttribute('aria-selected', 'true');
        rows[this.selectedIndex].scrollIntoView({ block: 'nearest' });
    }
}
