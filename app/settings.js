// The Settings dialog: connection, which AI sits where, and how the table decides.

import { MEMBERS } from "../src/members.js";
import { FALLBACK_MODEL, OPENROUTER_BASE_URL, PRESETS, SCRIBE_MODELS, resolveScribeModel, resolveSeatModels } from "../src/models.js";
import { createProvider, fetchModelCatalog, normalizeBaseUrl } from "../src/providers.js";
import { RULES } from "../src/tally.js";
import { $, h } from "./dom.js";
import { DEFAULT_SETTINGS } from "./storage.js";

// One-click starting points for programs that run on this computer and speak the OpenAI chat format.
const GATEWAYS = [
  {
    id: "freellmapi",
    label: "FreeLLMAPI",
    baseUrl: "http://127.0.0.1:31415/v1",
    model: "auto",
    concurrency: 3,
    note: "FreeLLMAPI: the model “auto” lets the gateway pick the best free model for each request. Use the gateway key from its Keys page. The gateway only accepts web pages it knows: open this app at http://127.0.0.1:5173 (see the README), or the gateway will refuse it.",
  },
  {
    id: "ollama",
    label: "Ollama",
    baseUrl: "http://127.0.0.1:11434/v1",
    model: "",
    concurrency: 2,
    note: "Ollama: type the name of a model you have downloaded. No key is needed. Local programs usually have to be told to accept requests from websites (see the README).",
  },
  {
    id: "lmstudio",
    label: "LM Studio",
    baseUrl: "http://127.0.0.1:1234/v1",
    model: "",
    concurrency: 2,
    note: "LM Studio: start its local server, load a model and type that model's name. Local programs usually have to be told to accept requests from websites (see the README).",
  },
];

const safeNormalize = (value) => {
  try {
    return normalizeBaseUrl(value);
  } catch {
    return "";
  }
};

export function initSettings({ getSettings, getKey, onSave, onCatalog }) {
  const dialog = $("#dlg-settings");
  const form = $("#settings-form");
  const el = {
    provider: $("#s-provider"),
    baseUrl: $("#s-baseurl"),
    gatewayNote: $("#s-gateway-note"),
    quickfill: $("#s-quickfill"),
    customBlock: $("#s-custom-block"),
    keyBlock: $("#s-key-block"),
    key: $("#s-key"),
    keyHelp: $("#s-key-help"),
    remember: $("#s-remember"),
    test: $("#btn-test"),
    testResult: $("#test-result"),
    preset: $("#s-preset"),
    presetHint: $("#s-preset-hint"),
    singleBlock: $("#s-single-block"),
    single: $("#s-single"),
    seats: $("#s-seats"),
    seatModels: $("#seat-models"),
    scribe: $("#s-scribe"),
    datalist: $("#model-list"),
    catalogNote: $("#catalog-note"),
    rule: $("#s-rule"),
    veto: $("#s-veto"),
    region: $("#s-region"),
    language: $("#s-language"),
    concurrency: $("#s-concurrency"),
    notice: $("#settings-notice"),
  };

  const defaultGatewayNote = el.gatewayNote.textContent;
  let draft = structuredClone(DEFAULT_SETTINGS);
  let catalog = null; // Set of model ids OpenRouter currently offers (only used to flag unknown names on OpenRouter)
  let catalogFor = ""; // which connection the loaded model list belongs to

  el.preset.append(...PRESETS.map((p) => h("option", { value: p.id }, p.label)));
  el.rule.append(...Object.entries(RULES).map(([id, rule]) => h("option", { value: id }, `${rule.label}: ${rule.text}`)));

  const presetDefaults = () => resolveSeatModels({ members: MEMBERS, preset: draft.preset, singleModel: draft.singleModel });
  const scribeDefault = () => resolveScribeModel({ preset: draft.preset, singleModel: draft.singleModel });

  function markUnknown() {
    const check = draft.provider === "openrouter" && catalog;
    for (const input of dialog.querySelectorAll("[data-model-input]")) {
      const value = input.value.trim();
      const unknown = Boolean(check && value && !catalog.has(value));
      input.classList.toggle("unknown", unknown);
      input.title = unknown ? `Not on OpenRouter's current list. If it fails, this seat falls back to ${FALLBACK_MODEL}.` : "";
    }
  }

  function renderSeatRows() {
    const defaults = presetDefaults();
    el.seatModels.replaceChildren(
      ...MEMBERS.map((member) => {
        const input = h("input", {
          type: "text",
          list: "model-list",
          spellcheck: "false",
          "aria-label": `AI model for ${member.role}`,
          dataset: { seat: member.id, modelInput: "" },
        });
        input.value = draft.modelOverrides[member.id] ?? defaults[member.id];
        input.addEventListener("input", () => {
          const value = input.value.trim();
          if (value && value !== presetDefaults()[member.id]) draft.modelOverrides[member.id] = value;
          else delete draft.modelOverrides[member.id];
          markUnknown();
        });
        return h("label", { class: "seat-model" }, h("span", { class: "avatar sm", "aria-hidden": "true" }, member.emoji), h("span", { class: "seat-label" }, member.role), input);
      }),
    );
    markUnknown();
  }

  function renderScribe() {
    el.scribe.value = draft.scribeModel || scribeDefault();
    markUnknown();
  }

  function syncVisibility() {
    const { provider } = draft;
    el.customBlock.hidden = provider !== "custom";
    el.keyBlock.hidden = provider === "demo";
    el.test.disabled = provider === "demo";
    el.keyHelp.hidden = provider !== "openrouter";
    el.key.placeholder = provider === "custom" ? "The key for this service (leave empty if it needs none)" : "sk-or-v1-…";

    if (provider === "custom") draft.preset = "single";
    el.preset.value = draft.preset;
    el.preset.disabled = provider === "custom";
    el.singleBlock.hidden = draft.preset !== "single";
    el.seats.hidden = provider === "demo";

    const preset = PRESETS.find((p) => p.id === draft.preset);
    el.presetHint.textContent =
      provider === "custom"
        ? "With another service, type the model name that service uses (a gateway such as FreeLLMAPI also understands “auto”, which lets it choose). The built-in plans use OpenRouter model names. You can still choose a different model for any seat below."
        : provider === "demo"
          ? "Demo mode ignores these choices: no real AI is called."
          : (preset?.hint ?? "");
  }

  function fillForm() {
    el.provider.value = draft.provider;
    el.baseUrl.value = draft.baseUrl;
    el.key.value = getKey();
    el.remember.checked = draft.rememberKey;
    el.single.value = draft.singleModel;
    el.rule.value = draft.rule;
    el.veto.checked = draft.veto;
    el.region.value = draft.region;
    el.language.value = draft.language;
    el.concurrency.value = draft.concurrency;
    el.testResult.textContent = "";
    syncVisibility();
    renderSeatRows();
    renderScribe();
  }

  // The model list comes from OpenRouter, or from the other service you chose (using your key, if it wants one).
  async function loadCatalog() {
    if (draft.provider === "demo") return;
    const custom = draft.provider === "custom";
    const baseUrl = custom ? safeNormalize(el.baseUrl.value) : OPENROUTER_BASE_URL;
    if (!baseUrl) {
      catalogFor = "";
      catalog = null;
      el.datalist.replaceChildren();
      el.catalogNote.textContent = "";
      return;
    }
    const apiKey = custom ? el.key.value.trim() : "";
    const wanted = `${baseUrl}|${apiKey ? "key" : ""}`;
    if (catalogFor === wanted) return; // already loaded (or loading) for this connection
    catalogFor = wanted;
    el.catalogNote.textContent = custom ? "Loading the model list from this service…" : "Loading OpenRouter's model list…";
    try {
      const models = await fetchModelCatalog({ baseUrl, apiKey });
      if (catalogFor !== wanted) return; // the connection was changed while this was loading
      catalog = custom ? null : new Set(models.map((m) => m.id));
      el.datalist.replaceChildren(...models.map((m) => h("option", { value: m.id, label: m.name })));
      el.catalogNote.textContent = custom
        ? `${models.length} models found on this service. The names are suggestions: you can type any name the service accepts.`
        : `${models.length} models available on OpenRouter. A model highlighted in orange is not on that list; its seat would fall back to ${FALLBACK_MODEL}.`;
      onCatalog?.(catalog);
      markUnknown();
    } catch (err) {
      if (catalogFor === wanted) catalogFor = ""; // try again next time
      catalog = null;
      el.catalogNote.textContent = custom
        ? `Could not read the model list from this service${err.status === 401 ? " (it rejected the key)" : ""}. You can still type a model name. If it is a program on this computer, it may be switched off, or refusing requests from this site.`
        : "Could not load OpenRouter's model list (offline?). You can still type any model name.";
    }
  }

  function applyGateway(gateway) {
    el.baseUrl.value = gateway.baseUrl;
    draft.baseUrl = gateway.baseUrl;
    if (gateway.model || !el.single.value.trim()) {
      el.single.value = gateway.model;
      draft.singleModel = gateway.model;
    }
    el.concurrency.value = gateway.concurrency; // free and local programs prefer fewer requests at a time
    el.gatewayNote.textContent = gateway.note;
    showNotice("");
    renderSeatRows();
    renderScribe();
    loadCatalog();
    (gateway.model ? el.key : el.single).focus();
  }

  function showNotice(message, helpUrl) {
    el.notice.hidden = !message;
    el.notice.replaceChildren(message ?? "");
    if (message && helpUrl) el.notice.append(" ", h("a", { href: helpUrl, target: "_blank", rel: "noopener noreferrer" }, "Open the provider's page."));
  }

  function collect() {
    const concurrency = Math.min(20, Math.max(1, Math.round(Number(el.concurrency.value) || DEFAULT_SETTINGS.concurrency)));
    const scribe = el.scribe.value.trim();
    const typedUrl = el.baseUrl.value.trim();
    return {
      ...draft,
      provider: el.provider.value,
      baseUrl: safeNormalize(typedUrl) || typedUrl, // adds /v1 to a bare address such as http://127.0.0.1:31415
      singleModel: el.single.value.trim(),
      scribeModel: scribe && scribe !== scribeDefault() ? scribe : "",
      rule: el.rule.value,
      veto: el.veto.checked,
      region: el.region.value.trim() || DEFAULT_SETTINGS.region,
      language: el.language.value.trim() || DEFAULT_SETTINGS.language,
      concurrency,
      rememberKey: el.remember.checked,
    };
  }

  function validate(settings) {
    if (settings.provider === "demo") return null;
    if (settings.provider === "custom") {
      let url;
      try {
        url = new URL(settings.baseUrl);
      } catch {
        return "Enter the API address of the service, for example https://api.openai.com/v1";
      }
      const local = ["localhost", "127.0.0.1"].includes(url.hostname);
      if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) return "The API address must start with https:// (http:// is only allowed for localhost).";
    }
    // "One model for everyone" needs a model. Without this check an empty name was sent to the provider.
    if (settings.preset === "single" && !settings.singleModel) {
      return settings.provider === "custom" ? "Enter the model name to use for every seat." : "Type a model name under “Model for everyone”, or choose another plan.";
    }
    return null;
  }

  function save() {
    const settings = collect();
    const problem = validate(settings);
    if (problem) {
      showNotice(problem);
      return;
    }
    onSave(settings, { key: el.key.value.trim(), remember: settings.rememberKey });
    dialog.close();
  }

  async function testConnection() {
    const settings = collect();
    const problem = validate(settings);
    if (problem) {
      el.testResult.textContent = problem;
      return;
    }
    const model = settings.preset === "single" ? settings.singleModel : SCRIBE_MODELS.economy;
    el.test.disabled = true;
    el.testResult.textContent = `Testing with ${model}…`;
    try {
      const provider = createProvider({
        baseUrl: settings.provider === "custom" ? settings.baseUrl : OPENROUTER_BASE_URL,
        apiKey: el.key.value.trim(),
        retries: 1,
      });
      const reply = await provider.chat({ model, messages: [{ role: "user", content: "Reply with the single word: ready" }], maxTokens: 200 });
      el.testResult.textContent = `✓ Connected. ${model} answered: “${reply.text.trim().slice(0, 40)}”`;
    } catch (err) {
      el.testResult.textContent = `✗ ${err.message}`;
    } finally {
      el.test.disabled = el.provider.value === "demo";
    }
  }

  el.provider.addEventListener("change", () => {
    const leavingCustom = draft.provider === "custom" && el.provider.value !== "custom";
    draft.provider = el.provider.value;
    if (leavingCustom) {
      // Another service forces "one model for everyone", and the model name it held belongs to that service.
      // Do not leave the plan stuck on it, with an empty or foreign model name, once back on OpenRouter.
      draft.preset = "best";
      draft.singleModel = "";
      draft.modelOverrides = {};
      draft.scribeModel = "";
      el.single.value = "";
    }
    syncVisibility();
    renderSeatRows();
    renderScribe();
    loadCatalog();
  });
  el.preset.addEventListener("change", () => {
    draft.preset = el.preset.value;
    draft.modelOverrides = {};
    draft.scribeModel = "";
    syncVisibility();
    renderSeatRows();
    renderScribe();
    if (draft.preset === "single" && !el.single.value.trim()) el.single.focus();
  });
  el.single.addEventListener("input", () => {
    draft.singleModel = el.single.value.trim();
    renderSeatRows(); // seats that have no model of their own follow the one for everyone
    renderScribe();
  });
  el.baseUrl.addEventListener("change", () => {
    el.gatewayNote.textContent = defaultGatewayNote;
    loadCatalog();
  });
  el.key.addEventListener("change", loadCatalog);
  el.scribe.addEventListener("input", markUnknown);
  el.single.addEventListener("input", markUnknown);

  el.quickfill.append(...GATEWAYS.map((gateway) => h("button", { type: "button", class: "chip-btn", onclick: () => applyGateway(gateway) }, gateway.label)));

  $("#btn-test").addEventListener("click", testConnection);
  $("#btn-save").addEventListener("click", save);
  $("#btn-reset").addEventListener("click", () => {
    draft = structuredClone(DEFAULT_SETTINGS);
    showNotice("");
    fillForm();
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    save();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  for (const button of dialog.querySelectorAll("[data-close]")) button.addEventListener("click", () => dialog.close());

  return {
    open(notice, helpUrl) {
      draft = structuredClone(getSettings());
      showNotice(notice, helpUrl);
      fillForm();
      dialog.showModal();
      loadCatalog();
      if (notice && draft.provider !== "demo") el.key.focus();
    },
  };
}
