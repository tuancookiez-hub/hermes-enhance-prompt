"""Voices: the setting, the fallbacks, and the Desktop copy of the instructions."""

from __future__ import annotations

import importlib.util
import json
import re
import sys
from pathlib import Path

_ROOT = Path(__file__).resolve().parents[1]
_SPEC = importlib.util.spec_from_file_location("enhance_prompts_voices", _ROOT / "prompts.py")
assert _SPEC and _SPEC.loader
P = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(P)

_ISPEC = importlib.util.spec_from_file_location(
    "enhance_prompt_voices", _ROOT / "__init__.py", submodule_search_locations=[str(_ROOT)]
)
assert _ISPEC and _ISPEC.loader
I = importlib.util.module_from_spec(_ISPEC)
sys.modules["enhance_prompt_voices"] = I
_ISPEC.loader.exec_module(I)


def test_sharpen_is_the_default_and_the_fallback():
    for voice in (None, "", "sharpen", "SHARPEN", "brief", "friendly", "nonsense"):
        assert P.voice_text(voice) is None
        assert P.build_messages("fix the login", voice)[0]["content"] == P.MODES["sharpen"]


def test_quick_is_the_short_brief():
    assert P.voice_text("quick") is None
    assert P.build_messages("fix the login", "Quick")[0]["content"] == P.MODES["quick"]
    assert P.MODES["quick"] != P.MODES["sharpen"]


def test_each_voice_uses_its_own_instructions():
    for name, style in P.VOICES.items():
        system, user = P.build_messages("fix the login", name)
        assert style in system["content"] and "{voice}" not in system["content"]
        assert user["content"] == "REQUEST:\nfix the login"


def test_custom_voice_uses_the_users_words_and_is_capped():
    assert "Sound like a pirate." in P.voice_text("custom", "Sound like a pirate.")
    assert P.voice_text("custom", "   ") is None
    assert len(P.voice_text("custom", "x" * 5000)) < P.MAX_CUSTOM_CHARS + 60


def test_desktop_uses_the_same_instructions():
    source = (_ROOT / "desktop" / "plugin.js").read_text(encoding="utf-8")
    block = source.split("/* prompts:start */")[1].split("/* prompts:end */")[0]
    prompts = json.loads(block.strip().removeprefix("const PROMPTS =").strip().rstrip(";"))
    assert prompts == P.desktop_prompts(), "run: python tools/sync_prompts.py"


def test_modes_and_scorer_have_what_the_desktop_expects():
    assert list(P.MODES) == ["sharpen", "quick"] and P.DEFAULT_VOICE == "sharpen"
    assert all(text.startswith(P.SYSTEM) for text in P.MODES.values())
    assert "deeper, not bigger" in P.MODES["sharpen"] and "Decide:" in P.MODES["sharpen"]
    assert not set(P.MODES) & set(P.VOICES)
    for key in ("clarity", "specificity", "actionability", "verifiability", "faithfulness"):
        assert f'"{key}":N' in P.SCORER
    assert "structure" not in P.SCORER
    assert "{original}" in P.SCORER_USER and "{rewrite}" in P.SCORER_USER


def test_prompts_follow_their_own_plain_writing_rule():
    for name, text in P.desktop_prompts().items():
        for part in text.values() if isinstance(text, dict) else [text]:
            assert "\u2014" not in part and "**" not in part, name


def test_reading_the_chat_is_opt_in_and_only_the_sparkle_does_it():
    manifest = (_ROOT / "plugin.yaml").read_text(encoding="utf-8")
    block = manifest.split("  read_chat:")[1].split("  custom_voice:")[0]
    assert "type: bool" in block and "default: false" in block
    assert "Conversation" not in P.build_messages("fix the login", "sharpen")[0]["content"]
    assert "{conversation}" in P.CONTEXT_USER and "{conversation}" in P.SCORER_CONTEXT
    source = (_ROOT / "__init__.py").read_text(encoding="utf-8")
    assert "CONTEXT_RULES" not in source and "session.history" not in source


def test_sharpen_does_not_shrink_open_ended_tasks():
    hint = P.SHARPEN_HINT
    assert "Open-ended tasks" in hint and "do not shrink it" in hint
    assert "stays narrow" in hint and "Keep the goal exactly as the user said it" in hint
    assert hint.rstrip().endswith("Output one prompt, not your analysis.")


def test_manifest_lists_every_voice():
    manifest = (_ROOT / "plugin.yaml").read_text(encoding="utf-8")
    choices = re.search(r"choices: \[(.*?)\]", manifest).group(1).replace(" ", "").split(",")
    assert choices == [*P.MODES, *P.VOICES, "custom"]
    assert re.search(r"default: (\w+)", manifest).group(1) == P.DEFAULT_VOICE


class _Reply:
    text = "Fix the login."


class _Ctx:
    def __init__(self, settings):
        self.settings, self.sent = settings, []
        self.llm = self

    def complete(self, messages, **_kw):
        self.sent.append(messages)
        return _Reply()

    def get_config(self, key, default=None):
        return self.settings.get(key, default)


def test_command_and_tool_read_the_saved_voice_each_time():
    ctx = _Ctx({"voice": "verify"})
    I._slash_enhance(ctx, "fix the login page")
    assert "Prove it:" in ctx.sent[-1][0]["content"]
    ctx.settings["voice"] = "quick"
    I._tool_handler(ctx, {"input": "fix the login page"})
    assert ctx.sent[-1][0]["content"] == P.MODES["quick"]


def test_register_adds_a_reasoning_off_task_and_rewrites_use_it():
    seen = {}

    class Ctx(_Ctx):
        def register_auxiliary_task(self, name, **kw):
            seen[name] = kw

        def register_tool(self, **_kw):
            pass

        def register_command(self, **_kw):
            pass

        def complete(self, messages, **kw):
            self.kwargs = kw
            return super().complete(messages, **kw)

    ctx = Ctx({})
    I.register(ctx)
    try:
        assert seen["enhance_prompt"]["defaults"] == {"reasoning_effort": "none"}
        I._slash_enhance(ctx, "fix the login page")
        assert ctx.kwargs["task"] == "enhance_prompt" and ctx.kwargs["timeout"] == I.TIMEOUT_SECS
    finally:
        I._task = None


def test_a_failing_settings_read_still_sharpens():
    class Broken(_Ctx):
        def get_config(self, key, default=None):
            raise RuntimeError("no settings")

    ctx = Broken({})
    I._slash_enhance(ctx, "fix the login page")
    assert ctx.sent[-1][0]["content"] == P.MODES["sharpen"]


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
    print("ok")
