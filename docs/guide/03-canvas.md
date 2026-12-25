# The canvas

The canvas is an endless drawing board. It is built on [Excalidraw](https://github.com/excalidraw/excalidraw), so if you have used that, you already know it.

![The canvas: tools on the left, style options on the right](img/canvas-tools.png)

## The layout

- **Tools** run down the left edge.
- **Style options** for the current tool or selection sit in a pane on the right. Click the small tab on its edge to hide or show it.
- **Zoom, undo, redo and Grid** are at the bottom left.
- **Library** (saved shapes) is at the top right.

On a narrow window the pane floats over the canvas instead of taking its own column, and on a phone the canvas uses a compact layout.

## Drawing

Pick a tool, then drag on the canvas. Each tool also has a number key.

| Key | Tool |
| --- | --- |
| `1` | Select |
| `2` | Rectangle |
| `3` | Diamond |
| `4` | Ellipse |
| `5` | Arrow |
| `6` | Line |
| `7` | Freehand |
| `8` | Text |
| `9` | Image |
| `0` | Eraser |

The last button in the toolbar opens more tools: frames, web embeds and a laser pointer.

**Text in a shape:** double-click a shape and type. The text stays centred as the shape is resized.

**Arrows that stay attached:** start or end an arrow on a shape and it binds to it. Move the shape and the arrow follows.

## Moving around

| To | Do this |
| --- | --- |
| Pan | Hold `Space` and drag, or use the hand tool (`H`), or drag with the mouse wheel pressed |
| Zoom | `Ctrl`/`⌘` + scroll, pinch on a trackpad, or the − and + buttons |
| See everything | `Shift` + `1` |
| Reset zoom | Click the percentage |

A file reopens at the position and zoom where you left it.

## Styling

With a tool or a shape selected, the right pane offers stroke and background colour, fill pattern, stroke width and style, edge roundness, opacity, and for text the font, size and alignment.

New files start with clean lines and a plain font, which suits architecture diagrams. Raise **Sloppiness** for a hand-drawn look. Your choices are remembered for the next file.

## The grid

Click **Grid** at the bottom left to show a grid and snap shapes to it. `Ctrl` + `'` does the same. The setting is saved with the file.

## Images

Drag an image onto the canvas, paste one, or use the image tool. Images are stored inside the file and go into its backups.

## Dropping files onto the canvas

Dropping a drawing (`.excalidraw`, `.drawio`, a Mermaid file) onto the canvas **adds** it to what is already there. It never replaces your drawing.

## Two tabs, one file

If the same file is open in two tabs, edits made in one appear in the other. They are merged, not overwritten.

## A small light

A faint glow follows the pointer across the canvas. It is only a visual touch and is not part of your drawing or its exports.
