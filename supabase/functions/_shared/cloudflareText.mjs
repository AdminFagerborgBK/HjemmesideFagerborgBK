// Server-only, opt-in text generation. No requests until explicitly configured.
export async function cloudflareText(messages, readEnv, http = fetch, maxTokens = 2000) {
  if (readEnv("FBK_AI_ENABLED") !== "yes") throw new Error("AI-tjenesten er ikke aktivert");
  const account = readEnv("CF_AI_ACCOUNT_ID");
  const token = readEnv("CF_AI_TOKEN");
  if (!/^[0-9a-f]{32}$/i.test(account || "") || !token) throw new Error("AI-tjenesten er ikke konfigurert");
  if (!Array.isArray(messages) || !messages.length || !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 3000)
    throw new Error("Ugyldig AI-forespørsel");
  const result = await http(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    redirect: "error",
    body: JSON.stringify({ model: "@cf/meta/llama-3.1-8b-instruct", messages, temperature: 0.5, max_tokens: maxTokens }),
  });
  if (!result.ok) throw new Error("AI-tjenesten svarte med feil");
  const reply = await result.json();
  const content = reply?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) throw new Error("AI-tjenesten returnerte ikke tekst");
  return content;
}
