// Stand-ins for @hermes/plugin-sdk and react. Tests set the fake app state on `app`.
export const app = { profile: "", sessionId: "s1", requests: [], navigations: [], settings: null, settingsFail: false, reply: "Rewritten.", history: [], historyFail: false, route: { pinned: true, why: "" }, oneshotFail: false };

const row = () => ({
  key: "enhance-prompt",
  name: "enhance-prompt",
  settings_schema: [
    { key: "voice", value: app.settings?.voice ?? "brief" },
    { key: "custom_voice", value: app.settings?.custom_voice ?? "" },
    { key: "read_chat", value: app.settings?.read_chat ?? false },
    { key: "chat_fallback", value: app.settings?.chat_fallback ?? false },
  ],
});

export const host = {
  state: {
    focusedSessionId: { get: () => app.sessionId },
    focusedSessionProfile: { get: () => app.profile },
    busy: { get: () => false },
    model: { get: () => "" },
  },
  notify: () => {},
  navigate: (path) => app.navigations.push(path),
  request: async (method, params) => {
    app.requests.push({ method, params });
    if (method === "plugins.manage") {
      if (app.settingsFail) throw new Error("unavailable");
      return { plugins: [{ key: "other" }, ...(app.settings ? [row()] : [])] };
    }
    if (method === "session.history") {
      if (app.historyFail) throw new Error("no such session");
      return { count: app.history.length, messages: app.history };
    }
    if (method === "plugin.enhance-prompt.chat_route") {
      if (!app.route) throw new Error("method not found");
      return app.route;
    }
    if (app.oneshotFail) throw new Error("model unavailable");
    return { text: app.reply };
  },
  composer: { getDraft: async () => "", setDraft: async () => true },
};

export const jsx = (type, props) => ({ type, props });
export const jsxs = jsx;
export const useState = (value) => [value, () => {}];
export const useRef = (value) => ({ current: value });
export const useEffect = () => {};
export const useCallback = (fn) => fn;
export const useValue = (atom) => atom.get();
export const cn = (...parts) => parts.filter(Boolean).join(" ");
export const Button = "button";
export const Codicon = "icon";
export const Tip = "tip";
export const COMPOSER_AREAS = { actions: "composer.actions" };
export const KEYBINDS_AREA = "keybinds";
export const PALETTE_AREA = "palette";
export const pluginSettingsHref = (plugin) => `/settings?tab=plugins&plugin=${plugin}`;
