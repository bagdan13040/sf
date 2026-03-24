import json
import re
import sys

JSONL_PATH = 'C:/Users/\u041f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u0435\u043b\u044c/.claude/projects/e--sf1/6910f05f-3f65-4504-a69c-9f46de1bfa05.jsonl'

def normalize_path(fp):
    fp = fp.replace(chr(92), '/')
    patterns = [r'[Ee]:/sf1/ai-editor/', r'/[Ee]/sf1/ai-editor/']
    for pat in patterns:
        m = re.search(pat, fp)
        if m:
            return fp[m.end():]
    return None

with open(JSONL_PATH, 'r', encoding='utf-8') as f:
    all_lines = f.readlines()

entries = []
for i, line in enumerate(all_lines):
    try:
        obj = json.loads(line)
        obj['_line_idx'] = i
        entries.append(obj)
    except:
        continue

tool_use_map = {}
for entry in entries:
    msg = entry.get('message', {})
    content = msg.get('content', [])
    if isinstance(content, str):
        continue
    for item in content:
        if not isinstance(item, dict):
            continue
        if item.get('type') == 'tool_use':
            tid = item.get('id', '')
            name = item.get('name', '')
            inp = item.get('input', {})
            if tid:
                tool_use_map[tid] = (entry['_line_idx'], name, inp)

failed_lines = set()
for entry in entries:
    msg = entry.get('message', {})
    content = msg.get('content', [])
    if isinstance(content, str):
        continue
    for item in content:
        if not isinstance(item, dict):
            continue
        if item.get('type') == 'tool_result':
            tid = item.get('tool_use_id', '')
            if tid in tool_use_map:
                line_idx, name, inp = tool_use_map[tid]
                if name in ('Edit', 'Write'):
                    result_content = item.get('content', '')
                    if isinstance(result_content, list):
                        texts = []
                        for sub in result_content:
                            if isinstance(sub, dict) and sub.get('type') == 'text':
                                texts.append(sub.get('text', ''))
                        result_content = ' '.join(texts)
                    if item.get('is_error', False) or 'tool_use_error' in result_content or 'not unique' in result_content.lower():
                        failed_lines.add(line_idx)

# Find files that have only edits, no full read or write
from collections import defaultdict
file_ops = defaultdict(list)

# Reads
for entry in entries:
    msg = entry.get('message', {})
    content = msg.get('content', [])
    if isinstance(content, str):
        continue
    for item in content:
        if not isinstance(item, dict):
            continue
        if item.get('type') == 'tool_result':
            tid = item.get('tool_use_id', '')
            if tid in tool_use_map:
                line_idx, name, inp = tool_use_map[tid]
                if name == 'Read':
                    fp = inp.get('file_path', '')
                    norm = normalize_path(fp)
                    if norm:
                        offset = inp.get('offset', None)
                        limit = inp.get('limit', None)
                        is_partial = (offset is not None and offset > 0) or (limit is not None)
                        op_type = 'partial_read' if is_partial else 'read'
                        file_ops[norm].append((entry['_line_idx'], op_type))

# Writes and Edits
for entry in entries:
    msg = entry.get('message', {})
    content = msg.get('content', [])
    if isinstance(content, str):
        continue
    for item in content:
        if not isinstance(item, dict):
            continue
        if item.get('type') == 'tool_use':
            name = item.get('name', '')
            inp = item.get('input', {})
            li = entry['_line_idx']
            if li in failed_lines:
                continue
            if name in ('Write', 'Edit'):
                fp = inp.get('file_path', '')
                norm = normalize_path(fp)
                if norm:
                    file_ops[norm].append((li, name.lower()))

# Find files without full read or write
for norm, ops in sorted(file_ops.items()):
    has_full_read = any(t == 'read' for _, t in ops)
    has_write = any(t == 'write' for _, t in ops)
    if not has_full_read and not has_write:
        sys.stdout.buffer.write(f'No base for {norm}:\n'.encode('utf-8'))
        for li, t in sorted(ops):
            sys.stdout.buffer.write(f'  Line {li}: {t}\n'.encode('utf-8'))
