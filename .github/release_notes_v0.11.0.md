## Enhance Prompt v0.11.0

One click sharpens the draft. Revert puts your original back.

### What's new since 0.7.0
- **One click sharpens the draft.** Same few words come back as a brief that names what to check and what proof to show. It replaces the old three-click flow (clarifier, task list, phased plan) — no more stages.
- **Revert** restores your original draft in one click.
- **`quick` voice** for a light cleanup; `sharpen` is the default voice.
- **Optional "Read recent chat" setting** (off by default). When on, the click reads the last three turns of the focused chat so "this" and "it" are named. The text goes only to the same model call as the draft; `/enhance` and the tool never read the chat.
- **Score checks faithfulness**: the rewrite is graded against your original draft; invented scope lowers the score.
- **Plainer rewrite**: no role line or bold labels; `Assumed:` for guesses, `Decide:` for taste choices.

### What the tests showed (8 small coding tasks, 5 runs per side, same model)
- Asked-for fix passed: 34/35 short draft → 35/35 sharpened
- Runs that added or updated a test: 20/40 → 33/40
- Proof shown in the report (0–2): 0.97 → 1.89
- Blind judge preferred the result (40 pairs): 7 → 31
- Mean cost per task including the rewrite: 2.8¢ → 5.2¢
- On 29 real prompts an agent had misread: fixed or flagged 15 with recent chat, 7 without.

### Demo
The 2 min 20 s film shows three real tasks run from the short draft and the sharpened prompt with the results side by side: `assets/demo-enhance-prompt.mp4`.

MIT.
