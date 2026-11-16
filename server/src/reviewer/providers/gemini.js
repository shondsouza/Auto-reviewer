import { GoogleGenAI } from '@google/genai';
import { llmOutputJsonSchema } from '../prompt.js';
import { toProviderError } from './errors.js';

/**
 * @typedef {{ role: 'system'|'user'|'assistant', content: string }} Message
 * @typedef {Object} Provider
 * @property {string} name 'groq' | 'gemini'
 * @property {(messages: Message[]) => Promise<string>} review raw model text; throws ProviderError
 */

/**
 * Gemini provider (fallback). Same interface as the Groq provider.
 * @param {{ apiKey: string, model: string, timeoutMs: number }} options
 * @returns {Provider}
 */
export function createGeminiProvider({ apiKey, model, timeoutMs }) {
  // attempts: 1 disables the SDK's built-in retries; retries live in queue/.
  // apiVersion is pinned: the SDK defaults to v1, which rejects system instructions
  // ("Developer instruction is not enabled for api version v1"). Found by the live smoke test.
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: timeoutMs, apiVersion: 'v1beta', retryOptions: { attempts: 1 } },
  });

  return {
    name: 'gemini',
    async review(messages) {
      // Gemini takes the system prompt separately and calls the assistant role "model".
      const system = messages
        .filter((m) => m.role === 'system')
        .map((m) => m.content)
        .join('\n\n');
      const contents = messages
        .filter((m) => m.role !== 'system')
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        }));
      try {
        const response = await ai.models.generateContent({
          model,
          contents,
          config: {
            systemInstruction: system,
            temperature: 0.1,
            maxOutputTokens: 4096,
            responseMimeType: 'application/json',
            responseJsonSchema: llmOutputJsonSchema,
          },
        });
        return response.text ?? '';
      } catch (err) {
        throw toProviderError('gemini', err);
      }
    },
  };
}
