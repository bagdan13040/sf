import json
import re
import sys

JSONL_PATH = 'C:/Users/\u041f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u0435\u043b\u044c/.claude/projects/e--sf1/6910f05f-3f65-4504-a69c-9f46de1bfa05.jsonl'

with open(JSONL_PATH, 'r', encoding='utf-8') as f:
    lines = f.readlines()

entries = []
for i, line in enumerate(lines):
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

# Check Edit and Write tool results
failed_tool_ids = set()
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
                    is_err = item.get('is_error', False)
                    fp = inp.get('file_path', '').replace(chr(92), '/')
                    if 'ai-editor' in fp:
                        is_failed = False
                        if is_err:
                            is_failed = True
                        if 'error' in result_content.lower()[:100]:
                            is_failed = True
                        if 'not unique' in result_content.lower():
                            is_failed = True
                        if 'failed' in result_content.lower()[:100]:
                            is_failed = True

                        if is_failed:
                            failed_tool_ids.add(tid)
                            print(f'FAILED Line {line_idx}: {name} {fp}')
                            print(f'  Result: {result_content[:300]}')
                            print()

print(f'Total failed tool calls: {len(failed_tool_ids)}')
