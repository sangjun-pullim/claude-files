---
description: Check if project CLAUDE.md and docs/ are in sync with the actual codebase
---

Audit the project's CLAUDE.md and docs/ files against the current codebase state. Do not modify files except after explicit user approval; the `verified-against` stamp bump is the only write that follows automatically from the user confirming the sync report (see Part 3).

## Part 1: CLAUDE.md Sync

1. **Stack & Dependencies**: Compare `package.json` dependencies with documented tech stack
2. **Directory Structure**: Verify documented structure matches actual `ls` output
3. **Scripts & Commands**: Confirm documented npm scripts / CLI commands actually exist
4. **New Modules**: Identify significant new files/directories not mentioned in docs
5. **Removed Items**: Flag anything documented but no longer in the codebase
6. **Environment Variables**: Check if documented env vars match `.env.example` (do not read `.env`)

## Part 2: docs/ Structure

7. **Docs Existence**: Check `docs/` folder for standard Second Brain files.
   - Report which standard files exist vs missing (PRD.md, ARCHITECTURE.md, DB-SCHEMA.md, API-SPEC.md, FRONTEND-ARCHITECTURE.md, BUSINESS-LOGIC.md, ADR.md, BUG-FIXES.md, GLOSSARY.md — flag PRD.md and GLOSSARY.md as missing only per the `second-brain` skill's required-when/creation criteria)
   - A legacy lowercase file (`decisions.md` for `ADR.md`, etc.) counts as EXISTS — report it as `EXISTS (legacy name)` and add a `git mv` rename to the uppercase name in Suggested Updates (apply only with user approval)
   - Check if CLAUDE.md has `## Documentation` section with lazy-load references to `docs/`
   - If CLAUDE.md has inline content (Architecture/DB Schema/API sections longer than 20 lines), suggest extracting each part to the `docs/` file the `second-brain` skill's file table assigns it to, and deleting only what the code or schema already shows

## Part 3: docs/ Content Sync

### Incremental mode (stamp-based — check FIRST)

Before any deep comparison: skip the files the `second-brain` skill exempts from stamping, and for the rest read the stamp it defines.

- Stamp present → run `git diff --name-only <commit>..HEAD -- <globs>`.
  - Empty diff → mark the doc **OK (stamp-verified)** and SKIP its deep comparison below.
  - Non-empty diff → deep-compare only against the changed files (the diff is the scope).
- Stamp missing → full comparison as below, and suggest adding a stamp in the report.
- After the user confirms a doc is in sync, bump its `verified-against` to current HEAD (the one allowed write).

### Full comparison

For each docs/ file not cleared by its stamp, compare its content against the actual codebase. Hand a comparison that sweeps many files to an Explore agent; do the rest directly.

8. **ARCHITECTURE.md** ↔ 실제 모듈 구조
   - 문서에 있는 모듈이 실제로 존재하는지, 새로 추가된 모듈이 누락되지 않았는지
   - 모듈 간 의존관계나 데이터 흐름 다이어그램이 현재 코드와 일치하는지
9. **DB-SCHEMA.md** ↔ `prisma/schema.prisma`, 마이그레이션, 데이터 규칙을 강제하는 서비스 코드
   - 문서에 적힌 모델/필드/관계가 실제 스키마와 일치하는지
   - 문서에 적힌 제약이 그것을 강제하는 코드와 일치하는지. 그 파일이 스탬프의 `sources`에 없으면 스탬프와 CLAUDE.md의 `(sources: …)` 표기 양쪽에 추가를 제안
   - 문서에 적힌 모델의 삭제, 필드 변경 탐지 (스키마에만 있는 모델은 드리프트가 아님)
   - 스키마의 모델/필드를 그대로 나열하기만 하는 섹션(ER 다이어그램 제외)은 삭제를 제안하고, 사용자가 삭제 여부를 정한 뒤에 스탬프를 갱신
10. **API-SPEC.md** ↔ 실제 controller/route 파일
    - 문서에 없는 새 엔드포인트, 삭제된 엔드포인트, 변경된 request/response 형식 탐지
11. **FRONTEND-ARCHITECTURE.md** ↔ 실제 컴포넌트/라우팅 구조
    - 컴포넌트 트리, 상태 관리, 라우팅 설정이 현재 코드와 일치하는지
12. **BUSINESS-LOGIC.md** ↔ 도메인 서비스/워크플로우
    - 문서화된 비즈니스 규칙이 현재 구현과 일치하는지

존재하지 않는 docs/ 파일은 건너뛴다. 드리프트 발견 시 **구체적으로 어떤 내용을 추가/수정/삭제해야 하는지** 제안한다.

## Part 4: impl-spec Lifecycle Hygiene

Audit `docs/impl-spec/` against the lifecycle in the `second-brain` skill. Specs are never synced against code drift — they record what was planned, not what exists — so this audit only checks lifecycle state, never spec content. Archived specs are frozen; active ones are working documents their owner edits directly:

1. **Status block check**: every spec (`.md` or `.html`) under `docs/impl-spec/` (top level AND `archive/`) must START with the status block that `impl-plan`'s `## Spec Sections` defines (that skill owns the field list). Missing or malformed (e.g., status written as a body bullet) → flag; propose adding it with `date` derived from `git log --diff-filter=A --follow`. Specs predating a field are not defects — flag only a missing or malformed block.
2. **Closed-but-not-archived**: for each top-level spec with `status: active`, look for completion evidence — a merged PR/commit referencing the spec number, or the spec body itself declaring 구현/완료. Evidence found → propose `status: done` + `git mv` into `docs/impl-spec/archive/` **only when `impl-execute` Phase 3 step 1's close conditions all hold — read them there, do not work from memory**. Never run the spec's Verification commands or the repo's full test command for this check (they can touch shared resources): a spec whose Verification is not shown passing on its final state, or whose final commit has no passing CI conclusion, is flagged "close via `/impl-execute`". Any `UNRESOLVED` row in the spec's Review Notes is a mechanical no: flag it as "close via `/impl-execute`". This command is not a second door to `done`. (Shelved/paused specs stay top-level as `active` with the pause noted in the body.)
3. **Archived-but-active**: files inside `archive/` whose status is still `active` → flag (must be `done` or `superseded-by`).

Report findings in the table; apply status block additions and moves only after user approval (same write policy as Part 3 stamp bumps).

## Part 5: BUG-FIXES.md Promotion

Scan `BUG-FIXES.md` for recurring patterns — 2+ entries sharing a root-cause category (e.g., same API misuse, same race condition shape, same validation gap).

For each recurring pattern, propose ONE promotion target (most durable first):
1. **Test** — a regression test that pins the behavior
2. **Lint rule / hook** — a mechanical check that blocks the pattern
3. **CLAUDE.md line** — only if not machine-checkable; must be a checkable condition per the `writing-for-agents` skill's `## Control-plane files`

For entries already covered by an existing guard, propose compaction: compress to a one-line reference (`- <date> <title> → promoted to <guard>`). Promotion doubles as compaction — this keeps the file from growing unboundedly.

Report only; apply promotions and compaction after user approval.

## Part 6: ADR.md Entry Audit

Audit `ADR.md` against the `second-brain` skill's `## ADR.md — What Stays` (that skill owns the criteria). `ADR.md` carries no stamp, so Part 3 skips it; this part is its check.

1. **Index**: the file starts with an index holding one line per number. Missing index, or a number with a body and no index line → flag, and put building the index (one line per number) in Suggested Updates, to apply before any compression or removal.
2. **Notes**, per entry with a body — what the audit saw, for the user to decide from. An entry gets every note that applies, or none; writing a note changes nothing in the file, and this command proposes no body removal.
   - `drift: <paths>` — code that contradicts a sentence of the body (a value, a name, a behavior); quote the sentence and give the code line.
   - `superseded? (whole | part): ADR-MM` — a later entry, searched for in the whole file and not only this batch, says it replaces this number or reverses its decision — all of it, or a part. Quote that sentence, and for `part` also the sentences of this entry it reverses.
   - `path not found: <path>` — a path the body names is not in the tree. When git history shows it was renamed, write `moved: <old> → <new>` instead.
   - `enforceable: <check> in <file>` — a lint rule, type, or dependency rule that does not exist yet could reject a violation.
3. **Citations**: for each entry with a `superseded? (whole)` or `path not found` note, count the places that cite its number (`grep -rE 'ADR-NN\b'` over the repo outside `docs/impl-spec/archive/`), so the user sees who would land on the index line if they remove the body.
4. **Form**, only when the arguments include `compress` — per entry with a body, read from the entry alone:
   - `OK` — the body holds nothing beyond that section's body form.
   - `COMPRESS` — it holds more. Write what would remain — the body's own sentences, with a sentence that mixed kept and excluded content rewritten to its kept part and marked `(rewritten)` — and in one line name every alternative, number, and measurement the cut text holds, or say it holds none.
   - `NO DECISION LEFT` — what would remain states no decision. Propose no compression for it.

When the file has more than 30 entries with a body, audit one batch: the ADR numbers the command's arguments name, or else the 30 lowest-numbered bodies at or above the `from:NN` argument (without it, from the first number). Report which numbers were covered, and when bodies remain above the batch, end the section with the command for the next batch (`/docs-sync from:MM`, with `compress` when this run had it). Hand the per-entry code search to an Explore agent.

Report only. After user approval, entry by entry as the user approves it: for a `moved` note, replace the old path with the new one; for a `superseded? (part)` note, correct the entry the way the skill's "An entry a later one already changed in part" bullet says; for a `drift` note, the user says which side changes — when the decision changes, follow the skill's "When a decision changes" bullet, asking for the new decision's reason when the user gave none, and when the code is wrong, leave the entry as it is and list the code fix as a follow-up item; with `compress`, a `drift`, `moved`, or `path not found` note on text the entry's `COMPRESS` row cuts takes no separate decision — approving the row settles it, and when the user says that value was the decision, it goes into what remains; apply compression when it was requested, to the body those corrections leave. When the user names an entry to remove, reduce it to its index line with the state the skill defines: `superseded by ADR-MM` for an entry with a `superseded? (whole)` note, otherwise the user's reason, asked for when they gave none. An `enforceable` note is a follow-up item this command does not apply.

## Output

```
## Docs Sync Report

### CLAUDE.md
| Category | Status | Details |
|----------|--------|---------|
| Stack | OK/DRIFT | ... |
| Structure | OK/DRIFT | ... |
| Scripts | OK/DRIFT | ... |
| New Modules | OK/DRIFT | ... |
| Removed Items | OK/DRIFT | ... |
| Env Vars | OK/DRIFT | ... |

### docs/ Structure
| File | Status | Details |
|------|--------|---------|
| ARCHITECTURE.md | EXISTS/MISSING | ... |
| DB-SCHEMA.md | EXISTS/MISSING/N/A | ... |
| ... | ... | ... |

### docs/ Content Sync
| File | Status | Drift Details |
|------|--------|---------------|
| ARCHITECTURE.md | OK (stamp-verified)/OK/DRIFT/NO STAMP | ... |
| DB-SCHEMA.md | OK (stamp-verified)/OK/DRIFT/NO STAMP | ... |
| ... | ... | ... |

### impl-spec Lifecycle
| Spec | Issue | Proposed Fix |
|------|-------|--------------|
| ... | NO STATUS BLOCK / CLOSED-NOT-ARCHIVED / ARCHIVED-ACTIVE | ... |

### BUG-FIXES.md Promotion
| Pattern (2+ entries) | Entries | Proposed Guard | Compaction |
|----------------------|---------|----------------|------------|
| ... | ... | test/lint/rule | ... |

### ADR.md Entries (covered: ADR-NN…; next: `/docs-sync from:MM` or none)
Index: OK / MISSING / no line for ADR-NN…

| ADR | Notes | Cited From | Form (with `compress`) | What Remains (with `compress`) |
|-----|-------|------------|------------------------|--------------------------------|
| ... | drift / superseded? (whole or part) / path not found / moved / enforceable, or — | N places or — | OK / COMPRESS / NO DECISION LEFT | ... |

### Suggested Updates
- (file path, section, and specific change needed)
- (stamp additions/bumps for confirmed docs)
```

If no CLAUDE.md exists at project root, offer to create one by scanning the codebase.

$ARGUMENTS
