from flask import Blueprint, request, jsonify, send_file
import os, json, uuid, mimetypes

from .docx_utils import docx_to_tiptap, tiptap_to_docx

workspaces_bp = Blueprint('workspaces', __name__, url_prefix='/api/workspaces')

# ─── Хранилище рабочих пространств ───────────────────────────────────────────

DOCS_DIR  = os.path.expanduser('~/Documents/AIEditor')
_CFG_FILE = os.path.join(DOCS_DIR, '.workspaces.json')

EDITABLE_EXT     = {'.docx', '.txt', '.md'}
SPREADSHEET_EXT  = {'.xlsx', '.xls', '.csv'}
PDF_EXT          = {'.pdf'}
IMAGE_EXT        = {'.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp'}
VIEWABLE_EXT     = SPREADSHEET_EXT | PDF_EXT | IMAGE_EXT | {'.pptx', '.rtf', '.html', '.htm'}
ALL_EXT = EDITABLE_EXT | VIEWABLE_EXT


def _load_cfg():
    try:
        with open(_CFG_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    except Exception:
        return []


def _save_cfg(data):
    os.makedirs(DOCS_DIR, exist_ok=True)
    with open(_CFG_FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


# ─── Построение дерева ────────────────────────────────────────────────────────

def _build_ws_tree(abs_dir):
    items = []
    try:
        entries = sorted(os.scandir(abs_dir), key=lambda e: (not e.is_dir(), e.name.lower()))
    except PermissionError:
        return items

    for entry in entries:
        if entry.name.startswith('.'):
            continue
        if entry.is_dir():
            children = _build_ws_tree(entry.path)
            if children:  # показываем папку, только если в ней есть поддерживаемые файлы
                items.append({
                    'type': 'folder',
                    'name': entry.name,
                    'realPath': entry.path.replace('\\', '/'),
                })
                items[-1]['children'] = children
        else:
            ext = os.path.splitext(entry.name)[1].lower()
            if ext in ALL_EXT:
                if ext in SPREADSHEET_EXT:
                    view_mode = 'spreadsheet'
                elif ext in PDF_EXT:
                    view_mode = 'pdf'
                elif ext in IMAGE_EXT:
                    view_mode = 'image'
                elif ext in EDITABLE_EXT:
                    view_mode = 'editor'
                else:
                    view_mode = 'editor'
                items.append({
                    'type': 'file',
                    'name': os.path.splitext(entry.name)[0],
                    'ext':  ext,
                    'realPath': entry.path.replace('\\', '/'),
                    'editable': ext in EDITABLE_EXT,
                    'viewMode': view_mode,
                })
    return items


# ─── TipTap → plain text ──────────────────────────────────────────────────────

def _tiptap_to_text(node):
    if not node:
        return ''
    ntype = node.get('type', '')
    if ntype == 'text':
        return node.get('text', '')
    if ntype == 'hardBreak':
        return '\n'
    if ntype == 'horizontalRule':
        return '\n---\n'
    children = node.get('content', [])
    inline  = ''.join(_tiptap_to_text(c) for c in children)
    if ntype in ('paragraph', 'codeBlock'):
        return inline
    if ntype in ('heading',):
        lvl = node.get('attrs', {}).get('level', 1)
        return '#' * lvl + ' ' + inline
    if ntype == 'bulletList':
        lines = []
        for item in children:
            item_text = ''.join(_tiptap_to_text(c) for c in item.get('content', []))
            lines.append('- ' + item_text.strip())
        return '\n'.join(lines)
    if ntype == 'orderedList':
        lines = []
        for i, item in enumerate(children, 1):
            item_text = ''.join(_tiptap_to_text(c) for c in item.get('content', []))
            lines.append(f'{i}. ' + item_text.strip())
        return '\n'.join(lines)
    if ntype == 'doc':
        parts = []
        for child in children:
            t = _tiptap_to_text(child).strip()
            parts.append(t)
        return '\n\n'.join(parts)
    return inline


def _text_to_tiptap(text):
    content = {'type': 'doc', 'content': []}
    for line in text.split('\n'):
        s = line.rstrip('\r')
        if s.strip():
            content['content'].append({
                'type': 'paragraph',
                'content': [{'type': 'text', 'text': s}]
            })
        else:
            content['content'].append({'type': 'paragraph', 'content': []})
    while content['content'] and content['content'][-1] == {'type': 'paragraph', 'content': []}:
        content['content'].pop()
    return content


# ─── Чтение файла → TipTap ───────────────────────────────────────────────────

def _read_file_as_tiptap(abs_path):
    ext = os.path.splitext(abs_path)[1].lower()
    if ext == '.docx':
        return docx_to_tiptap(abs_path)
    if ext in ('.txt', '.md'):
        with open(abs_path, 'r', encoding='utf-8', errors='replace') as f:
            return _text_to_tiptap(f.read())
    # Остальные форматы — конвертируем через import-обработчики
    from .import_doc import _HANDLERS
    handler = _HANDLERS.get(ext)
    if not handler:
        return {'type': 'doc', 'content': []}
    with open(abs_path, 'rb') as f:
        data = f.read()
    return handler(data, os.path.basename(abs_path))


# ─── Запись TipTap → файл ────────────────────────────────────────────────────

def _write_file_from_tiptap(abs_path, tiptap_content):
    ext = os.path.splitext(abs_path)[1].lower()
    if ext == '.docx':
        tiptap_to_docx(tiptap_content, abs_path)
        return
    if ext in ('.txt', '.md'):
        text = _tiptap_to_text(tiptap_content)
        with open(abs_path, 'w', encoding='utf-8') as f:
            f.write(text)
        return
    # Для остальных форматов — сохраняем как .docx рядом
    docx_path = os.path.splitext(abs_path)[0] + '.docx'
    tiptap_to_docx(tiptap_content, docx_path)


# ─── Маршруты ────────────────────────────────────────────────────────────────

@workspaces_bp.route('', methods=['GET'])
def list_workspaces():
    cfg = _load_cfg()
    result = []
    for ws in cfg:
        tree = _build_ws_tree(ws['path']) if os.path.isdir(ws['path']) else []
        result.append({'id': ws['id'], 'path': ws['path'],
                        'name': ws['name'], 'tree': tree})
    return jsonify(result)


@workspaces_bp.route('', methods=['POST'])
def add_workspace():
    data = request.get_json() or {}
    path = data.get('path', '').strip()
    if not path or not os.path.isdir(path):
        return jsonify({'error': f'Папка не найдена: {path}'}), 400

    cfg = _load_cfg()
    # Уже добавлена?
    if any(ws['path'] == path for ws in cfg):
        return jsonify({'error': 'Папка уже добавлена'}), 409

    ws = {'id': 'ws_' + uuid.uuid4().hex[:8], 'path': path,
          'name': os.path.basename(path) or path}
    cfg.append(ws)
    _save_cfg(cfg)
    return jsonify({'id': ws['id'], 'path': ws['path'],
                    'name': ws['name'], 'tree': _build_ws_tree(path)}), 201


@workspaces_bp.route('/<wid>', methods=['DELETE'])
def remove_workspace(wid):
    cfg = _load_cfg()
    cfg = [ws for ws in cfg if ws['id'] != wid]
    _save_cfg(cfg)
    return jsonify({'ok': True})


@workspaces_bp.route('/file', methods=['GET'])
def get_ws_file():
    abs_path = request.args.get('path', '').strip()
    if not abs_path or not os.path.isfile(abs_path):
        return jsonify({'error': 'Файл не найден'}), 404
    try:
        content = _read_file_as_tiptap(abs_path)
        ext = os.path.splitext(abs_path)[1].lower()
        return jsonify({'content': content, 'editable': ext in EDITABLE_EXT})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@workspaces_bp.route('/file', methods=['PUT'])
def save_ws_file():
    data = request.get_json() or {}
    abs_path = data.get('path', '').strip()
    tiptap_content = data.get('content')
    if not abs_path:
        return jsonify({'error': 'Путь не указан'}), 400
    try:
        _write_file_from_tiptap(abs_path, tiptap_content)
        return jsonify({'ok': True})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@workspaces_bp.route('/file/open', methods=['POST'])
def open_ws_file_in_system():
    data = request.get_json() or {}
    abs_path = data.get('path', '').strip()
    if not abs_path or not os.path.isfile(abs_path):
        return jsonify({'error': 'Файл не найден'}), 404
    try:
        import subprocess, sys
        if sys.platform == 'win32':
            os.startfile(abs_path)
        elif sys.platform == 'darwin':
            subprocess.run(['open', abs_path])
        else:
            subprocess.run(['xdg-open', abs_path])
        return jsonify({'ok': True})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@workspaces_bp.route('/file/raw', methods=['GET'])
def get_ws_file_raw():
    abs_path = request.args.get('path', '').strip()
    if not abs_path or not os.path.isfile(abs_path):
        return jsonify({'error': 'Файл не найден'}), 404
    mime, _ = mimetypes.guess_type(abs_path)
    if not mime:
        mime = 'application/octet-stream'
    return send_file(abs_path, mimetype=mime)


@workspaces_bp.route('/file/raw', methods=['PUT'])
def save_ws_file_raw():
    abs_path = request.args.get('path', '').strip()
    if not abs_path:
        return jsonify({'error': 'Путь не указан'}), 400
    try:
        data = request.get_data()
        with open(abs_path, 'wb') as f:
            f.write(data)
        return jsonify({'ok': True})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@workspaces_bp.route('/file/open', methods=['POST'])
def open_ws_file_system():
    abs_path = request.args.get('path', '').strip()
    if not abs_path or not os.path.isfile(abs_path):
        return jsonify({'error': 'Файл не найден'}), 404
    try:
        import sys, subprocess
        if sys.platform == 'win32':
            os.startfile(abs_path)
        elif sys.platform == 'darwin':
            subprocess.run(['open', abs_path])
        else:
            subprocess.run(['xdg-open', abs_path])
        return jsonify({'ok': True})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
