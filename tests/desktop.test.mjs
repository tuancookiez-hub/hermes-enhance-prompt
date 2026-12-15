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
  Object.assign(app, { profile: "", sessionId: "s1", requests: [], navigations: [], settings: null, settingsFail: false, reply: "Rewritten." });
});

test("with no voice saved, the first click is the original brief rewrite", async () => {
  assert.equal(await enhanceOnce("fix the login page", undefined, 1), "Rewritten.");
  const { instructions, input, session_id } = calls()[0].params;
  assert.match(instructions, /You rewrite a user's draft/);
  assert.match(instructions, /Stage 1: Clarify/);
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
    assert.equal(await enhanceOnce("fix the login page", undefined, 2), original);
  } finally {
    host.request = request;
  }
  assert.equal(calls().length, 2);
  assert.ok(calls().every((call) => call.params.task === "enhance_prompt"));
  assert.equal(calls()[0].params.session_id, "gone");
  assert.equal("session_id" in calls()[1].params, false);
  assert.equal(calls()[1].params.profile, "work");
});

test("a saved voice shapes the first click", async () => {
  app.settings = { voice: "verify" };
  await enhanceOnce("fix the login page", undefined, 1);
  const { instructions, input, max_tokens } = calls()[0].params;
  assert.match(instructions, /Prove it:/);
  assert.doesNotMatch(instructions, /\{voice\}|You rewrite a user's draft/);
  assert.equal(input, "REQUEST:\nfix the login page");
  assert.equal(max_tokens, mod.internals.REWRITE_TOKENS);
});

test("later stages keep their own shape whatever the voice", async () => {
  app.settings = { voice: "questions" };
  await enhanceOnce("fix the login page", undefined, 2);
  assert.match(calls()[0].params.instructions, /Stage 2: Detail/);
  assert.equal(reads().length, 0);
});

test("a custom voice uses the user's words literally", async () => {
  app.settings = { voice: "custom", custom_voice: "Sound like a pirate. Costs $& more." };
  await enhanceOnce("fix the login page", undefined, 1);
  assert.match(calls()[0].params.instructions, /written by the user: Sound like a pirate\. Costs \$& more\./);
});

test("an empty custom voice, an unknown voice or unreadable settings keep the brief rewrite", async () => {
  const setups = [
    () => { app.settings = { voice: "custom", custom_voice: "  " }; },
    () => { app.settings = { voice: "friendly" }; },
    () => { app.settingsFail = true; },
  ];
  for (const setup of setups) {
    clearVoices();
    app.requests = [];
    setup();
    await enhanceOnce("fix the login page", undefined, 1);
    assert.match(calls()[0].params.instructions, /You rewrite a user's draft/);
  }
});

test("settings are read once per profile until a save clears them", async () => {
  app.settings = { voice: "concise" };
  await enhanceOnce("fix the login page", undefined, 1);
  await enhanceOnce("fix the login page", undefined, 1);
  assert.equal(reads().length, 1);
  app.profile = "work";
  await enhanceOnce("fix the login page", undefined, 1);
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
  await enhanceOnce("fix the login page", undefined, 1);
  app.settings = { voice: "verify" };
  changed();
  await enhanceOnce("fix the login page", undefined, 1);
  assert.match(calls().at(-1).params.instructions, /Prove it:/);
  items.find((item) => item.id === "palette-voice").data.run();
  assert.deepEqual(app.navigations, ["/settings?tab=plugins&plugin=enhance-prompt"]);
});

test("every rewrite gets room for a long brief, and a rewrite near the cap is flagged", async () => {
  const { REWRITE_TOKENS, nearCap } = mod.internals;
  assert.ok(REWRITE_TOKENS >= 4096);
  await enhanceOnce("fix the login page", undefined, 1);
  await enhanceOnce("fix the login page", undefined, 3);
  assert.ok(calls().every((call) => call.params.max_tokens === REWRITE_TOKENS));
  assert.equal(nearCap("Goal: fix it.\n1. Find the bug."), false);
  assert.equal(nearCap("x".repeat(REWRITE_TOKENS * 4)), true);
});

test("stage 3 sharpens, and only clarify and sharpen replace the draft", async () => {
  app.settings = { voice: "questions" };
  await enhanceOnce("fix the login page", undefined, 3);
  assert.match(calls()[0].params.instructions, /Stage 3: Sharpen/);
  assert.match(calls()[0].params.instructions, /deeper, not bigger/);
  const { replacesDraft } = mod.internals;
  assert.deepEqual([1, 2, 3].map(replacesDraft), [true, false, true]);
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
