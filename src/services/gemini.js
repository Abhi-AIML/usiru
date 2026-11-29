/**
 * Minimal Gemini client (REST, no SDK) with structured JSON output.
 * - The key lives only on the server and travels in a header, never in a URL.
 * - Every response is parsed and then validated by a zod schema before it is used.
 * - Callers always have a rule-based fallback, so `available: false` degrades gracefully.
 */
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export class AiUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AiUnavailableError';
  }
}

/**
 * @param {{ apiKey: string, model: string, fetch: typeof fetch, logger?: Console }} deps
 */
export function createGemini({ apiKey, model, fetch: fetchImpl, logger = console }) {
  const available = Boolean(apiKey);

  /**
   * @param {object} p
   * @param {string} p.system system instruction
   * @param {Array<object>} p.parts user parts ({ text } | { inlineData: { mimeType, data } })
   * @param {object} p.responseSchema Gemini OpenAPI-subset schema
   * @param {import('zod').ZodTypeAny} p.validator zod schema for the parsed result
   * @param {number} [p.temperature]
   * @param {number} [p.maxOutputTokens]
   * @param {number} [p.timeoutMs]
   */
  async function generateJson({
    system,
    parts,
    responseSchema,
    validator,
    temperature = 0.4,
    maxOutputTokens = 1024,
    timeoutMs = 15000,
  }) {
    if (!available) throw new AiUnavailableError('GEMINI_API_KEY not configured');
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema,
        temperature,
        maxOutputTokens,
      },
      safetySettings: [
        { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
        { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
        { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
      ],
    };
    let res;
    try {
      res = await fetchImpl(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new AiUnavailableError(`gemini unreachable: ${err.message}`);
    }
    if (!res.ok) {
      logger.warn?.(`[gemini] HTTP ${res.status}`);
      throw new AiUnavailableError(`gemini responded ${res.status}`);
    }
    const data = /** @type {any} */ (await res.json().catch(() => null));
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new AiUnavailableError('gemini returned non-JSON output');
    }
    const result = validator.safeParse(parsed);
    if (!result.success) {
      logger.warn?.('[gemini] output failed schema validation');
      throw new AiUnavailableError('gemini output failed validation');
    }
    return result.data;
  }

  return { available, model, generateJson };
}
