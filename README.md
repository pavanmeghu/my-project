# Round Table Council

**20 professionals. Each with their own mindset and their own AI. One decision.**

You put a project on the table. Twenty seats (an IAS officer, a police officer, a teacher, a doctor, a lawyer, a farmer and fourteen more) each give their honest pros and cons from their own professional point of view. They debate, then all vote at the same moment. You get a decision, the reasons behind it, the conditions that must be met, and the dissent on the record.

**Open it here: <https://pavanmeghu.github.io/my-project/>** (works on phones and laptops, nothing to install)

---

## Try it in one minute

1. Open the site and click **Settings → Connection → Demo**. This shows how the table works with simulated answers, no key and no cost. The demo text is clearly marked as placeholder text and is not real AI.
2. For real AI, make a free account at [OpenRouter](https://openrouter.ai), add a few dollars of credit, create a key (set a spending limit on it) and paste it into **Settings**. One OpenRouter key reaches the AI models of every lab at once.
3. Describe your project, press **Convene the council**, and watch the seats speak, argue and vote. Read the **Resolution** tab, or tap any seat to see exactly what that member said.

No key, and just want to try the idea in ChatGPT, Claude or Gemini? Press **Copy as one prompt** and paste it into any AI chat. One model then plays all 20 seats. It is less independent than the full council, but it works anywhere.

## How the round table works

| Round | What happens | Why |
| --- | --- | --- |
| **1. Opening statements** | Every seat speaks **alone**, without hearing anyone else: stance, pros, cons, questions, red lines. | Nobody is swayed by whoever speaks first. |
| **2. Discussion** | Each seat reads everyone's opening (in its own random order) and responds by name: who it agrees with, who it challenges, whether it changed its mind, and one concrete proposal. | Real debate, not twenty monologues. |
| **3. Final vote** | A **secret ballot**: all seats vote at the same moment and nobody can see another vote first. Each vote comes with a reason, conditions and any blocking concerns. | Every seat decides for itself. |
| **Resolution** | The votes are **counted by code, never by an AI**. A neutral, non-voting Scribe then writes the minutes: summary, shared strengths and worries, risks, an action plan with owners, and the minority report. | The result cannot be talked into a different number. |

### Rights of every seat

1. **One equal vote.** No chairperson, nobody outranks anyone.
2. **A voice in every round.** Everyone speaks before anyone decides.
3. **A secret ballot.** All votes are cast at the same moment.
4. **Must-fix conditions.** Any seat can attach conditions and name a blocking concern.
5. **Dissent on the record.** The minority report is part of the result.

### How the decision is made

| Setting | Meaning |
| --- | --- |
| **Simple majority** (default) | More than half of the votes cast. A tie does not pass. |
| **Two-thirds** | At least two-thirds of the votes cast. |
| **Unanimous** | Nobody votes no (abstentions are allowed). |
| **Veto** (optional) | Any seat's blocking concern stops the project until it is resolved. Off by default: AI seats tend to raise concerns readily, so with veto on, one cautious seat can stop a project. |

Abstentions are not votes cast. At least half of the seats must produce a usable ballot or the result is **No decision**. A passing result is **GO**, or **GO WITH CONDITIONS** when approving seats attached conditions or someone raised a blocking concern. A seat that fails to answer is shown as "No answer" and is never turned into a vote.

## The 20 seats

Each seat has its own background, what it checks first, what it cares about, what keeps it up at night, its red lines, its way of speaking, and an honest blind spot it tries to correct for. Tap a seat on the table to read all of that. The default AI shown here is the **Best** plan.

<!-- seats:start -->
| # | Seat | Field | Default AI (Best plan) | Why this model |
| --- | --- | --- | --- | --- |
| 1 | 🏛️ **IAS Officer** | Public administration & policy delivery | `google/gemini-4-argon` | Google's flagship reasoning model; a long context window suits policy papers and multi-step planning. |
| 2 | 👮 **Police Officer** | Law & order, crime prevention, public safety | `x-ai/grok-4.7` | The Grok flagship, built for knowledge work; a direct style that suits scenario and misuse thinking. |
| 3 | 🧑‍🏫 **School Teacher** | Education, grassroots communication | `google/gemini-4-carbon` | Frontier Gemini model: multilingual and multimodal, good at explaining things simply. |
| 4 | 🧑‍⚕️ **Doctor** | Healthcare & patient safety | `openai/gpt-6.2-astra` | OpenAI's flagship for professional and scientific work. |
| 5 | ⚖️ **Lawyer** | Law, contracts & compliance | `anthropic/claude-fable-5.2` | Anthropic's most capable model, for careful reading of fine print and edge cases. |
| 6 | 🧾 **Chartered Accountant** | Finance, audit & tax | `openai/gpt-6.2-sol` | Efficient OpenAI model with strong numerical reasoning. |
| 7 | 🧑‍💻 **Software Engineer** | Technology, security & product build | `anthropic/claude-opus-5.5` | At or near the top of public coding leaderboards. |
| 8 | 🚀 **Startup Founder** | Entrepreneurship, market & growth | `moonshotai/kimi-k3.1-pro` | Open-weight flagship from a different lab: a fresh, risk-taking angle. |
| 9 | 🧑‍🌾 **Farmer** | Agriculture & rural livelihoods | `deepseek/deepseek-v4-pro-0813` | Strong general reasoning at a low price, from a lab not used by the seats around it. |
| 10 | 🎖️ **Army Officer** | Defence, discipline & logistics | `qwen/qwen4-max` | Alibaba's flagship, with reasoning on by default, which suits contingency planning. |
| 11 | 📰 **Journalist** | Media, public interest & transparency | `x-ai/grok-4.7` | The Grok flagship, built for knowledge work; direct, which suits a sceptical questioner. |
| 12 | 🧑‍🔬 **Research Scientist** | Science, evidence & measurement | `openai/gpt-6.2-astra` | OpenAI describes its flagship as suited to scientific research. |
| 13 | 👷 **Civil Engineer** | Infrastructure, safety & execution on site | `qwen/qwen4-max` | Accepts text, image and video, which helps with drawings and site photos. |
| 14 | 🏦 **Banker** | Banking, credit & risk | `qwen/qwen4-max` | Strong reasoning at a moderate price. |
| 15 | 🤝 **Social Worker** | Social welfare, equity & inclusion | `anthropic/claude-sonnet-5.5` | Natural, humane prose at a mid price. |
| 16 | 🌳 **Environmentalist** | Sustainability, climate & ecology | `google/gemini-4-argon` | Google positions it for deep mathematical and scientific problem solving. |
| 17 | 🏪 **Small Business Owner** | Retail & everyday commerce | `anthropic/claude-sonnet-5.5` | Reliable plain-language answers at a mid price. |
| 18 | 📋 **Operations Manager** | Execution, people & process | `openai/gpt-6.2-sol` | Efficient, versatile everyday model; good at structured plans. |
| 19 | 🧠 **Psychologist** | Human behaviour & wellbeing | `moonshotai/kimi-k3.1-pro` | Open-weight reasoning model from a different lab, so this seat does not echo its neighbours. |
| 20 | 🧑‍⚖️ **Retired Judge** | Justice, ethics & fairness | `anthropic/claude-fable-5.2` | Anthropic's most capable model, for weighing fairness and nuance. |
<!-- seats:end -->

### Which AI sits where

OpenRouter model names, checked against OpenRouter's live model list on 2026-11-30 (`npm run check-models` repeats the check).

- **These are judgment calls, not benchmarks.** They are guided by public leaderboards and each vendor's own description of its model. I did not run the benchmarks myself.
- Where one model is clearly the right tool for a seat (the strongest coding model for the Software Engineer), it gets that seat. Elsewhere the seats are **spread across seven labs on purpose**: models from different labs have different blind spots, and twenty copies of one model tend to agree with themselves.
- "Best" changes every few weeks. Every seat can be changed in **Settings → Which AI sits where**, with `--model` on the command line, or in `src/models.js`.
- If a seat's model is retired or not available to your key, that seat automatically falls back to `anthropic/claude-sonnet-5.5` and the minutes say so.

| Plan | What it uses | Rough cost per council* |
| --- | --- | --- |
| **Best AI per seat** (default) | A top model per seat from seven labs | about $1.50 to $3 |
| **Balanced** | The same idea with mid-priced models | about $1 |
| **Economy** | Small, fast models from four labs | cents |
| **One model for everyone** | Whatever you type in | depends on the model |

\*A rough estimate from published per-token prices on 2026-11-30 and 61 AI calls (20 seats × 3 rounds, plus the Scribe). The real cost depends on how much each model "thinks". The app shows the actual cost after each session when the provider reports it. A full council takes several minutes.

## Use it anywhere

- **Website (recommended):** <https://pavanmeghu.github.io/my-project/>. On a phone, use your browser's "Add to Home Screen".
- **Any AI chat, no key:** press **Copy as one prompt** and paste it into ChatGPT, Claude, Gemini or any other assistant.
- **On your computer:** `npm start`, then open <http://127.0.0.1:5173>. It needs Node 20 or newer and has no other dependencies. (The port is 5173 on purpose: see "Use a free local gateway".)
- **Command line:**

  ```bash
  export OPENROUTER_API_KEY=sk-or-...
  node cli/council.mjs "Open a small community library in our village" \
    --title "Village library" --context "Budget 2 lakh, volunteers only" --preset balanced
  ```

  The minutes are written to `council-output/` as Markdown and JSON. `node cli/council.mjs --help` lists every option, including `--rule`, `--veto`, `--region`, `--language`, `--model` and `--demo`.
- **Another AI service, or a free one:** in Settings choose "Another OpenAI-compatible service" (OpenAI, Google, xAI, DeepSeek, a local Ollama, a gateway such as FreeLLMAPI, and so on) and type the model name, or set `COUNCIL_BASE_URL`, `COUNCIL_API_KEY` and `--model` for the command line. For programs on your own computer, read the next section first.

## Use a free local gateway (FreeLLMAPI, Ollama, LM Studio)

No paid AI credit? A program on your own computer can supply the AI. [FreeLLMAPI](https://github.com/tashfeenahmed/freellmapi) combines the free tiers of many providers behind one OpenAI-style address (by default `http://127.0.0.1:31415`) and chooses a model for you when you ask for the model `auto`. Ollama and LM Studio run models on your own machine.

`127.0.0.1` means "this computer", so the council has to be opened in a browser *on that computer*. A program like this also decides which websites may talk to it, and FreeLLMAPI only accepts the ones on its list. So there is one small step before a website can use it.

### The direct way: open the website

A one-time setting on the gateway, then a link.

1. **Tell FreeLLMAPI to accept this website.** Set its `DASHBOARD_ORIGINS` setting to `https://pavanmeghu.github.io`, then quit and restart FreeLLMAPI.
   - **Windows:** press the Windows key, type `environment variables` and open *Edit environment variables for your account*. Under *User variables* press **New**, name `DASHBOARD_ORIGINS`, value `https://pavanmeghu.github.io`, then OK. Then quit FreeLLMAPI from its tray icon and start it again from the Start menu. (In a Command Prompt, `setx DASHBOARD_ORIGINS https://pavanmeghu.github.io` does the same.) If it still refuses afterwards, sign out of Windows and back in.
2. **Open <https://pavanmeghu.github.io/my-project/?connect=freellmapi>.** Settings opens already pointed at your gateway, with the model `auto` and a gentle pace.
3. Paste your gateway key (FreeLLMAPI's *Keys* page) and press **Test connection**. Chrome or Edge asks whether the site may reach other apps on your device: choose **Allow** (it asks once).
4. **Save**, describe your project, and press **Convene the council**. From then on, just open the website.

If Test connection says *"127.0.0.1:31415 is running, but it did not accept this page"*, the gateway is on but has not picked up step 1. The message shows the exact address to add. If it says *"Could not reach … Is it running on this computer?"*, the gateway is switched off, or the browser's permission was refused (click the padlock next to the web address and allow access to other apps and devices).

I tested these steps against a stand-in for the gateway built from its source code, on the deployed website, with the browser permission granted and refused. I have not tested them against FreeLLMAPI itself, or the Windows setting.

### Without changing the gateway: run the app on your computer

FreeLLMAPI already accepts pages served from port 5173 on your computer, so no setting is needed.
1. Install [Node.js](https://nodejs.org) 20 or newer.
2. Download the project from GitHub (*Code → Download ZIP*) and unzip it.
3. In that folder run `npm start`, then open <http://127.0.0.1:5173/?connect=freellmapi> in Chrome or Edge. Use exactly this address and port.
4. Paste the gateway key, **Test connection**, **Save**, and convene.

### The command line

No browser rules to satisfy:

```bash
# Windows (Command Prompt)
set COUNCIL_BASE_URL=http://127.0.0.1:31415/v1
set COUNCIL_API_KEY=your-gateway-key
node cli/council.mjs --model auto --concurrency 3 "Your project description"

# macOS / Linux
COUNCIL_BASE_URL=http://127.0.0.1:31415/v1 COUNCIL_API_KEY=your-gateway-key \
  node cli/council.mjs --model auto --concurrency 3 "Your project description"
```

### What to expect
- Free models are slower and less consistent than paid ones. The app is patient with them: it waits when the gateway says every model is busy, asks again when a reply is not valid JSON, and writes shorter replies for models that cap them.
- With `auto` the gateway picks the model for each request, so different seats are often answered by different free models. Each statement shows the model that really answered. You can also choose a model per seat in Settings (the list is read from the gateway).
- A full council makes about 60 calls. If the gateway keeps saying "busy", lower *Seats speaking at once* in Settings.
- Free providers may keep or train on what you send. Do not put anything confidential in a project description. FreeLLMAPI itself describes the service as for personal experimentation.
- Your gateway key only opens the gateway on your own computer. The app keeps it in your browser only if "Remember the key on this device" is ticked.
- The link only ever fills in settings for the known programs on this computer (`freellmapi`, `ollama`, `lmstudio`). It cannot point the app anywhere else, and it never contains a key.

| What you see | What it means | What to do |
| --- | --- | --- |
| "…is running, but it did not accept this page" | The gateway is on but its list of allowed websites does not include this one. | Add the address the message shows (step 1 above) and restart the gateway. |
| "Could not reach 127.0.0.1:31415. Is it running on this computer?" | The gateway is switched off, or the browser refused to let this site reach it. | Start the gateway. Choose **Allow** when the browser asks, or switch it on in the site settings. |
| "The API key was rejected (401)" | The key is not the gateway's *unified* key. | Copy the key from the gateway's *Keys* page (it starts with `freellmapi-`), not a provider's key. |
| A card says "fallback: … was unavailable" | You chose a model for that seat that the gateway cannot serve right now. | Nothing is broken: that seat used the model for everyone. Pick another model or leave it on `auto`. |

## Privacy and safety

- **There is no server.** The website is static files. Your API key is stored only in your browser and is sent only to the AI service you chose. On a shared computer, untick "Remember the key on this device" (the key is then forgotten when you close the tab).
- **Your project text goes to the AI providers** that run the models you picked (through OpenRouter, or through a free gateway, which may pass it to any of many free providers). Do not paste anything confidential that you would not send to them.
- Set a **spending limit** on your key. A session makes about 60 calls.
- Everything a model writes is displayed as plain text, never as HTML, and the page has a strict Content-Security-Policy.
- History is saved only in your browser. Use **Download .md / .json** to keep a copy elsewhere.

## If something goes wrong

| What you see | What it means | What to do |
| --- | --- | --- |
| **402 "no usable credit"** | Your OpenRouter account has no credit. An account that has never had credit added cannot use paid models, and the plans here use paid ones. | Add credit at [openrouter.ai/settings/credits](https://openrouter.ai/settings/credits). A few dollars is plenty: the Economy plan costs cents per council. |
| **402 "can only afford N"** | OpenRouter sets aside credit for the longest reply allowed, so a small balance, or a spending limit on the key itself, can fail even when there is money left. | The app already retries once with a shorter reply limit. If it still stops, raise the key's limit at [openrouter.ai/settings/keys](https://openrouter.ai/settings/keys), add credit, or choose Economy. |
| **401 "key was rejected"** | The key is wrong, revoked or mistyped. | Paste it again in Settings, or create a new key. |
| **A card says "fallback"** | A seat's model was renamed or retired, so that seat used the fallback model. | Nothing is broken, and the minutes say which seat. Update `src/models.js` or pick another model in Settings. |
| **"Type a model name under Model for everyone"** | The plan is "One model for everyone" but no model is typed in. | Type a model name, or choose another plan. |
| The page behaves oddly | Old settings saved in your browser. | Settings, then **Reset to defaults**. |

**Test connection** (in Settings) makes one tiny call with your key and the plan you chose, and shows the provider's answer in plain words. Use it before a full run.

## Honest limits

- The seats are **AI simulations of professional mindsets**, not real professionals. They can be wrong, and they can share blind spots, especially if you give them a one-sided description. This is a thinking aid, not legal, medical or financial advice.
- Twenty opinions are not twenty independent measurements. Treat the vote as a structured stress-test of your idea, not as a poll of real people.
- The way you describe the project shapes what the table says. Give the real constraints.
- The decision, and the responsibility for it, stay with you.

## Make it yours

| To change | Edit |
| --- | --- |
| Who sits at the table, their mindsets | `src/members.js` |
| Which AI each seat uses, plans, fallback | `src/models.js` |
| What each seat is told in each round | `src/prompts.js` |
| Decision rules, quorum, veto | `src/tally.js` |

After changing seats or models, run `npm run docs` to refresh the table above. A test fails if the README and the code disagree. Adding a seat works: the table redraws itself and the quorum follows the seat count.

## The result file

Every session can be downloaded as JSON. The main fields: `project`, `options`, `members` (each seat and its AI), `openings`, `discussions`, `ballots` (keyed by seat id), `tally` (`outcome`, `counts`, `conditions`, `blockers`, `winOver`), `scribe` (the minutes), `dissent` (the minority report), `errors` (seats that could not answer), `usage` (calls, tokens, cost), and `demo` / `aborted` flags.

## Development

```bash
npm test          # the full test suite (Node's built-in runner, no dependencies)
npm start         # serve the website locally
npm run docs      # regenerate the seat table in this README
```

```
index.html, app/      the website (plain HTML, CSS and ES modules; no build step)
src/                  the council engine, shared by the website and the command line
  members.js          the 20 seats
  models.js           which AI sits where
  prompts.js          every prompt
  council.js          rounds, secret ballot, resolution
  tally.js            decision rules (pure functions)
  providers.js        OpenAI-compatible adapter with retries, plus the demo provider
  report.js           the minutes
cli/council.mjs       the command-line version
test/                 tests
```

The tests cover the voting rules, the provider's error handling (rate limits, bad keys, retired models, truncated replies, timeouts), and the council's behaviour when things go wrong: a seat that cannot answer, a bad key, a model that is gone, replies that are not valid JSON, the Stop button, and the guarantee that no seat sees another seat's answer from the same round.

## License

No license has been chosen yet, so by default all rights are reserved. Add a `LICENSE` file (for example MIT) if you want others to be able to reuse this.
