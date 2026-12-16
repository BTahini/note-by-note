# Note by Note

A piano sheet-music reading helper for phones and tablets.

**Open the app: https://btahini.github.io/note-by-note/**

## What it does

- Loads piano sheet music (PDF, photo, MusicXML) and chord charts.
- Shows each line of the original, with note names and a piano keyboard under it.
- Groups notes played together into boxes: right hand on top, left hand below. Tied notes are marked "hold" and grace notes "quick".
- Shows chords as guitar diagrams.
- Has a Do-Re-Mi toggle.
- **Play along:** speed control, A to B loop, one hand or both. Timing from PDFs and photos is estimated from note spacing; MusicXML timing comes from the file.
- **This box is wrong:** tap a box, then this button, and the app reads that spot again. You can undo it.
- **Explain symbols:** circles on the sheet and a symbol guide.
- **Sync (optional):** keeps songs in a private GitHub repository.

## Add it to your home screen

- **iPad:** open the link in Safari, tap Share, then **Add to Home Screen**.
- **Android:** open the link in Chrome or Brave, open the menu, then **Add to Home screen → Create shortcut**. "Install" may be blocked by Google Play Protect.

## Your songs

Songs are saved on the device. To share them between devices:

1. Create a **private** GitHub repository, for example `note-by-note-library`, with a README.
2. Create a fine-grained token for only that repository, with **Contents: Read and write**.
3. In the app, open **Set up sync across devices** and enter both, on each device.

The newest change to a song wins. **Save backup** and **Restore backup** also still work.

## Status

Tested in desktop Chrome. Not yet tested in Safari, Brave, or on a real Android phone or iPad. Reading photos and scans can be less accurate than reading digital files.

## Code

Plain static files, no build step:

- `index.html`: the app
- `omr.js`: reads scans and photos
- `vector.js`: reads digital PDFs
- `store.js`: saves songs in the browser
- `flags.js`, `player.js`, `symbols.js`, `sync.js`: re-reading, play along, symbol help, sync
- `lib/`: pdf.js, JSZip, OpenSheetMusicDisplay
