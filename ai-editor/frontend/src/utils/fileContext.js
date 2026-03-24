export async function filesToAttachments(fileList, options = {}) {
  const maxBytes = options.maxBytes ?? 300000;
  const maxChars = options.maxChars ?? 8000;
  const files = Array.from(fileList || []);
  const out = [];

  for (const file of files) {
    if (!file || typeof file.text !== 'function') continue;
    if (file.size && file.size > maxBytes) {
      out.push({
        name: file.name || 'file',
        text: `[Файл слишком большой: ${Math.round(file.size / 1024)} KB]`,
        size: file.size || 0,
        truncated: true,
        error: 'too_large',
      });
      continue;
    }
    let text = '';
    try {
      text = await file.text();
    } catch {
      out.push({
        name: file.name || 'file',
        text: `[Не удалось прочитать файл]`,
        size: file.size || 0,
        truncated: true,
        error: 'read_failed',
      });
      continue;
    }
    if (/\u0000/.test(text)) {
      out.push({
        name: file.name || 'file',
        text: `[Бинарный файл — пропущен]`,
        size: file.size || 0,
        truncated: true,
        error: 'binary',
      });
      continue;
    }
    const trimmed = text.slice(0, maxChars);
    out.push({
      name: file.name || 'file',
      text: trimmed,
      size: file.size || 0,
      truncated: text.length > maxChars,
    });
  }

  return out;
}

export function buildContextBlock(attachments) {
  if (!attachments || attachments.length === 0) return '';
  const parts = attachments.map((a, i) => {
    const suffix = a.truncated ? '\n[Обрезано]' : '';
    return `[${i + 1}] ${a.name}\n${a.text}${suffix}`;
  });
  return `Контекст из файлов:\n${parts.join('\n\n')}`;
}

export function tiptapToText(node) {
  if (!node) return '';
  if (Array.isArray(node)) return node.map(tiptapToText).join('\n');
  if (node.type === 'text') return node.text || '';
  const content = Array.isArray(node.content) ? node.content : [];
  const blockTypes = new Set(['paragraph', 'heading', 'listItem', 'tableRow', 'blockquote']);
  let out = '';
  content.forEach((child, idx) => {
    const chunk = tiptapToText(child);
    if (chunk) out += chunk;
    if (blockTypes.has(child.type)) out += '\n';
    else if (idx < content.length - 1 && child.type !== 'text') out += '\n';
  });
  return out.trim();
}
