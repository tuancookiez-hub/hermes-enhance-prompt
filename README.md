# Hermes Enhance Prompt

[![MIT License](https://img.shields.io/github/license/tuancookiez-hub/hermes-enhance-prompt)](LICENSE)
[![JavaScript](https://img.shields.io/github/languages/top/tuancookiez-hub/hermes-enhance-prompt)](https://github.com/tuancookiez-hub/hermes-enhance-prompt/search?l=javascript)
[![Hermes plugin](https://img.shields.io/badge/Hermes-plugin-7C3AED)](https://hermes-agent.nousresearch.com)
[![Release](https://img.shields.io/github/v/release/tuancookiez-hub/hermes-enhance-prompt)](https://github.com/tuancookiez-hub/hermes-enhance-prompt/releases/latest)
[![last commit](https://img.shields.io/github/last-commit/tuancookiez-hub/hermes-enhance-prompt/main)](https://github.com/tuancookiez-hub/hermes-enhance-prompt/commits/main)
[![check](https://img.shields.io/github/actions/workflow/status/tuancookiez-hub/hermes-enhance-prompt/check.yml?branch=main)](https://github.com/tuancookiez-hub/hermes-enhance-prompt/actions/workflows/check.yml)

![Hero banner](assets/hero-banner.png)

Sparkle beside Send on [Hermes Desktop](https://hermes-agent.nousresearch.com). Click it to rewrite the composer draft. It does **not** send the message.

- Messy draft → sparkle → a sharper prompt, in one click
- A score out of 100 appears on the button after a rewrite (a rough guide)
- Click the discard icon to revert (replaces the draft, does not append)
- Click while spinning to cancel the wait
- Cmd/Ctrl+Shift+E → **Enhance prompt**

Runs one stateless model call on your **current chat's model**. Same language as the original. Does not invent tech you did not name. Does not answer the question. It rewrites it.

## One click

The sparkle rewrites the draft once, deeper, not bigger. The rewrite asks for what a top professional would do, the raw material they would start from, their methods, and an outside check that the result is right. Choices an experiment can settle go to the agent; taste and product choices are listed under `Decide:` for you. Read it before you send: it states any guess as `Assumed: ...`, and you can fix a wrong guess in the composer.

Click again to rewrite the current draft once more. The discard icon restores what you typed. For a light cleanup instead, pick the `quick` voice.

## Read recent chat (optional, off by default)

A draft typed in the middle of a chat often says "this" or "it". With only the draft, the rewrite has to guess what you mean. Turn on **Read recent chat** under Settings > Plugins > enhance-prompt and the sparkle sends the last three turns of the chat you are in with the draft: what you typed and the agent's replies, shortened. Tool output, attached files and hidden notes are left out. The rewrite then names what you are pointing at and carries over what you already decided.

- The turns are sent twice per click: in the rewrite call and in the short score call after it. Both run on the model your chat already uses (for a Mixture of Agents chat, its aggregator). The plugin does not store them.
- **Allow fallback models** (off by default) is a separate choice. While it is off, the sparkle asks Hermes before each of the two calls whether it could go to another model: fallback models, a route under `auxiliary.enhance_prompt`, or no main provider chosen. If it could, or if that cannot be confirmed, the chat is not read, the draft is rewritten alone and the toast says why. If a call with chat text fails, it is never retried without the chat.
- With **Allow fallback models** on, the turns may go to those other models when Hermes uses them.
- It applies to the `sharpen` and `quick` voices. The other voices, `/enhance` and the `enhance_prompt` tool never read the chat.
- Each click costs roughly 500 to 1,300 more input tokens.

On 29 real prompts that an agent had misread, the rewrite fixed or flagged the misread point in 15 with the recent chat and in 7 without it.

The score grades the rewrite against your original draft on clarity, specificity, actionability, verifiability and faithfulness. Padding and invented scope lower it.

## Demo

![Enhance Prompt demo](assets/demo-enhance-prompt.gif)

A few words become a sharper prompt. Nothing is sent until you press Send.

Full film (2 min 20 s): [assets/demo-enhance-prompt.mp4](assets/demo-enhance-prompt.mp4). It shows three real tasks run twice, once from the short draft and once from the sharpened prompt, the reports side by side, what sharpen adds to the prompt, Read recent chat, Revert and what it costs.

### What the tests showed

Eight small coding tasks, five runs per side, same model, hidden checks:

| | Short draft | Sharpened |
|---|---|---|
| The asked-for fix passed | 34 of 35 | 35 of 35 |
| Runs that added or updated a test | 20 of 40 | 33 of 40 |
| Proof shown in the report (0 to 2) | 0.97 | 1.89 |
| Blind judge preferred the result (40 pairs) | 7 | 31 |
| Mean cost per task, rewrite included | 2.8¢ | 5.2¢ |

On the two vaguer tasks, the sharpened runs followed the rule in the README for the invoice total (5 of 5 against 4 of 5), and measured "why is search so slow" (5 of 5 against 3 of 5). On small tasks the fix was usually right either way; what sharpen buys is proof, tests and fewer surprises. Limits: small repos, one model, a model judge.

---

## What the rewrite looks like

A goal line, then numbered steps. A longer draft gets a brief with only the parts that apply:

1. Context
2. Scope (IN / OUT)
3. Requirements (3–7 numbered, each one action)
4. Deliverable
5. Done when: the evidence that proves it
6. Avoid: mistakes this task invites

A draft that could mean two things gets one closing line: `Assumed: ... If you meant ..., say so.` Words like "this" or "the plugin" stay as written, since the agent can see what they point at.

---

## Pick a voice

Open Settings > Plugins > enhance-prompt and choose a **Voice**, or use the command palette entry **Enhance prompt: choose voice**. The voice shapes the sparkle, `/enhance` and the `enhance_prompt` tool. A save applies to the next click with no restart, and each profile keeps its own choice.

| Voice | What a click gives you |
|---|---|
| `sharpen` (default) | The deeper prompt described above |
| `quick` | A short goal line and three to five numbered requirements |
| `structured` | Goal, Context, Steps, Constraints and Done when headings |
| `concise` | One short, direct paragraph |
| `detailed` | A full brief with requirements and edge cases |
| `questions` | The request, then what the agent should ask you before starting, instead of guessing |
| `verify` | The request, then the proof the agent must show before calling the work done |
| `custom` | Your own words from **Custom voice** |

The same request, from real runs on `tencent/hy4`:

**questions**

```text
Fix the CSV export so it does not drop the last row, and do not change the API.

Before you start, ask me:
- Which CSV export is meant?
- Should the existing API behavior stay exactly as it is?
```

**verify**

```text
Fix the CSV export so it no longer drops the last row, and do not change the API.

Prove it:
- Reproduce the missing last row before the fix.
- Show a test that fails before the change and passes after.
- Show the CSV export output includes the last row.
- Show the API remains unchanged.
```

Every voice keeps the language of your request, your names and details, and any `@file` references or `/commands`, and adds no features you didn't ask for. An empty custom voice falls back to `sharpen`.

## Install

```
hermes plugins install tuancookiez-hub/hermes-enhance-prompt
hermes plugins enable enhance-prompt
```

One package covers both halves. The sparkle loads from `desktop/plugin.js` inside the install. Reload desktop plugins (Cmd/Ctrl+K → Reload desktop plugins) if the button is missing.

## Which model it uses

The model of the chat you are in. To use another one for a single draft, switch the chat model before clicking — there is no separate setting to keep in sync.

In a new chat, and for `/enhance` and the `enhance_prompt` tool, it runs on the `enhance_prompt` auxiliary task, which uses your main model with reasoning off, because long reasoning made short rewrites time out on `tencent/hy4`. Change that under `auxiliary.enhance_prompt` in `config.yaml`.

## Disclosure

Each sparkle click runs **one stateless `llm.oneshot` call** on your gateway, using the current chat's model. With **Read recent chat** on (off by default), the click first reads the focused chat with `session.history` and includes its last three turns in that call and in the score call. They go only to the chat's model unless you also turn on **Allow fallback models**. It is not an agent turn: no tools run and nothing lands in a session you cannot see, so a draft that reads like a task cannot make it execute anything. The score is a second short call after each rewrite. Cancel stops the wait; the in-flight call may still finish. The plugin sends nothing to a third party, does not send the composer message, stores no credentials, has no telemetry and no self-update. Drafts under 8 characters are ignored.

Your voice choice is saved in `config.yaml` under `plugins.entries.enhance-prompt.settings`. With a voice other than `sharpen` or `quick`, only your draft and that voice's instructions are sent. Reading the setting is a local call to your own gateway (`plugins.manage list`), cached until you save.

## License

MIT — see `LICENSE`.

## Support

<a href="https://ko-fi.com/tuandev"><img src="https://raw.githubusercontent.com/tuancookiez-hub/.github/main/assets/kofi.png" width="640" alt="Buy me a coffee: scan the code or click to open ko-fi.com/tuandev"></a>
