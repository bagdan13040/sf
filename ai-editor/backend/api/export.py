from flask import Blueprint, request, jsonify, send_file
from docx import Document
import io

export_bp = Blueprint('export', __name__, url_prefix='/api')

@export_bp.route('/export/docx', methods=['POST'])
def export_to_docx():
    """Экспортировать документ в DOCX"""
    try:
        data = request.json
        filename = data.get('filename', 'document')
        content = data.get('content', '')

        # Создаем DOCX документ
        doc = Document()

        # Если content в HTML формате (из TipTap), нужно парсить
        # Для упрощения, добавляем просто текст
        if isinstance(content, str):
            doc.add_paragraph(content)
        elif isinstance(content, dict):
            # TipTap JSON format
            _parse_tiptap_content(doc, content)

        # Сохраняем в буфер
        buffer = io.BytesIO()
        doc.save(buffer)
        buffer.seek(0)

        return send_file(
            buffer,
            mimetype='application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            as_attachment=True,
            download_name=f'{filename}.docx'
        )
    except Exception as e:
        return jsonify({'error': str(e)}), 500

def _parse_tiptap_content(doc, content):
    """Парсер TipTap JSON контента в DOCX"""
    if 'content' not in content:
        return

    for node in content.get('content', []):
        node_type = node.get('type')

        if node_type == 'paragraph':
            para = doc.add_paragraph()
            _parse_inline_content(para, node.get('content', []))

        elif node_type == 'heading':
            level = node.get('attrs', {}).get('level', 1)
            para = doc.add_heading(node_to_text(node), level=level)

        elif node_type == 'bulletList':
            _parse_list(doc, node.get('content', []), ordered=False)

        elif node_type == 'orderedList':
            _parse_list(doc, node.get('content', []), ordered=True)

        elif node_type == 'codeBlock':
            code_text = node_to_text(node)
            doc.add_paragraph(code_text, style='List Number')

def _parse_inline_content(paragraph, content):
    """Парсить inline контент (bold, italic, etc)"""
    for node in content:
        text = node.get('text', '')
        marks = node.get('marks', [])

        run = paragraph.add_run(text)

        for mark in marks:
            mark_type = mark.get('type')
            if mark_type == 'bold':
                run.bold = True
            elif mark_type == 'italic':
                run.italic = True
            elif mark_type == 'underline':
                run.underline = True
            elif mark_type == 'strike':
                run.font.strike = True

def _parse_list(doc, items, ordered=False):
    """Парсить списки"""
    for i, item in enumerate(items):
        text = node_to_text(item)
        if ordered:
            doc.add_paragraph(text, style='List Number')
        else:
            doc.add_paragraph(text, style='List Bullet')

def node_to_text(node):
    """Извлечь текст из узла"""
    if isinstance(node, str):
        return node

    if 'text' in node:
        return node['text']

    text = ''
    for child in node.get('content', []):
        text += node_to_text(child)

    return text
