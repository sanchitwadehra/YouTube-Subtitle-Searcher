# Chrome Web Store listing

**YouTube Subtitle Searcher**: Search for words in YouTube video subtitles and navigate to timestamps.

## Icon

![The icon at 128, 48, 32 and 16 pixels on light and dark](icon-preview.png)

Sources: `icons/icon.svg` (store) and `icons/icon-small.svg` (toolbar sizes).

## Screenshots

![Find any moment in a YouTube video](1-search.jpg)
![Choose which subtitles to search](2-subtitles.jpg)
![Search in any language](3-languages.jpg)
![Matches YouTube's dark mode](4-dark.jpg)
![Never leave the keyboard](5-keyboard.jpg)

## Promo tiles

![Small tile](promo-small.jpg)

![Marquee tile](promo-marquee.jpg)

Video in the images: [Sintel](https://www.youtube.com/watch?v=eRsGyueVLvQ), © Blender Foundation, CC BY.

## Description

```text
You know it was said somewhere in the video. Stop dragging the timeline to find it.

YouTube Subtitle Searcher searches the subtitles of the video you are watching and takes you straight to the moment. Press Ctrl+K, type a word, press Enter.

WHAT YOU CAN DO
• Search as you type: every match appears at once, with its time in the video
• Jump in one click: pick a result and the video goes there
• Choose the subtitles: uploaded, auto-generated or auto-translated, whichever YouTube offers for the video
• Search in any language: accents and capital letters are optional, so "fur" also finds "für"
• Keep your hands on the keyboard: open, choose and jump without the mouse
• Save your results: export every match with its time to a text file
• Feel at home: follows YouTube's light and dark mode, and works in theatre mode and full screen

HOW TO USE IT
1. Open a YouTube video that has subtitles
2. Press Ctrl+K (Cmd+K on Mac), or click the extension's icon
3. Type what you are looking for
4. Click a result, or choose one with the arrow keys and press Enter

GREAT FOR
• Students going back to one explanation in a long lecture
• Researchers and journalists finding an exact quote
• Language learners looking up how a word is used
• Anyone with a three-hour podcast and one question

PRIVATE BY DESIGN
• Runs only on youtube.com
• No account, no tracking, no data collection
• No servers of our own: subtitles come straight from YouTube to your browser

NEW IN 1.1
• Works with YouTube's latest changes again
• New search panel with results as you type
• Subtitle picker with auto-generated and auto-translated options
• Better matching across languages
• Fewer permissions

Free and open source. Ideas and bug reports are welcome:
github.com/sanchitwadehra/YouTube-Subtitle-Searcher
```

## Host permission justification

```text
Access to www.youtube.com is needed to search the subtitles of the video being watched. It allows the extension to:
1. Detect that a YouTube video is open, including when the viewer moves between videos without a page reload
2. Load that video's subtitles from YouTube
3. Show the search panel on the page
4. Move the video to the chosen moment

The extension loads on www.youtube.com pages, but the panel opens only on video pages and only when the user asks for it. It cannot access any other website. No user data is collected, and nothing is sent to any domain other than YouTube.
```
