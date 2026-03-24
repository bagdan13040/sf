import json
import re
import os
import sys
import shutil

JSONL_PATH = 'C:/Users/\u041f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u0435\u043b\u044c/.claude/projects/e--sf1/6910f05f-3f65-4504-a69c-9f46de1bfa05.jsonl'
OUTPUT_DIR = 'E:/sf1/ai-editor-recovery'
SUMMARY_FILE = 'E:/sf1/project_files_list.txt'

def normalize_path(fp):
    fp = fp.replace(chr(92), '/')
    patterns = [r'[Ee]:/sf1/ai-editor/', r'/[Ee]/sf1/ai-editor/']
    for pat in patterns:
        m = re.search(pat, fp)
        if m:
            return fp[m.end():]
    return None

def strip_line_numbers(content):
    """Strip Read tool line numbers from content.
    The Read tool uses format: '     LINE_NUM\u2192content' (with Unicode arrow U+2192).
    Also handles cat -n format: '     LINE_NUM\tcontent'.
    """
    lines = content.split('\n')
    result = []
    has_line_nums = False
    # Check for arrow format (Claude Code Read tool)
    arrow_pattern = re.compile(r'^\s*\d+\u2192(.*)$')
    tab_pattern = re.compile(r'^\s*\d+\t(.*)$')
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
            # Check if it's just a line number with no content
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

# Parse the JSONL file
with open(JSONL_PATH, 'r', encoding='utf-8') as f:
    all_lines = f.readlines()

print(f'Total JSONL lines: {len(all_lines)}')

entries = []
for i, line in enumerate(all_lines):
    try:
        obj = json.loads(line)
        obj['_line_idx'] = i
        entries.append(obj)
    except:
        continue

print(f'Parsed entries: {len(entries)}')

# Build tool_use map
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

print(f'Failed tool calls: {len(failed_lines)}')

operations = []

# Collect Read results - only FULL reads (no offset/limit)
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
                        # Check if this is a partial read
                        offset = inp.get('offset', None)
                        limit = inp.get('limit', None)
                        is_partial = (offset is not None and offset > 0) or (limit is not None)

                        result_content = item.get('content', '')
                        if isinstance(result_content, list):
                            texts = []
                            for sub in result_content:
                                if isinstance(sub, dict) and sub.get('type') == 'text':
                                    texts.append(sub.get('text', ''))
                            result_content = '\n'.join(texts)

                        if result_content and 'is not a text file' not in result_content and not result_content.startswith('Error'):
                            if is_partial:
                                # Skip partial reads for content reconstruction
                                pass
                            else:
                                operations.append((entry['_line_idx'], 'read', norm, result_content))

# Collect successful Write and Edit operations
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
            if entry['_line_idx'] in failed_lines:
                continue
            if name == 'Write':
                fp = inp.get('file_path', '')
                norm = normalize_path(fp)
                if norm:
                    file_content = inp.get('content', '')
                    operations.append((entry['_line_idx'], 'write', norm, file_content))
            elif name == 'Edit':
                fp = inp.get('file_path', '')
                norm = normalize_path(fp)
                if norm:
                    old_str = inp.get('old_string', '')
                    new_str = inp.get('new_string', '')
                    replace_all = inp.get('replace_all', False)
                    operations.append((entry['_line_idx'], 'edit', norm, (old_str, new_str, replace_all)))

operations.sort(key=lambda x: x[0])

print(f'Total operations (excluding failed and partial reads): {len(operations)}')

from collections import defaultdict
file_ops = defaultdict(list)
for op in operations:
    file_ops[op[2]].append(op)

print(f'Unique files: {len(file_ops)}')

files = {}
edit_warnings = []
edit_successes = 0
edits_skipped_no_base = 0

for norm_path, ops in file_ops.items():
    content = None
    for line_idx, op_type, path, data in ops:
        if op_type == 'read':
            content = strip_line_numbers(data)
        elif op_type == 'write':
            content = data
            if content and not content.endswith('\n'):
                content += '\n'
        elif op_type == 'edit':
            if content is not None:
                old_str, new_str, replace_all = data
                new_content, applied = apply_edit(content, old_str, new_str, replace_all)
                if applied:
                    edit_successes += 1
                else:
                    edit_warnings.append(f'Edit did not apply for {norm_path} at line {line_idx}')
                content = new_content
            else:
                edits_skipped_no_base += 1

    if content is not None:
        files[norm_path] = content

print(f'Files with content: {len(files)}')
print(f'Edits successfully applied: {edit_successes}')
print(f'Edits skipped (no base): {edits_skipped_no_base}')
print(f'Edit warnings: {len(edit_warnings)}')
for w in edit_warnings:
    print(f'  {w}')

# Write files
if os.path.exists(OUTPUT_DIR):
    shutil.rmtree(OUTPUT_DIR)
os.makedirs(OUTPUT_DIR, exist_ok=True)

for norm_path, content in sorted(files.items()):
    out_path = os.path.join(OUTPUT_DIR, norm_path.replace('/', os.sep))
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(content)
    print(f'Wrote: {norm_path} ({len(content)} bytes)')

# Write summary
with open(SUMMARY_FILE, 'w', encoding='utf-8') as f:
    f.write('AI-Editor Project Files Recovery Summary\n')
    f.write('=' * 50 + '\n\n')
    f.write(f'Total files recovered: {len(files)}\n')
    f.write(f'Edits successfully applied: {edit_successes}\n')
    f.write(f'Edit warnings: {len(edit_warnings)}\n\n')
    f.write('Files:\n')
    for norm_path in sorted(files.keys()):
        size = len(files[norm_path])
        f.write(f'  {norm_path} ({size} bytes)\n')
    if edit_warnings:
        f.write('\n\nWarnings:\n')
        for w in edit_warnings:
            f.write(f'  {w}\n')

print(f'\nSummary written to {SUMMARY_FILE}')
print('Done!')
