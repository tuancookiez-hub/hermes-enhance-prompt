"""Hermes Enhance Prompt — Desktop UI extension + agent-side tool.

The Desktop chrome (sparkle beside Send) lives in ``desktop/plugin.js`` and is
loaded as a blob URL by the Hermes Desktop runtime. It is **not** the agent
plugin API documented at
``hermes-agent.nousresearch.com/docs/user-guide/features/plugins``; the Desktop
hot-reload and SDK restrictions are different (see HANDOFF in the
``hermes-experts-plugin`` for the long form).

This file does the agent-side half: registers a ``/enhance`` slash command and
a ``enhance_prompt`` tool so the same rewrite logic is callable from the CLI,
the gateway, MCP hosts, and any other surface that picks up agent plugins.

The Desktop sparkle and the agent tool share the instructions in
``prompts.py`` (``tools/sync_prompts.py`` copies them into the JS).
"""

from __future__ import annotations

import json
import logging
from typing import Any, Dict

from .prompts import DEFAULT_VOICE, MAX_CHARS, build_messages, strip_wrappers

__version__ = "0.11.3"
logger = logging.getLogger(__name__)

TOOL_NAME = "enhance_prompt"
AUX_TASK = "enhance_prompt"
TIMEOUT_SECS = 90
_task: str | None = None  # set in register() when the auxiliary task exists
TOOL_DESCRIPTION = (
    "Rewrite a user prompt into a sharper agent prompt: a goal line, numbered "
    "steps, how to prove the work is done, and choices left for the user. "
    "Matches the original language. Does not answer the request."
)

SCHEMA: Dict[str, Any] = {
    "name": TOOL_NAME,
    "description": TOOL_DESCRIPTION,
    "parameters": {
        "type": "object",
        "properties": {
            "input": {
                "type": "string",
                "description": "The original user prompt to enhance.",
                "minLength": 8,
            },
            "max_chars": {
                "type": "integer",
                "description": "Soft hint for max_tokens. Use 0 for no cap (recommended).",
                "minimum": 0,
                "maximum": 128000,
                "default": 0,
            },
        },
        "required": ["input"],
    },
}


def _text(result) -> str:
    if result is None:
        return ""
    text = getattr(result, "text", None)
    if isinstance(text, str):
        return text
    if isinstance(result, str):
        return result
    return str(result)


def _saved_voice(ctx) -> tuple[str, str]:
    """The Voice and Custom voice saved in Settings, read on every call so a change applies at once."""
    get = getattr(ctx, "get_config", None)
    if not callable(get):
        return DEFAULT_VOICE, ""
    try:
        return str(get("voice", DEFAULT_VOICE) or DEFAULT_VOICE), str(get("custom_voice", "") or "")
    except Exception:  # noqa: BLE001 - a settings read must never break a rewrite
        return DEFAULT_VOICE, ""


def _enhance_text(ctx, input_text: str, max_chars: int) -> str:
    if not isinstance(input_text, str) or len(input_text.strip()) < 8:
        raise ValueError("input must be a string of at least 8 characters")

    # No hard cap on output. max_chars is a soft hint passed to
    # max_tokens; the user sees the full model response.
    if not isinstance(max_chars, (int, float)):
        max_chars = 0
    max_chars = max(0, min(int(max_chars), 128000))

    max_tok = min(16384, max(256, max_chars * 2)) if max_chars else 16384
    voice, custom = _saved_voice(ctx)
    extra: Dict[str, Any] = {"task": _task} if _task else {}
    raw = ctx.llm.complete(
        build_messages(input_text, voice, custom),
        temperature=0.2,
        max_tokens=max_tok,
        timeout=TIMEOUT_SECS,
        **extra,
    )
    text = strip_wrappers(_text(raw)).strip()
    if not text:
        raise RuntimeError("enhance_prompt: empty response from model")
    return text


def _tool_handler(ctx, params, **_kwargs):
    input_text = ""
    max_chars = MAX_CHARS
    if isinstance(params, dict):
        input_text = str(params.get("input") or "")
        raw_chars = params.get("max_chars", MAX_CHARS)
        if raw_chars is not None:
            try:
                max_chars = int(raw_chars)
            except (TypeError, ValueError):
                max_chars = MAX_CHARS
    elif isinstance(params, str):
        input_text = params
    if not input_text:
        return json.dumps({"success": False, "error": "missing 'input'"}, ensure_ascii=False)
    try:
        return json.dumps(
            {"success": True, "enhanced": _enhance_text(ctx, input_text, max_chars)},
            ensure_ascii=False,
        )
    except Exception as exc:  # noqa: BLE001 - surface to the user
        logger.warning("enhance-prompt: tool call failed: %s", exc)
        return json.dumps({"success": False, "error": str(exc)}, ensure_ascii=False)


def _slash_enhance(ctx, args: str = "") -> str:
    text = (args or "").strip()
    if len(text) < 8:
        return "Usage: /enhance <prompt text (8+ chars)>"
    try:
        return _enhance_text(ctx, text, MAX_CHARS)
    except Exception as exc:  # noqa: BLE001 - surface to the user
        logger.warning("enhance-prompt: rewrite failed: %s", exc)
        return f"Enhance failed: {exc}"


def _register_task(ctx) -> str | None:
    """A rewrite needs no long reasoning, and reasoning models can time out on one, so it runs with reasoning off."""
    add = getattr(ctx, "register_auxiliary_task", None)
    if not callable(add):
        return None
    try:
        add(
            AUX_TASK,
            display_name="Enhance Prompt",
            description="Rewrites drafts into clearer prompts. Uses your main model unless you change it.",
            defaults={"reasoning_effort": "none"},
        )
        return AUX_TASK
    except Exception as exc:  # noqa: BLE001 - older Hermes: use the active model as before
        logger.debug("enhance-prompt: auxiliary task unavailable: %s", exc)
        return None


# Any of these under auxiliary.enhance_prompt can send the sparkle's call past the chat's model.
_ROUTE_KEYS = ("provider", "model", "base_url", "extra_body", "fallback_chain")


def _other_route(config: Any, session_id: str | None) -> str:
    """Why a call made for this chat could reach a model other than the chat's own, or "" when it cannot.

    ``llm.oneshot`` takes no "never fall back" option, so the sparkle asks this before it sends
    chat history. Anything unknown counts as another route.
    """
    if not str(session_id or "").startswith("local-"):
        return "this chat's own model could not be confirmed"
    if not isinstance(config, dict):
        return "the model settings could not be read"
    auxiliary = config.get("auxiliary") or {}
    task = (auxiliary.get(AUX_TASK) or {}) if isinstance(auxiliary, dict) else None
    if not isinstance(task, dict):
        return "the model settings could not be read"
    if any(task.get(key) and str(task[key]).strip().lower() != "auto" for key in _ROUTE_KEYS):
        return "auxiliary.enhance_prompt sets its own model route"
    if config.get("fallback_providers") or config.get("fallback_model"):
        return "fallback models are set up"
    main = config.get("model")
    provider = str((main.get("provider") if isinstance(main, dict) else "") or "").strip().lower()
    if provider in ("", "auto"):
        return "no main provider is chosen, so Hermes may pick one"
    return ""


def _chat_route(_params, *, session_id=None, **_kwargs) -> Dict[str, Any]:
    from hermes_cli.config import load_config_readonly

    why = _other_route(load_config_readonly(), session_id)
    return {"pinned": not why, "why": why}


def register(ctx) -> None:
    """Wire the tool + slash command into the running Hermes agent.

    Hermes calls tool handlers as ``handler(args, **kwargs)`` and command
    handlers as ``handler(raw_args)``, so ctx is bound here rather than
    expected as a leading argument.
    """
    global _task
    _task = _register_task(ctx)
    ctx.register_tool(
        name=TOOL_NAME,
        toolset="enhance_prompt",
        schema=SCHEMA,
        handler=lambda params, **kw: _tool_handler(ctx, params, **kw),
    )
    ctx.register_command(
        name="enhance",
        description="Rewrite a prompt into a sharper agent prompt. Usage: /enhance <text>",
        handler=lambda raw: _slash_enhance(ctx, raw),
        args_hint="<prompt text>",
    )
    # Without this method (older Hermes) the sparkle never sends chat history unless the user allows fallbacks.
    add_rpc = getattr(ctx, "register_rpc", None)
    if callable(add_rpc):
        add_rpc("chat_route", _chat_route)
