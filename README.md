# Note by Note

A piano sheet-music reading helper for phones and tablets.

**Open the app: https://btahini.github.io/note-by-note/**

## What it does

- Loads piano sheet music (PDF, photo, MusicXML) and chord charts.
- Shows each line of the original, with note names and a piano keyboard under it.
- Groups notes played together into boxes: right hand on top, left hand below. Tied notes are marked "hold" and grace notes "quick".
- Shows chords as guitar diagrams.
- Has a Do-Re-Mi toggle.

## Add it to your home screen

- **iPad:** open the link in Safari, tap Share, then **Add to Home Screen**.
- **Android:** open the link in Chrome or Brave, open the menu, then **Add to Home screen → Create shortcut**. "Install" may be blocked by Google Play Protect.

## Your songs

Songs are saved only on the device you add them on. Use **Save backup** and **Restore backup** to move them to another device.

## Status

Tested in desktop Chrome. Not yet tested in Safari, Brave, or on a real Android phone or iPad. Reading photos and scans can be less accurate than reading digital files.

## Code

Plain static files, no build step:

- `index.html`: the app
- `omr.js`: reads scans and photos
- `vector.js`: reads digital PDFs
- `store.js`: saves songs in the browser
- `lib/`: pdf.js, JSZip, OpenSheetMusicDisplay
