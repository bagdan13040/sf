from flask import Blueprint, request, jsonify
from docx import Document
import io, os

import_bp = Blueprint('import', __name__, url_prefix='/api')

DOCUMENTS_DIR = os.path.expanduser('~/Documents/AIEditor')

# Форматы, которые сохраняются как есть (без конвертации в TipTap)
_RAW_FORMATS = {
    '.pdf':  'pdf',
    '.xlsx': 'spreadsheet',
    '.xls':  'spreadsheet',
    '.csv':  'spreadsheet',
    '.jpg':  'image',
    '.jpeg': 'image',
    '.png':  'image',
    '.gif':  'image',
    '.webp': 'image',
    '.bmp':  'image',
}

# ─────────────────────────────────────────────────────────────────────────────
#  Утилиты
# ─────────────────────────────────────────────────────────────────────────────

def _text_nodes(text):
    """Одна строка → TipTap paragraph."""
    return {'type': 'paragraph', 'content': [{'type': 'text', 'text': text}]}


def _text_to_tiptap(text):
    content = {'type': 'doc', 'content': []}
    for line in text.split('\n'):
        if line.strip():
            content['content'].append(_text_nodes(line.rstrip('\r')))
        else:
            content['content'].append({'type': 'paragraph', 'content': []})
    # убираем хвостовые пустые параграфы
    while content['content'] and content['content'][-1] == {'type': 'paragraph', 'content': []}:
        content['content'].pop()
    return content


def _parse_runs(runs):
    result = []
    for run in runs:
        if not run.text:
            continue
        marks = []
        if run.bold:      marks.append({'type': 'bold'})
        if run.italic:    marks.append({'type': 'italic'})
        if run.underline: marks.append({'type': 'underline'})
        if run.font.strike: marks.append({'type': 'strike'})
        node = {'type': 'text', 'text': run.text}
        if marks:
            node['marks'] = marks
        result.append(node)
    return result


# ─────────────────────────────────────────────────────────────────────────────
#  Конвертеры по форматам
# ─────────────────────────────────────────────────────────────────────────────

def _import_docx_bytes(data, filename):
    doc = Document(io.BytesIO(data))
    content = {'type': 'doc', 'content': []}
    for para in doc.paragraphs:
        style = para.style.name
        if style.startswith('Heading 1'):
            node = {'type': 'heading', 'attrs': {'level': 1},
                    'content': _parse_runs(para.runs) or [{'type': 'text', 'text': para.text}]}
        elif style.startswith('Heading 2'):
            node = {'type': 'heading', 'attrs': {'level': 2},
                    'content': _parse_runs(para.runs) or [{'type': 'text', 'text': para.text}]}
        elif style.startswith('Heading 3'):
            node = {'type': 'heading', 'attrs': {'level': 3},
                    'content': _parse_runs(para.runs) or [{'type': 'text', 'text': para.text}]}
        elif style.startswith('List Bullet'):
            node = {'type': 'bulletList', 'content': [{'type': 'listItem',
                    'content': [{'type': 'paragraph',
                    'content': _parse_runs(para.runs) or [{'type': 'text', 'text': para.text}]}]}]}
        elif style.startswith('List Number'):
            node = {'type': 'orderedList', 'content': [{'type': 'listItem',
                    'content': [{'type': 'paragraph',
                    'content': _parse_runs(para.runs) or [{'type': 'text', 'text': para.text}]}]}]}
        else:
            inline = _parse_runs(para.runs)
            if not inline and not para.text.strip():
                node = {'type': 'paragraph', 'content': []}
            else:
                node = {'type': 'paragraph',
                        'content': inline or [{'type': 'text', 'text': para.text}]}
        content['content'].append(node)
    while content['content'] and content['content'][-1] == {'type': 'paragraph', 'content': []}:
        content['content'].pop()
    return content


def _import_text(data, filename):
    return _text_to_tiptap(data.decode('utf-8', errors='replace'))


def _import_markdown(data, filename):
    """Базовый парсинг Markdown: заголовки, списки, параграфы."""
    text = data.decode('utf-8', errors='replace')
    result = {'type': 'doc', 'content': []}
    for line in text.split('\n'):
        s = line.rstrip('\r')
        if s.startswith('### '):
            result['content'].append({'type': 'heading', 'attrs': {'level': 3},
                                       'content': [{'type': 'text', 'text': s[4:]}]})
        elif s.startswith('## '):
            result['content'].append({'type': 'heading', 'attrs': {'level': 2},
                                       'content': [{'type': 'text', 'text': s[3:]}]})
        elif s.startswith('# '):
            result['content'].append({'type': 'heading', 'attrs': {'level': 1},
                                       'content': [{'type': 'text', 'text': s[2:]}]})
        elif s.startswith('- ') or s.startswith('* '):
            result['content'].append({'type': 'bulletList', 'content': [{'type': 'listItem',
                'content': [{'type': 'paragraph', 'content': [{'type': 'text', 'text': s[2:]}]}]}]})
        elif s.strip() == '' or s.strip() in ('---', '***', '___'):
            result['content'].append({'type': 'paragraph', 'content': []})
        else:
            result['content'].append(_text_nodes(s))
    while result['content'] and result['content'][-1] == {'type': 'paragraph', 'content': []}:
        result['content'].pop()
    return result


def _import_html(data, filename):
    from bs4 import BeautifulSoup, NavigableString, Tag
    soup = BeautifulSoup(data.decode('utf-8', errors='replace'), 'html.parser')
    for tag in soup(['script', 'style', 'head']):
        tag.decompose()
    result = {'type': 'doc', 'content': []}

    def _walk(node):
        if isinstance(node, NavigableString):
            text = str(node)
            if text.strip():
                result['content'].append(_text_nodes(text.strip()))
            return
        if not isinstance(node, Tag):
            return
        name = node.name.lower() if node.name else ''
        if name in ('h1', 'h2', 'h3', 'h4', 'h5', 'h6'):
            lvl = int(name[1]) if int(name[1]) <= 3 else 3
            result['content'].append({'type': 'heading', 'attrs': {'level': lvl},
                                       'content': [{'type': 'text', 'text': node.get_text()}]})
        elif name in ('p', 'div', 'section', 'article', 'li'):
            txt = node.get_text()
            if txt.strip():
                result['content'].append(_text_nodes(txt.strip()))
            else:
                result['content'].append({'type': 'paragraph', 'content': []})
        elif name == 'br':
            result['content'].append({'type': 'paragraph', 'content': []})
        elif name in ('table',):
            rows = []
            for tr in node.find_all('tr'):
                row = [td.get_text(strip=True) for td in tr.find_all(['td', 'th'])]
                if row:
                    rows.append(row)
            if rows:
                result['content'].append(_table_from_rows(rows))
        else:
            for child in node.children:
                _walk(child)

    body = soup.find('body') or soup
    for child in body.children:
        _walk(child)
    while result['content'] and result['content'][-1] == {'type': 'paragraph', 'content': []}:
        result['content'].pop()
    return result


def _import_pptx(data, filename):
    from pptx import Presentation
    result = {'type': 'doc', 'content': []}
    prs = Presentation(io.BytesIO(data))
    for i, slide in enumerate(prs.slides):
        if i > 0:
            result['content'].append({'type': 'horizontalRule'})
        result['content'].append({
            'type': 'heading', 'attrs': {'level': 2},
            'content': [{'type': 'text', 'text': f'Слайд {i + 1}'}]
        })
        for shape in slide.shapes:
            if not hasattr(shape, 'text'):
                continue
            txt = shape.text.strip()
            if not txt:
                continue
            for line in txt.split('\n'):
                line = line.strip()
                if line:
                    result['content'].append(_text_nodes(line))
    return result


def _import_rtf(data, filename):
    from striprtf.striprtf import rtf_to_text
    text = rtf_to_text(data.decode('utf-8', errors='replace'))
    return _text_to_tiptap(text)


# ─────────────────────────────────────────────────────────────────────────────
#  Карта расширений → конвертер
# ─────────────────────────────────────────────────────────────────────────────

_HANDLERS = {
    '.docx': _import_docx_bytes,
    '.txt':  _import_text,
    '.md':   _import_markdown,
    '.html': _import_html,
    '.htm':  _import_html,
    '.pptx': _import_pptx,
    '.rtf':  _import_rtf,
}


# ─────────────────────────────────────────────────────────────────────────────
#  Маршруты
# ─────────────────────────────────────────────────────────────────────────────

@import_bp.route('/import/file', methods=['POST'])
def import_file():
    if 'file' not in request.files:
        return jsonify({'error': 'Файл не передан'}), 400

    file = request.files['file']
    filename = file.filename or 'untitled'
    ext = os.path.splitext(filename)[1].lower()
    base_name = os.path.splitext(filename)[0]
    data = file.read()

    # ── Нативные форматы — сохраняем как есть, открываем во вьюере ──
    view_mode = _RAW_FORMATS.get(ext)
    if view_mode:
        os.makedirs(DOCUMENTS_DIR, exist_ok=True)
        dest = os.path.join(DOCUMENTS_DIR, filename)
        counter = 1
        while os.path.exists(dest):
            dest = os.path.join(DOCUMENTS_DIR, f'{base_name}_{counter}{ext}')
            counter += 1
        with open(dest, 'wb') as f:
            f.write(data)
        return jsonify({
            'raw':      True,
            'viewMode': view_mode,
            'path':     dest.replace('\\', '/'),
            'filename': os.path.splitext(os.path.basename(dest))[0],
        })

    # ── Текстовые/офисные форматы — конвертируем в TipTap ──
    handler = _HANDLERS.get(ext)
    if not handler:
        return jsonify({'error': f'Формат {ext} не поддерживается'}), 400

    try:
        content = handler(data, filename)
        return jsonify({'content': content, 'filename': base_name}), 200
    except ImportError as e:
        return jsonify({'error': f'Отсутствует пакет: {e}'}), 500
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# Legacy endpoint (для обратной совместимости)
@import_bp.route('/import/docx', methods=['POST'])
def import_docx():
    if 'file' not in request.files:
        return jsonify({'error': 'No file provided'}), 400
    file = request.files['file']
    data = file.read()
    try:
        content = _import_docx_bytes(data, file.filename)
        return jsonify({'content': content, 'filename': os.path.splitext(file.filename)[0]}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500
