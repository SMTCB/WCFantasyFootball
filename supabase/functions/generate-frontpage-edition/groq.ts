// The AI that writes the sentences.

const GROQ_URL               = 'https://api.groq.com/openai/v1/chat/completions';

// llama-3.1-8b-instant was retired by Groq on 2026-08-16; openai/gpt-oss-20b is
// Groq's documented recommended replacement for it.
const GROQ_MODEL             = 'openai/gpt-oss-20b';

// Fields the model returns; movers is the only non-string one.
export type Generated = Record<string, unknown>;

export const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

export async function callGroq(userPrompt: string): Promise<Generated> {
  const apiKey = Deno.env.get('GROQ_API_KEY');
  if (!apiKey) throw new Error('GROQ_API_KEY secret not configured');

  const resp = await fetch(GROQ_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type':  'application/json',
    },
    body: JSON.stringify({
      model:            GROQ_MODEL,
      temperature:      0.85,
      // gpt-oss-20b is a reasoning model — it spends tokens on a hidden reasoning
      // pass before the final JSON answer, so max_tokens must cover both. 500 was
      // sized for the old non-reasoning llama model and left zero room for the
      // final answer, producing an empty completion that failed JSON validation.
      max_tokens:       2500,
      reasoning_effort: 'low',
      reasoning_format: 'hidden',
      response_format:  { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'És o diretor d\'O Jornal, um jornal de fantasy desportivo escrito em português de Portugal. ' +
            'Escreve como um cronista desportivo brincalhão: ironia, trocadilhos e alcunhas, sempre divertido mas nunca cruel nem pessoal. ' +
            'Cita sempre os nomes reais dos managers que vêm nos dados e nunca inventes factos ou números. ' +
            'Escreve TUDO em português de Portugal, sem palavras em inglês. ' +
            'Responde APENAS com JSON válido.',
        },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!resp.ok) {
    const err = await resp.text();
    throw new Error(`Groq ${resp.status}: ${err.slice(0, 200)}`);
  }

  const data = await resp.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('Empty Groq response');

  try {
    return JSON.parse(content);
  } catch {
    throw new Error(`Groq returned invalid JSON: ${content.slice(0, 200)}`);
  }
}
