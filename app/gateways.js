// One-click starting points for programs that run on the user's own computer and speak the OpenAI chat format.
// Used by Settings (the quick-fill buttons) and by the direct link  ?connect=freellmapi

// The web addresses FreeLLMAPI accepts requests from without any setting changed.
const FREELLMAPI_DEFAULT_ORIGINS = ["http://127.0.0.1:5173", "http://localhost:5173", "http://[::1]:5173"];

export const GATEWAYS = [
  {
    id: "freellmapi",
    label: "FreeLLMAPI",
    baseUrl: "http://127.0.0.1:31415/v1",
    model: "auto",
    concurrency: 3,
    // `origin` is the address of the page the user is on, so the note can say exactly what to allow.
    note(origin) {
      const first = "FreeLLMAPI: the model “auto” lets the gateway pick the best free model for each request. Use the gateway key from its Keys page.";
      if (FREELLMAPI_DEFAULT_ORIGINS.includes(origin)) return `${first} This page's address is one the gateway already accepts.`;
      if (!origin || origin === "null") {
        return `${first} The gateway does not accept a page opened from a file. Open this app from a web address (see the README).`;
      }
      return `${first} The gateway only accepts websites it knows: add ${origin} to its DASHBOARD_ORIGINS setting and restart it (see the README), or open this app at http://127.0.0.1:5173.`;
    },
  },
  {
    id: "ollama",
    label: "Ollama",
    baseUrl: "http://127.0.0.1:11434/v1",
    model: "",
    concurrency: 2,
    note: () => "Ollama: type the name of a model you have downloaded. No key is needed. Local programs usually have to be told to accept requests from websites (see the README).",
  },
  {
    id: "lmstudio",
    label: "LM Studio",
    baseUrl: "http://127.0.0.1:1234/v1",
    model: "",
    concurrency: 2,
    note: () => "LM Studio: start its local server, load a model and type that model's name. Local programs usually have to be told to accept requests from websites (see the README).",
  },
];

export const gatewayById = (id) => GATEWAYS.find((gateway) => gateway.id === id);

// The settings a gateway button (or the direct link) puts in place. Keeps what is not specific to the gateway.
export function settingsForGateway(gateway, current) {
  return {
    ...current,
    provider: "custom",
    baseUrl: gateway.baseUrl,
    preset: "single",
    singleModel: gateway.model,
    modelOverrides: {},
    scribeModel: "",
    concurrency: gateway.concurrency, // free and local programs prefer fewer requests at a time
  };
}
