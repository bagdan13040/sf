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

# Find the full read of App.jsx at line 2552
for entry in entries:
    if entry['_line_idx'] != 2552:
        continue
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
                    rc = item.get('content', '')
                    if isinstance(rc, list):
                        texts = []
                        for sub in rc:
                            if isinstance(sub, dict) and sub.get('type') == 'text':
                                texts.append(sub.get('text', ''))
                        rc = '\n'.join(texts)
                    sys.stdout.buffer.write(b'--- Read result at line 2552 ---\n')
                    sys.stdout.buffer.write(f'Length: {len(rc)}\n'.encode('utf-8'))
                    # Check for \r\n
                    has_crlf = '\r\n' in rc
                    sys.stdout.buffer.write(f'Has CRLF: {has_crlf}\n'.encode('utf-8'))
                    # Show first 1000 chars
                    sys.stdout.buffer.write(f'First 200: {repr(rc[:200])}\n'.encode('utf-8'))

# Find the edit at line 2565
for entry in entries:
    msg = entry.get('message', {})
    content = msg.get('content', [])
    if isinstance(content, str):
        continue
    for item in content:
        if not isinstance(item, dict):
            continue
        if item.get('type') == 'tool_use' and item.get('name') == 'Edit':
            fp = inp.get('file_path', '').replace(chr(92), '/')
            if entry['_line_idx'] == 2565:
                inp = item.get('input', {})
                old_str = inp.get('old_string', '')
                sys.stdout.buffer.write(b'--- Edit at line 2565 ---\n')
                sys.stdout.buffer.write(f'Old string (first 200): {repr(old_str[:200])}\n'.encode('utf-8'))
                break
