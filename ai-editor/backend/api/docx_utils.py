"""
Shared utilities for converting between TipTap JSON and .docx format.
"""
from docx import Document
from docx.shared import Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH


# ══════════════════════════════════════════════════════════════
#  .docx  →  TipTap JSON
# ══════════════════════════════════════════════════════════════

def docx_to_tiptap(filepath):
    """Read a .docx file and return TipTap-compatible JSON."""
    doc = Document(filepath)
    content = {'type': 'doc', 'content': []}

    # Iterate body elements in document order (paragraphs + tables interleaved)
    for element in doc.element.body:
        tag = element.tag.split('}')[1] if '}' in element.tag else element.tag
        if tag == 'p':
            from docx.text.paragraph import Paragraph as DocxParagraph
            para = DocxParagraph(element, doc)
            node = _para_to_node(para)
            if node is not None:
                content['content'].append(node)
        elif tag == 'tbl':
            from docx.table import Table as DocxTable
            table = DocxTable(element, doc)
            content['content'].append(_table_to_node(table))

    # Drop trailing empty paragraphs
    while content['content'] and content['content'][-1] == {'type': 'paragraph', 'content': []}:
        content['content'].pop()

    return content


def _para_to_node(para):
    style = para.style.name
    runs  = _parse_runs(para.runs)
    attrs = _para_attrs(para)

    if style.startswith('Heading 1'):
        return {'type': 'heading', 'attrs': {**attrs, 'level': 1},
                'content': runs or _text_node(para.text)}
    if style.startswith('Heading 2'):
        return {'type': 'heading', 'attrs': {**attrs, 'level': 2},
                'content': runs or _text_node(para.text)}
    if style.startswith('Heading 3'):
        return {'type': 'heading', 'attrs': {**attrs, 'level': 3},
                'content': runs or _text_node(para.text)}
    if style.startswith('List Bullet'):
        return {'type': 'bulletList', 'content': [{'type': 'listItem', 'content': [
            {'type': 'paragraph', 'attrs': attrs,
             'content': runs or _text_node(para.text)}
        ]}]}
    if style.startswith('List Number'):
        return {'type': 'orderedList', 'content': [{'type': 'listItem', 'content': [
            {'type': 'paragraph', 'attrs': attrs,
             'content': runs or _text_node(para.text)}
        ]}]}
    # Default paragraph
    if not runs and not para.text.strip():
        return {'type': 'paragraph', 'attrs': attrs, 'content': []}
    return {'type': 'paragraph', 'attrs': attrs,
            'content': runs or _text_node(para.text)}


def _para_attrs(para):
    """Extract paragraph-level attributes (alignment)."""
    align_map = {
        WD_ALIGN_PARAGRAPH.CENTER:  'center',
        WD_ALIGN_PARAGRAPH.RIGHT:   'right',
        WD_ALIGN_PARAGRAPH.JUSTIFY: 'justify',
    }
    ta = align_map.get(para.alignment, 'left')
    return {'textAlign': ta}


def _text_node(text):
    return [{'type': 'text', 'text': text}] if text else []


def _parse_runs(runs):
    result = []
    for run in runs:
        if not run.text:
            continue
        marks = []
        if run.bold:              marks.append({'type': 'bold'})
        if run.italic:            marks.append({'type': 'italic'})
        if run.underline:         marks.append({'type': 'underline'})
        if run.font.strike:       marks.append({'type': 'strike'})
        if run.font.subscript:    marks.append({'type': 'subscript'})
        if run.font.superscript:  marks.append({'type': 'superscript'})
        # Text color
        try:
            if run.font.color and run.font.color.type is not None:
                rgb = run.font.color.rgb
                if rgb:
                    marks.append({'type': 'textStyle',
                                  'attrs': {'color': f'#{str(rgb)}', 'fontSize': None, 'fontFamily': None}})
        except Exception:
            pass
        # Font size
        try:
            if run.font.size:
                pt = run.font.size.pt
                marks.append({'type': 'textStyle',
                              'attrs': {'fontSize': f'{pt}pt', 'color': None, 'fontFamily': None}})
        except Exception:
            pass

        node = {'type': 'text', 'text': run.text}
        if marks:
            node['marks'] = marks
        result.append(node)
    return result


def _table_to_node(table):
    table_node = {'type': 'table', 'content': []}
    for r_idx, row in enumerate(table.rows):
        row_node = {'type': 'tableRow', 'content': []}
        for cell in row.cells:
            cell_type = 'tableHeader' if r_idx == 0 else 'tableCell'
            cell_node = {'type': cell_type, 'attrs': {}, 'content': []}
            for para in cell.paragraphs:
                node = _para_to_node(para)
                if node:
                    cell_node['content'].append(node)
            if not cell_node['content']:
                cell_node['content'] = [{'type': 'paragraph', 'content': []}]
            row_node['content'].append(cell_node)
        table_node['content'].append(row_node)
    return table_node


# ══════════════════════════════════════════════════════════════
#  TipTap JSON  →  .docx
# ══════════════════════════════════════════════════════════════

def tiptap_to_docx(tiptap_content, filepath):
    """Convert TipTap JSON dict to a .docx file saved at filepath."""
    doc = Document()
    nodes = tiptap_content.get('content', []) if isinstance(tiptap_content, dict) else []
    _render_nodes(doc, nodes)
    doc.save(filepath)


def _render_nodes(doc, nodes):
    for node in nodes:
        t = node.get('type')
        if t == 'paragraph':
            para = doc.add_paragraph()
            _set_alignment(para, node.get('attrs', {}))
            _render_inline(para, node.get('content', []))
        elif t == 'heading':
            level = node.get('attrs', {}).get('level', 1)
            para  = doc.add_heading('', level=level)
            _set_alignment(para, node.get('attrs', {}))
            _render_inline(para, node.get('content', []))
        elif t in ('bulletList', 'orderedList'):
            style = 'List Number' if t == 'orderedList' else 'List Bullet'
            for item in node.get('content', []):
                for p in item.get('content', []):
                    if p.get('type') == 'paragraph':
                        para = doc.add_paragraph(style=style)
                        _render_inline(para, p.get('content', []))
        elif t == 'taskList':
            for item in node.get('content', []):
                checked = item.get('attrs', {}).get('checked', False)
                for p in item.get('content', []):
                    if p.get('type') == 'paragraph':
                        prefix = '☑ ' if checked else '☐ '
                        para = doc.add_paragraph(style='List Bullet')
                        para.add_run(prefix)
                        _render_inline(para, p.get('content', []))
        elif t == 'table':
            _render_table(doc, node)
        elif t == 'codeBlock':
            doc.add_paragraph(_extract_text(node), style='Normal')
        elif t == 'blockquote':
            para = doc.add_paragraph()
            para.paragraph_format.left_indent = Pt(24)
            _render_nodes(doc, node.get('content', []))
        elif t == 'horizontalRule':
            para = doc.add_paragraph()
            # Add a horizontal line via paragraph border
            from docx.oxml.ns import qn
            from docx.oxml import OxmlElement
            pPr = para._p.get_or_add_pPr()
            pBdr = OxmlElement('w:pBdr')
            bottom = OxmlElement('w:bottom')
            bottom.set(qn('w:val'), 'single')
            bottom.set(qn('w:sz'), '6')
            bottom.set(qn('w:space'), '1')
            bottom.set(qn('w:color'), 'auto')
            pBdr.append(bottom)
            pPr.append(pBdr)


def _render_table(doc, node):
    rows = node.get('content', [])
    if not rows:
        return
    n_cols = max((len(row.get('content', [])) for row in rows), default=0)
    if n_cols == 0:
        return

    tbl = doc.add_table(rows=0, cols=n_cols, style='Table Grid')
    for row_node in rows:
        cells = row_node.get('content', [])
        row = tbl.add_row()
        for c_idx, cell_node in enumerate(cells):
            if c_idx >= n_cols:
                break
            cell = row.cells[c_idx]
            para = cell.paragraphs[0]
            cell_content = cell_node.get('content', [])
            for i, child in enumerate(cell_content):
                if child.get('type') == 'paragraph':
                    p = para if i == 0 else cell.add_paragraph()
                    _set_alignment(p, child.get('attrs', {}))
                    _render_inline(p, child.get('content', []))


def _set_alignment(para, attrs):
    align = (attrs or {}).get('textAlign', 'left')
    if align == 'center':  para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    elif align == 'right': para.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    elif align == 'justify': para.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    else:                  para.alignment = WD_ALIGN_PARAGRAPH.LEFT


def _render_inline(para, nodes):
    for node in nodes:
        text  = node.get('text', '')
        marks = node.get('marks', [])
        run   = para.add_run(text)
        for mark in marks:
            mt    = mark.get('type')
            attrs = mark.get('attrs', {})
            if mt == 'bold':        run.bold          = True
            elif mt == 'italic':    run.italic        = True
            elif mt == 'underline': run.underline     = True
            elif mt == 'strike':    run.font.strike   = True
            elif mt == 'subscript':   run.font.subscript   = True
            elif mt == 'superscript': run.font.superscript = True
            elif mt == 'textStyle':
                color = attrs.get('color')
                if color:
                    try:
                        hex_c = color.lstrip('#')
                        if len(hex_c) == 6:
                            r, g, b = int(hex_c[0:2],16), int(hex_c[2:4],16), int(hex_c[4:6],16)
                            run.font.color.rgb = RGBColor(r, g, b)
                    except Exception:
                        pass
                fs = attrs.get('fontSize')
                if fs:
                    try:
                        pt = float(str(fs).replace('px','').replace('pt','').replace('em',''))
                        run.font.size = Pt(pt)
                    except Exception:
                        pass
                ff = attrs.get('fontFamily')
                if ff:
                    run.font.name = ff.split(',')[0].strip().strip('"\'')
            elif mt == 'highlight':
                # Highlight not directly supported in python-docx; skip or use shading
                pass


def _extract_text(node):
    if 'text' in node:
        return node['text']
    return ''.join(_extract_text(c) for c in node.get('content', []))
