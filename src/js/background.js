function toggleSearch(tab) {
    if (!tab?.url?.includes('youtube.com/watch')) return;
    // Fails harmlessly on tabs opened before the extension was installed
    chrome.tabs.sendMessage(tab.id, { action: 'toggle-search' }).catch(() => {});
}

chrome.commands.onCommand.addListener(async (command) => {
    if (command !== 'open-search') return;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    toggleSearch(tab);
});

chrome.action.onClicked.addListener(toggleSearch);
