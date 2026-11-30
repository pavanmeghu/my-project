// Which AI each professional uses.
//
// Models are OpenRouter slugs (https://openrouter.ai/models), so a single API key reaches every lab.
// Every slug below was checked against OpenRouter's live model list on MODELS_CHECKED_ON.
// "Best" changes quickly, so every seat can be overridden: in Settings (web), with --model (CLI),
// or by editing this table.
//
// How the defaults were picked: where one model is clearly the right tool for a seat (the strongest
// coding model for the Software Engineer) it gets that seat. Elsewhere, seats are spread across labs
// on purpose: models from different labs have different blind spots, and a table of one model talking
// to itself tends to agree with itself. These are judgment calls guided by public leaderboards and each
// vendor's own description of the model; they are not benchmarks run for this project.

export const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
export const MODELS_CHECKED_ON = "2026-11-30";

// Used when a seat's model is unavailable (retired, renamed, or not enabled for the key).
export const FALLBACK_MODEL = "anthropic/claude-sonnet-5.5";

export const PRESETS = [
  { id: "best", label: "Best AI per seat (recommended)", hint: "A top model matched to each profession, from seven labs. Roughly $1.50-3 per council." },
  { id: "balanced", label: "Balanced", hint: "Same idea with mid-priced models. Roughly $1 per council." },
  { id: "economy", label: "Economy", hint: "Small fast models from four labs. Cents per council." },
  { id: "single", label: "One model for everyone", hint: "Every seat uses the model you type in." },
];

export const SCRIBE_MODELS = {
  best: "anthropic/claude-opus-5.5",
  balanced: "anthropic/claude-sonnet-5.5",
  economy: "anthropic/claude-haiku-5.5",
};

const HAIKU = "anthropic/claude-haiku-5.5";
const DS_FLASH = "deepseek/deepseek-v4.1-flash";
const QWEN_FLASH = "qwen/qwen3.8-flash";
const GLM_FLASH = "z-ai/glm-5.3-flash";

export const SEAT_MODELS = {
  ias: {
    best: "google/gemini-4-argon",
    balanced: "google/gemini-4-argon",
    economy: DS_FLASH,
    why: "Google's flagship reasoning model; a long context window suits policy papers and multi-step planning.",
  },
  police: {
    best: "x-ai/grok-4.7",
    balanced: "x-ai/grok-4.7",
    economy: GLM_FLASH,
    why: "The Grok flagship, built for knowledge work; a direct style that suits scenario and misuse thinking.",
  },
  teacher: {
    best: "google/gemini-4-carbon",
    balanced: "google/gemini-4-carbon",
    economy: HAIKU,
    why: "Frontier Gemini model: multilingual and multimodal, good at explaining things simply.",
  },
  doctor: {
    best: "openai/gpt-6.2-astra",
    balanced: "openai/gpt-6.2-sol",
    economy: QWEN_FLASH,
    why: "OpenAI's flagship for professional and scientific work.",
  },
  lawyer: {
    best: "anthropic/claude-fable-5.2",
    balanced: "anthropic/claude-opus-5.5",
    economy: HAIKU,
    why: "Anthropic's most capable model, for careful reading of fine print and edge cases.",
  },
  ca: {
    best: "openai/gpt-6.2-sol",
    balanced: "openai/gpt-6.2-sol",
    economy: DS_FLASH,
    why: "Efficient OpenAI model with strong numerical reasoning.",
  },
  engineer: {
    best: "anthropic/claude-opus-5.5",
    balanced: "anthropic/claude-sonnet-5.5",
    economy: QWEN_FLASH,
    why: "At or near the top of public coding leaderboards.",
  },
  founder: {
    best: "moonshotai/kimi-k3.1-pro",
    balanced: "moonshotai/kimi-k3.1-pro",
    economy: GLM_FLASH,
    why: "Open-weight flagship from a different lab: a fresh, risk-taking angle.",
  },
  farmer: {
    best: "deepseek/deepseek-v4-pro-0813",
    balanced: "deepseek/deepseek-v4-pro-0813",
    economy: DS_FLASH,
    why: "Strong general reasoning at a low price, from a lab not used by the seats around it.",
  },
  army: {
    best: "qwen/qwen4-max",
    balanced: "qwen/qwen4-max",
    economy: HAIKU,
    why: "Alibaba's flagship, with reasoning on by default, which suits contingency planning.",
  },
  journalist: {
    best: "x-ai/grok-4.7",
    balanced: "x-ai/grok-4.7",
    economy: QWEN_FLASH,
    why: "The Grok flagship, built for knowledge work; direct, which suits a sceptical questioner.",
  },
  scientist: {
    best: "openai/gpt-6.2-astra",
    balanced: "openai/gpt-6.2-sol",
    economy: GLM_FLASH,
    why: "OpenAI describes its flagship as suited to scientific research.",
  },
  civil: {
    best: "qwen/qwen4-max",
    balanced: "qwen/qwen4-max",
    economy: DS_FLASH,
    why: "Accepts text, image and video, which helps with drawings and site photos.",
  },
  banker: {
    best: "qwen/qwen4-max",
    balanced: "qwen/qwen4-max",
    economy: HAIKU,
    why: "Strong reasoning at a moderate price.",
  },
  social: {
    best: "anthropic/claude-sonnet-5.5",
    balanced: "anthropic/claude-sonnet-5.5",
    economy: QWEN_FLASH,
    why: "Natural, humane prose at a mid price.",
  },
  environment: {
    best: "google/gemini-4-argon",
    balanced: "google/gemini-4-argon",
    economy: GLM_FLASH,
    why: "Google positions it for deep mathematical and scientific problem solving.",
  },
  shopkeeper: {
    best: "anthropic/claude-sonnet-5.5",
    balanced: "anthropic/claude-sonnet-5.5",
    economy: DS_FLASH,
    why: "Reliable plain-language answers at a mid price.",
  },
  operations: {
    best: "openai/gpt-6.2-sol",
    balanced: "openai/gpt-6.2-sol",
    economy: HAIKU,
    why: "Efficient, versatile everyday model; good at structured plans.",
  },
  psychologist: {
    best: "moonshotai/kimi-k3.1-pro",
    balanced: "moonshotai/kimi-k3.1-pro",
    economy: QWEN_FLASH,
    why: "Open-weight reasoning model from a different lab, so this seat does not echo its neighbours.",
  },
  judge: {
    best: "anthropic/claude-fable-5.2",
    balanced: "anthropic/claude-opus-5.5",
    economy: GLM_FLASH,
    why: "Anthropic's most capable model, for weighing fairness and nuance.",
  },
};

// Map every seat to a model. A per-seat override always wins over the preset.
export function resolveSeatModels({ members, preset = "best", singleModel = "", overrides = {} }) {
  const models = {};
  for (const member of members) {
    const fromPreset = preset === "single" ? singleModel : SEAT_MODELS[member.id]?.[preset] ?? SEAT_MODELS[member.id]?.best;
    models[member.id] = String(overrides[member.id] ?? "").trim() || fromPreset || FALLBACK_MODEL;
  }
  return models;
}

export function resolveScribeModel({ preset = "best", singleModel = "", override = "" }) {
  const fromPreset = preset === "single" ? singleModel : SCRIBE_MODELS[preset];
  return String(override).trim() || fromPreset || FALLBACK_MODEL;
}

// Every distinct model a run would call, for checking against the live catalogue.
export function modelsInUse(seatModels, scribeModel) {
  return [...new Set([...Object.values(seatModels), scribeModel])];
}
