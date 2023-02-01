// Gemini مع تبديل تلقائي بين المفاتيح: لو مفتاح وقف (حد استخدام / مرفوض) ننتقل للي بعده
const KEYS = (process.env.GEMINI_API_KEYS || '').split(/[\s,]+/).filter(Boolean);
const MODELS = (process.env.GEMINI_MODELS || 'gemini-2.5-flash,gemini-2.0-flash')
  .split(',').map(s => s.trim()).filter(Boolean);

let cursor = 0;
const cooldown = new Map(); // key -> timestamp يرجع بعده

export const aiConfigured = () => KEYS.length > 0;

function mask(k) { return k.slice(0, 6) + '…' + k.slice(-4); }

async function callOnce(model, key, body, useBearer) {
  const headers = { 'Content-Type': 'application/json' };
  if (useBearer) headers.Authorization = `Bearer ${key}`;
  else headers['x-goog-api-key'] = key;
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) }
  );
  const data = await res.json().catch(() => ({}));
  return { res, data };
}

/**
 * @param {{system:string, messages:{role:'user'|'assistant', text:string}[]}} p
 */
export async function askGemini({ system, messages }) {
  if (!KEYS.length) throw new Error('مفيش مفاتيح Gemini في ملف .env');
  const body = {
    systemInstruction: { parts: [{ text: system }] },
    contents: messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.text }] })),
    generationConfig: { temperature: 0.6, maxOutputTokens: 4096 },
  };
  let lastErr = 'unknown';
  for (const model of MODELS) {
    let modelMissing = false;
    for (let i = 0; i < KEYS.length; i++) {
      const idx = (cursor + i) % KEYS.length;
      const key = KEYS[idx];
      if ((cooldown.get(key) || 0) > Date.now()) continue;
      try {
        let { res, data } = await callOnce(model, key, body, false);
        // المفاتيح اللي بتبدأ بـ AQ. ممكن تكون توكن OAuth — نجرب Bearer
        if ((res.status === 401 || res.status === 400 || res.status === 403) && !key.startsWith('AIza')) {
          ({ res, data } = await callOnce(model, key, body, true));
        }
        if (res.ok) {
          const text = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('').trim();
          if (text) { cursor = idx; return text; }
          lastErr = 'رد فاضي من النموذج';
          continue;
        }
        const msg = data.error?.message || res.statusText;
        lastErr = `${res.status} ${msg}`;
        if (res.status === 404) { modelMissing = true; break; }
        // 429 = خلص الحد → نستريح دقيقة، 401/403/400 = مفتاح بايظ → نستريح ساعة
        cooldown.set(key, Date.now() + (res.status === 429 || res.status >= 500 ? 60_000 : 3_600_000));
        console.warn(`[gemini] key ${mask(key)} on ${model} failed: ${lastErr}`);
      } catch (e) {
        lastErr = e.message;
        console.warn(`[gemini] key ${mask(key)} error: ${e.message}`);
      }
    }
    if (!modelMissing) continue;
  }
  throw new Error('كل مفاتيح الذكاء الاصطناعي وقفت مؤقتاً: ' + lastErr);
}
