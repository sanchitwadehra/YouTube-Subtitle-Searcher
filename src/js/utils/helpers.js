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

const getVideo = () => document.querySelector('#movie_player video') || document.querySelector('video');

const getCurrentTime = () => getVideo()?.currentTime ?? 0;

const getMomentUrl = (videoId, seconds) => `https://youtu.be/${videoId}?t=${Math.floor(seconds)}`;

function navigateToTimestamp(seconds) {
    const video = getVideo();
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
