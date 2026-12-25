# Your data, offline and updates

## Where your files are

Files are stored in this browser, on this device. There is no server and no account, so nothing you draw or write is uploaded anywhere.

```mermaid
flowchart LR
  you([You]) --> app[Boardwright<br/>in your browser]
  app --> store[(This browser's<br/>storage)]
  app -. "only when you choose" .-> file[A file you download]
  file -. "Import" .-> other[Another browser<br/>or computer]
```

That has three consequences:

- **Another browser or device does not see your files.** Chrome and Firefox on the same computer each have their own.
- **Clearing the browser's site data deletes them.** So does uninstalling the browser.
- **A private or incognito window forgets them** when it closes.

## Keeping a copy

**Back up everything** on the dashboard downloads all your files as one `.boardwright.json` file. Do it before clearing browser data, before switching computers, and now and then for anything you would not want to lose.

To back up a single file, use **Download backup** on its card, or **Export → Whole file (backup)** inside it.

Boardwright asks the browser to keep its storage even when disk space runs low, but a backup is the only real safety net.

## Saving

Files save themselves about half a second after you stop. The status next to the title shows where things stand:

| Status | Meaning |
| --- | --- |
| Saved in this browser | Everything is stored. |
| Saving… | A change is being written. |
| A red message | The save failed, usually because the browser's storage is full. Export the file, then free some space. |

Changes are also saved when you switch tabs or close the window.

## Working offline

After your first visit the whole app is kept by the browser, about 6 MB. From then on it opens and works without a connection: drawing, documents, diagram as code, 3D and exports. The dashboard says **Offline. Everything still works.** when you have no connection.

Two things are fetched the first time they are needed and kept after that: the Chinese handwriting font, and the canvas's menus in languages other than English.

## Installing it as an app

Chrome and Edge offer **Install** in the address bar. Installed, Boardwright opens in its own window and has its own icon. It is the same app with the same files.

## Updates

When a new version is published, Boardwright downloads it in the background and shows **A new version of Boardwright is ready** with a **Reload** button. Nothing reloads by itself, so an update never interrupts a drawing. Your files are untouched by updates.

See [What's new](#/changelog) for what each version brought.

## Themes

The palette icon offers three light and three dark themes, or **Match system**. Your drawings do not change with the theme: the same file looks the same to everyone, in every theme. In dark themes, colours are shown adapted to the dark background, exactly as on the canvas.
