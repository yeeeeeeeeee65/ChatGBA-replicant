const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * 將 API 或網路錯誤轉譯為友善的繁體中文說明
 */
function formatGeminiError(status, rawText) {
  let detail = '';
  try {
    const json = JSON.parse(rawText);
    detail = json?.error?.message || '';
  } catch {
    detail = rawText || '';
  }

  if (status === 400) {
    if (/api.?key/i.test(detail)) {
      return 'API 金鑰格式不正確，請重新檢查您在 Google AI Studio 取得的金鑰。';
    }
    return `請求格式有誤（400）：${detail || '請確認模型名稱與設定是否正確。'}`;
  }
  if (status === 401 || status === 403) {
    return 'API 金鑰無效、已過期或沒有權限存取此模型，請確認金鑰與帳單／配額狀態。';
  }
  if (status === 404) {
    return `找不到指定的模型（404）：${detail || '請點選「測試連線並載入模型」改用帳號支援的模型。'}`;
  }
  if (status === 429) {
    return '已超過 API 呼叫頻率或配額限制（429），請稍候片刻再試。';
  }
  if (status >= 500) {
    return `Gemini 服務暫時異常（${status}），請稍後再重試。`;
  }
  return detail ? `請求失敗（${status}）：${detail}` : `請求失敗（HTTP ${status}）。`;
}

/**
 * 查詢使用者 API 金鑰可用的文字對話模型清單
 */
export async function fetchAvailableModels(apiKey) {
  const key = (apiKey || '').trim();
  if (!key) {
    throw new Error('請先輸入 Gemini API 金鑰。');
  }

  const res = await fetch(`${GEMINI_API_BASE}/models?pageSize=100`, {
    method: 'GET',
    headers: {
      'x-goog-api-key': key
    }
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(formatGeminiError(res.status, errText));
  }

  const data = await res.json();
  const models = Array.isArray(data.models) ? data.models : [];

  return models
    .filter((m) => {
      const methods = m.supportedGenerationMethods || [];
      if (!methods.includes('generateContent')) return false;
      const id = (m.name || '').replace(/^models\//, '');
      // 排除非純文字對話的專用模型
      if (/embedding|tts|imagen|image|audio|live|veo|lyria|robotics|transcribe|decision/i.test(id)) {
        return false;
      }
      return true;
    })
    .map((m) => ({
      id: (m.name || '').replace(/^models\//, ''),
      displayName: m.displayName || (m.name || '').replace(/^models\//, '')
    }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * 建構 Gemini generateContent 請求內容
 */
function buildPayload({ contents, systemInstruction, temperature }) {
  const payload = { contents };

  if (systemInstruction && systemInstruction.trim()) {
    payload.systemInstruction = {
      parts: [{ text: systemInstruction.trim() }]
    };
  }

  const tempNum = Number(temperature);
  if (Number.isFinite(tempNum)) {
    payload.generationConfig = {
      temperature: Math.min(2, Math.max(0, tempNum))
    };
  }

  return payload;
}

function extractTextFromCandidate(json) {
  const candidate = json?.candidates?.[0];
  if (!candidate) return '';
  const parts = candidate.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .filter((p) => typeof p.text === 'string' && !p.thought)
    .map((p) => p.text)
    .join('');
}

/**
 * 呼叫 Gemini API（支援 SSE 串流，失敗時回退非串流）
 */
export async function callGeminiChat({
  apiKey,
  model,
  contents,
  systemInstruction,
  temperature,
  stream = true,
  signal,
  onChunk
}) {
  const key = (apiKey || '').trim();
  const modelId = (model || '').trim().replace(/^models\//, '');
  if (!key) throw new Error('尚未設定 Gemini API 金鑰。');
  if (!modelId) throw new Error('尚未指定 Gemini 模型名稱。');

  const body = JSON.stringify(buildPayload({ contents, systemInstruction, temperature }));
  const headers = {
    'Content-Type': 'application/json',
    'x-goog-api-key': key
  };

  if (stream) {
    const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(modelId)}:streamGenerateContent?alt=sse`;
    const res = await fetch(url, { method: 'POST', headers, body, signal });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(formatGeminiError(res.status, errText));
    }

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream') || !res.body) {
      const json = await res.json();
      const text = extractTextFromCandidate(json);
      if (!text) {
        const reason = json?.promptFeedback?.blockReason || json?.candidates?.[0]?.finishReason;
        throw new Error(reason ? `模型未回傳文字內容（原因：${reason}）。` : '模型未回傳任何文字內容。');
      }
      if (onChunk) onChunk(text, text);
      return text;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let fullText = '';
    let blockReason = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const dataStr = trimmed.slice(5).trim();
        if (!dataStr || dataStr === '[DONE]') continue;

        try {
          const json = JSON.parse(dataStr);
          if (json?.promptFeedback?.blockReason) {
            blockReason = json.promptFeedback.blockReason;
          }
          const delta = extractTextFromCandidate(json);
          if (delta) {
            fullText += delta;
            if (onChunk) onChunk(delta, fullText);
          }
        } catch {
          // 忽略單行非 JSON 資料
        }
      }
    }

    // 處理串流結尾殘留資料
    const tail = buffer.trim();
    if (tail.startsWith('data:')) {
      const dataStr = tail.slice(5).trim();
      if (dataStr && dataStr !== '[DONE]') {
        try {
          const json = JSON.parse(dataStr);
          const delta = extractTextFromCandidate(json);
          if (delta) {
            fullText += delta;
            if (onChunk) onChunk(delta, fullText);
          }
        } catch {
          // 忽略
        }
      }
    }

    if (!fullText) {
      throw new Error(blockReason ? `回應被安全機制攔截（${blockReason}）。` : '模型未回傳任何文字內容。');
    }

    return fullText;
  }

  // 非串流模式
  const url = `${GEMINI_API_BASE}/models/${encodeURIComponent(modelId)}:generateContent`;
  const res = await fetch(url, { method: 'POST', headers, body, signal });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(formatGeminiError(res.status, errText));
  }

  const json = await res.json();
  const text = extractTextFromCandidate(json);
  if (!text) {
    const reason = json?.promptFeedback?.blockReason || json?.candidates?.[0]?.finishReason;
    throw new Error(reason ? `模型未回傳文字內容（原因：${reason}）。` : '模型未回傳任何文字內容。');
  }
  if (onChunk) onChunk(text, text);
  return text;
}
