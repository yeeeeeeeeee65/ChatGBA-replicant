/**
 * 安全且輕量的 Markdown 轉 HTML 渲染器（防範 XSS）
 */
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeUrl(url) {
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

function renderInline(text) {
  // 先抽出 inline code 避免裡面的符號被重複解析
  const codeTokens = [];
  let safe = escapeHtml(text).replace(/`([^`\n]+)`/g, (_, code) => {
    const token = `\u0000CODE${codeTokens.length}\u0000`;
    codeTokens.push(`<code>${code}</code>`);
    return token;
  });

  // 連結 [label](url)
  safe = safe.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label, rawUrl) => {
    const url = sanitizeUrl(rawUrl.replace(/&amp;/g, '&'));
    if (!url) return match;
    return `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });

  // 粗體與斜體
  safe = safe.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  safe = safe.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');

  // 還原 inline code
  return safe.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)] || '');
}

export function renderMarkdown(raw) {
  if (!raw) return '';
  const codeBlocks = [];

  // 先抽出 fenced code blocks
  const normalized = String(raw).replace(/\r\n/g, '\n');
  const stripped = normalized.replace(/```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g, (_, lang, code) => {
    const token = `\n\u0000BLOCK${codeBlocks.length}\u0000\n`;
    const safeLang = escapeHtml((lang || '').trim() || '文字');
    const safeCode = escapeHtml(code.replace(/\n$/, ''));
    codeBlocks.push(
      `<div class="code-block-wrap">` +
        `<div class="code-block-header">` +
          `<span>${safeLang}</span>` +
          `<button type="button" class="copy-code-btn">複製</button>` +
        `</div>` +
        `<pre><code>${safeCode}</code></pre>` +
      `</div>`
    );
    return token;
  });

  const lines = stripped.split('\n');
  const out = [];
  let inUl = false;
  let inOl = false;
  let paragraph = [];

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      out.push(`<p>${paragraph.map(renderInline).join('<br>')}</p>`);
      paragraph = [];
    }
  };

  const closeLists = () => {
    if (inUl) {
      out.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      out.push('</ol>');
      inOl = false;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();

    if (/^\u0000BLOCK\d+\u0000$/.test(trimmed)) {
      flushParagraph();
      closeLists();
      const idx = Number(trimmed.replace(/\D/g, ''));
      out.push(codeBlocks[idx] || '');
      continue;
    }

    if (!trimmed) {
      flushParagraph();
      closeLists();
      continue;
    }

    if (/^---+$|^\*\*\*+$/.test(trimmed)) {
      flushParagraph();
      closeLists();
      out.push('<hr>');
      continue;
    }

    const heading = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      flushParagraph();
      closeLists();
      const level = heading[1].length;
      out.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      continue;
    }

    const quote = trimmed.match(/^>\s?(.*)$/);
    if (quote) {
      flushParagraph();
      closeLists();
      out.push(`<blockquote>${renderInline(quote[1])}</blockquote>`);
      continue;
    }

    const ulMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      flushParagraph();
      if (inOl) { out.push('</ol>'); inOl = false; }
      if (!inUl) { out.push('<ul>'); inUl = true; }
      out.push(`<li>${renderInline(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      flushParagraph();
      if (inUl) { out.push('</ul>'); inUl = false; }
      if (!inOl) { out.push('<ol>'); inOl = true; }
      out.push(`<li>${renderInline(olMatch[1])}</li>`);
      continue;
    }

    closeLists();
    paragraph.push(line);
  }

  flushParagraph();
  closeLists();

  return out.join('\n');
}
