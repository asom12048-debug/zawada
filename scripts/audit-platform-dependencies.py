#!/usr/bin/env python3
"""Audit every Git-tracked file, including dotfiles, for retired platform dependencies.

Run: python3 scripts/audit-platform-dependencies.py --fail-on-runtime
Optional: --json audit/platform-dependencies.json
The JSON report contains file paths and matched line excerpts, not environment values.
"""
import argparse
import json
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TERMS = re.compile(r"docker|vercel|docker[ -]?compose|container|podman", re.I)
RUNTIME = [
    re.compile(r"\bdocker\s+(?:compose|run|build|logs|inspect|exec|pull|push|start|stop|rm|ps)\b", re.I),
    re.compile(r"\bdocker-compose\b", re.I),
    re.compile(r"\bvercel\s+(?:deploy|build|dev|link|env|pull|--prod)\b", re.I),
    re.compile(r"(?:@vercel/|\bVERCEL_[A-Z_]+\b|\bvercel\.json\b)", re.I),
    re.compile(r"\bimage:\s*['\"]?(?:postgres|redis|mysql|mariadb|mongo|node):", re.I),
]
FILE_NAMES = re.compile(r"(^|/)(?:dockerfile(?:\.[^/]*)?|docker-compose(?:\.[^/]*)?\.ya?ml|compose\.ya?ml|vercel\.json)$", re.I)
# Negative assertions and historic security placeholders must not be removed.
INTENTIONAL = {
    'tests/local-demo-setup.test.ts',
    'scripts/validate-production-env.mjs',
    'scripts/audit-platform-dependencies.py',
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fail-on-runtime', action='store_true')
    parser.add_argument('--json', dest='report')
    args = parser.parse_args()
    paths = subprocess.check_output(['git', 'ls-files', '-z', '--cached'], cwd=ROOT).split(b'\0')
    results = []
    counts = Counter()
    for raw in paths:
        if not raw:
            continue
        name = raw.decode('utf-8', errors='replace')
        path = ROOT / name
        counts['tracked'] += 1
        if FILE_NAMES.search(name):
            results.append({'path': name, 'line': 0, 'kind': 'runtime-filename', 'excerpt': '[retired platform configuration filename]'})
        if not path.is_file() or path.is_symlink():
            counts['non_regular'] += 1
            continue
        data = path.read_bytes()
        if b'\0' in data[:8192]:
            counts['binary'] += 1
            continue
        text = data.decode('utf-8', errors='replace')
        counts['text'] += 1
        for lineno, line in enumerate(text.splitlines(), 1):
            if not TERMS.search(line):
                continue
            kind = 'intentional' if name in INTENTIONAL else 'reference'
            if name not in INTENTIONAL and any(pattern.search(line) for pattern in RUNTIME):
                kind = 'runtime-pattern'
            # Prevent accidental disclosure of secrets or long inline data.
            excerpt = '[match; inspect file locally]' if '.env' in name else line.strip()[:180]
            results.append({'path': name, 'line': lineno, 'kind': kind, 'excerpt': excerpt})
    violations = [x for x in results if x['kind'].startswith('runtime')]
    summary = {'tracked_files': counts['tracked'], 'text_files': counts['text'],
               'binary_files': counts['binary'], 'other_files': counts['non_regular'],
               'matching_lines_or_names': len(results), 'runtime_candidates': len(violations),
               'workflow_files': sum(1 for raw in paths if raw and raw.decode('utf-8', errors='replace').startswith('.github/workflows/') and raw.endswith((b'.yml', b'.yaml')))}
    print('Repository dependency audit:', json.dumps(summary, ensure_ascii=False))
    for hit in results:
        print(f"{hit['kind']}: {hit['path']}:{hit['line']} {hit['excerpt']}")
    if args.report:
        destination = ROOT / args.report
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(json.dumps({'summary': summary, 'matches': results}, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    if args.fail_on_runtime and violations:
        print('FAIL: review runtime dependency candidates above.', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
