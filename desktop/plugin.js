/**
 * Enhance Prompt — Desktop plugin
 *
 * Sparkle beside Send. One click rewrites the composer draft into a sharper
 * prompt (deeper, not bigger). Clicking again rewrites the current draft once
 * more, and Revert restores what you typed. A small quality score appears next
 * to the sparkle after a rewrite.
 *
 * Each click is one stateless llm.oneshot call on the focused chat's model,
 * in the voice picked under Settings > Plugins > enhance-prompt ("sharpen" by
 * default, "quick" for a light cleanup).
 *
 * Ctrl/Cmd+Shift+E runs the same action.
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
const CUT_NOTE = " It reached the length limit and may be cut off: click again to rewrite it shorter, or Revert.";
const DEFAULT_VOICE = "sharpen";
const MAX_CUSTOM_CHARS = 600;

/* ─── Voices (must stay in sync with prompts.py; a test checks) ─────────── */
// Each click rewrites in the voice saved under Settings > Plugins >
// enhance-prompt. The sharpen and quick modes live in PROMPTS.modes.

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
  "modes": {
    "sharpen": "You rewrite a user's draft into a clear prompt for an AI agent.\nDo NOT answer the request and do not do the task. Output only the rewritten prompt.\n\nFormat\nStart with one goal line: what the user wants, in plain words.\nThen write numbered items (1. 2. 3.).\n\nA short or already clear draft keeps the same intent in fewer words, as one to three numbered items. Do not pad it.\n\nA substantive draft (a real task over several sentences, with no clear shape) gets a full brief. Use only the parts that apply, in this order:\n1. Context: facts from the draft the agent needs, such as files, tools, constraints, or what was already tried.\n2. Scope: IN and OUT, when the draft draws a line.\n3. Requirements: three to seven numbered items, each one action the agent can check off.\n4. Deliverable: the form the result takes.\n5. Done when: how the agent proves the work is done, with evidence it can show, such as a command's output, a test that fails before the change and passes after, or a screenshot. For a question, the evidence is the source the answer comes from.\n6. Avoid: two to four mistakes this task invites. Leave this out when none come to mind.\n\nReadings\nWhen the draft could mean two or three different things, write the prompt for the likeliest one. End with one line: \"Assumed: <that reading>. If you meant <the other reading>, say so.\" Leave this out when the meaning is clear.\n\nRules\n- Write in the draft's language (English, Malay, and so on). Keep the user's names, details, @file references and /commands exactly as written.\n- Add no goals, features, tools or tech the user did not mention.\n- The draft often comes from the middle of a conversation. Words like \"this\", \"it\" or \"the plugin\" point at things the agent can already see. Keep them and do not guess what they are.\n- Do not guess where a named thing lives or what kind of thing it is, such as whether it is in the repo, an installed plugin, a website or a document. If the draft does not say, ask the agent to find out first.\n- Write plainly: short sentences, plain words, active voice. No long dashes, no bold, and no filler words such as \"ensure\", \"leverage\", \"robust\" or \"comprehensive\".\n- Output exactly as much as the brief needs. A short draft gets a short prompt. Do not pad, and do not cut what the agent needs.\n\n\nSharpen\nMake the task deeper, not bigger. Before you write, work out four things:\n1. What a top professional in this field would do here that the user did not ask for.\n2. The rawest material they would start from instead of a summary, such as the actual logs, source, data, page or user.\n3. The specific methods and tools they would use.\n4. What check outside the agent and the user would show the result is right, such as a test, a measurement, a reference or a real user.\nGround all four in what the draft says. When the draft points at something without naming it (\"the script\", \"this\"), a professional would read it first, so ask the agent to do that instead of guessing what it is.\nThen write the prompt so it asks for exactly that. You may add methods, tools and checks a professional would use, but add no new goals or features. Keep the user's goal. When the draft is already a prompt, replace weak or generic parts instead of adding sections, and keep it about as long or shorter.\nAsk the agent to try any choice an experiment can settle and to recommend an option from what it saw. List choices of taste or product direction, which no experiment can settle, under \"Decide:\" for the user.\nOpen-ended tasks\nWhen the draft asks to make, add or improve something and leaves open how good it should be (a look, a feel, an effect, a design, a piece of writing), do not shrink it to the smallest thing that fits the words.\nKeep the goal exactly as the user said it. Then say what a finished, convincing version of that one thing includes: the parts a professional counts as part of the thing itself, not extras. For example, a landing page hero is a headline, a supporting line, one action button, a visual and spacing that works on a phone, not a headline alone.\nAsk the agent to look at the result the way a user would, compare it with the real thing or a good reference, and improve what looks weak before it reports.\nDo not write \"only\", \"no new features\" or an Avoid line that rules out parts of the thing itself. Rule out just what would change something else the user has, such as how the app behaves elsewhere, its controls or its API.\nA task with one right answer, such as a bug fix, a rename or a question, stays narrow.\nOutput one prompt, not your analysis.",
    "quick": "You rewrite a user's draft into a clear prompt for an AI agent.\nDo NOT answer the request and do not do the task. Output only the rewritten prompt.\n\nFormat\nStart with one goal line: what the user wants, in plain words.\nThen write numbered items (1. 2. 3.).\n\nA short or already clear draft keeps the same intent in fewer words, as one to three numbered items. Do not pad it.\n\nA substantive draft (a real task over several sentences, with no clear shape) gets a full brief. Use only the parts that apply, in this order:\n1. Context: facts from the draft the agent needs, such as files, tools, constraints, or what was already tried.\n2. Scope: IN and OUT, when the draft draws a line.\n3. Requirements: three to seven numbered items, each one action the agent can check off.\n4. Deliverable: the form the result takes.\n5. Done when: how the agent proves the work is done, with evidence it can show, such as a command's output, a test that fails before the change and passes after, or a screenshot. For a question, the evidence is the source the answer comes from.\n6. Avoid: two to four mistakes this task invites. Leave this out when none come to mind.\n\nReadings\nWhen the draft could mean two or three different things, write the prompt for the likeliest one. End with one line: \"Assumed: <that reading>. If you meant <the other reading>, say so.\" Leave this out when the meaning is clear.\n\nRules\n- Write in the draft's language (English, Malay, and so on). Keep the user's names, details, @file references and /commands exactly as written.\n- Add no goals, features, tools or tech the user did not mention.\n- The draft often comes from the middle of a conversation. Words like \"this\", \"it\" or \"the plugin\" point at things the agent can already see. Keep them and do not guess what they are.\n- Do not guess where a named thing lives or what kind of thing it is, such as whether it is in the repo, an installed plugin, a website or a document. If the draft does not say, ask the agent to find out first.\n- Write plainly: short sentences, plain words, active voice. No long dashes, no bold, and no filler words such as \"ensure\", \"leverage\", \"robust\" or \"comprehensive\".\n- Output exactly as much as the brief needs. A short draft gets a short prompt. Do not pad, and do not cut what the agent needs.\n\n\nQuick\nKeep it short: one goal line, then three to five numbered requirements. A reader should take it in within 30 seconds."
  },
  "user": "Rewrite this request as an agent prompt:\n\n{input}\n\n---",
  "context": "Conversation\nBefore the draft you get the recent conversation. Use it to work out what the draft refers to and what the user and the agent already settled. The draft is usually a reply to the agent's last message, so read that message first: \"yes\", \"the first one\" or \"do both\" answer what it asked or offered.\nWith the conversation given, name what \"this\", \"it\" or \"the plugin\" refer to. This replaces the rule about keeping those words as written. Carry over decisions and limits the user already gave that this request depends on. Do not retell the conversation.\nRewrite only the draft. Do not add work from earlier messages that the draft does not ask for.",
  "context_user": "CONVERSATION SO FAR (oldest first):\n{conversation}\n\n",
  "scorer": "You grade a rewritten prompt for an AI agent against the user's original draft.\n\nScore five criteria from 1 to 5 (5 = excellent). Use the full range. Be strict.\n1. clarity: plain, unambiguous language that a reader understands in one pass.\n2. specificity: names the concrete things involved (files, features, data, the user's own words) instead of generic placeholders.\n3. actionability: an agent could start work right away without asking what is meant.\n4. verifiability: says how the agent proves the work is done, with evidence that fits this task.\n5. faithfulness: keeps the user's intent and adds no goals, features or tech they did not ask for. Boilerplate sections, padding and invented scope lower this score. Length alone earns nothing.\n\nReply ONLY with valid JSON, no prose, no fences:\n{\"clarity\":N,\"specificity\":N,\"actionability\":N,\"verifiability\":N,\"faithfulness\":N,\"reason\":\"<one short sentence>\"}\n\nN is an integer from 1 to 5. If the prompt is empty, return 1s.",
  "scorer_user": "ORIGINAL DRAFT:\n\"\"\"\n{original}\n\"\"\"\n\nREWRITE TO GRADE:\n\"\"\"\n{rewrite}\n\"\"\"\n\nJSON:",
  "scorer_context": "The rewriter also saw the conversation below. A detail taken from it is not invented.\n\nCONVERSATION:\n\"\"\"\n{conversation}\n\"\"\"\n\n"
};
/* prompts:end */

const voiceByProfile = new Map();

function focusedProfile() {
  const atom = host.state && host.state.focusedSessionProfile;
  return atom && typeof atom.get === "function" ? atom.get() || "" : "";
}

/** The saved Voice and Custom voice for a profile. Any failure sharpens, the default. */
async function readVoice() {
  const profile = focusedProfile();
  const on = (value) => value === true || value === "true";
  if (voiceByProfile.has(profile)) return voiceByProfile.get(profile);
  let saved = { voice: DEFAULT_VOICE, custom: "", chat: false, fallback: false };
  try {
    const result = unwrap(await host.request("plugins.manage", { action: "list", ...(profile ? { profile } : {}) }));
    const row = (result.plugins || []).find((plugin) => plugin.key === PLUGIN_ID || plugin.name === PLUGIN_ID);
    const value = (key) => row?.settings_schema?.find((field) => field.key === key)?.value;
    saved = {
      voice: String(value("voice") || DEFAULT_VOICE),
      custom: String(value("custom_voice") || ""),
      chat: on(value("read_chat")),
      fallback: on(value("chat_fallback")),
    };
    if (row) voiceByProfile.set(profile, saved);
  } catch {
    // Rewrite the usual way rather than fail.
  }
  return saved;
}

/** The style instruction for a voice, or null when a mode (sharpen or quick) applies. */
function voiceText({ voice, custom }) {
  const name = String(voice || DEFAULT_VOICE).trim().toLowerCase();
  if (name === "custom") {
    const words = String(custom || "").trim().slice(0, MAX_CUSTOM_CHARS);
    return words ? "Follow this style, written by the user: " + words : null;
  }
  return Object.prototype.hasOwnProperty.call(PROMPTS.voices, name) ? PROMPTS.voices[name] : null;
}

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

/** `opts.chat` marks a call that carries chat history: it runs for that chat or not at all. */
async function oneshot(instructions, input, opts = {}) {
  const chat = opts.chat || sid();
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
    // A chat the gateway no longer knows: retry once without it. Never with chat
    // history, which would then go to a model the user did not pick for this chat.
    if (!chat || opts.chat) throw error;
    res = await call(scope);
  }
  return stripQuotes(res && typeof res.text === "string" ? res.text : "");
}

/* ─── Recent chat ───────────────────────────────────────────────────────── */
// Only with the "Read recent chat" setting on. The last few turns of the focused
// chat go to the same model call as the draft, so the rewrite knows what "this"
// and "it" refer to. Tool output never goes: session.history leaves it out.
// History is sent only while Hermes has no other route for the call, unless the
// user turned on "Allow fallback models".

const CHAT_TURNS = 3;
const QUIET_KINDS = new Set(["hidden", "internal_notification", "process_complete", "async_delegation_complete", "skill_invocation"]);

function clip(text, head, tail = 0) {
  const s = String(text || "").trim();
  if (s.length <= head + tail + 20) return s;
  return s.slice(0, head) + " [...] " + (tail ? s.slice(-tail) : "");
}

/** What the user typed, without attached files or notes the app appended for the model. */
function typedText(text) {
  return String(text || "")
    .split("\n\n--- Attached Context ---")[0]
    .replace(/\n*\[System:[\s\S]*$/, "")
    .trim();
}

/** The last few turns as text, oldest first. The agent's latest reply gets the most room. */
function formatChat(messages) {
  const turns = [];
  for (const m of Array.isArray(messages) ? messages : []) {
    if (!m || QUIET_KINDS.has(m.display_kind)) continue;
    const text = typeof m.text === "string" ? m.text.trim() : "";
    if (m.role === "user") {
      const typed = typedText(text);
      if (typed) turns.push({ user: typed, agent: "" });
    } else if (m.role === "assistant" && text && turns.length) {
      turns[turns.length - 1].agent = text; // the last text of a turn is its reply
    }
  }
  const recent = turns.slice(-CHAT_TURNS);
  return recent
    .flatMap((turn, i) => {
      const last = i === recent.length - 1;
      const lines = ["[user] " + clip(turn.user, 500, 200)];
      if (turn.agent) lines.push("[agent] " + (last ? clip(turn.agent, 400, 1600) : clip(turn.agent, 200, 500)));
      return lines;
    })
    .join("\n\n");
}

/** Why history may not be sent for this chat, or "" when it may. Any doubt is a reason. */
async function historyBlocked(chat, profile, allowFallback) {
  if (allowFallback) return "";
  try {
    const route = await rpc("plugin." + PLUGIN_ID + ".chat_route", { session_id: chat, ...(profile ? { profile } : {}) });
    if (route.pinned === true) return "";
    return String(route.why || "the model it would go to is unknown") + "; Allow fallback models is off";
  } catch {
    return "could not confirm which model it would go to; Allow fallback models is off";
  }
}

/** Recent turns of the focused chat, or "" when there is no chat, it may not be sent, or the read fails. `note.why` says why it is empty. */
async function recentChat(note = {}, allowFallback = false) {
  const chat = sid();
  if (!chat) {
    note.why = "no chat is open yet";
    return "";
  }
  const profile = focusedProfile();
  note.why = await historyBlocked(chat, profile, allowFallback);
  if (note.why) return "";
  note.chat = chat;
  try {
    const res = await rpc("session.history", { session_id: chat, ...(profile ? { profile } : {}) });
    const text = formatChat(res.messages);
    if (!text) note.why = "this chat has no earlier messages";
    return text;
  } catch (error) {
    // Rewrite from the draft alone rather than fail, and say why in the toast.
    note.why = "could not read this chat (" + String((error && error.message) || error).slice(0, 80) + ")";
    return "";
  }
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

function scorerInput(original, rewrite, conversation = "") {
  const seen = conversation ? PROMPTS.scorer_context.replace("{conversation}", () => conversation.slice(0, 4000)) : "";
  return seen + PROMPTS.scorer_user
    .replace("{original}", () => String(original || "").slice(0, 4000))
    .replace("{rewrite}", () => String(rewrite || "").slice(0, 4000));
}

async function geValScore(original, text, conversation = "", chat = "") {
  if (!text || !text.trim()) {
    return { total: 0, parts: Object.fromEntries(CRITERIA.map((key) => [key, 0])), reason: "empty" };
  }
  if (conversation) {
    // The score carries the history too, so it passes the same check again.
    const saved = await readVoice();
    if (!chat || (await historyBlocked(chat, focusedProfile(), saved.fallback))) return null;
  }
  const raw = await oneshot(PROMPTS.scorer, scorerInput(original, text, conversation), {
    chat: conversation ? chat : "",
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

const DEFAULT_MODE = "sharpen";

/** System prompt for a mode (sharpen or quick). Unknown names, including the old "brief", sharpen. */
function modePrompt(voice) {
  const name = String(voice || DEFAULT_VOICE).trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(PROMPTS.modes, name) ? PROMPTS.modes[name] : PROMPTS.modes[DEFAULT_MODE];
}

async function enhanceOnce(input, signal, meta = {}) {
  if (signal?.aborted) throw new DOMException("aborted", "AbortError");
  const saved = await readVoice();
  const style = voiceText(saved);
  // The sharpen and quick modes can read the recent chat. The other voices rewrite the draft alone.
  const note = {};
  const conversation = !style && saved.chat ? await recentChat(note, saved.fallback) : "";
  meta.conversation = conversation;
  meta.chat = conversation ? note.chat : "";
  // Set only when the setting is on and nothing was read, so the toast can say why.
  meta.chatNote = saved.chat && !conversation ? (style ? "it works with the sharpen and quick voices" : note.why || "") : "";
  if (signal?.aborted) throw new DOMException("aborted", "AbortError");
  const request = PROMPTS.user.replace("{input}", () => input);
  const text = style
    ? await oneshot(PROMPTS.base.replace("{voice}", () => style), "REQUEST:\n" + input)
    : conversation
      ? await oneshot(modePrompt(saved.voice) + "\n\n" + PROMPTS.context, PROMPTS.context_user.replace("{conversation}", () => conversation) + request, { chat: note.chat })
      : await oneshot(modePrompt(saved.voice), request);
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

  // backup is the draft before the first rewrite; after is the draft we wrote.
  // Clicking again while the draft is still ours rewrites it once more.
  const backup = useRef(null);
  const after = useRef(null);
  const abort = useRef(null);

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

  // The backup belongs to one draft. Switching chats must not let a later
  // revert write the previous chat's text into this one.
  useEffect(() => {
    backup.current = null;
    after.current = null;
    lastScore.current = null;
    setHasBackup(false);
    setError("");
    cancel();
  }, [curSid, cancel]);

  const enhance = useCallback(async () => {
    const text = await readDraft();
    if (text.length < MIN_LEN) {
      host.notify({ kind: "error", message: "Type a bit more, then enhance." });
      return;
    }
    const again = !!(backup.current && after.current === text);
    if (!again) backup.current = text;
    lastScore.current = null;
    const label = chatModel() ? "chat model: " + chatModel() : "chat model";
    setModelLabel(label);

    cancel();
    const ac = new AbortController();
    abort.current = ac;
    setEnhancing(true);
    setError("");

    try {
      const meta = {};
      const enhanced = await enhanceOnce(text, ac.signal, meta);
      if (ac.signal.aborted) return;
      if (!enhanced) throw new Error("empty rewrite");
      await writeDraft(enhanced);
      host.notify({
        kind: "info",
        message:
          (again ? "Enhanced again" : "Enhanced") +
          " (" + enhanced.length.toLocaleString() + " chars, " + label + (meta.conversation ? ", read the recent chat" : "") + ")." +
          (meta.chatNote ? " Recent chat not read: " + meta.chatNote + "." : "") +
          (nearCap(enhanced) ? CUT_NOTE : ""),
      });

      after.current = await readDraft();
      setHasBackup(true);

      try {
        const score = await geValScore(backup.current, after.current, meta.conversation, meta.chat);
        if (ac.signal.aborted) return;
        if (score) {
          lastScore.current = { after: score };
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

  // revert restores the draft from before the first rewrite.
  const revert = useCallback(async () => {
    const text = backup.current;
    if (!text) return;
    backup.current = null;
    after.current = null;
    setHasBackup(false);
    lastScore.current = null;
    forceRender();
    setError("");
    try {
      await writeDraft(text);
      host.notify({ kind: "info", message: "Reverted to original." });
    } catch (err) {
      host.notify({
        kind: "error",
        message: "Revert failed: " + (err && err.message ? err.message : String(err)),
      });
    }
  }, [forceRender]);

  useEffect(() => {
    trigger = () => {
      if (enhancing) cancel();
      else enhance();
    };
    return () => {
      trigger = null;
    };
  }, [enhancing, cancel, enhance]);

  const disabled = enhancing ? false : !!chatBusy || !hasText;
  const ls = lastScore.current;
  const buttonTip = (() => {
    if (error) return error;
    if (enhancing) return "Enhancing… click to cancel";
    if (hasBackup) return "Enhance again";
    return "Enhance prompt. Runs on the " + modelLabel + ".";
  })();

  return jsxs("div", {
    className: "flex h-(--composer-control-size) items-center gap-1",
    children: [
      jsx(Tip, {
        label: buttonTip,
        children: jsx(Button, {
          "aria-label": enhancing ? "Cancel enhance" : hasBackup ? "Enhance again" : "Enhance prompt",
          className: cn(
            "size-(--composer-control-size) shrink-0 rounded-md",
            "text-(--ui-text-tertiary) hover:bg-(--chrome-action-hover) hover:text-foreground",
            (enhancing || hasBackup) && "text-foreground"
          ),
          disabled,
          onClick: enhancing ? cancel : enhance,
          size: "icon-xs",
          type: "button",
          variant: "ghost",
          children: jsxs("span", {
            className: "inline-flex items-center gap-1",
            title: ls && ls.after ? scoreTitle(ls) : undefined,
            children: [
              jsx(Codicon, { name: enhancing ? "sync" : "sparkle", size: 14, spinning: enhancing }),
              ls && ls.after
                ? jsx("span", {
                    className: cn("font-mono text-[10px] tabular-nums", scoreClass(ls.after.total)),
                    children: String(ls.after.total),
                  })
                : null,
            ],
          }),
        }),
      }),
      // Revert appears once a rewrite is in place.
      hasBackup && !enhancing
        ? jsx(Tip, {
            label: "Discard the rewrite, revert to your original",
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
export const internals = { enhanceOnce, readVoice, voiceText, modePrompt, nearCap, geValScore, formatChat, recentChat, REWRITE_TOKENS, clearVoices: () => voiceByProfile.clear() };

/* ─── Plugin entry point ───────────────────────────────────────────────── */

export default {
  id: "enhance-prompt",
  name: "Enhance Prompt",
  description:
    "Sparkle beside Send that rewrites the composer draft into a sharper prompt without sending it. Runs one stateless model call on the chat you are in.",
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
