## Enhance Prompt v0.11.2

**Read recent chat no longer fails silently.**

- With the setting on, when a click could not use the chat, the toast now says why: no chat is open yet, the chat has no earlier messages, the chat could not be read (with the error), or the chosen voice is not `sharpen` or `quick`. Before, the rewrite fell back to the draft alone with no sign.
- The chat is read with the focused chat's profile, the same way the rewrite call is made.

If the toast does not mention the recent chat after an update, reload desktop plugins (Cmd/Ctrl+K, Reload desktop plugins) so the app loads the new version.

Everything from [v0.11.1](https://github.com/tuancookiez-hub/hermes-enhance-prompt/releases/tag/v0.11.1) is included.
