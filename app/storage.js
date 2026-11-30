// Everything is kept in this browser only. Storage can be blocked (private mode), so every call is guarded.

const SETTINGS = "rtc.settings.v1";
const KEY = "rtc.apikey.v1";
const HISTORY = "rtc.history.v1";
const DRAFT = "rtc.draft.v1";
const HISTORY_LIMIT = 12;

export const DEFAULT_SETTINGS = {
  provider: "openrouter", // openrouter | custom | demo
  baseUrl: "",
  preset: "best",
  singleModel: "",
  modelOverrides: {},
  scribeModel: "",
  rule: "majority",
  veto: false,
  region: "India",
  language: "English",
  concurrency: 6,
  rememberKey: true,
};

function read(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadSettings() {
  const settings = { ...DEFAULT_SETTINGS, ...(read(SETTINGS) ?? {}) };
  // "One model for everyone" with no model typed in is not a plan. An earlier version could save it by mistake.
  if (settings.provider === "openrouter" && settings.preset === "single" && !String(settings.singleModel ?? "").trim()) settings.preset = "best";
  return settings;
}
export const saveSettings = (settings) => write(SETTINGS, settings);

export function loadKey() {
  try {
    return sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
}

export function saveKey(key, remember) {
  try {
    sessionStorage.removeItem(KEY);
    localStorage.removeItem(KEY);
    if (key) (remember ? localStorage : sessionStorage).setItem(KEY, key);
  } catch {
    // storage blocked: the key then lives only until this page is closed
  }
}

export const loadHistory = () => read(HISTORY) ?? [];

export function addHistory(result) {
  let list = [result, ...loadHistory().filter((entry) => entry.id !== result.id)].slice(0, HISTORY_LIMIT);
  while (list.length && !write(HISTORY, list)) list = list.slice(0, -1); // out of space: drop the oldest until it fits
  return list;
}

export function removeHistory(id) {
  const list = loadHistory().filter((entry) => entry.id !== id);
  write(HISTORY, list);
  return list;
}

export const loadDraft = () => read(DRAFT) ?? { title: "", description: "", context: "" };
export const saveDraft = (draft) => write(DRAFT, draft);
