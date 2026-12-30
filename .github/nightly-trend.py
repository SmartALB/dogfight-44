"""Compare successful 15-minute software runs; never execute downloaded files."""
import json
import re
import sys
from pathlib import Path
from statistics import median


def metrics(path):
    report = json.loads(path.read_text())
    if report['durationSec'] != 900 or report['mode'] != 'software' or report['pilots'] != 12:
        return None
    sha = report['commit']
    if not re.fullmatch('[a-f0-9]{40}', sha):
        return None
    samples = [s for s in report['summary']['samples'] if s['seconds'] >= 90]
    fps = median(float(s['fps']) for s in samples)
    heap = [float(s['heapMiB']) for s in samples if s['heapMiB'] is not None]
    return sha[:8], fps, max(heap) if heap else None


def summary(current, history):
    rows = [metrics(current)]
    for path in history:
        try:
            row = metrics(path)
        except (ValueError, KeyError, TypeError, OSError):
            continue
        if row:
            rows.append(row)
    print('### Nightly FFA · after 90 s warm-up (newest first)')
    print('|Commit|Median FPS|Peak JS heap (MiB)|\n|---|---:|---:|')
    for sha, fps, heap in rows:
        print(f'|`{sha}`|{fps:.2f}|{heap if heap is not None else "n/a"}|')
    if len(rows) > 1:
        baseline = median(r[1] for r in rows[1:])
        if baseline:
            print(f'\nFPS vs median of {len(rows)-1} previous runs: {rows[0][1]/baseline-1:+.1%}')


if __name__ == '__main__':
    summary(Path(sys.argv[1]), sorted(Path(sys.argv[2]).rglob('report.json'), reverse=True))
