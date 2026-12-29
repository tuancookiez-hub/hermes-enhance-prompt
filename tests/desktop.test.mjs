// Run from the repo root: node --test tests/desktop.test.mjs
import assert from "node:assert/strict";
import { register } from "node:module";
import { beforeEach, test } from "node:test";

register("./desktop_stubs.mjs", import.meta.url);
const { app } = await import("./desktop_sdk_stub.mjs");
const mod = await import("../desktop/plugin.js");
const { enhanceOnce, clearVoices } = mod.internals;

const calls = () => app.requests.filter((request) => request.method === "llm.oneshot");
const reads = () => app.requests.filter((request) => request.method === "plugins.manage");

beforeEach(() => {
  clearVoices();
  Object.assign(app, { profile: "", sessionId: "s1", requests: [], navigations: [], settings: null, settingsFail: false, reply: "Rewritten.", history: [], historyFail: false, route: { pinned: true, why: "" }, oneshotFail: false });
});

test("with no voice saved, one click sharpens the draft", async () => {
  assert.equal(await enhanceOnce("fix the login page"), "Rewritten.");
  assert.equal(calls().length, 1);
  const { instructions, input, session_id } = calls()[0].params;
  assert.match(instructions, /You rewrite a user's draft/);
  assert.match(instructions, /Sharpen\nMake the task deeper, not bigger/);
  assert.doesNotMatch(instructions, /Stage \d/);
  assert.match(input, /Rewrite this request as an agent prompt:\n\nfix the login page/);
  assert.equal(session_id, "s1");
});

test("every call names the auxiliary task, and a lost chat is retried without it", async () => {
  app.sessionId = "gone";
  app.profile = "work";
  const original = app.reply;
  let first = true;
  const { host } = await import("./desktop_sdk_stub.mjs");
  const request = host.request;
  host.request = async (method, params) => {
    if (method === "llm.oneshot" && first) {
      first = false;
      app.requests.push({ method, params });
      throw new Error("session not found");
    }
    return request(method, params);
  };
  try {
    assert.equal(await enhanceOnce("fix the login page"), original);
  } finally {
    host.request = request;
  }
  assert.equal(calls().length, 2);
  assert.ok(calls().every((call) => call.params.task === "enhance_prompt"));
  assert.equal(calls()[0].params.session_id, "gone");
  assert.equal("session_id" in calls()[1].params, false);
  assert.equal(calls()[1].params.profile, "work");
});

test("a saved voice shapes the click", async () => {
  app.settings = { voice: "verify" };
  await enhanceOnce("fix the login page");
  const { instructions, input, max_tokens } = calls()[0].params;
  assert.match(instructions, /Prove it:/);
  assert.doesNotMatch(instructions, /\{voice\}|You rewrite a user's draft/);
  assert.equal(input, "REQUEST:\nfix the login page");
  assert.equal(max_tokens, mod.internals.REWRITE_TOKENS);
});

test("the quick voice gives the short brief, and the old brief setting sharpens", async () => {
  app.settings = { voice: "quick" };
  await enhanceOnce("fix the login page");
  assert.match(calls()[0].params.instructions, /Quick\nKeep it short/);
  assert.doesNotMatch(calls()[0].params.instructions, /deeper, not bigger/);
  clearVoices();
  app.settings = { voice: "brief" };
  await enhanceOnce("fix the login page");
  assert.match(calls()[1].params.instructions, /deeper, not bigger/);
});

test("a custom voice uses the user's words literally", async () => {
  app.settings = { voice: "custom", custom_voice: "Sound like a pirate. Costs $& more." };
  await enhanceOnce("fix the login page");
  assert.match(calls()[0].params.instructions, /written by the user: Sound like a pirate\. Costs \$& more\./);
});

test("an empty custom voice, an unknown voice or unreadable settings still sharpen", async () => {
  const setups = [
    () => { app.settings = { voice: "custom", custom_voice: "  " }; },
    () => { app.settings = { voice: "friendly" }; },
    () => { app.settingsFail = true; },
  ];
  for (const setup of setups) {
    clearVoices();
    app.requests = [];
    setup();
    await enhanceOnce("fix the login page");
    assert.match(calls()[0].params.instructions, /deeper, not bigger/);
  }
});

test("settings are read once per profile until a save clears them", async () => {
  app.settings = { voice: "concise" };
  await enhanceOnce("fix the login page");
  await enhanceOnce("fix the login page");
  assert.equal(reads().length, 1);
  app.profile = "work";
  await enhanceOnce("fix the login page");
  assert.equal(reads().length, 2);
  assert.equal(reads().at(-1).params.profile, "work");
});

test("a settings save clears the saved voice, and the palette opens the settings page", async () => {
  let changed;
  const items = [];
  mod.default.register({
    onEvent: (name, fn) => { if (name === "plugin.enhance-prompt.settings.changed") changed = fn; },
    onDispose: () => {},
    register: (item) => items.push(item),
  });
  app.settings = { voice: "concise" };
  await enhanceOnce("fix the login page");
  app.settings = { voice: "verify" };
  changed();
  await enhanceOnce("fix the login page");
  assert.match(calls().at(-1).params.instructions, /Prove it:/);
  items.find((item) => item.id === "palette-voice").data.run();
  assert.deepEqual(app.navigations, ["/settings?tab=plugins&plugin=enhance-prompt"]);
});

test("every rewrite gets room for a long brief, and a rewrite near the cap is flagged", async () => {
  const { REWRITE_TOKENS, nearCap } = mod.internals;
  assert.ok(REWRITE_TOKENS >= 4096);
  await enhanceOnce("fix the login page");
  assert.ok(calls().every((call) => call.params.max_tokens === REWRITE_TOKENS));
  assert.equal(nearCap("Goal: fix it.\n1. Find the bug."), false);
  assert.equal(nearCap("x".repeat(REWRITE_TOKENS * 4)), true);
});

test("the score grades the rewrite against the original draft on five criteria", async () => {
  app.reply = '{"clarity":5,"specificity":4,"actionability":4,"verifiability":2,"faithfulness":5,"reason":"No proof step."}';
  const score = await mod.internals.geValScore("fix teh login", "Fix the login.\n1. Find the bug.");
  const { instructions, input } = calls()[0].params;
  assert.match(instructions, /faithfulness/);
  assert.match(input, /ORIGINAL DRAFT:\n"""\nfix teh login/);
  assert.match(input, /REWRITE TO GRADE:\n"""\nFix the login\./);
  assert.equal(score.total, 80);
  assert.deepEqual(Object.keys(score.parts), ["clarity", "specificity", "actionability", "verifiability", "faithfulness"]);
});

const CHAT = [
  { role: "user", text: "old one" },
  { role: "assistant", text: "old reply" },
  { role: "user", text: "switch my voice to George\n\n--- Attached Context ---\nsecret file text" },
  { role: "tool", name: "terminal", context: "ran a command" },
  { role: "assistant", text: "Working on it." },
  { role: "assistant", text: "Done. The voice is now George." },
  { role: "user", text: "[note for the model]", display_kind: "internal_notification" },
  { role: "user", text: "too annoying\n\n[System: skills changed]" },
  { role: "assistant", text: "I changed it to Charlotte. Want a different one?" },
  { role: "user", text: "is it faster now?" },
];
const history = () => app.requests.filter((request) => request.method === "session.history");

test("the chat is not read unless the setting is on", async () => {
  app.history = CHAT;
  await enhanceOnce("an asian girl voice");
  app.settings = { voice: "sharpen" };
  clearVoices();
  await enhanceOnce("an asian girl voice");
  assert.equal(history().length, 0);
  assert.ok(calls().every((call) => !/CONVERSATION SO FAR/.test(call.params.input) && !/Conversation\nBefore the draft/.test(call.params.instructions)));
});

test("with the setting on, the last three turns go with the draft, without attachments, notes or tool output", async () => {
  app.history = CHAT;
  app.settings = { voice: "sharpen", read_chat: true };
  const meta = {};
  await enhanceOnce("an asian girl voice", undefined, meta);
  assert.deepEqual(history().map((request) => request.params), [{ session_id: "s1" }]);
  const { instructions, input } = calls()[0].params;
  assert.match(instructions, /deeper, not bigger[\s\S]*Conversation\nBefore the draft you get the recent conversation/);
  assert.equal(input, "CONVERSATION SO FAR (oldest first):\n" + meta.conversation + "\n\nRewrite this request as an agent prompt:\n\nan asian girl voice\n\n---");
  assert.equal(meta.conversation, [
    "[user] switch my voice to George",
    "[agent] Done. The voice is now George.",
    "[user] too annoying",
    "[agent] I changed it to Charlotte. Want a different one?",
    "[user] is it faster now?",
  ].join("\n\n"));
});

test("a long reply is shortened, and the newest reply keeps the most", () => {
  const { formatChat } = mod.internals;
  const long = "a".repeat(400) + "MIDDLE".repeat(600) + "z".repeat(1600);
  const text = formatChat([{ role: "user", text: "one" }, { role: "assistant", text: long }, { role: "user", text: "two" }, { role: "assistant", text: long }]);
  const [, first, , last] = text.split("\n\n");
  assert.ok(first.length < 800 && last.length < 2100 && last.length > first.length);
  assert.ok(last.endsWith("z".repeat(1600)) && last.includes(" [...] "));
  assert.equal(formatChat(undefined), "");
});

test("other voices, an unreadable chat or no chat rewrite the draft alone", async () => {
  app.history = CHAT;
  app.settings = { voice: "verify", read_chat: true };
  await enhanceOnce("fix the login page");
  assert.equal(history().length, 0);
  assert.equal(calls()[0].params.input, "REQUEST:\nfix the login page");
  for (const setup of [() => { app.historyFail = true; }, () => { app.sessionId = ""; }]) {
    clearVoices();
    app.requests = [];
    app.settings = { voice: "sharpen", read_chat: true };
    setup();
    assert.equal(await enhanceOnce("fix the login page"), "Rewritten.");
    assert.doesNotMatch(calls()[0].params.input, /CONVERSATION SO FAR/);
    assert.doesNotMatch(calls()[0].params.instructions, /Before the draft you get/);
  }
});

test("the score is told what the rewriter saw", async () => {
  app.reply = '{"clarity":5,"specificity":5,"actionability":5,"verifiability":5,"faithfulness":5,"reason":"ok"}';
  await mod.internals.geValScore("an asian girl voice", "Change my Hermes voice.", "[user] too annoying", "s1");
  assert.match(calls()[0].params.input, /^The rewriter also saw the conversation below[\s\S]*\[user\] too annoying[\s\S]*ORIGINAL DRAFT:/);
  await mod.internals.geValScore("an asian girl voice", "Change my Hermes voice.");
  assert.match(calls()[1].params.input, /^ORIGINAL DRAFT:/);
});

test("when the setting is on and nothing was read, the reason is kept for the toast", async () => {
  const cases = [
    [() => { app.history = []; }, "this chat has no earlier messages"],
    [() => { app.historyFail = true; }, "could not read this chat (no such session)"],
    [() => { app.sessionId = ""; }, "no chat is open yet"],
    [() => { app.settings = { voice: "verify", read_chat: true }; }, "it works with the sharpen and quick voices"],
  ];
  for (const [setup, why] of cases) {
    clearVoices();
    Object.assign(app, { sessionId: "s1", requests: [], history: CHAT, historyFail: false, settings: { voice: "sharpen", read_chat: true } });
    setup();
    const meta = {};
    await enhanceOnce("fix the login page", undefined, meta);
    assert.equal(meta.conversation, "");
    if (why instanceof RegExp) assert.match(meta.chatNote, why);
    else assert.equal(meta.chatNote, why);
  }
  clearVoices();
  Object.assign(app, { sessionId: "s1", requests: [], history: CHAT, historyFail: false, settings: { voice: "sharpen", read_chat: true } });
  const read = {};
  await enhanceOnce("fix the login page", undefined, read);
  assert.ok(read.conversation && read.chatNote === "");
  clearVoices();
  app.settings = { voice: "sharpen" };
  const off = {};
  await enhanceOnce("fix the login page", undefined, off);
  assert.equal(off.chatNote, "");
});

test("the chat is read with the focused profile when there is one", async () => {
  app.history = CHAT;
  app.profile = "work";
  app.settings = { voice: "sharpen", read_chat: true };
  await enhanceOnce("fix the login page");
  assert.deepEqual(history().map((request) => request.params), [{ session_id: "s1", profile: "work" }]);
});

const carriesChat = () => calls().filter((call) => /CONVERSATION/.test(call.params.input));

test("a failed call with chat history is never retried without the chat", async () => {
  app.history = CHAT;
  app.settings = { voice: "sharpen", read_chat: true };
  app.oneshotFail = true;
  await assert.rejects(enhanceOnce("fix the login page"), /model unavailable/);
  assert.deepEqual(calls().map((call) => call.params.session_id), ["s1"]);
  app.requests = [];
  await assert.rejects(mod.internals.geValScore("draft one", "Rewrite.", "[user] too annoying", "s1"));
  assert.deepEqual(calls().map((call) => call.params.session_id), ["s1"]);
});

test("history stays home when the call could reach another model or that cannot be confirmed", async () => {
  const cases = [
    [{ pinned: false, why: "fallback models are set up" }, /^fallback models are set up; Allow fallback models is off$/],
    [{}, /unknown/],
    [null, /could not confirm/],
  ];
  for (const [route, why] of cases) {
    clearVoices();
    Object.assign(app, { requests: [], history: CHAT, route, settings: { voice: "sharpen", read_chat: true } });
    const meta = {};
    assert.equal(await enhanceOnce("fix the login page", undefined, meta), "Rewritten.");
    assert.match(meta.chatNote, why);
    assert.equal(history().length, 0);
    assert.equal(await mod.internals.geValScore("draft one", "Rewrite.", "[user] too annoying", "s1"), null);
    assert.equal(carriesChat().length, 0);
  }
});

test("allowing fallback models is a separate choice that lets history go", async () => {
  Object.assign(app, { history: CHAT, route: { pinned: false, why: "fallback models are set up" } });
  app.settings = { voice: "sharpen", read_chat: true, chat_fallback: true };
  await enhanceOnce("fix the login page");
  assert.equal(carriesChat().length, 1);
  clearVoices();
  app.requests = [];
  app.settings = { voice: "sharpen", chat_fallback: true };
  await enhanceOnce("fix the login page");
  assert.equal(history().length + carriesChat().length, 0);
});

test("the score of a chat-aware rewrite stays with the chat it was read from", async () => {
  app.history = CHAT;
  app.settings = { voice: "sharpen", read_chat: true };
  const meta = {};
  await enhanceOnce("fix the login page", undefined, meta);
  app.sessionId = "s2";
  await mod.internals.geValScore("fix the login page", "Rewrite.", meta.conversation, meta.chat);
  assert.deepEqual(carriesChat().map((call) => call.params.session_id), ["s1", "s1"]);
});
