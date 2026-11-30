// Pull a JSON object out of a model reply, tolerating code fences, chatter and trailing commas.

export function extractJson(reply) {
  if (typeof reply !== "string" || !reply.trim()) throw new Error("the reply was empty");

  const text = reply.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const candidates = [];
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) candidates.push(fenced[1]);
  candidates.push(text);

  for (const candidate of candidates) {
    for (const attempt of [candidate, sliceObject(candidate)]) {
      const parsed = attempt ? tryParse(attempt) : null;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    }
  }
  throw new Error("no JSON object found in the reply");
}

function sliceObject(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  return start >= 0 && end > start ? text.slice(start, end + 1) : null;
}

function tryParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    // fall through to the lenient attempt
  }
  try {
    return JSON.parse(text.replace(/,\s*([}\]])/g, "$1"));
  } catch {
    return null;
  }
}
