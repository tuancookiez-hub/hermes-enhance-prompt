/**
 * Enhance Prompt — Desktop plugin
 *
 * Sparkle beside Send. Click to rewrite the composer draft into a
 * structured brief. Click again to add a task list. Click a third time
 * to sharpen it: deeper, not bigger. A small quality score
 * appears next to the sparkle after a successful rewrite.
 *
 * Each click is one stateless llm.oneshot call on the focused chat's
 * model. The first click uses the voice picked under Settings > Plugins >
 * enhance-prompt; "brief" (the default) is the original rewrite.
 *
 * Ctrl/Cmd+K runs the same action.
 */

import { jsx, jsxs } from "react/jsx-runtime";
import { useState, useEffect, useCallback, useRef } from "react";
import {
  host,
  useValue,
  COMPOSER_AREAS,
  PALETTE_AREA,
  KEYBINDS_AREA,
  Codicon,
  Button,
  Tip,
  cn,
  pluginSettingsHref,
} from "@hermes/plugin-sdk";

/* ─── Tunables ──────────────────────────────────────────────────────────── */

const MIN_LEN = 8;
const PLUGIN_ID = "enhance-prompt";
const AUX_TASK = "enhance_prompt";
// Room for a long brief. A reasoning model spends part of this on thinking, and
// llm.oneshot returns only text, so a rewrite that hits the cap is cut off silently.
const REWRITE_TOKENS = 4096;
const CUT_NOTE = " It reached the length limit and may be cut off: press Extend to continue, or Revert.";
const DEFAULT_VOICE = "brief";
const MAX_CUSTOM_CHARS = 600;

/* ─── Voices (must stay in sync with prompts.py; a test checks) ─────────── */
// The first click rewrites in the voice saved under Settings > Plugins >
// enhance-prompt. "brief" keeps the original Stage 1 rewrite below.

/* prompts:start */
const PROMPTS = {
  "base": "Rewrite the user's request as a clearer prompt for an AI agent.\nNever do the task and never answer it. Output only the rewritten prompt.\n\nVOICE:\n{voice}\n\nRules that always apply:\nWrite in the same language as the request. Keep the user's names, intent and details.\nKeep @file references and /commands exactly as written.\nAdd no facts, features or goals the user did not give. If something important is unclear, state the most likely reading as an assumption, in a few words.\nMatch length to the request. A one-line request gets a short prompt.\nEverything above is your instructions. Never copy them into the output.\nPlain text only, with no code fences and no preamble.",
  "voices": {
    "structured": "Use these headings, in this order, each at most once. Leave out any heading with nothing real to say:\nGoal: one sentence\nContext:\nSteps:\nConstraints:\nDone when:\nUnder Context, Constraints and Done when, write \"- \" bullets. Under Steps, write a numbered list, and use Steps only for work with more than one real step.",
    "concise": "Write one short, direct paragraph of two to four sentences. No headings and no lists.",
    "detailed": "Write a thorough brief with these headings, in this order: Goal, Context, Requirements, Edge cases, Done when.\nUse \"- \" bullets under each. Spell out what a careful engineer would need to know, but add no features the user did not ask for.",
    "questions": "State the request in one or two plain sentences. In this voice, never state an assumption, even where the rules below say to.\nThen add the line \"Before you start, ask me:\" and one to three short \"- \" questions about what the request leaves open and would change the work, such as which part is meant, how far to go, or what must stay as it is.\nLeave the questions out only when the request already settles all of that.",
    "verify": "State the request in one or two plain sentences.\nThen add the line \"Prove it:\" and two to four \"- \" bullets naming the evidence the agent must show before calling the work done, such as reproducing the problem first, a test that fails before the change and passes after, or the output of a command.\nAsk only for evidence that fits this request."
  },
  "system": "You rewrite a user's draft into a clear prompt for an AI agent.\nDo NOT answer the request and do not do the task. Output only the rewritten prompt.\n\nFormat\nStart with one goal line: what the user wants, in plain words.\nThen write numbered items (1. 2. 3.).\n\nA short or already clear draft keeps the same intent in fewer words, as one to three numbered items. Do not pad it.\n\nA substantive draft (a real task over several sentences, with no clear shape) gets a full brief. Use only the parts that apply, in this order:\n1. Context: facts from the draft the agent needs, such as files, tools, constraints, or what was already tried.\n2. Scope: IN and OUT, when the draft draws a line.\n3. Requirements: three to seven numbered items, each one action the agent can check off.\n4. Deliverable: the form the result takes.\n5. Done when: how the agent proves the work is done, with evidence it can show, such as a command's output, a test that fails before the change and passes after, or a screenshot. For a question, the evidence is the source the answer comes from.\n6. Avoid: two to four mistakes this task invites. Leave this out when none come to mind.\n\nReadings\nWhen the draft could mean two or three different things, write the prompt for the likeliest one. End with one line: \"Assumed: <that reading>. If you meant <the other reading>, say so.\" Leave this out when the meaning is clear.\n\nRules\n- Write in the draft's language (English, Malay, and so on). Keep the user's names, details, @file references and /commands exactly as written.\n- Add no goals, features, tools or tech the user did not mention.\n- The draft often comes from the middle of a conversation. Words like \"this\", \"it\" or \"the plugin\" point at things the agent can already see. Keep them and do not guess what they are.\n- Write plainly: short sentences, plain words, active voice. No long dashes, no bold, and no filler words such as \"ensure\", \"leverage\", \"robust\" or \"comprehensive\".\n- Output exactly as much as the brief needs. A short draft gets a short prompt. Do not pad, and do not cut what the agent needs.\n",
  "user": "Rewrite this request as an agent prompt:\n\n{input}\n\n---",
  "stages": {
    "1": "Stage 1: Clarify\nKeep it short: one goal line, then three to five numbered requirements. A reader should take it in within 30 seconds.",
    "2": "Stage 2: Detail\nThe draft below already holds a brief. Turn each numbered requirement into a concrete step that names the tool or action to use, the input it needs, and what it produces (a file, an answer, or a change of state). Add no new requirements. The result is a task list an agent can follow in order.",
    "3": "Stage 3: Sharpen\nMake the task deeper, not bigger. Before you write, work out four things:\n1. What a top professional in this field would do here that the user did not ask for.\n2. The rawest material they would start from instead of a summary, such as the actual logs, source, data, page or user.\n3. The specific methods and tools they would use.\n4. What check outside the agent and the user would show the result is right, such as a test, a measurement, a reference or a real user.\nGround all four in what the draft says. When the draft points at something without naming it (\"the script\", \"this\"), a professional would read it first, so ask the agent to do that instead of guessing what it is.\nThen rewrite the whole prompt so it asks for exactly that. This stage may add methods, tools and checks a professional would use, but it still adds no new goals or features. Keep the user's goal. Replace weak or generic parts instead of adding sections, and keep the prompt about as long as the draft or shorter.\nAsk the agent to try any choice an experiment can settle and to recommend an option from what it saw. List choices of taste or product direction, which no experiment can settle, under \"Decide:\" for the user.\nOutput one prompt, not your analysis."
  },
  "scorer": "You grade a rewritten prompt for an AI agent against the user's original draft.\n\nScore five criteria from 1 to 5 (5 = excellent). Use the full range. Be strict.\n1. clarity: plain, unambiguous language that a reader understands in one pass.\n2. specificity: names the concrete things involved (files, features, data, the user's own words) instead of generic placeholders.\n3. actionability: an agent could start work right away without asking what is meant.\n4. verifiability: says how the agent proves the work is done, with evidence that fits this task.\n5. faithfulness: keeps the user's intent and adds no goals, features or tech they did not ask for. Boilerplate sections, padding and invented scope lower this score. Length alone earns nothing.\n\nReply ONLY with valid JSON, no prose, no fences:\n{\"clarity\":N,\"specificity\":N,\"actionability\":N,\"verifiability\":N,\"faithfulness\":N,\"reason\":\"<one short sentence>\"}\n\nN is an integer from 1 to 5. If the prompt is empty, return 1s.",
  "scorer_user": "ORIGINAL DRAFT:\n\"\"\"\n{original}\n\"\"\"\n\nREWRITE TO GRADE:\n\"\"\"\n{rewrite}\n\"\"\"\n\nJSON:"
};
/* prompts:end */

const voiceByProfile = new Map();

function focusedProfile() {
  const atom = host.state && host.state.focusedSessionProfile;
  return atom && typeof atom.get === "function" ? atom.get() || "" : "";
}

/** The saved Voice and Custom voice for a profile. Any failure keeps the brief rewrite. */
async function readVoice() {
  const profile = focusedProfile();
  if (voiceByProfile.has(profile)) return voiceByProfile.get(profile);
  let saved = { voice: DEFAULT_VOICE, custom: "" };
  try {
    const result = unwrap(await host.request("plugins.manage", { action: "list", ...(profile ? { profile } : {}) }));
    const row = (result.plugins || []).find((plugin) => plugin.key === PLUGIN_ID || plugin.name === PLUGIN_ID);
    const value = (key) => row?.settings_schema?.find((field) => field.key === key)?.value;
    saved = { voice: String(value("voice") || DEFAULT_VOICE), custom: String(value("custom_voice") || "") };
    if (row) voiceByProfile.set(profile, saved);
  } catch {
    // Rewrite the usual way rather than fail.
  }
  return saved;
}

/** The style instruction for a voice, or null for the brief rewrite. */
function voiceText({ voice, custom }) {
  const name = String(voice || DEFAULT_VOICE).trim().toLowerCase();
  if (name === "custom") {
    const words = String(custom || "").trim().slice(0, MAX_CUSTOM_CHARS);
    return words ? "Follow this style, written by the user: " + words : null;
  }
  return Object.prototype.hasOwnProperty.call(PROMPTS.voices, name) ? PROMPTS.voices[name] : null;
}

/* ─── Stages ─────────────────────────────────────────────────────────── */
// Stage 1 clarifies (or speaks in the saved voice). Stage 2 appends a task
// list. Stage 3 sharpens: it replaces the draft with a deeper version of itself.
const LAST_STAGE = 3;
const replacesDraft = (stage) => stage === 1 || stage === 3;

/* ─── RPC helpers ───────────────────────────────────────────────────────── */

function unwrap(res) {
  if (!res || typeof res !== "object") return {};
  if (res.result && typeof res.result === "object") return res.result;
  return res;
}

function rpcFail(res) {
  if (!res || typeof res !== "object") return null;
  if (res.ok === false) {
    const err = res.error;
    if (!err) return "request failed";
    if (typeof err === "string") return err;
    return err.message || String(err);
  }
  return null;
}

async function rpc(method, params) {
  if (typeof host.request !== "function")
    throw new Error("host.request unavailable");
  const res = await host.request(method, params);
  const fail = rpcFail(res);
  if (fail) throw new Error(method + ": " + fail);
  return unwrap(res);
}

/* ─── Composer helpers ──────────────────────────────────────────────────── */

function sid() {
  const atom = host.state && host.state.focusedSessionId;
  if (atom && typeof atom.get === "function") return atom.get() || null;
  return null;
}

function chatModel() {
  const atom = host.state && host.state.model;
  if (!atom || typeof atom.get !== "function") return "";
  return String(atom.get() || "").trim();
}

function composerApi() {
  if (!host.composer || typeof host.composer.getDraft !== "function") {
    throw new Error("Update Hermes Desktop — enhance-prompt needs the composer draft API");
  }
  return host.composer;
}

async function readDraft() {
  const text = await composerApi().getDraft(sid());
  return String(text || "").replace(/\u00a0/g, " ").trim();
}

async function writeDraft(text) {
  const ok = await composerApi().setDraft(sid(), String(text ?? ""));
  if (ok === false) throw new Error("composer rejected the rewrite");
}

async function oneshot(instructions, input, opts = {}) {
  const chat = sid();
  const profile = focusedProfile();
  const call = (target) =>
    rpc("llm.oneshot", {
      instructions,
      input,
      ...target,
      // With no chat to lend a model, run on the plugin's auxiliary task (reasoning off).
      task: AUX_TASK,
      temperature: opts.temperature ?? 0.2,
      max_tokens: opts.maxTokens || REWRITE_TOKENS,
    });
  const scope = profile ? { profile } : {};
  let res;
  try {
    res = await call(chat ? { session_id: chat } : scope);
  } catch (error) {
    // A chat the gateway no longer knows: retry once without it.
    if (!chat) throw error;
    res = await call(scope);
  }
  return stripQuotes(res && typeof res.text === "string" ? res.text : "");
}

/* ─── Output cleaning ───────────────────────────────────────────────────── */

function stripQuotes(text) {
  return String(text || "")
    .replace(/<｜[\s\S]*?｜>/g, "")
    .replace(/<\|[\s\S]*?\|>/g, "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^<\/?[\w:-]+>[^\n]*\n?/gm, "")
    .replace(/^```[a-zA-Z0-9_-]*\n?/, "")
    .replace(/\n?```$/, "")
    .trim()
    .replace(/^['"`\u201c\u201d\u2018\u2019]+|['"`\u201c\u201d\u2018\u2019]+$/g, "")
    .trim();
}

/* ─── G-EVAL scorer (LLM-as-judge) ─────────────────────────────────────── */

const CRITERIA = ["clarity", "specificity", "actionability", "verifiability", "faithfulness"];

function scorerInput(original, rewrite) {
  return PROMPTS.scorer_user
    .replace("{original}", () => String(original || "").slice(0, 4000))
    .replace("{rewrite}", () => String(rewrite || "").slice(0, 4000));
}

async function geValScore(original, text) {
  if (!text || !text.trim()) {
    return { total: 0, parts: Object.fromEntries(CRITERIA.map((key) => [key, 0])), reason: "empty" };
  }
  const raw = await oneshot(PROMPTS.scorer, scorerInput(original, text), {
    temperature: 0,
    maxTokens: 300,
  });
  const parsed = raw ? parseScore(raw) : null;
  return parsed ? scaleTo100(parsed) : null;
}

function parseScore(raw) {
  // Find a JSON object in the response; tolerate leading prose.
  const m = raw.match(/\{[^{}]*"clarity"[^{}]*\}/i);
  const text = m ? m[0] : raw;
  try {
    const j = JSON.parse(text);
    const n = (v) => {
      const x = Math.round(Number(v));
      if (!Number.isFinite(x)) return 0;
      return Math.max(0, Math.min(5, x));
    };
    const parts = Object.fromEntries(CRITERIA.map((key) => [key, n(j[key])]));
    return { ...parts, reason: typeof j.reason === "string" ? j.reason : "" };
  } catch {
    return null;
  }
}

function scaleTo100(scored) {
  // 5 criteria x 5 = 25. Scale to 0-100.
  const parts = Object.fromEntries(CRITERIA.map((key) => [key, scored[key]]));
  const sum = CRITERIA.reduce((total, key) => total + parts[key], 0);
  return { total: Math.round((sum / 25) * 100), parts, reason: scored.reason || "" };
}

function scoreClass(s) {
  if (s >= 80) return "text-emerald-500";
  if (s >= 60) return "text-amber-500";
  return "text-muted-foreground/70";
}

function scoreTitle(ls) {
  const a = ls.after.parts;
  return [
    ls.after.total + "/100",
    CRITERIA.map((key) => a[key] + "/5 " + key).join(" · "),
    ls.after.reason || "",
  ]
    .filter(Boolean)
    .join("\n");
}

/* ─── Rewrite call ─────────────────────────────────────────────────────── */

const STAGE_TOAST = {
  1: "Stage 1: clarified brief.",
  2: "Stage 2: detailed task list appended.",
  3: "Stage 3: sharpened. The prompt now asks for what a professional would do.",
};

async function enhanceOnce(input, signal, stage) {
  const hint = PROMPTS.stages[stage] || PROMPTS.stages[1];
  if (signal?.aborted) throw new DOMException("aborted", "AbortError");
  // Stage 1 speaks in the saved voice. Stages 2 and 3 keep their own shape.
  const style = stage === 1 ? voiceText(await readVoice()) : null;
  if (signal?.aborted) throw new DOMException("aborted", "AbortError");
  const text = style
    ? await oneshot(PROMPTS.base.replace("{voice}", () => style), "REQUEST:\n" + input)
    : await oneshot(PROMPTS.system + "\n\n" + hint, PROMPTS.user.replace("{input}", () => input));
  if (signal?.aborted) throw new DOMException("aborted", "AbortError");
  if (!text) throw new Error("the model returned nothing");
  return text;
}

/** True when a rewrite is about as long as the cap allows (about 4 characters a token), so it was likely cut. */
function nearCap(text) {
  return String(text || "").length / 4 >= REWRITE_TOKENS * 0.85;
}

/* ─── EnhancementButton ─────────────────────────────────────────────────── */

function EnhanceButton() {
  const chatBusy = useValue(host.state.busy);
  const curSid = useValue(host.state.focusedSessionId);
  const [enhancing, setEnhancing] = useState(false);
  const [hasBackup, setHasBackup] = useState(false);
  const [error, setError] = useState("");
  const [hasText, setHasText] = useState(false);
  const [modelLabel, setModelLabel] = useState("chat model");
  const lastScore = useRef(null);

  const backup = useRef(null);
  const after = useRef(null);
  const abort = useRef(null);
  // 0 = no enhance yet, 1 = clarify done, 2 = detail done, 3 = sharpen done.
  // Clicks after stage 3 sharpen again.
  const stage = useRef(0);

  // Tiny helper to push a re-render when we update the ref-only score.
  const [, setScoreTick] = useState(0);
  const forceRender = useCallback(() => setScoreTick((n) => n + 1), []);

  const refreshHasText = useCallback(async () => {
    let text = "";
    try {
      text = await readDraft();
    } catch {
      text = "";
    }
    setHasText(text.length >= MIN_LEN);
    if (hasBackup && after.current && text !== after.current) {
      backup.current = null;
      after.current = null;
      setHasBackup(false);
      stage.current = 0;
    }
    if (!text.trim() && lastScore.current) {
      lastScore.current = null;
      forceRender();
    }
  }, [hasBackup, forceRender]);

  useEffect(() => {
    refreshHasText();
    const t = setInterval(refreshHasText, 800);
    return () => clearInterval(t);
  }, [refreshHasText]);

  const cancel = useCallback(() => {
    abort.current?.abort();
    abort.current = null;
    setEnhancing(false);
  }, []);

  // The backup and the stage belong to one draft. Switching chats must
  // not let a later revert write the previous chat's text into this one.
  useEffect(() => {
    backup.current = null;
    after.current = null;
    lastScore.current = null;
    stage.current = 0;
    setHasBackup(false);
    setError("");
    cancel();
  }, [curSid, cancel]);

  // advance runs the next stage: clarify, then detail, then sharpen.
  // After Stage 3 each click sharpens the current draft again.
  const advance = useCallback(async () => {
    const text = await readDraft();
    if (text.length < MIN_LEN) {
      host.notify({
        kind: "error",
        message: "Type a bit more, then enhance.",
      });
      return;
    }
    const nextStage = Math.min(stage.current + 1, LAST_STAGE);
    if (stage.current === 0) backup.current = text;
    lastScore.current = null;
    const label = chatModel() ? "chat model: " + chatModel() : "chat model";
    setModelLabel(label);

    cancel();
    const ac = new AbortController();
    abort.current = ac;
    setEnhancing(true);
    setError("");

    try {
      const enhanced = await enhanceOnce(text, ac.signal, nextStage);
      if (ac.signal.aborted) return;
      if (!enhanced) throw new Error("empty rewrite");

      // No hard cap on the displayed output. Whatever the model
      // produces is what the user gets.
      const merged = replacesDraft(nextStage)
        ? enhanced
        : text.trimEnd() + "\n\n---\n\n" + enhanced;
      await writeDraft(merged);

      host.notify({
        kind: "info",
        message:
          (STAGE_TOAST[nextStage] || `Stage ${nextStage} appended.`) +
          " (" + enhanced.length.toLocaleString() + " chars, " + label + ")" +
          (nearCap(enhanced) ? CUT_NOTE : ""),
      });

      after.current = await readDraft();
      setHasBackup(true);
      stage.current = nextStage;

      try {
        const score = await geValScore(backup.current, after.current);
        if (ac.signal.aborted) return;
        if (score) {
          lastScore.current = {
            before: lastScore.current ? lastScore.current.before : null,
            after: score,
          };
          forceRender();
        }
      } catch { /* scoring is best-effort */ }
    } catch (err) {
      if (err?.name === "AbortError") return;
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      host.notify({ kind: "error", message: "Enhance failed: " + msg });
    } finally {
      if (abort.current === ac) abort.current = null;
      setEnhancing(false);
    }
  }, [cancel, forceRender]);

  // extend re-runs the *current* stage (where the user is now) and
  // appends the result. Useful when the user wants a deeper version
  // of the same stage without advancing to the next.
  const extend = useCallback(async () => {
    if (!hasBackup || !after.current) return;
    const currentStage = stage.current || 1;
    const text = await readDraft();
    cancel();
    const ac = new AbortController();
    abort.current = ac;
    setEnhancing(true);
    setError("");
    try {
      const extended = await enhanceOnce(text, ac.signal, currentStage);
      if (ac.signal.aborted) return;
      if (!extended) throw new Error("empty extension");

      // Sharpen replaces even on Extend: two sharpened prompts back to back are noise.
      const merged = currentStage === LAST_STAGE ? extended : text.trimEnd() + "\n\n" + extended;
      await writeDraft(merged);
      host.notify({
        kind: "info",
        message:
          (currentStage === LAST_STAGE ? "Sharpened again (" : "Extended (") +
          extended.length.toLocaleString() + " chars)." +
          (nearCap(extended) ? CUT_NOTE : ""),
      });

      after.current = await readDraft();
      setHasBackup(true);

      try {
        const score = await geValScore(backup.current, after.current);
        if (ac.signal.aborted) return;
        if (score) {
          lastScore.current = {
            before: lastScore.current ? lastScore.current.before : null,
            after: score,
          };
          forceRender();
        }
      } catch { /* scoring is best-effort */ }
    } catch (err) {
      if (err?.name === "AbortError") return;
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      host.notify({ kind: "error", message: "Extend failed: " + msg });
    } finally {
      if (abort.current === ac) abort.current = null;
      setEnhancing(false);
    }
  }, [hasBackup, cancel, forceRender]);

  // revert restores the original text before any enhance ran.
  const revert = useCallback(async () => {
    const text = backup.current;
    if (!text) return;
    backup.current = null;
    after.current = null;
    setHasBackup(false);
    lastScore.current = null;
    stage.current = 0;
    forceRender();
    setError("");
    try {
      await writeDraft(text);
      host.notify({ kind: "info", message: "Reverted to original." });
    } catch (err) {
      host.notify({
        kind: "error",
        message:
          "Revert failed: " +
          (err && err.message ? err.message : String(err)),
      });
    }
  }, [forceRender]);

  useEffect(() => {
    trigger = () => {
      if (enhancing) cancel();
      else advance();
    };
    return () => {
      trigger = null;
    };
  }, [enhancing, cancel, advance]);

  const disabled = enhancing ? false : !!chatBusy || !hasText;
  const ls = lastScore.current;
  const buttonTip = (() => {
    if (error) return error;
    if (enhancing) return "Enhancing… click to cancel";
    if (hasBackup) {
      if (stage.current === 1)
        return "Stage 2: break into a task list";
      if (stage.current === 2)
        return "Stage 3: sharpen (deeper, not bigger)";
      return "Sharpen again";
    }
    return "Enhance prompt (Stage 1, in the voice set in Settings). Runs on the " + modelLabel + ".";
  })();

  return jsxs("div", {
    className: "flex h-(--composer-control-size) items-center gap-1",
    children: [
      jsx(Tip, {
        label: buttonTip,
        children: jsx(Button, {
          "aria-label": enhancing
            ? "Cancel enhance"
            : hasBackup
            ? "Advance enhance to next stage"
            : "Enhance prompt",
          className: cn(
            "size-(--composer-control-size) shrink-0 rounded-md",
            "text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover) hover:text-foreground",
            (enhancing || hasBackup) && "text-foreground"
          ),
          disabled,
          onClick: enhancing ? cancel : advance,
          size: "icon-xs",
          type: "button",
          variant: "ghost",
          children: jsxs("span", {
            className: "inline-flex items-center gap-1",
            title: ls && ls.after ? scoreTitle(ls) : undefined,
            children: [
              jsx(Codicon, {
                name: enhancing ? "sync" : hasBackup ? "arrow-right" : "sparkle",
                size: 14,
                spinning: enhancing,
              }),
              ls && ls.after
                ? jsx("span", {
                    className: cn(
                      "font-mono text-[10px] tabular-nums",
                      scoreClass(ls.after.total)
                    ),
                    children: String(ls.after.total),
                  })
                : null,
            ],
          }),
        }),
      }),
      // Revert — appears once an enhanced version is in place.
      hasBackup && !enhancing
        ? jsx(Tip, {
            label: "Discard enhanced version, revert to original",
            children: jsx(Button, {
              "aria-label": "Revert to original",
              className: cn(
                "size-(--composer-control-size) shrink-0 rounded-md",
                "text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover) hover:text-foreground"
              ),
              onClick: revert,
              size: "icon-xs",
              type: "button",
              variant: "ghost",
              children: jsx(Codicon, { name: "discard", size: 14 }),
            }),
          })
        : null,
      // Extend — re-run current stage, append result. Distinct from
      // the sparkle advance so the user can get more depth in the
      // same stage without jumping to the next.
      hasBackup && !enhancing
        ? jsx(Tip, {
            label: stage.current === LAST_STAGE ? "Sharpen again (replaces the draft)" : "Extend (re-run current stage, append result)",
            children: jsx(Button, {
              "aria-label": "Extend prompt",
              className: cn(
                "size-(--composer-control-size) shrink-0 rounded-md",
                "text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover) hover:text-foreground"
              ),
              onClick: extend,
              size: "icon-xs",
              type: "button",
              variant: "ghost",
              children: jsx(Codicon, { name: "arrow-down", size: 14 }),
            }),
          })
        : null,
    ],
  });
}

/* ─── Palette + keybind helpers ─────────────────────────────────────────── */

let trigger = null;

function clickSparkle() {
  if (typeof trigger === "function") {
    trigger();
    return;
  }
  host.notify({
    kind: "info",
    message: "Type in the composer, then use the sparkle next to Send.",
  });
}

// For tests/desktop.test.mjs. Desktop only reads the default export.
export const internals = { enhanceOnce, readVoice, voiceText, nearCap, geValScore, replacesDraft, REWRITE_TOKENS, clearVoices: () => voiceByProfile.clear() };

/* ─── Plugin entry point ───────────────────────────────────────────────── */

export default {
  id: "enhance-prompt",
  name: "Enhance Prompt",
  description:
    "Sparkle beside Send that rewrites the composer draft without sending it. Click again to deepen the brief. Runs one stateless model call on the chat you are in.",
  defaultEnabled: true,

  register(ctx) {
    // A save in Settings applies to the next click.
    ctx.onEvent?.("plugin." + PLUGIN_ID + ".settings.changed", () => voiceByProfile.clear());
    ctx.onDispose?.(() => voiceByProfile.clear());

    ctx.register({
      id: "star",
      area: COMPOSER_AREAS.actions,
      order: 40,
      render: () => jsx(EnhanceButton, {}),
    });

    ctx.register({
      id: "palette",
      area: PALETTE_AREA,
      data: {
        id: "enhance-prompt.run",
        label: "Enhance prompt",
        keywords: ["enhance", "prompt", "sparkle", "rewrite", "star"],
        run: clickSparkle,
      },
    });

    ctx.register({
      id: "palette-voice",
      area: PALETTE_AREA,
      data: {
        id: "enhance-prompt.voice",
        label: "Enhance prompt: choose voice",
        keywords: ["enhance", "prompt", "voice", "tone", "style", "settings"],
        run: () => host.navigate(pluginSettingsHref(PLUGIN_ID)),
      },
    });

    const KEY = "mod+shift+e";
    ctx.register({
      id: "keybind",
      area: KEYBINDS_AREA,
      data: {
        id: "enhance-prompt.keybind",
        label: "Enhance prompt",
        category: "Enhance Prompt",
        defaults: [KEY],
        run: clickSparkle,
      },
    });
  },
};
