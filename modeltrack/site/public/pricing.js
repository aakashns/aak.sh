const pricing = document.querySelector("#pricing");
const statusText = pricing.querySelector('[role="status"]');
const providers = { OpenAI: "openai", Anthropic: "anthropic", Google: "google", xAI: "x-ai" };

// Only map alternate names when they identify the same release.
const aliases = {
  "Gemini 3 Flash": "gemini-3-flash-preview",
  "Gemini 3.1 Pro": "gemini-3.1-pro-preview",
  "Gemma 4 26B": "gemma-4-26b-a4b-it",
  "Gemma 4 31B": "gemma-4-31b-it",
  "Gemma 3 4B": "gemma-3-4b-it",
  "Gemma 3 12B": "gemma-3-12b-it",
  "Gemma 3 27B": "gemma-3-27b-it",
  "Gemma 2 27B": "gemma-2-27b-it",
  "GPT-5.2 Instant": "gpt-5.2-chat",
  "GPT-5.2 Thinking": "gpt-5.2",
  "GPT-5.1 Thinking": "gpt-5.1",
  "Nano Banana": "gemini-2.5-flash-image",
  "Nano Banana 2": "gemini-3.1-flash-image",
  "Nano Banana 2 Lite": "gemini-3.1-flash-lite-image",
  "Nano Banana Pro": "gemini-3-pro-image",
};

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", maximumFractionDigits: 5,
});

function perMillion(value) {
  if (value == null || String(value).trim() === "") return "—";
  const amount = Number(value) * 1_000_000;
  return Number.isFinite(amount) && amount >= 0 ? dollars.format(amount) : "—";
}

pricing.hidden = false;
document.querySelector("main").classList.add("with-prices");

window.addEventListener("load", async () => {
  try {
    const response = await fetch("https://openrouter.ai/api/v1/models", {
      signal: AbortSignal.timeout(10000),
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw new Error("Pricing unavailable");
    const { data } = await response.json();
    const prices = new Map(data.map(model => [model.id, model.pricing]));
    const links = document.querySelectorAll("li a");
    let matches = 0;
    for (const link of links) {
      const name = link.querySelector("strong").textContent;
      const lab = link.querySelector("[data-lab]").dataset.lab;
      const slug = aliases[name] ?? name.toLowerCase().replaceAll(" ", "-");
      const price = prices.get(providers[lab] + "/" + slug);
      const rates = document.createElement("small");
      rates.className = "rates";
      for (const [label, value] of [
        ["Input", price?.prompt],
        ["Cached input", price?.input_cache_read],
        ["Output", price?.completion],
      ]) {
        const cell = document.createElement("b");
        cell.dataset.label = label;
        cell.textContent = perMillion(value);
        cell.setAttribute("aria-label", label + " " + cell.textContent);
        rates.append(cell);
      }
      if (price?.prompt != null || price?.completion != null) matches++;
      else rates.classList.add("missing");
      link.append(rates);
    }
    statusText.textContent = matches ? `Rates for ${matches} of ${links.length} models` : "Prices unavailable";
  } catch {
    statusText.textContent = "Prices unavailable";
  }
}, { once: true });
