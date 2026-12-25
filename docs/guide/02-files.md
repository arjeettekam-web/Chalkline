# Files and the dashboard

The dashboard is the first screen. It lists every file stored in this browser.

![The dashboard with templates and files](img/dashboard.png)

## Creating a file

- **New file** makes a blank file with an empty canvas and document.
- A **template** starts you with a diagram or a document outline already in place.

| Template | Starts with |
| --- | --- |
| System architecture | Services, data stores and queues |
| Flowchart | Steps and decisions |
| Sequence diagram | Calls between systems over time |
| Database schema | An entity-relationship diagram |
| State machine | States and transitions |
| Class diagram | Types and their relationships |
| Roadmap | A Gantt chart |
| Prioritisation matrix | Impact against effort |
| Product requirements | A PRD outline |
| Technical design | A design-doc outline and a starter diagram |
| Decision record | An ADR outline |

Diagram templates are written as code, so you can change them by editing a few lines. See [Diagram as code](#/diagram-as-code).

## Finding files

- **Search** matches file names and the start of each document.
- **Sort** by last edited or by name.
- **Star** a file to list it under **Starred**.
- Each card shows a picture of the drawing, or the first lines of the document when there is no drawing.

## Folders

Click the folder icon next to **Folders** to make one. To file something, open the **⋯** menu on its card and choose a folder under **Move to**.

Deleting a folder does not delete its files. They go back to **All files**.

## The card menu

| Action | What it does |
| --- | --- |
| Rename | Changes the file's name. You can also rename it inside the file, in the title box. |
| Duplicate | Makes an independent copy. |
| Download backup | Saves this one file, with its images, as a `.boardwright.json` file. |
| Move to | Puts it in a folder, or takes it out. |
| Move to trash | Removes it from the lists. An **Undo** button appears for a few seconds. |

## Trash

Trashed files stay in **Trash** until you delete them for good. From there you can **Restore** a file, **Delete forever**, or **Empty trash**.

Deleting forever cannot be undone. If the file matters, download a backup first.

## Bringing files in

Click **Import**, or drag files from your computer onto the dashboard. Each one becomes a new file. See [Import and export](#/import-export) for the formats.

## Backing up everything

**Back up everything**, at the bottom of the sidebar, downloads one file holding every drawing, document, image and folder. Import that file on another browser or computer to restore it all.

Restoring only ever adds. A file that is already there and unchanged is skipped; one you have changed since is restored as a copy, so nothing is overwritten.
