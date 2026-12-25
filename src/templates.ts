export interface Template {
  id: string
  name: string
  hint: string
  group: 'Diagrams' | 'Documents'
  mermaid?: string
  doc?: string
}

const today = () => new Date().toISOString().slice(0, 10)

export const TEMPLATES: Template[] = [
  {
    id: 'architecture', name: 'System architecture', hint: 'Services, data stores, queues', group: 'Diagrams',
    mermaid: `flowchart LR
  user([User]) --> cdn[CDN]
  cdn --> web[Web app]
  web --> gw[API gateway]
  subgraph Services
    gw --> auth[Auth service]
    gw --> orders[Order service]
    gw --> search[Search service]
  end
  orders --> db[(Postgres)]
  orders --> q[[Event queue]]
  q --> worker[Worker]
  worker --> mail[Email provider]
  search --> idx[(Search index)]
  auth --> cache[(Redis)]`,
  },
  {
    id: 'flowchart', name: 'Flowchart', hint: 'Steps and decisions', group: 'Diagrams',
    mermaid: `flowchart TD
  start([Request received]) --> valid{Valid input?}
  valid -- No --> reject[Return 400]
  valid -- Yes --> authz{Authorised?}
  authz -- No --> deny[Return 403]
  authz -- Yes --> work[Process request]
  work --> ok{Succeeded?}
  ok -- Yes --> done([Return 200])
  ok -- No --> retry[Queue for retry]
  retry --> work`,
  },
  {
    id: 'sequence', name: 'Sequence diagram', hint: 'Calls between systems over time', group: 'Diagrams',
    mermaid: `sequenceDiagram
  actor User
  participant App as Web app
  participant API
  participant DB as Database
  User->>App: Click "Pay"
  App->>API: POST /payments
  API->>DB: Insert payment (pending)
  DB-->>API: id
  API-->>App: 202 Accepted
  App-->>User: Show spinner
  API->>DB: Update payment (settled)
  API-->>App: Webhook: settled
  App-->>User: Show receipt`,
  },
  {
    id: 'erd', name: 'Database schema', hint: 'Entity-relationship diagram', group: 'Diagrams',
    mermaid: `erDiagram
  USER ||--o{ ORDER : places
  ORDER ||--|{ ORDER_ITEM : contains
  PRODUCT ||--o{ ORDER_ITEM : "appears in"
  USER {
    uuid id PK
    string email
    datetime created_at
  }
  ORDER {
    uuid id PK
    uuid user_id FK
    string status
    datetime placed_at
  }
  ORDER_ITEM {
    uuid order_id FK
    uuid product_id FK
    int quantity
  }
  PRODUCT {
    uuid id PK
    string name
    int price_cents
  }`,
  },
  {
    id: 'state', name: 'State machine', hint: 'States and transitions', group: 'Diagrams',
    mermaid: `stateDiagram-v2
  [*] --> Draft
  Draft --> InReview: Submit
  InReview --> Draft: Request changes
  InReview --> Approved: Approve
  Approved --> Released: Deploy
  Released --> [*]`,
  },
  {
    id: 'class', name: 'Class diagram', hint: 'Types and their relationships', group: 'Diagrams',
    mermaid: `classDiagram
  class Account {
    +String id
    +Money balance
    +deposit(Money amount)
    +withdraw(Money amount)
  }
  class SavingsAccount {
    +Float interestRate
    +addInterest()
  }
  class Customer {
    +String name
    +openAccount() Account
  }
  Account <|-- SavingsAccount
  Customer "1" --> "*" Account : owns`,
  },
  {
    id: 'roadmap', name: 'Roadmap', hint: 'Gantt chart of work over time', group: 'Diagrams',
    mermaid: `gantt
  title Product roadmap
  dateFormat YYYY-MM-DD
  section Discovery
  User interviews     :done, a1, 2027-01-04, 10d
  Problem definition  :active, a2, after a1, 5d
  section Build
  Prototype           :b1, after a2, 10d
  Beta                :b2, after b1, 15d
  section Launch
  Launch              :milestone, after b2, 0d`,
  },
  {
    id: 'quadrant', name: 'Prioritisation matrix', hint: 'Impact against effort', group: 'Diagrams',
    mermaid: `quadrantChart
  title Impact against effort
  x-axis Low effort --> High effort
  y-axis Low impact --> High impact
  quadrant-1 Plan carefully
  quadrant-2 Do first
  quadrant-3 Fill in
  quadrant-4 Avoid
  Single sign-on: [0.75, 0.8]
  Dark mode: [0.3, 0.45]
  Faster search: [0.35, 0.85]
  Custom reports: [0.8, 0.35]
  Bulk import: [0.2, 0.7]`,
  },
  {
    id: 'prd', name: 'Product requirements', hint: 'PRD outline', group: 'Documents',
    doc: `# Product requirements: Feature name

**Author:**  ·  **Status:** Draft  ·  **Date:** ${today()}

## Problem

Who has this problem, how often, and what does it cost them today?

## Goals

- 

## Non-goals

- 

## Users and use cases

| User | What they need to do | How we know |
| --- | --- | --- |
|  |  |  |

## Requirements

1. **Must** 
2. **Should** 
3. **Could** 

## Success metrics

| Metric | Now | Target |
| --- | --- | --- |
|  |  |  |

## Open questions

- [ ] 
`,
  },
  {
    id: 'design-doc', name: 'Technical design', hint: 'Design doc / RFC outline', group: 'Documents',
    mermaid: `flowchart LR
  client[Client] --> api[API]
  api --> svc[New service]
  svc --> store[(Data store)]`,
    doc: `# Design: Title

**Author:**  ·  **Reviewers:**  ·  **Status:** Draft  ·  **Date:** ${today()}

## Summary

One paragraph: what is being built and why now.

## Background

What exists today and where it falls short.

## Proposal

Describe the design. The diagram on the canvas shows the main components.

### API

\`\`\`http
POST /v1/things
\`\`\`

### Data model

| Field | Type | Notes |
| --- | --- | --- |
|  |  |  |

## Alternatives considered

| Option | Pros | Cons |
| --- | --- | --- |
|  |  |  |

## Rollout

- [ ] Feature flag
- [ ] Migration
- [ ] Monitoring and alerts

## Risks and open questions

- 
`,
  },
  {
    id: 'adr', name: 'Decision record', hint: 'ADR: context, decision, consequences', group: 'Documents',
    doc: `# ADR: Decision title

**Status:** Proposed  ·  **Date:** ${today()}

## Context

What forces are at play? What constraint or problem prompts this decision?

## Decision

We will …

## Consequences

**Easier:**

- 

**Harder:**

- 

## Options considered

1. 
2. 
`,
  },
]

/** Starting points for the diagram-as-code dialog. */
export const CODE_EXAMPLES = TEMPLATES.filter((t) => t.mermaid && t.group === 'Diagrams').map((t) => ({ name: t.name, code: t.mermaid! }))
