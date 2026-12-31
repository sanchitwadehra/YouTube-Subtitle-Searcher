// M:SS, or H:MM:SS from one hour on (same as YouTube)
function formatTimestamp(seconds) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
    return hours > 0
        ? `${hours}:${minutes.toString().padStart(2, '0')}:${secs}`
        : `${minutes}:${secs}`;
}

function parseTimestamp(text) {
    return text.split(':').reduce((total, part) => total * 60 + Number(part), 0);
}

function navigateToTimestamp(seconds) {
    const video = document.querySelector('#movie_player video') || document.querySelector('video');
    if (!video) return;
    video.currentTime = seconds;
    video.play();
}

// Read from the URL: YouTube changes video without reloading the page.
function getVideoId() {
    const url = new URL(window.location.href);
    const id = url.pathname === '/watch' ? url.searchParams.get('v') : null;
    return /^[\w-]{11}$/.test(id || '') ? id : null;
}
