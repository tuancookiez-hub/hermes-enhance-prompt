## Enhance Prompt v0.11.3

**Recent chat stays on the chat's model.**

- With Read recent chat on, a call carrying chat text is never retried without the chat.
- Before the chat is read, and again before the score, the sparkle checks whether Hermes could send the call to another model. If it could, or that cannot be confirmed, the draft is rewritten alone and the toast says why.
- New **Allow fallback models** setting, off by default, for anyone who wants recent chat to work with fallback models too.
- The setting, README and catalog entry now say that the recent turns go out in two calls: the rewrite and the score.

If you have fallback models set up, Read recent chat stops including the chat until you turn on Allow fallback models.
