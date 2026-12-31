# YouTube Subtitle Searcher – Transcript & Caption Search

A Chrome extension that enables quick and efficient searching through YouTube video subtitles, allowing users to easily find and jump to specific moments in videos.

## Features

- **Quick Search Access**: Press `Ctrl+K` (or `Cmd+K` on Mac), or click the extension icon, on any YouTube video
- **Search as You Type**: Matches appear immediately, with the time of each one
- **Choose the Subtitles**: Search uploaded, auto-generated or auto-translated subtitles; it starts with the ones you are watching
- **Any Language**: Ignores letter case, accents and full/half width, e.g. `fuhle` finds `fühle`
- **Click-to-Jump**: Click a result to jump to that moment in the video
- **Copy a Link**: Share the exact moment, with `Copy link` on a result or `Shift+Enter`
- **Full Transcript**: Read the whole transcript, starting at the moment you are watching
- **Copy or Export**: Take the matches or the transcript with you as text
- **Theme Support**: Follows YouTube's light/dark theme, and works in full screen
- **Whole Channels and Playlists**: Press `Ctrl+K` on a channel or playlist page to search all its videos (up to 1,000), and open the right one at the exact moment
- **Keyboard Shortcuts**:
  - `↑` / `↓`: Choose a result
  - `Enter`: Jump to the chosen result and close
  - `Shift+Enter`: Copy a link to the chosen result
  - `Ctrl+Enter`: Open the chosen result in a new tab (channels and playlists)
  - `Alt+L` (`Control+L` on Mac): Search for another subtitle language
  - `Alt+T` (`Control+T` on Mac): Show or hide the transcript
  - `Alt+C`, `Alt+S` (`Control+C`, `Control+S` on Mac): Copy or export the results
  - `Tab`: Restore the last search (when the box is empty)
  - `Esc`: Go back or close

## Technologies
- JavaScript (ES6+)
- HTML
- CSS
- Chrome Extensions API
  - Manifest V3
  - Content Scripts
  - Background Scripts
  - Commands API

## Installation

### From Chrome Web Store
(https://chromewebstore.google.com/detail/youtube-subtitle-searcher/lnoiiejflgfpleapnbakamgonhggjphl?pli=1)

### Manual Installation
1. Clone this repository or download the ZIP file
2. Open Chrome and navigate to `chrome://extensions/`
3. Enable "Developer mode" in the top right corner
4. Click "Load unpacked" and select the extension directory

## Usage

1. Open any YouTube video with subtitles
2. Press `Ctrl+K` (or `Cmd+K` on Mac)
3. Type what you are looking for
4. Click a result, or choose one with the arrow keys and press `Enter`
5. To search other subtitles, press `Alt+L` (`Control+L` on Mac) or click the language, and type its name

## Technical Details

### Files Structure
```
src/
├── js/
│   ├── components/
│   │   ├── SearchPanel.js      # Search box, subtitle picker and results
│   │   └── CollectionPanel.js  # The same for channels and playlists, grouped by video
│   ├── services/
│   │   ├── subtitleService.js  # Loads the subtitles
│   │   └── collectionService.js # Lists a channel's or playlist's videos, loads their transcripts
│   ├── utils/
│   │   ├── helpers.js          # Timestamps, video ID
│   │   └── textMatch.js        # Matching across languages
│   ├── playerBridge.js         # Talks to YouTube's player from inside the page
│   ├── collectionSearch.js     # Connects the panel and a channel or playlist
│   ├── content.js              # Connects the panel and the subtitles
│   └── background.js           # Keyboard shortcut and toolbar icon
└── styles/
    └── panel.css
```

### Where the subtitles come from
YouTube only answers caption downloads that carry a token made by its own player, so the
extension reuses the token from the player's caption request. If captions are off, it switches
them on for a moment to get one. If that fails, it uses the data behind YouTube's
"Show transcript" panel, which has uploaded subtitles but no translations.

For a channel or playlist it uses the "Show transcript" data of each video, four at a time,
starting with the first search. Transcripts stay in the tab's memory and are never stored. It
stops when YouTube limits requests, after repeated errors, or when YouTube's answers have a form it
does not know, and says so.

### Permissions Required
- `host_permissions`: Limited to www.youtube.com, to show the search box on video, channel and playlist pages and load the subtitles

## Requirements

- Google Chrome browser (version 111 or later)
- YouTube videos must have subtitles/closed captions available

## Limitations

- Only works with videos that have subtitles enabled
- In a channel or playlist, YouTube decides which subtitles of each video are searched. That can be an uploaded translation instead of the spoken language
- Private playlists, such as Watch Later, cannot be searched
- Requires an active internet connection to fetch subtitles

## Development

### Building from Source
1. Clone the repository:
```bash
git clone https://github.com/sanchitwadehra/youtube-transcript-subtitle-search.git
```
2. Make your modifications
3. Load the extension in Chrome using Developer mode

### Testing
`tests/` checks channel and playlist search in Chrome, against a stand-in for YouTube that works offline:
```bash
cd tests && npm install && npm test
```

### Contributing
1. Fork the repository
2. Create a new branch for your feature
3. Submit a pull request with a clear description of your changes

## License

This project is licensed under the MIT License - see the LICENSE file for details.

## Support

If you encounter any issues or have suggestions for improvements, please open an issue on the GitHub repository.

## Version History

- 1.3.0 (not released yet): Channels and playlists
  - Search the subtitles of up to 1,000 videos of a channel or playlist at once
  - Results grouped by video; open one in place or in a new tab
- 1.2.0: Transcripts and links
  - Show, copy and export the full transcript
  - Copy a link to the exact moment of a result
  - Search for a subtitle language, and use everything from the keyboard
  - New minimal design, icon and name
- 1.1.0 (2026): Works with YouTube again
  - Load subtitles the way YouTube requires now (the old links return nothing)
  - Choose between uploaded, auto-generated and auto-translated subtitles
  - New search panel with search as you type
  - Matching across languages and scripts
  - Search the right video after moving to another one without reloading
  - Fewer permissions
- 1.0.0 (2024): Initial release
  - Basic subtitle search functionality
  - Keyboard navigation
  - Timestamp jumping
  - Theme support
  - Export functionality
  - Modular code structure
