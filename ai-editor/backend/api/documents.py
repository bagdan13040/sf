from flask import Blueprint, request, jsonify, abort
import os
import json
import shutil
from datetime import datetime

from .docx_utils import docx_to_tiptap, tiptap_to_docx

documents_bp = Blueprint('documents', __name__, url_prefix='/api')

DOCUMENTS_DIR = os.path.expanduser('~/Documents/AIEditor')

_NATIVE_EXT = {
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
    '.txt':  'text',
    '.md':   'text',
    '.json': 'text',
    '.html': 'text',
    '.htm':  'text',
    '.css':  'text',
    '.js':   'text',
    '.py':   'text',
}


def _ensure_dir():
    os.makedirs(DOCUMENTS_DIR, exist_ok=True)


def _safe_path(rel_path):
    """Абсолютный путь с защитой от path traversal."""
    _ensure_dir()
    full = os.path.realpath(os.path.join(DOCUMENTS_DIR, rel_path))
    base = os.path.realpath(DOCUMENTS_DIR)
    if not full.startswith(base + os.sep) and full != base:
        abort(400, description='Invalid path')
    return full


def _build_tree(abs_dir, rel_prefix=''):
    """Рекурсивно строит дерево файлов/папок (.docx + нативные форматы)."""
    items = []
    try:
        entries = sorted(os.scandir(abs_dir), key=lambda e: (not e.is_dir(), e.name.lower()))
    except PermissionError:
        return items

    for entry in entries:
        rel_path = os.path.join(rel_prefix, entry.name).replace('\\', '/')
        if entry.is_dir():
            items.append({
                'type': 'folder',
                'name': entry.name,
                'path': rel_path,
                'children': _build_tree(entry.path, rel_path),
            })
        elif entry.name.endswith('.docx'):
            stat = entry.stat()
            items.append({
                'type':     'file',
                'name':     entry.name[:-5],
                'path':     rel_path[:-5],
                'ext':      '.docx',
                'modified': datetime.fromtimestamp(stat.st_mtime).isoformat(),
            })
        else:
            ext = os.path.splitext(entry.name)[1].lower()
            view_mode = _NATIVE_EXT.get(ext)
            if view_mode:
                stat = entry.stat()
                items.append({
                    'type':     'file',
                    'name':     os.path.splitext(entry.name)[0],
                    'path':     rel_path,
                    'ext':      ext,
                    'viewMode': view_mode,
                    'absPath':  entry.path.replace('\\', '/'),
                    'modified': datetime.fromtimestamp(stat.st_mtime).isoformat(),
                })
    return items


def _migrate_json_files():
    """Конвертирует legacy .json документы в .docx."""
    for root, dirs, files in os.walk(DOCUMENTS_DIR):
        for fname in files:
            if not fname.endswith('.json'):
                continue
            json_path = os.path.join(root, fname)
            docx_path = json_path[:-5] + '.docx'
            if os.path.exists(docx_path):
                os.remove(json_path)
                continue
            try:
                with open(json_path, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                content = data.get('content') or {}
                tiptap_to_docx(content, docx_path)
                os.remove(json_path)
            except Exception:
                pass


# ——— Routes ——————————————————————————————————————————————————————

# GET /api/tree
@documents_bp.route('/tree', methods=['GET'])
def get_tree():
    _ensure_dir()
    _migrate_json_files()
    try:
        tree = _build_tree(DOCUMENTS_DIR)
        return jsonify(tree)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# POST /api/folders
@documents_bp.route('/folders', methods=['POST'])
def create_folder():
    try:
        data = request.json
        folder_path = _safe_path(data.get('path', ''))
        os.makedirs(folder_path, exist_ok=True)
        return jsonify({'message': 'Folder created'}), 201
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# DELETE /api/folders
@documents_bp.route('/folders', methods=['DELETE'])
def delete_folder():
    try:
        data = request.json
        folder_path = _safe_path(data.get('path', ''))
        if not os.path.isdir(folder_path):
            return jsonify({'error': 'Folder not found'}), 404
        shutil.rmtree(folder_path)
        return jsonify({'message': 'Folder deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# PATCH /api/rename
@documents_bp.route('/rename', methods=['PATCH'])
def rename_item():
    try:
        data     = request.json
        rel_path = data.get('path', '')
        new_name = data.get('new_name', '').strip()
        if not new_name:
            return jsonify({'error': 'new_name required'}), 400

        folder_abs = _safe_path(rel_path)
        file_abs   = _safe_path(rel_path + '.docx')

        if os.path.isdir(folder_abs):
            parent  = os.path.dirname(folder_abs)
            new_abs = os.path.join(parent, new_name)
            os.rename(folder_abs, new_abs)
            return jsonify({'new_path': os.path.relpath(new_abs, DOCUMENTS_DIR).replace('\\', '/')})

        elif os.path.isfile(file_abs):
            parent  = os.path.dirname(file_abs)
            new_abs = os.path.join(parent, new_name + '.docx')
            os.rename(file_abs, new_abs)
            new_rel = os.path.relpath(new_abs, DOCUMENTS_DIR).replace('\\', '/')[:-5]
            return jsonify({'new_path': new_rel})

        elif os.path.isfile(folder_abs):  # нативный файл (pdf, xlsx, image — расширение уже в пути)
            ext     = os.path.splitext(rel_path)[1]
            # Если пользователь ввёл имя без расширения — добавляем оригинальное
            new_name_ext = new_name if os.path.splitext(new_name)[1] else new_name + ext
            parent  = os.path.dirname(folder_abs)
            new_abs = os.path.join(parent, new_name_ext)
            os.rename(folder_abs, new_abs)
            return jsonify({'new_path': os.path.relpath(new_abs, DOCUMENTS_DIR).replace('\\', '/')})

        else:
            return jsonify({'error': 'Item not found'}), 404

    except Exception as e:
        return jsonify({'error': str(e)}), 500


# POST /api/move
@documents_bp.route('/move', methods=['POST'])
def move_item():
    try:
        data           = request.json
        rel_src        = data.get('path', '')
        rel_target_dir = data.get('target_dir', '')
        target_dir_abs = _safe_path(rel_target_dir) if rel_target_dir else DOCUMENTS_DIR

        folder_abs = _safe_path(rel_src)
        file_abs   = _safe_path(rel_src + '.docx')

        if os.path.isdir(folder_abs):
            src_abs = folder_abs
            name    = os.path.basename(folder_abs)
        elif os.path.isfile(file_abs):
            src_abs = file_abs
            name    = os.path.basename(file_abs)
        elif os.path.isfile(folder_abs):  # нативный файл
            src_abs = folder_abs
            name    = os.path.basename(folder_abs)
        else:
            return jsonify({'error': 'Item not found'}), 404

        new_abs = os.path.join(target_dir_abs, name)
        if os.path.exists(new_abs):
            return jsonify({'error': 'Target already exists'}), 409

        shutil.move(src_abs, new_abs)
        new_rel = os.path.relpath(new_abs, DOCUMENTS_DIR).replace('\\', '/')
        if new_rel.endswith('.docx'):
            new_rel = new_rel[:-5]
        return jsonify({'new_path': new_rel})

    except Exception as e:
        return jsonify({'error': str(e)}), 500


# GET /api/documents
@documents_bp.route('/documents', methods=['GET'])
def list_documents():
    try:
        files = []
        for fname in os.listdir(DOCUMENTS_DIR):
            if fname.endswith('.docx'):
                stat = os.stat(os.path.join(DOCUMENTS_DIR, fname))
                files.append({
                    'name': fname[:-5],
                    'path': fname[:-5],
                    'modified': datetime.fromtimestamp(stat.st_mtime).isoformat(),
                })
        return jsonify(files)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# POST /api/documents
@documents_bp.route('/documents', methods=['POST'])
def create_document():
    try:
        _ensure_dir()
        data    = request.json
        name    = data.get('name', 'Новый документ')
        content = data.get('content') or {}
        folder  = data.get('folder', '')

        parent_abs = _safe_path(folder) if folder else DOCUMENTS_DIR
        os.makedirs(parent_abs, exist_ok=True)

        # Если в имени уже есть расширение (кроме .docx) — используем его как есть
        # Иначе добавляем .docx для документов
        name_base, ext = os.path.splitext(name)
        if ext and ext != '.docx':
            # Нативный файл — создать пустой файл
            filepath = os.path.join(parent_abs, name)
            counter = 1
            base_filepath = filepath
            while os.path.exists(filepath):
                base, ext_curr = os.path.splitext(base_filepath)
                filepath = f'{base}_{counter}{ext_curr}'
                counter += 1
            # Создать пустой файл с нужным расширением
            with open(filepath, 'w', encoding='utf-8') as f:
                if ext in ['.json', '.html', '.css', '.js', '.py', '.csv', '.txt', '.md']:
                    f.write('')
            rel_path = os.path.relpath(filepath, DOCUMENTS_DIR).replace('\\', '/')
            return jsonify({'name': os.path.splitext(os.path.basename(filepath))[0], 'path': rel_path}), 201
        else:
            # .docx документ — стандартное поведение
            filepath  = os.path.join(parent_abs, f'{name_base}.docx')
            counter   = 1
            base_filepath = filepath
            while os.path.exists(filepath):
                filepath = os.path.join(parent_abs, f'{name_base}_{counter}.docx')
                counter += 1

            tiptap_to_docx(content, filepath)
            rel_path = os.path.relpath(filepath, DOCUMENTS_DIR).replace('\\', '/')[:-5]
            return jsonify({'name': os.path.basename(filepath)[:-5], 'path': rel_path}), 201

    except Exception as e:
        return jsonify({'error': str(e)}), 500


# GET /api/documents/<path:name>
@documents_bp.route('/documents/<path:name>', methods=['GET'])
def get_document(name):
    try:
        filepath = _safe_path(name + '.docx')
        if not os.path.exists(filepath):
            return jsonify({'error': 'Document not found'}), 404
        content = docx_to_tiptap(filepath)
        stat    = os.stat(filepath)
        return jsonify({
            'name':     os.path.basename(name),
            'content':  content,
            'modified': datetime.fromtimestamp(stat.st_mtime).isoformat(),
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# PUT /api/documents/<path:name>
@documents_bp.route('/documents/<path:name>', methods=['PUT'])
def update_document(name):
    try:
        filepath = _safe_path(name + '.docx')
        content  = (request.json or {}).get('content') or {}
        os.makedirs(os.path.dirname(filepath), exist_ok=True)
        tiptap_to_docx(content, filepath)
        return jsonify({'message': 'Document updated'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# DELETE /api/documents/<path:name>
@documents_bp.route('/documents/<path:name>', methods=['DELETE'])
def delete_document(name):
    try:
        filepath = _safe_path(name + '.docx')
        if not os.path.exists(filepath):
            filepath = _safe_path(name)   # native file (pdf/xlsx/image — уже с расширением)
        if not os.path.exists(filepath):
            return jsonify({'error': 'Document not found'}), 404
        os.remove(filepath)
        return jsonify({'message': 'Document deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# POST /api/documents/<path:name>/open  — открыть .docx в системном приложении
@documents_bp.route('/documents/<path:name>/open', methods=['POST'])
def open_in_system(name):
    try:
        filepath = _safe_path(name + '.docx')
        if not os.path.exists(filepath):
            return jsonify({'error': 'File not found'}), 404
        import sys, subprocess
        if sys.platform == 'win32':
            os.startfile(filepath)
        elif sys.platform == 'darwin':
            subprocess.run(['open', filepath])
        else:
            subprocess.run(['xdg-open', filepath])
        return jsonify({'success': True})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
