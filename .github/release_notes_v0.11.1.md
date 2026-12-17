## Enhance Prompt v0.11.1

**Sharpen no longer shrinks open-ended tasks.**

For a draft that asks to make, add or improve something and leaves the quality open (a look, an effect, a design, a piece of writing), the rewrite now keeps the goal as written and says what a finished version of that one thing includes. It asks the agent to look at the result as a user would and improve what looks weak. It rules out only changes to something else, such as gameplay or an API. Bug fixes, renames and questions stay narrow.

Why: in a test on "add rain to the game", the 0.11.0 rewrite asked for streaks and said not to add splashes or a darker sky, and in one of two trials the plain short draft produced the better rain.

Not yet measured: this was checked on the rewritten prompt only (three drafts, one run each). Whether agents produce better results from it has not been tested. Open-ended rewrites are about 50% longer.

Everything from [v0.11.0](https://github.com/tuancookiez-hub/hermes-enhance-prompt/releases/tag/v0.11.0) is included.
