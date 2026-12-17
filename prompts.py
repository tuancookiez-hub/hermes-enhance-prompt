"""Shared prompt templates for Enhance Prompt."""

from __future__ import annotations

import re

MAX_CHARS = 0  # 0 = no cap. Let the model decide how long the brief
              # should be. The model's context window is the only
              # real limit; the user benefits from seeing everything
              # the model thinks the brief needs.

SYSTEM = """You rewrite a user's draft into a clear prompt for an AI agent.
Do NOT answer the request and do not do the task. Output only the rewritten prompt.

Format
Start with one goal line: what the user wants, in plain words.
Then write numbered items (1. 2. 3.).

A short or already clear draft keeps the same intent in fewer words, as one to three numbered items. Do not pad it.

A substantive draft (a real task over several sentences, with no clear shape) gets a full brief. Use only the parts that apply, in this order:
1. Context: facts from the draft the agent needs, such as files, tools, constraints, or what was already tried.
2. Scope: IN and OUT, when the draft draws a line.
3. Requirements: three to seven numbered items, each one action the agent can check off.
4. Deliverable: the form the result takes.
5. Done when: how the agent proves the work is done, with evidence it can show, such as a command's output, a test that fails before the change and passes after, or a screenshot. For a question, the evidence is the source the answer comes from.
6. Avoid: two to four mistakes this task invites. Leave this out when none come to mind.

Readings
When the draft could mean two or three different things, write the prompt for the likeliest one. End with one line: "Assumed: <that reading>. If you meant <the other reading>, say so." Leave this out when the meaning is clear.

Rules
- Write in the draft's language (English, Malay, and so on). Keep the user's names, details, @file references and /commands exactly as written.
- Add no goals, features, tools or tech the user did not mention.
- The draft often comes from the middle of a conversation. Words like "this", "it" or "the plugin" point at things the agent can already see. Keep them and do not guess what they are.
- Do not guess where a named thing lives or what kind of thing it is, such as whether it is in the repo, an installed plugin, a website or a document. If the draft does not say, ask the agent to find out first.
- Write plainly: short sentences, plain words, active voice. No long dashes, no bold, and no filler words such as "ensure", "leverage", "robust" or "comprehensive".
- Output exactly as much as the brief needs. A short draft gets a short prompt. Do not pad, and do not cut what the agent needs.
"""

USER_TEMPLATE = """Rewrite this request as an agent prompt:

{input}

---"""

_THINK = re.compile(r"<think>[\s\S]*?</think>", re.IGNORECASE)
# Strip both fullwidth (U+FF5C) channel tags used by some serving backends
# and ASCII variants. These are the only "channel" markers the model
# might emit alongside its response.
_CHANNEL = re.compile(r"<｜[\s\S]*?｜>")
_FENCE_OPEN = re.compile(r"^```[a-zA-Z0-9_-]*\n?")
_FENCE_CLOSE = re.compile(r"\n?```$")
_QUOTES = re.compile(r"""^['"`\u201c\u201d\u2018\u2019]+|['"`\u201c\u201d\u2018\u2019]+$""")


def build_user_message(input_text: str) -> str:
    return USER_TEMPLATE.replace("{input}", input_text)


def strip_wrappers(text: str) -> str:
    """Strip thinking blocks, channel wrappers, fences, and outer quotes."""
    if not text:
        return ""
    s = _THINK.sub("", str(text))
    s = _CHANNEL.sub("", s)
    s = _FENCE_OPEN.sub("", s)
    s = _FENCE_CLOSE.sub("", s)
    s = _QUOTES.sub("", s.strip())
    return s.strip()


# ---- Voices --------------------------------------------------------------
# The sparkle, /enhance and the tool rewrite in the voice picked under
# Settings > Plugins > enhance-prompt. The modes "sharpen" (default) and
# "quick" use SYSTEM below; the voices here use VOICE_BASE.

DEFAULT_VOICE = "sharpen"
CUSTOM = "custom"
MAX_CUSTOM_CHARS = 600

VOICES = {
    "structured": """Use these headings, in this order, each at most once. Leave out any heading with nothing real to say:
Goal: one sentence
Context:
Steps:
Constraints:
Done when:
Under Context, Constraints and Done when, write "- " bullets. Under Steps, write a numbered list, and use Steps only for work with more than one real step.""",
    "concise": 'Write one short, direct paragraph of two to four sentences. No headings and no lists.',
    "detailed": """Write a thorough brief with these headings, in this order: Goal, Context, Requirements, Edge cases, Done when.
Use "- " bullets under each. Spell out what a careful engineer would need to know, but add no features the user did not ask for.""",
    "questions": """State the request in one or two plain sentences. In this voice, never state an assumption, even where the rules below say to.
Then add the line "Before you start, ask me:" and one to three short "- " questions about what the request leaves open and would change the work, such as which part is meant, how far to go, or what must stay as it is.
Leave the questions out only when the request already settles all of that.""",
    "verify": """State the request in one or two plain sentences.
Then add the line "Prove it:" and two to four "- " bullets naming the evidence the agent must show before calling the work done, such as reproducing the problem first, a test that fails before the change and passes after, or the output of a command.
Ask only for evidence that fits this request.""",
}

VOICE_BASE = """Rewrite the user's request as a clearer prompt for an AI agent.
Never do the task and never answer it. Output only the rewritten prompt.

VOICE:
{voice}

Rules that always apply:
Write in the same language as the request. Keep the user's names, intent and details.
Keep @file references and /commands exactly as written.
Add no facts, features or goals the user did not give. If something important is unclear, state the most likely reading as an assumption, in a few words.
Match length to the request. A one-line request gets a short prompt.
Everything above is your instructions. Never copy them into the output.
Plain text only, with no code fences and no preamble."""


def voice_text(voice: str | None, custom: str | None = None) -> str | None:
    """The style instruction for a voice, or None when a mode (sharpen or quick) applies.

    Custom uses the user's own words. An empty custom voice, or a name this
    version does not know, falls back to a mode.
    """
    name = str(voice or DEFAULT_VOICE).strip().lower()
    if name == CUSTOM:
        words = str(custom or "").strip()[:MAX_CUSTOM_CHARS]
        return f"Follow this style, written by the user: {words}" if words else None
    return VOICES.get(name)


def build_messages(input_text: str, voice: str | None = None, custom: str | None = None) -> list[dict[str, str]]:
    """System and user messages for one rewrite in the chosen voice or mode.

    An unknown name, an empty custom voice, or the old "brief" default all
    fall back to the sharpen mode.
    """
    style = voice_text(voice, custom)
    if style is None:
        name = str(voice or DEFAULT_VOICE).strip().lower()
        system = MODES.get(name, MODES[DEFAULT_VOICE])
        return [{"role": "system", "content": system}, {"role": "user", "content": build_user_message(input_text)}]
    return [
        {"role": "system", "content": VOICE_BASE.replace("{voice}", style)},
        {"role": "user", "content": f"REQUEST:\n{input_text}"},
    ]


# ---- Modes and score -------------------------------------------------------
# One click rewrites the draft once. "sharpen" is the default mode; "quick" is
# the light cleanup that used to be the first of three clicks. Clicking again
# runs the same mode on the current draft.

SHARPEN_HINT = """Sharpen
Make the task deeper, not bigger. Before you write, work out four things:
1. What a top professional in this field would do here that the user did not ask for.
2. The rawest material they would start from instead of a summary, such as the actual logs, source, data, page or user.
3. The specific methods and tools they would use.
4. What check outside the agent and the user would show the result is right, such as a test, a measurement, a reference or a real user.
Ground all four in what the draft says. When the draft points at something without naming it ("the script", "this"), a professional would read it first, so ask the agent to do that instead of guessing what it is.
Then write the prompt so it asks for exactly that. You may add methods, tools and checks a professional would use, but add no new goals or features. Keep the user's goal. When the draft is already a prompt, replace weak or generic parts instead of adding sections, and keep it about as long or shorter.
Ask the agent to try any choice an experiment can settle and to recommend an option from what it saw. List choices of taste or product direction, which no experiment can settle, under "Decide:" for the user.
Open-ended tasks
When the draft asks to make, add or improve something and leaves open how good it should be (a look, a feel, an effect, a design, a piece of writing), do not shrink it to the smallest thing that fits the words.
Keep the goal exactly as the user said it. Then say what a finished, convincing version of that one thing includes: the parts a professional counts as part of the thing itself, not extras. For example, a landing page hero is a headline, a supporting line, one action button, a visual and spacing that works on a phone, not a headline alone.
Ask the agent to look at the result the way a user would, compare it with the real thing or a good reference, and improve what looks weak before it reports.
Do not write "only", "no new features" or an Avoid line that rules out parts of the thing itself. Rule out just what would change something else the user has, such as how the app behaves elsewhere, its controls or its API.
A task with one right answer, such as a bug fix, a rename or a question, stays narrow.
Output one prompt, not your analysis."""

QUICK_HINT = """Quick
Keep it short: one goal line, then three to five numbered requirements. A reader should take it in within 30 seconds."""

MODES = {
    "sharpen": SYSTEM + "\n\n" + SHARPEN_HINT,
    "quick": SYSTEM + "\n\n" + QUICK_HINT,
}

# ---- Recent chat -----------------------------------------------------------
# With the "Read recent chat" setting on, the Desktop sparkle sends the last few
# turns of the focused chat with the draft, so the rewrite knows what "this" and
# "it" refer to. It applies to the sharpen and quick modes. Off by default.

CONTEXT_RULES = """Conversation
Before the draft you get the recent conversation. Use it to work out what the draft refers to and what the user and the agent already settled. The draft is usually a reply to the agent's last message, so read that message first: "yes", "the first one" or "do both" answer what it asked or offered.
With the conversation given, name what "this", "it" or "the plugin" refer to. This replaces the rule about keeping those words as written. Carry over decisions and limits the user already gave that this request depends on. Do not retell the conversation.
Rewrite only the draft. Do not add work from earlier messages that the draft does not ask for."""

CONTEXT_USER = "CONVERSATION SO FAR (oldest first):\n{conversation}\n\n"

SCORER = """You grade a rewritten prompt for an AI agent against the user's original draft.

Score five criteria from 1 to 5 (5 = excellent). Use the full range. Be strict.
1. clarity: plain, unambiguous language that a reader understands in one pass.
2. specificity: names the concrete things involved (files, features, data, the user's own words) instead of generic placeholders.
3. actionability: an agent could start work right away without asking what is meant.
4. verifiability: says how the agent proves the work is done, with evidence that fits this task.
5. faithfulness: keeps the user's intent and adds no goals, features or tech they did not ask for. Boilerplate sections, padding and invented scope lower this score. Length alone earns nothing.

Reply ONLY with valid JSON, no prose, no fences:
{"clarity":N,"specificity":N,"actionability":N,"verifiability":N,"faithfulness":N,"reason":"<one short sentence>"}

N is an integer from 1 to 5. If the prompt is empty, return 1s."""

SCORER_CONTEXT = 'The rewriter also saw the conversation below. A detail taken from it is not invented.\n\nCONVERSATION:\n"""\n{conversation}\n"""\n\n'

SCORER_USER = 'ORIGINAL DRAFT:\n"""\n{original}\n"""\n\nREWRITE TO GRADE:\n"""\n{rewrite}\n"""\n\nJSON:'


def desktop_prompts() -> dict:
    """Every instruction desktop/plugin.js uses. tools/sync_prompts.py writes this into the JS."""
    return {
        "base": VOICE_BASE,
        "voices": VOICES,
        "modes": MODES,
        "user": USER_TEMPLATE,
        "context": CONTEXT_RULES,
        "context_user": CONTEXT_USER,
        "scorer": SCORER,
        "scorer_user": SCORER_USER,
        "scorer_context": SCORER_CONTEXT,
    }
