# Chrome Web Store listing (version 1.2.0)

**YouTube Subtitle Searcher – Transcript & Caption Search**

Search a YouTube video's transcript, subtitles or captions and jump to the exact moment. Free, private and in any language.

## Icon

![The icon at 128, 48, 32 and 16 pixels on light and dark](icon-preview.png)

Sources: `icons/icon.svg` (store) and `icons/icon-small.svg` (toolbar sizes).

## Screenshots

![Find any moment in a video](1-search.jpg)
![The full transcript, one click away](2-transcript.jpg)
![Any subtitles, a few keystrokes away](3-subtitles.jpg)
![Works in every language](4-languages.jpg)
![Share the exact moment](5-share.jpg)

## Promo tiles

![Small tile](promo-small.jpg)

![Marquee tile](promo-marquee.jpg)

Video in the images: [Sintel](https://www.youtube.com/watch?v=eRsGyueVLvQ), © Blender Foundation, CC BY.

## Description

```text
You know it was said somewhere in the video. Stop dragging the timeline to find it.

Press Ctrl+K on any YouTube video with subtitles, type a word, and jump to the moment it was said.

WHAT YOU CAN DO
• Search as you type: every match appears with its time in the video
• Jump in one click, or with the keyboard
• Read the full transcript: it opens at the moment you are watching
• Share the exact moment: copy a link that opens at the right second
• Pick the subtitles: uploaded, auto-generated or auto-translated, whichever YouTube offers. Just type the language
• Search in any language: accents and capital letters are optional
• Copy or export the matches, or the whole transcript, as text

MINIMAL BY DESIGN
One search bar over the video. It follows YouTube's light and dark mode, works in full screen, and closes with Esc.

KEYBOARD
• Ctrl+K (Cmd+K on Mac): open or close
• ↑ ↓: choose a result
• Enter: jump to it
• Shift+Enter: copy a link to it
• Alt+L (Control+L on Mac): search for another subtitle language
• Alt+T (Control+T on Mac): show or hide the transcript
• Alt+C and Alt+S (Control+C and Control+S on Mac): copy or save the results

GREAT FOR
• Students going back to one explanation in a long lecture
• Researchers and journalists finding an exact quote
• Language learners looking up how a word is used
• Anyone with a three-hour podcast and one question

PRIVATE
• Runs only on youtube.com
• No account, no tracking, no data collection
• No servers of our own: subtitles come straight from YouTube to your browser

NEW IN 1.2
• A new, minimal design
• Full transcript
• Searchable language list
• Everything works from the keyboard
• Links to the exact moment

Free and open source. Ideas and bug reports are welcome on GitHub.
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
