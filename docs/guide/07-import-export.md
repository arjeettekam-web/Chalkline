# Import and export

Nothing you make is locked in. Every part of a file leaves in a format other tools read.

```mermaid
flowchart LR
  subgraph In
    ex[.excalidraw] --> b
    dr[.drawio] --> b
    mm[.mmd Mermaid] --> b
    md[.md Markdown] --> b
    img[PNG, SVG, JPG...] --> b
  end
  b((Boardwright))
  subgraph Out
    b --> ex2[.excalidraw]
    b --> dr2[.drawio]
    b --> pic[PNG, SVG]
    b --> md2[.md]
    b --> glb[glTF, STL]
  end
```

## Formats

| Format | Import | Export | Notes |
| --- | :-: | :-: | --- |
| Excalidraw `.excalidraw` | ✓ | ✓ | Lossless. Opens in excalidraw.com and the Obsidian and VS Code plugins. |
| Excalidraw library `.excalidrawlib` | ✓ | | Added to your shape library. |
| PNG, SVG | ✓ | ✓ | Exports carry the drawing inside them: import one and you get editable shapes back. |
| JPG, GIF, WebP | ✓ | | Placed as an image. |
| draw.io `.drawio` | ✓ | ✓ | Boxes, ellipses, diamonds, text, connectors, images, groups, colours, line styles. |
| Mermaid `.mmd` | ✓ | | Becomes editable shapes. |
| Markdown `.md` | ✓ | ✓ | The document. |
| glTF `.glb` | | ✓ | The 3D model, with colours and labels. |
| STL `.stl` | | ✓ | The 3D shapes, for printing and CAD. |
| Boardwright backup `.boardwright.json` | ✓ | ✓ | One file or everything. |

## Importing

**From the dashboard**, **Import** (or dropping files on the page) makes a new file from each one. A draw.io file with several pages becomes one file per page.

**Inside a file**, **Import** (or dropping onto the canvas) adds to the file you have open: drawings go on the canvas, Markdown goes to the end of the document, library files go to your library.

If a file cannot be read, a message names the file and says why. Nothing is created from a damaged file.

## Exporting

Open the file and click **Export**.

![The Export menu](img/export-menu.png)

The **Drawing** and **3D model** entries are greyed out while the canvas is empty, and **Markdown** while the document is.

### Pictures that stay editable

A PNG or SVG exported from Boardwright looks like any picture, but carries the drawing inside it. Send it to a colleague, and when they import it they get the shapes back, not a flat image.

Exports use the look you see: a dark theme gives a dark picture.

### Working with draw.io

Exports open in draw.io and diagrams.net. Shapes the two tools share come across faithfully. Two things do not: draw.io shapes Boardwright does not know arrive as rectangles, and freehand strokes leave as plain polylines.

### Moving to another browser or computer

1. On the old one: dashboard → **Back up everything**.
2. On the new one: dashboard → **Import**, and choose that file.

See [Your data, offline and updates](#/data).
