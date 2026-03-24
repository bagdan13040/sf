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

# Find failed tool calls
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

# Show operation sequences for key files
check_files = ['frontend/src/pages/App.jsx', 'backend/app.py', 'frontend/src/api/client.js',
               'frontend/src/components/FileExplorer.jsx', 'backend/api/documents.py',
               'frontend/src/components/Editor.jsx']

for check_file in check_files:
    print(f'\n=== {check_file} ===')
    ops = []

    # Find Read results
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
                        if norm == check_file:
                            rc = item.get('content', '')
                            if isinstance(rc, list):
                                texts = [s.get('text', '') for s in rc if isinstance(s, dict)]
                                rc = '\n'.join(texts)
                            ops.append((entry['_line_idx'], 'read', len(rc)))

    # Find Write/Edit ops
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
                fp = inp.get('file_path', '')
                norm = normalize_path(fp)
                if norm == check_file:
                    li = entry['_line_idx']
                    failed = 'FAILED' if li in failed_lines else 'OK'
                    if name == 'Write':
                        ops.append((li, f'write [{failed}]', len(inp.get('content', ''))))
                    elif name == 'Edit':
                        old = inp.get('old_string', '')
                        new = inp.get('new_string', '')
                        ops.append((li, f'edit [{failed}]', f'old={len(old)}b new={len(new)}b'))

    ops.sort()
    for li, optype, info in ops:
        print(f'  Line {li}: {optype} ({info})')
