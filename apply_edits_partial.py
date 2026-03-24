import json
import re
import sys
import os

JSONL_PATH = 'C:/Users/\u041f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u0435\u043b\u044c/.claude/projects/e--sf1/6910f05f-3f65-4504-a69c-9f46de1bfa05.jsonl'

def normalize_path(fp):
    fp = fp.replace(chr(92), '/')
    patterns = [r'[Ee]:/sf1/ai-editor/', r'/[Ee]/sf1/ai-editor/']
    for pat in patterns:
        m = re.search(pat, fp)
        if m:
            return fp[m.end():]
    return None

def apply_edit(content, old_string, new_string, replace_all=False):
    if replace_all:
        result = content.replace(old_string, new_string)
        return result, result != content
    else:
        idx = content.find(old_string)
        if idx != -1:
            return content[:idx] + new_string + content[idx + len(old_string):], True
        old_norm = old_string.replace('\r\n', '\n')
        idx = content.find(old_norm)
        if idx != -1:
            return content[:idx] + new_string.replace('\r\n', '\n') + content[idx + len(old_norm):], True
        return content, False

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

# Find edit operations for the two files
targets = {
    'backend/api/plagiarism.py': 'E:/sf1/ai-editor-recovery/backend/api/plagiarism.py',
    'frontend/src/components/FileExplorer.css': 'E:/sf1/ai-editor-recovery/frontend/src/components/FileExplorer.css',
}

for norm_target, out_path in targets.items():
    # Read current content
    with open(out_path, 'r', encoding='utf-8') as f:
        content = f.read()

    print(f'\n=== {norm_target} ===')
    print(f'Current size: {len(content)} bytes')

    # Find and apply edits
    for entry in entries:
        msg = entry.get('message', {})
        ec = msg.get('content', [])
        if isinstance(ec, str):
            continue
        for item in ec:
            if not isinstance(item, dict):
                continue
            if item.get('type') == 'tool_use' and item.get('name') == 'Edit':
                inp = item.get('input', {})
                fp = inp.get('file_path', '')
                norm = normalize_path(fp)
                li = entry['_line_idx']
                if norm == norm_target and li not in failed_lines:
                    old_str = inp.get('old_string', '')
                    new_str = inp.get('new_string', '')
                    replace_all = inp.get('replace_all', False)
                    new_content, applied = apply_edit(content, old_str, new_str, replace_all)
                    if applied:
                        print(f'  Edit at {li}: APPLIED (old={len(old_str)}b, new={len(new_str)}b)')
                        content = new_content
                    else:
                        print(f'  Edit at {li}: DID NOT APPLY (old={len(old_str)}b)')
                        # Show what was expected
                        sys.stdout.buffer.write(f'    Old string: {repr(old_str[:100])}\n'.encode('utf-8'))

    # Save updated content
    with open(out_path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(content)
    print(f'Saved: {len(content)} bytes')
