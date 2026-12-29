# Changelog

## [0.11.3] — 2026-12-29

### Fixed
- **Recent chat stays on the chat's model.** With Read recent chat on, a failed call was retried without the chat, still carrying its last turns, and Hermes could also send the call to a fallback model. A call with chat text is now never retried without the chat. Before the chat is read, and again before the score, the sparkle checks that Hermes has no other route for the call. If it has one, or that cannot be confirmed, the draft is rewritten alone and the toast says why.

### Added
- **Allow fallback models** setting, off by default. Turn it on to let the recent turns also go to your fallback models or a model set under `auxiliary.enhance_prompt`.

### Changed
- The setting, README and catalog entry now say that the recent turns go out in two calls, the rewrite and the score.
- Removed the leftover mention of the Extend button, which went away in 0.10.0.

## [0.11.2] — 2026-12-18

### Fixed
- **Read recent chat no longer fails silently.** With the setting on, when a click could not use the chat, the toast now says why: no chat is open yet, the chat has no earlier messages, the chat could not be read (with the error), or the chosen voice is not `sharpen` or `quick`. Before, the rewrite fell back to the draft alone with no sign.
- The chat is read with the focused chat's profile, the same way the rewrite call is made.

## [0.11.1] — 2026-12-18

### Changed
- **Sharpen no longer shrinks open-ended tasks.** For a draft that asks to make, add or improve something and leaves the quality open (a look, an effect, a design, a piece of writing), the rewrite keeps the goal as written and says what a finished version of that one thing includes. It asks the agent to look at the result as a user would and improve what looks weak. It no longer rules out parts of the thing itself; it only rules out changes to something else, such as gameplay or an API. Bug fixes, renames and questions stay narrow.

### Why
In a test on "add rain to the game", the 0.11.0 rewrite said to add streaks and "do not add" splashes or a darker sky, and in one of two trials the plain short draft produced the better rain.

### Not yet measured
This was checked on the rewritten prompt only (three drafts, one run each): the rain rewrite now asks for splashes and scene darkening, and the bug-fix rewrite stayed a bug fix. Whether agents produce better results from it has not been tested. Open-ended rewrites are about 50% longer.

## [0.11.0] — 2026-12-17

### Added
- **Read recent chat** setting, off by default. When on, the sparkle reads the focused chat and sends its last three turns with the draft: what you typed and the agent's replies, shortened, with no tool output, attached files or hidden notes. The rewrite then names what "this" and "it" refer to and carries over what you already decided. The text goes only to the same model call as the draft. It applies to the `sharpen` and `quick` voices. `/enhance` and the `enhance_prompt` tool never read the chat.
- The toast says when a rewrite read the recent chat, and the score is told what the rewriter saw, so details taken from the chat do not count as invented.

### Measured
Replay on real prompts. From 240 typed prompts in 42 Hermes chats, a model found 29 that the agent had misread, judging by the user's next message. Each was rewritten with and without the recent chat (Sonnet writing, Sonnet judging against what the user turned out to want).
- With the recent chat, the rewrite asked for the right thing in 6 and flagged the misread point for the user in 9 more: 15 of 29. Without it: 5 fixed, 2 flagged, 3 not judged, out of 29.
- On the 7 misreads whose answer was already in the conversation: 5 of 7 with the chat, 1 of 7 without.
- It still makes clear prompts bigger. On 8 prompts the agent had understood, the rewrite with the chat asked for more work in 6 and different work in 2. Skip the sparkle on quick replies and questions.
- Limits: graded by a model, not re-run in fresh sessions, and 8 is a small sample.

## [0.10.0] — 2026-12-17

### Changed
- **One click.** The sparkle rewrites the draft once, with the sharpen instructions that used to be the third click. The Clarify and Detail stages and the Extend button are gone. Clicking again rewrites the current draft once more, and Revert restores what you typed.
- **`sharpen` and `quick` voices.** `sharpen` is the new default. `quick` is the short goal line and numbered brief that used to be the first click. A saved `brief` voice now sharpens; pick `quick` to keep the old first-click result. `/enhance` and the `enhance_prompt` tool follow the same setting.
- The rewrite no longer guesses where a named thing lives or what kind of thing it is. It asks the agent to find out first.

### Measured
End-to-end test of the default rewrite. A fresh Claude Sonnet agent did 8 small coding tasks from the short draft and from the enhanced prompt (written by Opus), 5 runs per side, 80 runs in all. Tests the agent never saw graded the result. The enhanced side's cost and time include the rewrite call.
- The code was not more correct. The asked-for fix passed in 35 of 35 enhanced runs and 34 of 35 raw runs. These tasks are small enough that the agent solves them from a short draft.
- The report was better backed. On a 0 to 2 scale for evidence shown (a command with its output, or before and after numbers), enhanced runs averaged 1.89 and raw runs 0.97. Enhanced runs added or changed a test in 33 of 40 runs, raw runs in 20 of 40. A blind judge (Opus, each pair in both orders) preferred the enhanced result in 31 of 40 pairs and the raw result in 7.
- It costs more. Mean cost per task went from $0.028 to $0.052 (1.9 times; the rewrite call is $0.007 of that), output tokens rose 2.1 times and time 2.7 times. The rewrite call itself took 3 to 6 seconds.
- Side effect on Windows: in 20 of 40 enhanced runs the agent edited files with a shell script instead of its edit tool, which rewrote those files' line endings. No raw run did.
- Limits: small repos, one agent model, one machine, and a model as the judge.

## [0.9.0] — 2026-12-17

### Changed
- **The third click sharpens instead of planning.** Stage 3 used to turn the draft into a phased plan with milestones, which made every prompt longer. It now rewrites the prompt deeper, not bigger: what a top professional would do that you didn't ask for, the raw material they'd start from, their methods, and an outside check that the result is right. Choices an experiment can settle go to the agent; taste and product choices are listed under `Decide:`. Stage 3 replaces the draft instead of appending, and clicking again (or Extend) sharpens it again. Adapted from pstack's `sharpen` skill (cursor/plugins, MIT).
- **The brief rewrite is plainer and more careful.** It drops the role line and the bold section labels, asks for a "Done when" with real evidence, and adds an "Avoid" list only for mistakes the task invites. Words like "this" or "the plugin" stay as written, since the agent can see what they point at. A draft that could mean two things ends with one `Assumed: ... If you meant ..., say so.` line.
- **The score grades the rewrite against your draft.** The criteria are now clarity, specificity, actionability, verifiability and faithfulness. Structure is gone, because it rewarded headings and length. Faithfulness marks down padding and scope you did not ask for.
- Every instruction now lives in `prompts.py`. `python tools/sync_prompts.py` copies them into `desktop/plugin.js`, and `tests/test_voices.py` fails while the two differ. Before this only the voices were checked.

### Measured
Blind A/B on 16 real drafts from Hermes chats. Opus wrote each rewrite with the old and new instructions, and Sonnet judged each pair twice with the order swapped.
- Stage 1: the new rewrite won 30 of 32 judgments. It won both orders on 14 drafts, lost both on none, and split on 2. Median length went from 799 to 556 characters.
- Stage 3 (sharpen against the old phased plan): the new prompt won 28 of 32 judgments. It won both orders on 12 drafts, lost both on none, and split on 4. Median length went from 3,249 to 1,431 characters.
- The score is still a weak signal. On drafts where the judge's pick held in both orders, the old scorer ranked the two rewrites the other way round every time (0 of 12). The new scorer agreed with the judge on 5 of 10, which is no better than chance. Read it as a rough guide, not a verdict.

## [0.8.1] — 2026-12-07

### Fixed
- Long rewrites from the sparkle were cut off. Each Desktop call was capped at 1,024 tokens (1,200 for a voice), and a reasoning model such as Opus spends part of that on thinking, so a detailed brief stopped partway with no error. The cap is now 4,096 tokens for every stage and for Extend. `/enhance` and the tool were not affected.
- A rewrite that comes close to the cap now says it may be cut off and points to Extend and Revert. `llm.oneshot` returns only text, so the plugin cannot tell for certain.

## [0.8.0] — 2026-11-12

### Added
- **Voice** and **Custom voice** settings under Settings > Plugins > enhance-prompt. The first click, `/enhance` and the `enhance_prompt` tool rewrite in the chosen voice: `brief` (the original rewrite, still the default), `structured`, `concise`, `detailed`, `questions`, `verify`, or your own words. Stages 2 and 3 and the score are unchanged. This folds the voices from the separate Prompt Lab plugin into this one, as the catalog review asked.
- Command palette entry **Enhance prompt: choose voice** opens the settings page.
- Desktop tests (`node --test tests/desktop.test.mjs`) and voice tests, including one that fails if the Desktop and Python instructions drift apart. CI runs all of them.

### Fixed
- `/enhance` and the `enhance_prompt` tool timed out on reasoning models such as `tencent/hy4`, even for a short draft. Rewrites now run on an `enhance_prompt` auxiliary task with reasoning off by default and a 90 s timeout. The Desktop sparkle names the same task, so a new chat with no model of its own uses it too, and a chat the gateway no longer knows is retried without it.

### Changed
- Requires Hermes 0.23.0 or newer, for the plugin settings form and its change event.

## [0.7.0] — 2026-11-03

### Fixed
- `enhance_prompt` and `/enhance` actually run: ctx is bound at registration, so the `handler(args, **kwargs)` and `handler(raw_args)` call shapes core uses no longer raise. Covered by `tests/test_register.py`, which calls both the way core does.
- The timer and the keybind: the default is now `mod+shift+e` (`cmd+k` never matched, and `mod+k` lost to the command palette).

### Changed
- The Desktop sparkle and the score call `llm.oneshot` instead of creating hidden, tool-capable sessions and polling history. No session leaks, no tool side effects, no approval prompts in a session you cannot see.
- Dropped the Enhance model setting, and with it the `llm.model_override` capability: `llm.oneshot` takes the model from the focused session, which the capability does not gate. The sparkle now always uses the chat's model.
- Removed the polling backoff, history readers and quote wrappers that only served the session path.

## [0.6.0] — 2026-11-03

### Fixed
- Score sits inside the sparkle button again, so the tight composer row cannot clip it. The breakdown moved to the hover title.
- Stage and backup state reset when you switch chats. A revert can no longer write the previous chat's draft into the new one.
- Hidden rewrite and scoring sessions are closed after each read instead of staying live on the gateway.
- The model setting is cached for 15s instead of re-listing the whole plugin hub on every click.

### Changed
- Plugin description matches current behaviour.

## [0.5.0] — 2026-11-03

### Changed
- Composer read/write uses `host.composer` instead of querying app markup. Required for catalog admission.
- **Enhance model** setting (`auto` or a model id) in Settings → Plugins. `auto` uses the chat's current model. A pinned id is passed to the hidden session and to `/enhance`.
- Install is one `hermes plugins install`. The sparkle ships inside the package.

### Fixed
- Agent `ctx.llm.complete` call matched the current host API (messages list, `.text` result). The old `system=` keyword no longer exists.
- Stray pipe characters removed from the rewrite prompt.

## [0.4.1] — 2026-09-05

### Fixed
- **Critical: Python `strip_wrappers` regex was corrupting model output.** The `_CHANNEL` pattern used ASCII `|` (U+007C) but real channel tags use fullwidth `｜` (U+FF5C). The broken regex matched partial substrings inside real content, mangling the brief. Replaced with a proper fullwidth pattern matching the JS implementation. Added regression test (`test_strip_wrappers_fullwidth_channel_tags`).
- **Stale `__version__`** in `__init__.py` bumped from 0.2.0 to 0.4.0.
- **Stale `MAX_LEN = 1000` constant removed** — it was unused dead code.
- **Stale SYSTEM prompt line** "Aim for 600–2400 characters" replaced with the no-cap rule.
- **Stale comments** in `plugin.js` referencing "2000 char cap" / "4000 char cap" / "force 2x cap" all removed — no caps exist.
- **Duplicate `run` function removed.** It was unreachable in practice because the sparkle button calls `advance`; its only path was a one-time stage 0→1 advance that `advance` already handles.
- **Duplicate `clipped` reference removed.** The dead `run` referenced a non-existent `clipped` variable — would have thrown at runtime if it had been called.
- **`scaleTo100(parts, raw)` had an unused second parameter**; removed.

### Changed
- **`run` and `stageRun` consolidated into `advance`.** One function handles all three stages. `stageRun` no longer exists; the dead code path is gone.
- **`STAGE_HINT` is now a lookup table** keyed by stage number (`{1: ..., 2: ..., 3: ...}`) instead of three `STAGE_HINT_X` constants. `STAGE_MAX_TOKENS` is the same pattern for the soft max_tokens hint. `STAGE_TOST` renamed to `STAGE_TOAST` (typo fix).
- **Tooltip wording** updated to match the new "advance" semantics and remove stale "2000 chars" references.
- **`onClick` for the sparkle button** simplified: `enhancing ? cancel : advance` (no more `run` branch).
- **`clickSparkle` helper uses a Set** of aria-labels for cleaner matching.

### Cleaned
- 907 lines → ~800 lines. Pure refactor; same external behavior, just no dead code.
- All Python tests pass (4 existing + 1 new regression test for the channel regex).
- `ruff check .` clean.
- `node --check plugin.js` clean.
- Live plugin synced: `AppData\Local\hermes\desktop-plugins\enhance-prompt\plugin.js` MD5 matches repo.

## [0.4.0] — 2026-09-05

### Added
- **Stage-by-stage enhancement** — each pass is a distinct *transformation* of the input, not just a longer version. The model is given a stage-specific system hint that tells it what shape to produce:
  - **Stage 1 (Clarify):** goal line + 3-5 numbered requirements. Readable in 30 seconds.
  - **Stage 2 (Detail):** each requirement broken into a sub-task with tool, context, and deliverable. An executable task list.
  - **Stage 3 (Horizon):** the task list reframed as a phased project with milestones, dependencies, and success criteria per phase. Long-horizon, resumable from any checkpoint.
- The sparkle button advances through these stages. The first click runs Stage 1; the second runs Stage 2; the third runs Stage 3. Stage 3+ keeps the same horizon framing.
- Each stage gets its own system message in the hidden session.

### Changed
- **No hard output cap.** The previous truncation at 2,000 / 4,000 / 6,000 chars has been removed. If the model produces 18,000 chars, the user sees 18,000 chars. The cap is now only a soft hint passed as `max_tokens` to the model — the model writes the brief it thinks is needed. The Python tool defaults to `max_chars=0` (no cap). The stage caps (3,000 / 6,000 / 10,000) are soft targets for the model's token budget only.
- Tooltips describe the stage action: "Stage 2: break into detailed task list" / "Stage 3: convert to phased plan".
- Toast messages include the character count: "(12,450 chars)" so the user can see how much was produced.
- The `extend` function is reworked: it re-runs the current stage at the same depth and appends the result, rather than being a separate "force 2x cap" button.

## [0.3.2] — 2026-09-04

### Changed
- **First-pass cap raised** from 1200 → **2000 chars** (`MAX_LEN × 2 = 1000 × 2`).
- **Extend cap raised** from 2400 → **4000 chars**. The explicit ↓ button now always writes up to 4000 chars.
- **Stage-by-stage enhance** — the sparkle button is now stage-aware. Each click after the first one advances the rewrite one stage deeper. Replaces the old "sparkle = revert" behavior. Revert is now a separate `x` icon button next to the extend arrow, so the user can always throw the rewrite away.
- Stages use a `---` separator between appended sections so the original brief and the deeper rewrite are visually distinct.

### UX
- Sparkle icon changes from `sparkle` to `arrow-right` once an enhanced version is in place, so the user can see at a glance that the next click advances rather than re-does.
- A small toast on each stage says "Stage 2 appended." / "Stage 3 appended." so the user can track progress.
- Tooltip reads "Stage 2: deepen (4000 chars)" / "Stage 3: refine (4000 chars)" depending on the current stage.

## [0.3.1] — 2026-09-04

### Fixed
- **Prompt truncation:** the hard 1200-char client-side cap was cutting off substantive briefs. Raised the default cap to 8000 chars and the Python `max_tokens` budget to 8192. The model is no longer told to artificially stop at 1200.

### Added
- **Extend button** (`↓` arrow) — appears beside the undo/discard icon after a successful enhance. Click it to re-run the rewrite at 2400-char cap and append the result to the current draft. Lets the user get a longer, more detailed brief without losing the first pass.

## [0.3.0] — 2026-09-03

### Changed
- **Scorer:** G-EVAL (LLM-as-judge) replaces the 40-baseline heuristic. After enhance, the same active model scores the rewrite 1–5 on Clarity, Specificity, Actionability, Structure, Concreteness (25 max → 100). Dropped.
- Score badge shows only the after-number while a spinner (`…`) appears while the before-score is pending.
- Hover tooltip shows the full 5-dimension breakdown.
- `score()` removed; `ACTION_VERBS` set removed.

## [0.2.0] — 2026-09-02

### Added
- Layered rewrite: short inputs → tight numbered list; substantive inputs → Goal / Role / Scope / Requirements / Deliverable / Quality gates / Anti-patterns (only sections that apply).
- Quality score on the sparkle button as `before→after` (heuristic 0–100).
- Agent-side `/enhance` slash command + `enhance_prompt` tool (`__init__.py` + `prompts.py`).
- Real Ctrl/Cmd+K keybind via `KEYBINDS_AREA`.
- README hero + demo GIF/MP4.

### Changed
- Poll backoff 1.2s → 3s (90s cap).
- Empty / identical rewrites auto-revert with a toast.
- Truncation at 1200 chars warns instead of failing silently.
- `writeDraft` **selects all** then inserts — replace, not append.

### Fixed
- Import `jsx` from `react/jsx-runtime` and React hooks from `react` (SDK only exports `useValue`).
- Revert no longer pastes the original on top of the enhanced draft.
- Score lives inside the sparkle button (composer `actions` slot clips siblings).
- `/enhance` slash command declares `args_hint="<prompt text>"`.

## [0.1.0] — 2026-09-02

### Added
- Sparkle beside Send that rewrites the composer draft without sending.
- Numbered-list rewrite (goal line + `1. 2. 3.`).
