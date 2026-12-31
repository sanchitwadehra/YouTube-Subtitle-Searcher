# Chrome Web Store listing (draft for version 1.3)

**YouTube Subtitle Searcher – Transcript & Caption Search**

Search a YouTube video's transcript, subtitles or captions and jump to the exact moment. Free, private and in any language.

## Icon

![The icon at 128, 48, 32 and 16 pixels on light and dark](icon-preview.png)

Sources: `icons/icon.svg` (store) and `icons/icon-small.svg` (toolbar sizes).

## Screenshots

![Find any moment in a video](1-search.jpg)
![Search a whole channel or playlist](2-channel.jpg)
![The full transcript, one click away](3-transcript.jpg)
![Works in every language](4-languages.jpg)
![Share the exact moment](5-share.jpg)

## Promo tiles

![Small tile](promo-small.jpg)

![Marquee tile](promo-marquee.jpg)

Videos in the images: [Sintel](https://www.youtube.com/watch?v=eRsGyueVLvQ), © Blender Foundation, CC BY, and [Blender Fundamentals 2.8](https://www.youtube.com/playlist?list=PLa1F2ddGya_-UvuAqHAksYnB0qL9yWDO6), © Blender, CC BY.

## Description

```text
You know it was said somewhere in the video. Stop dragging the timeline to find it.

Press Ctrl+K on any YouTube video with subtitles, type a word, and jump to the moment it was said.

SEARCH A WHOLE CHANNEL OR PLAYLIST
Press Ctrl+K on a channel or playlist page to search up to 1,000 of its videos at once. Matches are grouped by video. Choose one, and that video opens at that moment.

WHAT YOU CAN DO IN A VIDEO
• Search as you type: every match appears with its time in the video
• Jump in one click, or with the keyboard
• Read the full transcript: it opens at the moment you are watching
• Share the exact moment: copy a link that opens at the right second
• Pick the subtitles: uploaded, auto-generated or auto-translated, whichever YouTube offers. Just type the language
• Search in any language: accents and capital letters are optional
• Copy or export the matches, or the whole transcript, as text

MINIMAL BY DESIGN
One search bar over the page. It follows YouTube's light and dark mode, works in full screen, and closes with Esc.

KEYBOARD
• Ctrl+K (Cmd+K on Mac): open or close
• ↑ ↓: choose a result
• Enter: jump to it
• Shift+Enter: copy a link to it
• Ctrl+Enter: open it in a new tab (channels and playlists)
• Alt+L (Control+L on Mac): search for another subtitle language
• Alt+T (Control+T on Mac): show or hide the transcript
• Alt+C and Alt+S (Control+C and Control+S on Mac): copy or save the results

GREAT FOR
• Students going back to one explanation in a long lecture
• Researchers and journalists finding an exact quote
• Language learners looking up how a word is used
• Anyone with a three-hour podcast and one question, or a whole series of them

PRIVATE
• Runs only on youtube.com
• No account, no tracking, no data collection
• No servers of our own: subtitles come straight from YouTube to your browser

NEW IN 1.3
• Search a whole channel or playlist
• Open a match in a new tab

GOOD TO KNOW
• In a channel or playlist, YouTube decides which subtitles of each video are searched, sometimes a translation. Inside a video, you choose
• Private playlists, such as Watch Later, cannot be searched

Free and open source. Ideas and bug reports are welcome on GitHub.
```

## Host permission justification

```text
Access to www.youtube.com is needed to search the subtitles of the video being watched, or of the videos in the channel or playlist being viewed. It allows the extension to:
1. Detect that a YouTube video, channel or playlist is open, including when the viewer moves between pages without a reload
2. Load the subtitles from YouTube: of that video or, when the viewer searches a channel or playlist, the list of its videos and their subtitles (at most 1,000 videos)
3. Show the search panel on the page
4. Move the video to the chosen moment, or open the chosen video at that moment

The extension loads on www.youtube.com pages, but the panel opens only on video, channel and playlist pages, and only when the user asks for it. Subtitles of a channel or playlist are loaded only after the user types a search, stay in the memory of the tab, and stop loading when the user presses Stop or closes the panel. The extension cannot access any other website. No user data is collected, and nothing is sent to any domain other than YouTube.
```
