// The Settings dialog: connection, which AI sits where, and how the table decides.

import { MEMBERS } from "../src/members.js";
import { FALLBACK_MODEL, OPENROUTER_BASE_URL, PRESETS, SCRIBE_MODELS, resolveScribeModel, resolveSeatModels } from "../src/models.js";
import { createProvider, fetchModelCatalog } from "../src/providers.js";
import { RULES } from "../src/tally.js";
import { $, h } from "./dom.js";
import { DEFAULT_SETTINGS } from "./storage.js";

export function initSettings({ getSettings, getKey, onSave, onCatalog }) {
  const dialog = $("#dlg-settings");
  const form = $("#settings-form");
  const el = {
    provider: $("#s-provider"),
    baseUrl: $("#s-baseurl"),
    customBlock: $("#s-custom-block"),
    keyBlock: $("#s-key-block"),
    key: $("#s-key"),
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

  let draft = structuredClone(DEFAULT_SETTINGS);
  let catalog = null; // Set of model ids OpenRouter currently offers
  let catalogRequested = false;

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

    if (provider === "custom") draft.preset = "single";
    el.preset.value = draft.preset;
    el.preset.disabled = provider === "custom";
    el.singleBlock.hidden = draft.preset !== "single";
    el.seats.hidden = draft.preset === "single";

    const preset = PRESETS.find((p) => p.id === draft.preset);
    el.presetHint.textContent =
      provider === "custom"
        ? "With another service, type the model name that service uses. The built-in plans use OpenRouter model names."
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

  async function loadCatalog() {
    if (catalogRequested) return;
    catalogRequested = true;
    el.catalogNote.textContent = "Loading OpenRouter's model list…";
    try {
      const models = await fetchModelCatalog();
      catalog = new Set(models.map((m) => m.id));
      el.datalist.replaceChildren(...models.map((m) => h("option", { value: m.id, label: m.name })));
      el.catalogNote.textContent = `${models.length} models available on OpenRouter. A model highlighted in orange is not on that list; its seat would fall back to ${FALLBACK_MODEL}.`;
      onCatalog?.(catalog);
      markUnknown();
    } catch {
      catalogRequested = false; // try again next time the dialog opens
      el.catalogNote.textContent = "Could not load OpenRouter's model list (offline?). You can still type any model name.";
    }
  }

  function showNotice(message, helpUrl) {
    el.notice.hidden = !message;
    el.notice.replaceChildren(message ?? "");
    if (message && helpUrl) el.notice.append(" ", h("a", { href: helpUrl, target: "_blank", rel: "noopener noreferrer" }, "Open the provider's page."));
  }

  function collect() {
    const concurrency = Math.min(20, Math.max(1, Math.round(Number(el.concurrency.value) || DEFAULT_SETTINGS.concurrency)));
    const scribe = el.scribe.value.trim();
    return {
      ...draft,
      provider: el.provider.value,
      baseUrl: el.baseUrl.value.trim(),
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
    renderScribe();
  });
  el.scribe.addEventListener("input", markUnknown);
  el.single.addEventListener("input", markUnknown);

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
