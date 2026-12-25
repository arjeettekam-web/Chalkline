# The document

Every file has a document beside its canvas. It is written in Markdown and saved as you type.

## Writing

Open the **Document** or **Both** view. The **Write** tab is a plain-text editor that shows headings larger and bold text bold as you type; the **Preview** tab shows the finished page.

```markdown
# Checkout redesign

**Status:** Draft

## Problem

Customers abandon the basket when asked to *create an account*.

- 38% drop off at the sign-up step
- [ ] Confirm the number with analytics

| Option | Effort |
| --- | --- |
| Guest checkout | Small |
```

| Shortcut | Does |
| --- | --- |
| `Ctrl`/`⌘` + `B` | Bold |
| `Ctrl`/`⌘` + `I` | Italic |
| `Tab` | Indent |
| `Ctrl`/`⌘` + `Z` | Undo |

## What the preview understands

Headings, bold and italic, links, lists, task lists (`- [ ]`), tables, quotes, code blocks and images by web address.

**Diagrams in the text.** A code block marked `mermaid` is drawn as a diagram in the preview:

````markdown
```mermaid
flowchart LR
  A[Basket] --> B{Signed in?}
  B -- No --> C[Guest checkout]
  B -- Yes --> D[Pay]
```
````

That renders as:

```mermaid
flowchart LR
  A[Basket] --> B{Signed in?}
  B -- No --> C[Guest checkout]
  B -- Yes --> D[Pay]
```

## Resizing the two panes

In the **Both** view, drag the line between the document and the canvas. The split is remembered.

## Document templates

**Product requirements**, **Technical design** and **Decision record** on the dashboard start a file with a ready outline.

## Getting documents in and out

- **Import** a `.md` file from the dashboard to make a new file, or from inside a file to add it to the end of the document.
- **Export → Markdown** saves the document as a `.md` file.
