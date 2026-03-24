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

# Get the full read of App.jsx at line 2554 (tool_result)
read_content_2552 = None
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
                if name == 'Read' and line_idx == 2552:
                    rc = item.get('content', '')
                    if isinstance(rc, list):
                        texts = []
                        for sub in rc:
                            if isinstance(sub, dict) and sub.get('type') == 'text':
                                texts.append(sub.get('text', ''))
                        rc = '\n'.join(texts)
                    read_content_2552 = rc
                    break

if read_content_2552:
    sys.stdout.buffer.write(f'Read at 2552: length={len(read_content_2552)}, CRLF={chr(13)+chr(10) in read_content_2552}\n'.encode('utf-8'))
    sys.stdout.buffer.write(f'First line: {repr(read_content_2552[:100])}\n'.encode('utf-8'))

    # Check if the edit old_string is in the read content
    old_str_for_2565 = None
    for entry in entries:
        msg = entry.get('message', {})
        content = msg.get('content', [])
        if isinstance(content, str):
            continue
        for item in content:
            if not isinstance(item, dict):
                continue
            if item.get('type') == 'tool_use' and item.get('name') == 'Edit' and entry['_line_idx'] == 2565:
                old_str_for_2565 = item.get('input', {}).get('old_string', '')
                break

    if old_str_for_2565:
        sys.stdout.buffer.write(f'\nEdit 2565 old_string length: {len(old_str_for_2565)}\n'.encode('utf-8'))
        # Check if it's in the raw content
        found_in_raw = old_str_for_2565 in read_content_2552
        sys.stdout.buffer.write(f'Found in raw read: {found_in_raw}\n'.encode('utf-8'))

        # Now strip line numbers and check
        lines = read_content_2552.split('\n')
        result = []
        for line in lines:
            m = re.match(r'^\s*\d+\t(.*)$', line)
            if m:
                result.append(m.group(1))
            else:
                m2 = re.match(r'^\s*\d+\t?$', line)
                if m2:
                    result.append('')
                elif line.strip() == '':
                    continue
                else:
                    result.append(line)
        while result and result[-1] == '':
            result.pop()
        stripped = '\n'.join(result) + '\n' if result else ''

        sys.stdout.buffer.write(f'\nStripped length: {len(stripped)}\n'.encode('utf-8'))
        sys.stdout.buffer.write(f'First stripped line: {repr(stripped[:100])}\n'.encode('utf-8'))

        # Check CRLF in stripped
        sys.stdout.buffer.write(f'Stripped has CRLF: {chr(13)+chr(10) in stripped}\n'.encode('utf-8'))
        sys.stdout.buffer.write(f'Stripped has lone CR: {chr(13) in stripped}\n'.encode('utf-8'))

        found_in_stripped = old_str_for_2565 in stripped
        sys.stdout.buffer.write(f'Found in stripped: {found_in_stripped}\n'.encode('utf-8'))

        if not found_in_stripped:
            # Try looking for a portion of the old_string
            search = old_str_for_2565[:50]
            idx = stripped.find(search)
            sys.stdout.buffer.write(f'First 50 chars of old_str: {repr(search)}\n'.encode('utf-8'))
            sys.stdout.buffer.write(f'Found at position: {idx}\n'.encode('utf-8'))
            if idx >= 0:
                sys.stdout.buffer.write(f'Context in stripped: {repr(stripped[max(0,idx-20):idx+100])}\n'.encode('utf-8'))
