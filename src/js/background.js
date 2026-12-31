function toggleSearch(tab) {
    if (!tab?.url?.startsWith('https://www.youtube.com/')) return;
    // The page decides whether it has something to search. Fails harmlessly on tabs
    // opened before the extension was installed
    chrome.tabs.sendMessage(tab.id, { action: 'toggle-search' }).catch(() => {});
}

chrome.commands.onCommand.addListener(async (command) => {
    if (command !== 'open-search') return;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    toggleSearch(tab);
});

chrome.action.onClicked.addListener(toggleSearch);
