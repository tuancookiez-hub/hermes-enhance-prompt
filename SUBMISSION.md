# Add enhance-prompt to the plugin catalog

## What it does

A sparkle beside Send rewrites the composer draft into a sharper prompt without sending it, in one click. Revert puts the original back. An optional setting, off by default, lets the rewrite and its score read the last three turns of the focused chat. A second setting, also off by default, is needed before those turns may go to a fallback model. `/enhance` and the `enhance_prompt` tool do the same rewrite from the agent.

## Hermes surfaces used

- Desktop `COMPOSER_AREAS.actions`, palette, and a keybind (`mod+shift+e`). Draft read/write is `host.composer.getDraft` / `setDraft`. No app DOM queries.
- `llm.oneshot` for the rewrite, and a second short `llm.oneshot` for the score, both with `session_id` set to the focused session so they take its model. Stateless: no agent turn, no tools. History goes only with **Read recent chat** on, in both calls.
- `ctx.register_rpc(chat_route)`: tells the sparkle whether a call could leave the chat's model, so it can leave the history out.
- Agent: `ctx.register_tool(enhance_prompt)` and `ctx.register_command(enhance)`, with ctx bound at registration so the `handler(args, **kwargs)` / `handler(raw_args)` call shapes core uses work. Completions go through `ctx.llm.complete`.

## Risky behaviour

- Spends the user's model credits: one call per click, plus one for the score.
- Uses the chat's current model and overrides nothing, so no `llm.model_override` consent is needed.
- No credentials, no third-party network, no filesystem writes, no telemetry, no self-update. It never sends the composer message.

## Validation

- [ ] `hermes plugins validate . --install-deps` passes at the pinned SHA


## PR

https://github.com/NousResearch/hermes-agent/pull/148095
