---
name: second-brain
description: Project documentation standard — the docs/ file set, Mermaid guidance, two-layer rule and freshness stamps, impl-spec lifecycle, and maintenance rules. Use when creating, auditing, syncing, or restructuring docs/, or when writing or archiving an impl-spec.
---

# Second Brain — Project Documentation Standard

The always-loaded companion is `rules/second-brain.md` (Research Order — which docs to
read before starting a task). This file holds the authoring and maintenance standard,
loaded only when you are actually working on docs.

## Standard docs/ Files

Every project should maintain these documentation files under `docs/`:

The **Layer** column decides stamping: derivable-layer docs carry a freshness stamp, hand-written ones never do.

| File | Layer | Purpose | When Required |
|------|-------|---------|---------------|
| `PRD.md` | hand-written | Product requirements — what we're building, what we're not, and why (see PRD section below) | New projects; substantial features (see PRD section) |
| `ARCHITECTURE.md` | derivable | High-level map — module boundaries, integration points, data flow (not an exhaustive structure listing) | Always |
| `DB-SCHEMA.md` | derivable | Modeling rationale, constraints, migration notes (the schema itself lives in `schema.prisma`) | Prisma/DB projects |
| `API-SPEC.md` | derivable | External API contract — the contract is the truth, not the code | APIs with external consumers (internal-only: route code is the doc) |
| `FRONTEND-ARCHITECTURE.md` | derivable | Component tree, state management, routing | React/Next.js projects |
| `BUSINESS-LOGIC.md` | hand-written | Domain rules, workflows, edge cases — intended behavior, the baseline for judging bugs | Complex business logic |
| `ADR.md` | hand-written | ADR (Architecture Decision Records) | Always |
| `BUG-FIXES.md` | hand-written | Notable bug investigations and fixes | Always |
| `GLOSSARY.md` | hand-written | Domain term ↔ canonical code identifier mapping, with banned aliases | Only when a term has confused the model or a teammate at least once |

**Naming**: standard doc files are UPPERCASE — the README/CONTRIBUTING convention marking
project meta-docs, and the one deliberate exception to the global `CLAUDE.md` file naming rule.
Legacy lowercase names (`decisions.md`, `glossary.md`, …) are the same docs: read them
wherever the uppercase name is named; `/docs-sync` proposes migrating them.

## PRD.md — What We're Building

`docs/PRD.md` is a single file holding product requirements — the *what and why* layer every other doc hangs from. One file, because a PRD states current intent as a coherent whole; numbered per-feature files are the shape of event records (that is `impl-spec/`), not of intent. Sections:

- `## Problem / Users`
- `## Goal`
- `## Scope` — one subsection per product surface, each stating what the surface does; a substantial feature is added here as a subsection, never as a new file.
- `## Non-goals` — what the product deliberately does not do, each with its reason, one line. This is the section that pays for the document: a rejected direction is findable here. When the rejection meets `ADR.md`'s recording criteria, the line links that ADR entry instead of restating its reasoning.
- `## Success criteria`

Rules:

- **Required** for new projects, and for features touching 5+ production files — such a feature must appear in `## Scope` before its spec is written. A small change on a risk surface — one file touching auth, say — does not by itself require a PRD entry. Optional below that.
- **Size**: keep it under ~200 lines. Past that, the PRD is absorbing spec content — move the overflow into the active impl-spec's Context (in `.html`, the background branch — impl-plan `## Spec Sections`); if none exists or the relevant spec is archived, the overflow is product-level and belongs in `ARCHITECTURE.md` / `ADR.md` — never into an archived spec, never into a second PRD file.
- Hand-written layer, no stamp. Update when product direction changes — a PRD states current intent, not history (history lives in git).
- A vague request gets sharpened with the `grilling` skill first; the PRD is written from the settled frontier afterwards.
- **Boundary vs impl-spec**: the PRD owns the product-level what/why and success criteria ("무엇이 되면 성공"); `docs/impl-spec/` owns the code-level how and verification commands ("어떤 테스트로 확인"). A spec references its PRD by section (`PRD.md §Scope/<surface>`) — never restates it.
- Downstream docs (`ARCHITECTURE.md`, `ADR.md`, …) update as decisions land, consistent with the PRD.

## GLOSSARY.md Format

One line per term, table-only. The 금지 표현 (banned aliases) column is the highest-value
part — negative constraints stop naming drift across sessions and subagents better than
definitions do.

```markdown
| 용어 | Canonical identifier | 정의 (1줄) | 금지 표현 |
|------|---------------------|-----------|----------|
| 정산 | `settlement` | 월말 판매대금 정산 프로세스 | adjustment, payout |
```

- A definition that outgrows one line (behavior rules, state transitions) belongs in
  `BUSINESS-LOGIC.md`; the glossary row keeps only a link. Never let the two files
  describe the same rule independently.
- Hand-written layer: no freshness stamp. Add a row per new term; when a term's meaning
  changes, rewrite its row.
- Creation criterion: a term has confused the model or a teammate at least once.
  Projects with obvious vocabulary skip this file.

## ADR.md — When to Record

Record a decision only when all three hold; if any is missing, skip it:

1. **Hard to reverse** — changing your mind later costs something real.
2. **Surprising without context** — a future reader would look at the code and wonder "why did they do it this way?"
3. **A real trade-off** — genuine alternatives existed and one was picked for specific reasons.

What qualifies: architectural shape; integration patterns between modules; technology choices that carry lock-in (not every library — the ones that would take a quarter to swap); boundary and scope decisions (the explicit no-s are as valuable as the yes-s); deliberate deviations from the obvious path (these stop the next engineer from "fixing" something deliberate); constraints not visible in the code; rejected alternatives when the rejection is non-obvious.

An entry is a short paragraph — the decision, the alternatives that were rejected, and why. The value is recording *that* a decision was made and *why*, not filling out sections.

## ADR.md — What Stays

`ADR.md` lists the decisions the current code rests on. It is a current-state doc, not a log: git keeps the history.

- **Body**: an entry's body holds three things and nothing else — the decision as it holds now, in one to three sentences; each rejected alternative a reader might still propose, one line with its reason; and each reason for the decision with the fact or measurement it rests on (a source outside the repo cited by file name and date), plus one line for each downside the decision accepts when a reader would otherwise fix it. An entry that holds several sub-decisions keeps one to three sentences for each, and keeps a sub-decision's label (`D7`, `결정 3`) beside its sentence, since other docs cite it; a sub-decision a later entry reversed keeps its label as one line, `<label> — superseded by ADR-MM`, which is not a status note. The body carries no sentence that a code change could make false while the decision still holds: a count of things the code lists (queues, adapters, brands), a path, line number, or identifier in this repo, or the steps by which the code carries the decision out — the code holds those. A value or a name stays when choosing it was the decision (an interval, a limit, a threshold, the two modules a boundary separates), stated once, and a number inside a kept measurement stays with it. Context narrative, a consequences section, a dated amendment line, and a status note stay out, judged by what a sentence says and not by its heading: a fact a reason rests on, a rejected alternative, or an accepted downside found under such a heading moves into its part. How the decision was reached (the discussion, rollout steps, attempts that are not one of those alternatives) belongs in the commit message or the spec.
- **A body leaves by one rule**: a reversed decision (the "When a decision changes" bullet). Removing any other body is the user's call, entry by entry; no rule here decides it from the state of the code.
- **Code that contradicts an entry is drift**: the body stays, and the user decides whether the code or the decision changes.
- **Numbers are permanent.** Code comments, specs, and other docs cite `ADR-NN`, so every number keeps one line in an index at the top of the file: the number, the decision in one line that follows the body form's exclusions, and for an entry without a body its state — `superseded by ADR-MM`, or the reason the user gave for removing it. When the file has no index, build it before reducing any entry. A new entry takes the next unused number.
- **When a decision changes**: rewrite the entry in place when the direction holds and details moved; when the whole entry's direction reversed, write a new entry and reduce the old one to its index line; when only part of an entry reversed, write a new entry for that part and rewrite the old one in place without it.
- **An entry a later one already changed in part** — the usual state of a file that grew by appending — is fixed the same way: delete the sentences the later entry reversed, rewrite a sentence that holds both a reversed and a kept part so it states only the kept part, and correct the ones that state a value, name, or path the later entry changed. After an in-place rewrite under this bullet or the previous one, or after compression, make the entry's heading and index line match its body; when the heading changes, update the links other files make to its anchor.
- Compressing a body that already exists to the form above is a docs change the user approves: `/docs-sync compress` proposes it per entry. Compression removes a sentence that holds only what the body form excludes, even when the code contradicts it, and rewrites a sentence that mixes excluded and kept content so it states only the kept part; drift in what stays is still the user's call. An entry whose compressed body would state no decision is not compressed: report it, and the user decides on removal. Part 6's notes lead to the corrections in the two bullets above, and show what bears on removal without proposing one.

## Mermaid Diagrams

Use Mermaid diagrams in structure-related docs for visual clarity:

- `ARCHITECTURE.md`: System overview, module dependency graph, data flow
- `FRONTEND-ARCHITECTURE.md`: Component hierarchy, state flow
- `DB-SCHEMA.md`: ER diagrams for complex relations

Keep diagrams focused — one concept per diagram. Update diagrams when the structure changes.

## Two-Layer Rule & Freshness Stamps

Docs split into two layers by maintenance cost:

- **Hand-written layer** — why, invariants, rejected alternatives, business rules: things code cannot express. Maintained by hand; rarely invalidated.
- **Derivable layer** — facts reproducible from code (schema, endpoints, field/column mappings, indexes). Never hand-maintain these. Either generate them from code, or attach a freshness stamp so staleness is machine-checkable.
- **Keep the derivable layer thin.** Agentic code search regenerates structure cheaply; a derivable doc earns its place by curation (high-level map, integration points, modeling rationale), not enumeration. A section that merely restates what code or schema already shows is a deletion candidate — a stale doc grounds the model in the wrong direction, which is worse than no doc.

Stamp convention (frontmatter at the top of the doc):

```yaml
---
verified-against: a1b2c3d   # commit hash the doc was last verified against
sources: prisma/**, src/payment/**
---
```

- `git diff --name-only <hash>..HEAD -- <globs>` empty → doc is fresh; no judgment needed.
- Non-empty → potentially stale; the diff IS the sync-check scope.
- `/docs-sync` uses stamps for incremental checking and bumps them after a confirmed sync.
- When reading a stamped doc for derivable facts, trust it only if the stamp check passes; otherwise verify against code.
- A derivable-layer doc without a stamp is a defect, not an option: include the stamp when creating one (`/init-docs` scaffolds it), and when substantially updating an unstamped one, verify its facts against code and add the stamp in the same change.

## Lazy Loading Principle

**CLAUDE.md should be lightweight.** It serves as an index, not an encyclopedia.

- CLAUDE.md contains: project overview, quick-start commands, key conventions, and `## Documentation` section with references to `docs/`
- Detailed architecture, schema rationale, API specs live in `docs/` files
- Read `docs/` files only when the current task requires that context
- This keeps the context window lean and loads knowledge on-demand

Example `## Documentation` section in CLAUDE.md:

```markdown
## Documentation

Detailed docs live in `docs/`. Read as needed:
- `docs/ARCHITECTURE.md` — System architecture and module relationships (sources: src/**)
- `docs/DB-SCHEMA.md` — Schema rationale, constraints, migration notes (sources: prisma/**)
- `docs/API-SPEC.md` — API endpoints and contracts (sources: src/**/*.controller.ts)
```

The `(sources: <glob>)` annotation makes update routing a lookup, not a judgment:
when a change touches a doc's sources glob, that doc is an update candidate.

## impl-spec Lifecycle

A spec's status decides whether it is editable. **Active specs are working documents; archived specs are frozen history.** Neither is ever synced against code drift — a spec claims what we planned, never "how the code is now" — but that is a reason not to *maintain* them as current-state docs, not a reason to preserve superseded instructions inside an active one.

- **Active (`status: active`, top level) — edit in place.** When the plan changes, rewrite the affected steps to say what you now intend. Do not append "update notes" alongside text you no longer mean. A spec carrying both the original and a correction is ambiguous to a machine, and it is read verbatim as an instruction set — it will sometimes get implemented as written. The original plan is not lost: these files are tracked, so `git log -p` is the record of what you planned at the time.
  - **Exception — steps already marked done (`[x]` or `class="done"`).** A marker asserts "implemented as written here", so editing that step's instructions makes it lie and corrupts the resume logic. Either unmark it so it gets redone, or leave it and add the change as a new step.
- **Archived (`status: done` / `superseded-by`, or under `archive/`) — never edit.** This is the record of what we decided and why, at the time. Frozen means frozen.

Durable why belongs in `ADR.md` (promote a genuine change of direction there when it meets the recording criteria above), current facts belong in `ARCHITECTURE.md` etc.

- **Born**: `/impl-plan` creates the spec with the status block defined in that skill's `## Spec Sections`, plus the snapshot NOTE — `impl-plan` owns the field list; never restate it elsewhere. The block is required for every file **created** under `docs/impl-spec/`, including specs written ad-hoc (incident response, manual planning) without the skill — a newly created spec without it is a defect, same as an unstamped derivable doc. A spec that predates a later-added field is not a defect.
- **Closed**: `/impl-execute` sets `status: done` and moves the file to `docs/impl-spec/archive/` on the conditions its Phase 3 step 1 defines — that skill owns them. A spec with unchecked steps stays `active` no matter how clean the review; it was never fully implemented.
- **Superseded**: a new spec replacing an old one marks the old file `status: superseded-by: <NNN>` and archives it.
- **Reference rule**: only top-level (active) specs participate in planning/implementation routing. `archive/` is for archaeology — intent, background, rejected alternatives — and stays valid for that purpose at any age. Never cite an archived spec as evidence of current code state.

## Documentation Maintenance

- After completing a task that changes architecture, DB schema, API, or business logic, **suggest** updating the relevant `docs/` file
- Do not auto-update docs without user approval
- When suggesting, be specific: state which file and what section needs updating
- Keep docs concise — bullet points and diagrams over prose
- `BUG-FIXES.md` is append-only until promotion: when the same root-cause pattern appears 2+ times, promote it to a durable guard via `/docs-sync` Part 5 (that command owns the target list). Promoted entries are compressed to a one-line reference — promotion doubles as compaction.

## Coexistence with Existing Files

- Standard files coexist with project-specific docs (e.g., `docs/deployment.md`, `docs/troubleshooting.md`)
- Never delete or rename existing documentation files (exceptions: moving closed impl-specs into `docs/impl-spec/archive/` per the lifecycle above, and the legacy-to-uppercase rename `/docs-sync` proposes, once the user approves it)
- If an existing file covers the same topic as a standard file (e.g., `docs/architecture-proposal.md`), note it and let the user decide whether to merge
- Decisions that meet the recording criteria in `## ADR.md — When to Record` are proposed for `ADR.md`, citing evidence outside the repo by file name and date in the entry's reason. Review history, Q&A logs, and decision-record files (`docs/reviews/` and the like) are conversation history, not docs — create none, even when a plan step lists one
