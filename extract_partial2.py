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

arrow_pattern = re.compile(r'^\s*(\d+)\u2192(.*)$')
tab_pattern = re.compile(r'^\s*(\d+)\t(.*)$')

def parse_numbered_content(content):
    """Parse content with line numbers, return dict of {line_num: content}"""
    lines = content.split('\n')
    result = {}
    for line in lines:
        m = arrow_pattern.match(line) or tab_pattern.match(line)
        if m:
            line_num = int(m.group(1))
            result[line_num] = m.group(2)
        else:
            m2 = re.match(r'^\s*(\d+)[\u2192\t]?$', line)
            if m2:
                line_num = int(m2.group(1))
                result[line_num] = ''
    return result

def reconstruct_from_line_dict(line_dict):
    """Reconstruct file content from a dict of {line_num: content}"""
    if not line_dict:
        return ''
    max_line = max(line_dict.keys())
    result = []
    for i in range(1, max_line + 1):
        result.append(line_dict.get(i, ''))
    while result and result[-1] == '':
        result.pop()
    return '\n'.join(result) + '\n' if result else ''

# Get all partial reads for the two missing files
targets = ['backend/api/plagiarism.py', 'frontend/src/components/FileExplorer.css']

for target in targets:
    combined = {}
    read_infos = []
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
                            rc = item.get('content', '')
                            if isinstance(rc, list):
                                texts = []
                                for sub in rc:
                                    if isinstance(sub, dict) and sub.get('type') == 'text':
                                        texts.append(sub.get('text', ''))
                                rc = '\n'.join(texts)
                            parsed = parse_numbered_content(rc)
                            combined.update(parsed)
                            if parsed:
                                lines = sorted(parsed.keys())
                                read_infos.append(f'Line {entry["_line_idx"]}: lines {min(lines)}-{max(lines)}')

    with open('E:/sf1/extract_partial_out.txt', 'a', encoding='utf-8') as log:
        log.write(f'\n=== {target} ===\n')
        for info in read_infos:
            log.write(f'  {info}\n')
        if combined:
            reconstructed = reconstruct_from_line_dict(combined)
            log.write(f'  Reconstructed: {len(reconstructed)} bytes, {len(combined)} lines\n')
            # Save to recovery folder
            out_path = os.path.join('E:/sf1/ai-editor-recovery', target.replace('/', os.sep))
            os.makedirs(os.path.dirname(out_path), exist_ok=True)
            with open(out_path, 'w', encoding='utf-8', newline='\n') as f:
                f.write(reconstructed)
            log.write(f'  Saved to {out_path}\n')

# Write log to stdout via file
with open('E:/sf1/extract_partial_out.txt', 'r', encoding='utf-8') as f:
    print(f.read())
