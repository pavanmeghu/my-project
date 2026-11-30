// Talking to AI models. One adapter covers every provider that speaks the OpenAI chat format
// (OpenRouter, OpenAI, Google, xAI, DeepSeek, Ollama, ...). A demo provider needs no key at all.

import { MEMBER_BY_ID, MEMBERS } from "./members.js";
import { OPENROUTER_BASE_URL } from "./models.js";
import { abortError, clip, hashString, isAbort, sleep } from "./util.js";

// Where to send people when a key is rejected or out of credit (OpenRouter only).
const OPENROUTER_KEYS_URL = "https://openrouter.ai/settings/keys";
const OPENROUTER_CREDITS_URL = "https://openrouter.ai/settings/credits";

// A reply shorter than this would cut a seat's JSON answer off, so it is not worth asking for.
const MIN_REPLY_TOKENS = 800;

// A browser asks the user before a public website talks to a program on their own computer or network
// ("Local Network Access"), and wants such requests marked as that. "loopback" is this computer; "local" is
// the home or office network. Anything else returns undefined.
export function addressSpaceOf(hostname) {
  const host = String(hostname).toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host === "::1" || /^127\./.test(host)) return "loopback";
  const privateV4 = /^(10\.|192\.168\.|169\.254\.)/.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
  if (privateV4 || host.endsWith(".local") || /^(fc|fd)[0-9a-f]{2}:/.test(host) || host.startsWith("fe80:")) return "local";
  return undefined;
}

// Most OpenAI-compatible services live under /v1, so a bare address such as http://127.0.0.1:31415 means that.
export function normalizeBaseUrl(url) {
  const parsed = new URL(String(url).trim());
  const path = parsed.pathname.replace(/\/+$/, "");
  return `${parsed.origin}${path || "/v1"}`;
}

export class ProviderError extends Error {
  constructor(message, { status, code, fatal = false, retryable = false, retryAfterMs, affordable, helpUrl, numbers } = {}) {
    super(message);
    this.name = "ProviderError";
    this.status = status;
    this.code = code;
    this.fatal = fatal; // the whole run should stop (bad key, no credit)
    this.retryable = retryable;
    this.retryAfterMs = retryAfterMs;
    this.affordable = affordable; // reply tokens the balance covers, when the provider says so (402)
    this.helpUrl = helpUrl; // a page where the problem can be fixed, when we know one
    this.numbers = numbers; // figures quoted in the provider's message (used to learn a model's reply limit)
  }
}

function classify(status, detail, model, retryAfterMs, openRouter = false) {
  const said = detail ? ` The provider says: "${clip(detail, 240)}"` : "";
  if (status === 401) {
    return new ProviderError("The API key was rejected (401). Check the key in Settings.", {
      status,
      code: "bad_key",
      fatal: true,
      helpUrl: openRouter ? OPENROUTER_KEYS_URL : undefined,
    });
  }
  if (status === 402) {
    const helpUrl = openRouter ? OPENROUTER_CREDITS_URL : undefined;
    // OpenRouter sets aside credit for the longest reply allowed, so a small balance or a per-key limit
    // can fail with money left. The provider says how many tokens it can afford; an empty balance has no figure.
    const affordable = /can only afford (\d+)/i.exec(detail)?.[1];
    if (affordable) {
      return new ProviderError(
        `The balance or spending limit on this key is too low for ${model} (402).${said} Add credit, raise the key's limit, or choose the Economy plan.`,
        { status, code: "unaffordable", affordable: Number(affordable), fatal: true, helpUrl },
      );
    }
    return new ProviderError(`This API key's account has no usable credit (402).${said} Add credit and try again. The Economy plan costs only cents.`, {
      status,
      code: "no_credit",
      fatal: true,
      helpUrl,
    });
  }
  // Some models cap how long a reply may be ("max_tokens must be at most 4096"). Checked before the model test below,
  // because those messages often mention "model" too.
  if (status === 400 && /max[_ ]?(completion[_ ])?tokens|(maximum|max) (output|completion) tokens/i.test(detail) && !/context/i.test(detail)) {
    const numbers = [...detail.matchAll(/\d[\d,]*/g)].map((m) => Number(m[0].replaceAll(",", ""))).filter(Boolean);
    return new ProviderError(detail, { status, code: "token_limit", numbers });
  }
  const modelProblem = /model/i.test(detail) && /(not found|does not exist|unknown|invalid|unavailable|no endpoints)/i.test(detail);
  // A gateway answers 503 for a model whose providers have no key; that seat should use the fallback model instead.
  const noProvider = status === 503 && /no providers|enabled key/i.test(detail);
  if (status === 404 || noProvider || (status === 400 && modelProblem)) {
    return new ProviderError(`Model not available: ${model}. ${detail}`, { status, code: "model_not_found" });
  }
  if (status === 400 && /reasoning/i.test(detail)) {
    return new ProviderError(detail, { status, code: "unsupported_param" });
  }
  if (status === 429 || status === 408 || status === 409 || status === 425 || status >= 500) {
    return new ProviderError(`${detail} (${status})`, { status, code: status === 429 ? "rate_limited" : "server", retryable: true, retryAfterMs });
  }
  return new ProviderError(`${detail} (${status})`, { status, code: "request_failed" });
}

const contentText = (content) => {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((part) => (typeof part === "string" ? part : part?.text ?? "")).join("");
  return "";
};

export function createProvider({
  baseUrl = OPENROUTER_BASE_URL,
  apiKey = "",
  fetchImpl = globalThis.fetch,
  retries = 3,
  timeoutMs = 240_000,
  reasoningEffort = "low",
  appTitle = "Round Table Council",
  backoffBaseMs = 1000,
} = {}) {
  const root = normalizeBaseUrl(baseUrl);
  const { host, hostname } = new URL(root);
  const isOpenRouter = /(^|\.)openrouter\.ai$/i.test(hostname);
  const space = addressSpaceOf(hostname);
  // A program on this computer that is not running will not start by itself: fail fast instead of waiting.
  const networkRetries = space ? 1 : retries;

  // For a program on this computer: is nothing there, or is something there that will not talk to this page?
  // A "no-cors" request succeeds (without letting the page read anything) whenever something answers, which tells the two apart.
  async function explainLocalFailure() {
    const origin = globalThis.location?.origin; // undefined outside a browser, where only "is it running?" can be wrong
    if (!origin) return `Could not reach ${host}. Is it running on this computer?`;

    let answered = false;
    const probe = new AbortController();
    const stop = setTimeout(() => probe.abort(), 4000);
    try {
      await fetchImpl(`${root}/models`, { mode: "no-cors", signal: probe.signal, targetAddressSpace: space });
      answered = true;
    } catch {
      // nothing answered, or the browser refused even this
    } finally {
      clearTimeout(stop);
    }

    if (!answered) {
      return `Could not reach ${host}. Is it running on this computer? If you are using the website, choose Allow when your browser asks about reaching other apps on your device (it can also be switched on in the site settings), then try again.`;
    }
    if (origin === "null") {
      return `${host} is running, but it does not accept a page opened from a file. Open the app from a web address instead (see "Use a free local gateway" in the README).`;
    }
    return `${host} is running, but it did not accept this page. A program on your computer decides which websites may talk to it: add ${origin} to its list of allowed websites (FreeLLMAPI: set DASHBOARD_ORIGINS to ${origin} and restart it). See "Use a free local gateway" in the README.`;
  }

  async function once({ model, messages, maxTokens, signal, withReasoning }) {
    const controller = new AbortController();
    const forwardAbort = () => controller.abort();
    signal?.addEventListener("abort", forwardAbort, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    try {
      const body = { model, messages, max_tokens: maxTokens };
      if (withReasoning) body.reasoning = { effort: reasoningEffort };
      if (isOpenRouter) body.usage = { include: true };

      const response = await fetchImpl(`${root}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
          ...(isOpenRouter ? { "X-Title": appTitle } : {}),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
        ...(space ? { targetAddressSpace: space } : {}),
      });

      const raw = await response.text();
      let data = null;
      try {
        data = JSON.parse(raw);
      } catch {
        // not JSON; handled below
      }

      const retryAfter = Number(response.headers?.get?.("retry-after"));
      const retryAfterMs = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 60) * 1000 : undefined;
      const detailOf = (fallback) => data?.error?.message || data?.message || fallback;

      if (!response.ok) throw classify(response.status, detailOf(raw.slice(0, 200) || response.statusText), model, retryAfterMs, isOpenRouter);
      if (data?.error) throw classify(Number(data.error.code) || 502, detailOf("The provider returned an error"), model, retryAfterMs, isOpenRouter);

      const choice = data?.choices?.[0];
      const text = contentText(choice?.message?.content);
      if (choice?.finish_reason === "length") {
        throw new ProviderError("The model ran out of room before it finished answering.", { code: "truncated", retryable: true });
      }
      if (!text.trim()) throw new ProviderError("The model returned an empty reply.", { code: "empty", retryable: true });

      const usage = data.usage ?? {};
      return {
        text,
        model: data.model || model,
        finishReason: choice.finish_reason,
        usage: {
          promptTokens: usage.prompt_tokens ?? 0,
          completionTokens: usage.completion_tokens ?? 0,
          cost: typeof usage.cost === "number" ? usage.cost : 0,
        },
      };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      if (isAbort(err)) {
        if (timedOut) throw new ProviderError(`The model did not answer within ${Math.round(timeoutMs / 1000)} seconds.`, { code: "timeout", retryable: true });
        throw err;
      }
      throw new ProviderError(space ? `Could not reach ${host}. Is it running on this computer?` : `Could not reach ${host}. Check your connection and the API address.`, {
        code: "network",
        retryable: true,
      });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", forwardAbort);
    }
  }

  async function chat({ model, messages, maxTokens = 4000, signal }) {
    let withReasoning = Boolean(isOpenRouter && reasoningEffort);
    let tokens = maxTokens;
    let ceiling = Infinity; // set when the balance only covers a shorter reply
    let grown = false;
    let shrinks = 0;
    let limited = false;

    for (let attempt = 0; ; attempt++) {
      if (signal?.aborted) throw abortError();
      try {
        return await once({ model, messages, maxTokens: tokens, signal, withReasoning });
      } catch (err) {
        if (isAbort(err)) throw err;
        if (err.code === "unsupported_param" && withReasoning) {
          withReasoning = false; // this model rejects the thinking-effort hint; try again without it
          attempt--;
          continue;
        }
        if (err.code === "unaffordable" && shrinks < 2) {
          // The provider reserves credit for the longest reply allowed. Real replies are much shorter,
          // so ask for what the balance covers (with a margin) instead of giving up.
          const room = Math.floor(err.affordable * 0.95);
          if (room >= MIN_REPLY_TOKENS && room < tokens) {
            tokens = room;
            ceiling = room;
            shrinks++;
            attempt--;
            continue;
          }
        }
        if (err.code === "token_limit" && !limited) {
          // This model cannot write replies as long as we asked for. Use the limit it quotes, or a common safe one.
          const quoted = (err.numbers ?? []).filter((n) => n >= MIN_REPLY_TOKENS && n < tokens);
          const next = quoted.length ? Math.max(...quoted) : tokens > 4096 ? 4096 : 0;
          if (next) {
            tokens = next;
            ceiling = next;
            limited = true;
            attempt--;
            continue;
          }
        }
        if (err.code === "truncated") {
          const bigger = Math.min(tokens * 2, ceiling);
          if (!grown && bigger > tokens) {
            tokens = bigger; // reasoning models can spend the budget thinking; allow more room once
            grown = true;
            attempt--;
            continue;
          }
          err.retryable = false; // the same limit would cut the reply off again
        }
        if (!err.retryable || attempt >= (err.code === "network" ? networkRetries : retries)) {
          if (err.code === "network" && space) err.message = await explainLocalFailure();
          throw err;
        }
        await sleep(err.retryAfterMs ?? Math.min(30_000, backoffBaseMs * 2 ** attempt) + Math.random() * Math.min(500, backoffBaseMs), signal);
      }
    }
  }

  return { name: isOpenRouter ? "OpenRouter" : host, baseUrl: root, chat };
}

// The model list. OpenRouter's is public; other services usually want the key. Gateways such as FreeLLMAPI list
// every model they know and tag each with `available`, so models that cannot answer right now are left out.
export async function fetchModelCatalog({ baseUrl = OPENROUTER_BASE_URL, apiKey = "", fetchImpl = globalThis.fetch, signal } = {}) {
  const root = normalizeBaseUrl(baseUrl);
  const space = addressSpaceOf(new URL(root).hostname);
  const response = await fetchImpl(`${root}/models`, {
    signal,
    ...(apiKey ? { headers: { Authorization: `Bearer ${apiKey}` } } : {}),
    ...(space ? { targetAddressSpace: space } : {}),
  });
  if (!response.ok) throw Object.assign(new Error(`Model list request failed (${response.status})`), { status: response.status });
  const { data } = await response.json();
  return (Array.isArray(data) ? data : [])
    .filter((m) => m?.id && m.available !== false)
    .map((m) => ({
      id: m.id,
      name: m.name ?? m.id,
      context: m.context_length,
      promptPrice: Number(m.pricing?.prompt) * 1e6,
      completionPrice: Number(m.pricing?.completion) * 1e6,
    }));
}

// ------------------------------------------------------------------ Demo provider

// Simulated answers so you can see how the table works without an API key. The text is deliberately generic
// and prefixed "(demo)": it is NOT real AI output and must never be mistaken for it.
export function createMockProvider({ delayMs = [40, 220], seed = "demo" } = {}) {
  return {
    name: "Demo (simulated)",
    baseUrl: "demo://local",
    demo: true,
    async chat({ model, messages, signal }) {
      await sleep(delayMs[0] + Math.random() * (delayMs[1] - delayMs[0]), signal);
      const system = messages.find((m) => m.role === "system")?.content ?? "";
      const user = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";
      return {
        text: JSON.stringify(mockReply(system, user, seed)),
        model,
        finishReason: "stop",
        usage: { promptTokens: 0, completionTokens: 0, cost: 0 },
      };
    },
  };
}

function mockReply(system, user, seed) {
  const seatIds = [...user.matchAll(/^\[(\w+)\] /gm)].map((m) => m[1]);

  if (/You are the Scribe/.test(system)) {
    const ids = [...new Set(seatIds)];
    const some = (n, from = 0) => ids.slice(from, from + n);
    return {
      summary: "(demo) This is a simulated summary. With a real API key, the Scribe writes a neutral account of what the table discussed, where it converged and where it split.",
      strengths: [{ point: "(demo) Simulated strength shared by several seats.", backed_by: some(3) }],
      concerns: [{ point: "(demo) Simulated concern shared by several seats.", backed_by: some(3, 3) }],
      risks: [{ risk: "(demo) Simulated risk.", mitigation: "(demo) Simulated mitigation.", owner: ids[0] }],
      action_plan: [
        { step: "(demo) Agree scope and owners.", owner: ids[0], when: "Week 1" },
        { step: "(demo) Run a small pilot and measure.", owner: ids[1], when: "Weeks 2-6" },
        { step: "(demo) Review results and decide whether to scale.", owner: ids[2], when: "Week 8" },
      ],
      open_questions: ["(demo) Simulated open question."],
    };
  }

  const member = MEMBER_BY_ID[/^Seat ID: (\S+)/m.exec(system)?.[1]] ?? MEMBERS[0];
  const project = /^Description: (.*)$/m.exec(user)?.[1] ?? "";
  const roll = hashString(`${seed}|${member.id}|${project}`);
  const pick = (items, n) => items[(roll + n * 7) % items.length];
  const round = Number(/ROUND (\d) - /.exec(user)?.[1] ?? 1);

  if (round === 1) {
    const stance = roll % 100 < 38 ? "SUPPORT" : roll % 100 < 78 ? "CONDITIONAL" : "OPPOSE";
    const verdict = { SUPPORT: "worth doing", CONDITIONAL: "worth doing only with safeguards", OPPOSE: "not ready yet" }[stance];
    return {
      stance,
      headline: `(demo) From the ${member.role} seat: ${verdict}.`,
      pros: [
        `(demo) Could advance what I care about most: ${pick(member.values, 0).toLowerCase()}.`,
        "(demo) Easy to explain to people in my field.",
      ],
      cons: [
        `(demo) Touches a worry of mine: ${pick(member.worries, 1).toLowerCase()}.`,
        `(demo) Needs a clear answer on: ${pick(member.checks, 2)}`,
      ],
      must_ask: [pick(member.checks, 3)],
      red_lines: stance === "OPPOSE" ? [member.redLines[0]] : [],
      confidence: 55 + (roll % 40),
    };
  }

  if (round === 2) {
    const others = seatIds.filter((id) => id !== member.id);
    const before = /\[\w+\] [^\n]*\(you\) - (SUPPORT|CONDITIONAL|OPPOSE)/.exec(user)?.[1] ?? "CONDITIONAL";
    const changed = roll % 6 === 0;
    return {
      agree_with: [
        { member: others[roll % others.length], because: "(demo) Simulated agreement." },
        { member: others[(roll + 5) % others.length], because: "(demo) Simulated agreement." },
      ],
      challenge: [{ member: others[(roll + 11) % others.length], point: "(demo) Simulated pushback on a specific point." }],
      answers: [],
      changed_my_mind: changed,
      updated_stance: changed ? "CONDITIONAL" : before,
      proposal: "(demo) Start with a small pilot, measure the results, then decide whether to scale.",
    };
  }

  const stance = /stand at (SUPPORT|CONDITIONAL|OPPOSE)/.exec(user)?.[1] ?? "CONDITIONAL";
  const r = (roll >>> 3) % 100;
  const vote =
    stance === "SUPPORT"
      ? r < 60 ? "APPROVE" : "APPROVE_WITH_CONDITIONS"
      : stance === "CONDITIONAL"
        ? r < 75 ? "APPROVE_WITH_CONDITIONS" : r < 90 ? "APPROVE" : "REJECT"
        : r < 85 ? "REJECT" : "APPROVE_WITH_CONDITIONS";
  return {
    vote,
    reason: `(demo) Simulated reasoning from the ${member.role} seat.`,
    conditions: vote === "APPROVE" || vote === "ABSTAIN" ? [] : [`Settle this first: ${pick(member.checks, 0)}`],
    blockers: vote === "REJECT" && r % 4 === 0 ? [member.redLines[0]] : [],
    note_for_the_record: "(demo) Simulated note for the minutes.",
    confidence: 55 + (roll % 40),
  };
}
