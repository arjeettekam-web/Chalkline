# Diagram as code

Write a diagram as a few lines of [Mermaid](https://mermaid.js.org/) and Boardwright draws it as real shapes on the canvas. You can then move, restyle and connect those shapes like anything you drew by hand.

![The Diagram as code dialog, with code on the left and a preview on the right](img/code-dialog.png)

## Making a diagram

1. Open a file and click **Diagram as code** at the top.
2. Type Mermaid on the left. The preview on the right updates as you type.
3. Click **Add to canvas** (or press `Ctrl`/`⌘` + `Enter`).

If the canvas already has a drawing, the new diagram is placed below it rather than on top.

**Load an example** fills the box with a working diagram of each kind, which is the quickest way to learn the syntax.

## Changing a diagram later

Select any part of a diagram that was made from code and click **Diagram as code** again. The dialog opens with its code. Edit it and click **Update diagram**: the old diagram is replaced in the same place.

Shapes you moved or restyled by hand are redrawn from the code, so make code changes first and hand adjustments last.

## Examples

### Flowchart

```text
flowchart LR
  user([User]) --> web[Web app]
  web --> api[API gateway]
  api --> orders[Order service]
  orders --> db[(Postgres)]
```

```mermaid
flowchart LR
  user([User]) --> web[Web app]
  web --> api[API gateway]
  api --> orders[Order service]
  orders --> db[(Postgres)]
```

### Sequence diagram

```text
sequenceDiagram
  actor User
  User->>App: Click "Pay"
  App->>API: POST /payments
  API-->>App: 202 Accepted
  App-->>User: Show receipt
```

```mermaid
sequenceDiagram
  actor User
  User->>App: Click "Pay"
  App->>API: POST /payments
  API-->>App: 202 Accepted
  App-->>User: Show receipt
```

### Database schema

```text
erDiagram
  USER ||--o{ ORDER : places
  ORDER ||--|{ ORDER_ITEM : contains
  USER {
    uuid id PK
    string email
  }
```

```mermaid
erDiagram
  USER ||--o{ ORDER : places
  ORDER ||--|{ ORDER_ITEM : contains
  USER {
    uuid id PK
    string email
  }
```

## Which diagrams become shapes

| Becomes editable shapes | Placed as a picture |
| --- | --- |
| Flowchart, sequence, class, entity-relationship, state, Gantt, timeline, quadrant | Every other Mermaid type, such as pie charts and mind maps |

## When the code has a mistake

The dialog shows the parser's message under the preview and will not add the diagram until it is fixed.

If you import a Mermaid file that cannot be drawn, nothing is lost: its code is put in the document as a code block and a message tells you why.

## Mermaid files

Import a `.mmd` file from the dashboard to make a new file from it, or from inside a file to add it to the canvas.
