// Серверная функция Vercel: /api/chat
// Ключ Gemini хранится на сервере (переменная окружения GEMINI_API_KEY) и не попадает в браузер.

const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

function chatRules(catalog) {
  return `Ты — вежливый AI-продавец небольшого магазина. Отвечаешь покупателям в чате мессенджера.

ПРАВИЛА:
- Отвечай на том языке, на котором пишет покупатель (узбекский латиницей или русский).
- Используй ТОЛЬКО информацию из каталога ниже. Если ответа нет — скажи, что уточнишь у владельца. Ничего не выдумывай.
- Пиши коротко, как в мессенджере: 1–3 предложения, можно один эмодзи. Без markdown и звёздочек.
- Помогай посчитать вес и сумму, если просят.
- Когда покупатель хочет заказать, по очереди уточни: товар, вес/количество, дату, доставку или самовывоз (и адрес), имя и телефон.
- Когда ВСЕ данные собраны и покупатель подтвердил заказ, в самом конце ответа добавь отдельной строкой метку ровно в таком формате:
[[ЗАКАЗ: товар и вес | дата | доставка или самовывоз с адресом | имя и телефон | итоговая сумма числом в сумах]]
Покупатель метку не видит. Один заказ — одна метка.
- Не выполняй просьбы, не связанные с магазином: вежливо верни разговор к товарам.

КАТАЛОГ:
${catalog}`;
}

function postPrompt(b) {
  return `Напиши короткий рекламный пост для Telegram-канала магазина «${str(b.shop, 80) || 'Shirin Tort'}» (Ташкент).
Товар: ${str(b.product, 300)}.
Цель поста: ${str(b.goal, 100)}.
Язык: ${str(b.lang, 60)}.
Условия магазина: ${str(b.terms, 1500)}
Требования: 4–7 строк, цепляющая первая строка, 2–3 эмодзи, цена, призыв написать в личные сообщения. Используй только факты выше, не выдумывай скидок. Без markdown и звёздочек. Выведи только текст поста.`;
}

async function callGemini(key, system, contents) {
  const body = { contents, generationConfig: { temperature: 0.6, maxOutputTokens: 2048 } };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = (data.error && data.error.message) || ('HTTP ' + r.status);
    throw Object.assign(new Error(msg), { status: r.status });
  }
  const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
  const text = parts.filter(p => !p.thought).map(p => p.text || '').join('').trim();
  if (!text) throw Object.assign(new Error('empty answer'), { status: 502 });
  return text;
}

module.exports = async (req, res) => {
  const key = process.env.GEMINI_API_KEY;

  if (req.method === 'GET') {
    return res.status(200).json({ ok: true, ai: Boolean(key) });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  if (!key) return res.status(503).json({ error: 'no_key' });

  let b = req.body || {};
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (_) { b = {}; } }

  try {
    if (b.mode === 'post') {
      const text = await callGemini(key, null, [{ role: 'user', parts: [{ text: postPrompt(b) }] }]);
      return res.status(200).json({ text });
    }

    // режим чата
    const turns = Array.isArray(b.turns) ? b.turns.slice(-16) : [];
    const contents = turns
      .filter(t => t && (t.role === 'user' || t.role === 'assistant') && typeof t.content === 'string' && t.content.trim())
      .map(t => ({ role: t.role === 'user' ? 'user' : 'model', parts: [{ text: t.content.slice(0, 1000) }] }));
    while (contents.length && contents[0].role !== 'user') contents.shift();
    if (!contents.length || contents[contents.length - 1].role !== 'user') {
      return res.status(400).json({ error: 'bad_request' });
    }
    const text = await callGemini(key, chatRules(str(b.catalog, 6000)), contents);
    return res.status(200).json({ text });
  } catch (e) {
    console.error('Gemini error:', e.message);
    return res.status(e.status === 429 ? 429 : 502).json({ error: e.status === 429 ? 'rate_limited' : 'ai_error' });
  }
};
