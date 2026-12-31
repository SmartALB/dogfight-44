"""Stage and verify the public develop build, independently of Blossom storage."""
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import re
import subprocess
import sys
import time

from preview import url

BASE = url('beta')
ASSET = re.compile(r'(?:src|href)="\./((?:js/|css/)?[A-Za-z0-9_.-]+\.(?:js|css))"')


def stage(folder, sha):
    page = folder / 'index.html'
    text = page.read_text()
    if '<body>' not in text or not re.fullmatch('[a-f0-9]{40}', sha):
        raise ValueError('Missing beta badge anchor or invalid revision')
    assets = ASSET.findall(text)
    if not {'js/models.js', 'css/style.css', 'three.min.js'} <= set(assets):
        raise ValueError('Missing beta asset anchors')
    worker = folder / 'sw.js'
    offline, count = re.subn(r"const CACHE_NAME = '[^']+';", f"const CACHE_NAME = 'beta-{sha}';",
                             worker.read_text())
    if count != 1:
        raise ValueError('Missing beta cache name')
    for asset in assets:
        if not (folder / asset).is_file() or f"'./{asset}'" not in offline:
            raise ValueError(f'Missing beta asset: {asset}')
        # Keep the offline cache keys identical to the browser requests.
        offline = offline.replace(f"'./{asset}'", f"'./{asset}?v={sha}'")
    worker.write_text(offline)
    text = ASSET.sub(lambda m: m[0][:-1] + '?v=' + sha + '"', text)
    badge = ('<div style="position:fixed;bottom:max(4px,env(safe-area-inset-bottom));left:50%;'
             'transform:translateX(-50%);z-index:2147483647;pointer-events:none;background:#101820dc;'
             f'color:#ffda80;padding:2px 6px;border-radius:4px;font:600 11px monospace">BETA · {sha[:8]}</div>')
    page.write_text(text.replace('<body>', '<body>\n' + badge, 1)
                    .replace('<title lang="en">', '<title lang="en">[BETA] ', 1)
                    .replace('</head>', '<meta name="robots" content="noindex">\n</head>', 1))


def matches(pair):
    remote, path = pair
    result = subprocess.run(['curl', '-fsSL', '--proto-redir', '=https', '--max-time', '15',
                             '--max-filesize', str(path.stat().st_size), remote], stdout=subprocess.PIPE)
    return result.returncode == 0 and result.stdout == path.read_bytes()


def verify(folder, sha, timeout=600):
    page = folder / 'index.html'
    text = page.read_text()
    suffix = '?v=' + sha
    assets = ASSET.findall(text.replace(suffix + '"', '"'))
    if (f'BETA · {sha[:8]}</div>' not in text or not assets
            or any(f'"./{asset}{suffix}"' not in text for asset in assets)):
        raise ValueError('Incorrect or unversioned beta build')
    pages = [(BASE, page), (BASE + suffix, page)]
    files = [(BASE + a + suffix, folder / a) for a in assets] + [(BASE + 'sw.js', folder / 'sw.js')]
    deadline = time.monotonic() + timeout
    with ThreadPoolExecutor(max_workers=4) as pool:
        # Avoid requesting new asset URLs while the gateway still serves old HTML.
        # Recheck both entry points after the last file has caught up.
        for batch in (pages, files, pages):
            pending = batch
            delay = 5
            while pending:
                pending = [pair for pair, ok in zip(pending, pool.map(matches, pending)) if not ok]
                if not pending:
                    break
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise TimeoutError(f'Beta gateway stale or unavailable: {pending[0][0]}')
                print(f'Waiting for {len(pending)} beta files: {pending[0][0]}', flush=True)
                time.sleep(min(delay, remaining))
                delay = min(delay * 2, 45)
    return f'🟢 [Beta · `{sha[:8]}`]({BASE}{suffix}) verified: both URLs, {len(assets)} JS/CSS files and sw.js.'


if __name__ == '__main__':
    action, path = sys.argv[1:]
    revision = os.environ['GITHUB_SHA']
    if os.environ['GITHUB_REF'] != 'refs/heads/develop':
        raise ValueError('Beta is develop-only')
    if action == 'stage':
        stage(Path(path), revision)
    elif action == 'verify':
        with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as summary:
            try:
                message = verify(Path(path), revision)
            except TimeoutError as error:
                print(f'🔴 {error}', file=summary)
                raise
            print(message)
            print(message, file=summary)
    else:
        raise ValueError('Unknown beta action')
