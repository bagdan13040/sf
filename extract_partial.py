import json
import re
import sys

JSONL_PATH = 'C:/Users/\u041f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u0565\u043b\u044c/.claude/projects/e--sf1/6910f05f-3f65-4504-a69c-9f46de1bfa05.jsonl'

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

# Extract partial reads for plagiarism.py and FileExplorer.css
targets = ['backend/api/plagiarism.py', 'frontend/src/components/FileExplorer.css']

arrow_pattern = re.compile(r'^\s*\d+\u2192(.*)$')
tab_pattern = re.compile(r'^\s*\d+\t(.*)$')

def strip_line_numbers(content):
    lines = content.split('\n')
    result = []
    has_line_nums = False
    for line in lines[:5]:
        if arrow_pattern.match(line) or tab_pattern.match(line):
            has_line_nums = True
            break
    if not has_line_nums:
        return content
    for line in lines:
        m = arrow_pattern.match(line) or tab_pattern.match(line)
        if m:
            result.append(m.group(1))
        else:
            m2 = re.match(r'^\s*\d+[\u2192\t]?$', line)
            if m2:
                result.append('')
            elif line.strip() == '':
                continue
            else:
                result.append(line)
    while result and result[-1] == '':
        result.pop()
    return '\n'.join(result) + '\n' if result else ''

def get_line_number_from_content(first_line_of_content):
    """Extract line number from first line of partial read content"""
    m = arrow_pattern.match(first_line_of_content) or tab_pattern.match(first_line_of_content)
    # Actually need to get the number before the arrow
    m2 = re.match(r'^\s*(\d+)[\u2192\t]', first_line_of_content)
    if m2:
        return int(m2.group(1))
    return None

for target in targets:
    print(f'\n=== {target} ===')
    reads = []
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
                        if norm == target:
                            offset = inp.get('offset', None)
                            limit = inp.get('limit', None)
                            rc = item.get('content', '')
                            if isinstance(rc, list):
                                texts = []
                                for sub in rc:
                                    if isinstance(sub, dict) and sub.get('type') == 'text':
                                        texts.append(sub.get('text', ''))
                                rc = '\n'.join(texts)
                            reads.append((entry['_line_idx'], offset, limit, rc))
                            print(f'  Read at {entry["_line_idx"]}: offset={offset}, limit={limit}, raw_len={len(rc)}')
                            # Show first and last lines
                            raw_lines = rc.split('\n')
                            if raw_lines:
                                sys.stdout.buffer.write(f'    First: {repr(raw_lines[0][:80])}\n'.encode('utf-8'))
                                sys.stdout.buffer.write(f'    Last:  {repr(raw_lines[-1][:80])}\n'.encode('utf-8'))
                            stripped = strip_line_numbers(rc)
                            print(f'    Stripped len: {len(stripped)}')
