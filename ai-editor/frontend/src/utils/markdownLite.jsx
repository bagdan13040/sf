import React from 'react';
import './markdownLite.css';

function renderInline(text, keyPrefix = 'i') {
  if (!text) return null;
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|\*[^*]+\*|_[^_]+_)/g;
  const parts = text.split(regex).filter(p => p !== '');
  const out = [];
  let idx = 0;
  for (const part of parts) {
    if (part.startsWith('**') && part.endsWith('**')) {
      const content = part.slice(2, -2);
      out.push(<strong key={`${keyPrefix}-b-${idx++}`}>{content}</strong>);
    } else if (part.startsWith('`') && part.endsWith('`')) {
      const content = part.slice(1, -1);
      out.push(<code className="mdl-inline-code" key={`${keyPrefix}-c-${idx++}`}>{content}</code>);
    } else if (part.startsWith('[') && part.includes('](') && part.endsWith(')')) {
      const close = part.indexOf('](');
      const label = part.slice(1, close);
      const url = part.slice(close + 2, -1);
      out.push(
        <a className="mdl-link" key={`${keyPrefix}-l-${idx++}`} href={url} target="_blank" rel="noreferrer">
          {label}
        </a>
      );
    } else if ((part.startsWith('*') && part.endsWith('*')) || (part.startsWith('_') && part.endsWith('_'))) {
      const content = part.slice(1, -1);
      out.push(<em key={`${keyPrefix}-e-${idx++}`}>{content}</em>);
    } else {
      out.push(<span key={`${keyPrefix}-t-${idx++}`}>{part}</span>);
    }
  }
  return out;
}

function parseBlocks(text) {
  const lines = (text || '').replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith('```')) {
      const lang = line.slice(3).trim();
      i += 1;
      const codeLines = [];
      while (i < lines.length && !lines[i].startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].startsWith('```')) i += 1;
      blocks.push({ type: 'code', lang, content: codeLines.join('\n') });
      continue;
    }
    if (/^#{1,6}\s+/.test(line)) {
      const level = line.match(/^#{1,6}/)[0].length;
      blocks.push({ type: 'heading', level, content: line.slice(level).trim() });
      i += 1;
      continue;
    }
    if (/^\s*([-*])\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*([-*])\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*([-*])\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }
    if (!line.trim()) {
      i += 1;
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !lines[i].startsWith('```') && !/^#{1,6}\s+/.test(lines[i]) && !/^\s*([-*])\s+/.test(lines[i]) && !/^\s*\d+\.\s+/.test(lines[i])) {
      para.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: 'p', content: para.join('\n') });
  }
  return blocks;
}

export function MarkdownLite({ text }) {
  const blocks = parseBlocks(text || '');
  if (!blocks.length) return null;
  return (
    <div className="mdl-root">
      {blocks.map((b, bi) => {
        if (b.type === 'code') {
          return (
            <pre className="mdl-pre" key={`b-${bi}`}>
              <code className="mdl-code">{b.content}</code>
            </pre>
          );
        }
        if (b.type === 'heading') {
          const Tag = `h${Math.min(6, Math.max(1, b.level))}`;
          return (
            <Tag className={`mdl-h${b.level}`} key={`b-${bi}`}>
              {renderInline(b.content, `h-${bi}`)}
            </Tag>
          );
        }
        if (b.type === 'ul') {
          return (
            <ul className="mdl-ul" key={`b-${bi}`}>
              {b.items.map((it, ii) => (
                <li key={`li-${bi}-${ii}`}>{renderInline(it, `ul-${bi}-${ii}`)}</li>
              ))}
            </ul>
          );
        }
        if (b.type === 'ol') {
          return (
            <ol className="mdl-ol" key={`b-${bi}`}>
              {b.items.map((it, ii) => (
                <li key={`li-${bi}-${ii}`}>{renderInline(it, `ol-${bi}-${ii}`)}</li>
              ))}
            </ol>
          );
        }
        if (b.type === 'p') {
          const lines = b.content.split('\n');
          return (
            <p className="mdl-p" key={`b-${bi}`}>
              {lines.map((ln, li) => (
                <React.Fragment key={`ln-${bi}-${li}`}>
                  {renderInline(ln, `p-${bi}-${li}`)}
                  {li < lines.length - 1 && <br />}
                </React.Fragment>
              ))}
            </p>
          );
        }
        return null;
      })}
    </div>
  );
}
