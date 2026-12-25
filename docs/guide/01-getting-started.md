# Getting started

Boardwright is a whiteboard, a Markdown document and a 3D modeller in one file. It runs entirely in your browser: there is no account, nothing is uploaded, and it keeps working without a connection.

This guide covers every feature. If you only read one page, read this one.

## What a file is

Each file has up to three faces, and you switch between them with the buttons at the top right:

| View | What you see | Use it for |
| --- | --- | --- |
| **Document** | A Markdown editor | Specs, notes, decisions |
| **Both** | Document on the left, canvas on the right | Writing about a diagram |
| **Canvas** | The drawing board | Diagrams and sketches |
| **3D** | The drawing stood up as a model | Models, isometric views |

They are one file: the document, the drawing and the model are saved, backed up and exported together.

```mermaid
flowchart LR
  file([One file]) --> doc[Document]
  file --> canvas[Canvas]
  canvas -- "same shapes, stood up" --> model[3D model]
  model -- "edits change the drawing" --> canvas
```

## Your first file

1. Open Boardwright. You land on the **dashboard**, which lists your files.
2. Click **New file** for a blank file, or pick a template such as **System architecture**.
3. Draw on the canvas, write in the document, or both.
4. There is no save button. The words **Saved in this browser** next to the title tell you the file is stored.
5. Click the arrow at the top left to go back to the dashboard.

![A file in the Both view: a design document beside its diagram](img/editor-both.png)

## Three things to know early

**Your files live in this browser.** They are stored on this device, in this browser's storage. Another browser or another computer will not see them. See [Your data, offline and updates](#/data) for how to move and protect them.

**Everything exports.** Drawings leave as Excalidraw, draw.io, PNG or SVG; documents as Markdown; models as glTF or STL. See [Import and export](#/import-export).

**It works offline.** After your first visit, the app opens and works with no connection.

## Where to go next

- [Files and the dashboard](#/files): templates, folders, search, trash
- [The canvas](#/canvas): drawing, connecting, styling, the grid
- [Diagram as code](#/diagram-as-code): write Mermaid, get editable shapes
- [The 3D view](#/3d): turn a drawing into a model
- [What's new](#/changelog): what changed in each version
