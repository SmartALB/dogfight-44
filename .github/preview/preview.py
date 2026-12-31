"""Reconcile the shared dashboard and named feature and fix previews."""
import hashlib
import html
import io
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from functools import cache
from urllib.parse import urlencode

REPO = os.getenv('GITHUB_REPOSITORY', 'SmartALB/dogfight-44')
WEB = f'https://github.com/{REPO}'
NPUB = 'npub15cupas5lvxmxznggp6pfp0mpkud0zm72v25w8yy7h89tha3fu9zs63qlf0'
RELAYS = 'wss://nos.lol,wss://relay.primal.net'
NSYTE = '/tmp/nsyte'
SERVERS = os.getenv('BLOSSOM_SERVERS', 'https://blossom.primal.net,https://nsite.run')
TOKEN = os.environ.pop('GH_TOKEN', '')
KEY = os.environ.pop('NSITE_SECKEY', '')
ASSETS = set(('index.html privacy.html LICENSE manifest.webmanifest sitemap.xml sw.js '
              'three.min.js wilhelm.mp3 tire-screech.mp3 audio css js icons screenshots air-attack de').split())


PREVIEWS = {'feat': 'FEATURE', 'fix': 'FIX', 'bugfix': 'BUGFIX'}


def site(branch):
    kind, _, slug = branch.partition('/')
    if kind not in PREVIEWS or not slug:
        raise ValueError('Not a preview branch')
    return 'df' + hashlib.sha256(branch.encode()).hexdigest()[:10]


def url(name):
    return f'https://45543rrr4hoe95os1mzce730mlbwx7kxcmwd1soo1rr4nngeo5{name}.nsite.lol/'


def preview_url(branch, sha):
    return url(site(branch)) + '?v=' + sha


def ticket(branch):
    kind, _, slug = branch.partition('/')
    m = re.match(r'^([1-9][0-9]*)(?:[-/]|$)', slug) if kind in PREVIEWS else None
    return int(m[1]) if m else None


def gh(path, *args):
    return subprocess.check_output(['gh', 'api', f'repos/{REPO}/{path}', *args],
                                   env={**os.environ, 'GH_TOKEN': TOKEN})


def pages(path):
    return [x for page in json.loads(gh(path, '--paginate', '--slurp')) for x in page]


def passed(branch, sha):
    # A push run can be green but skip all tests if a PR covers this commit.
    query = urlencode(dict(branch=branch, head_sha=sha, status='success', per_page=100))
    for run in json.loads(gh('actions/workflows/ci.yml/runs?' + query))['workflow_runs']:
        if (run['event'] not in ('push', 'pull_request') or run['head_sha'] != sha
                or run['head_repository']['full_name'] != REPO):
            continue
        jobs = json.loads(gh(f"actions/runs/{run['id']}/jobs"))['jobs']
        if any(j['name'].endswith('Syntax, Assets & Fast-Miner Check') and
               j['conclusion'] == 'success' for j in jobs):
            return True
    return False


@cache
def pulls(branch):
    query = urlencode(dict(state='all', base='develop', head=REPO.split('/')[0] + ':' + branch))
    return pages('pulls?' + query)


def merged(prs, sha):
    return any(pr['merged_at'] and pr['head']['sha'] == sha for pr in prs)


@cache
def issue_for(branch):
    number = ticket(branch)
    if not number:
        return None
    try:
        issue = json.loads(gh(f'issues/{number}'))
    except subprocess.CalledProcessError as error:
        if b'Not Found' in error.output:
            return None
        raise
    return None if 'pull_request' in issue else issue


def stage(folder, branch, sha):
    if not re.fullmatch('[a-f0-9]{40}', sha):
        raise ValueError('Invalid revision')
    with tarfile.open(fileobj=io.BytesIO(gh('tarball/' + sha)), mode='r:gz') as archive:
        for entry in archive:
            parts = entry.name.split('/')[1:]
            if not parts or parts[0] not in ASSETS or entry.isdir():
                continue
            if not entry.isfile() or any(p in ('', '.', '..') or p.startswith('.') for p in parts):
                raise ValueError('Unsafe archive entry')
            path = folder.joinpath(*parts)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(archive.extractfile(entry).read())
    if not all((folder / f).exists() for f in ASSETS):
        raise ValueError('Incomplete site')
    for asset in ('air-attack/index.html', 'de/air-attack/index.html', 'air-attack/history.css',
                  'air-attack/directory.js', 'screenshots/duel-telemetry.webp'):
        if not (folder / asset).stat().st_size:
            raise ValueError('Empty preview asset')
    prepare_preview(folder, branch, sha)


LOCAL_ASSET = re.compile(r'((?:src|href)="(?:\.\.?/)*[a-zA-Z0-9_./-]+\.(?:js|css))"')
REGISTER = "navigator.serviceWorker.register('./sw.js')"


def prepare_preview(folder, branch, sha):
    # Only the temporary preview archive changes, never production or beta.
    for path in folder.rglob('*.html'):
        path.write_text(LOCAL_ASSET.sub(r'\1?v=' + sha + '"', path.read_text()))
    page = folder / 'index.html'
    text = page.read_text()
    if '<body>' not in text or text.count(REGISTER) != 1:
        raise ValueError('Missing preview badge or worker anchor')
    text = text.replace(REGISTER, 'navigator.serviceWorker.getRegistration().then(r => r?.unregister())')
    # Existing installations may check for updates before loading the new HTML.
    (folder / 'sw.js').write_text(
        "self.addEventListener('install', e => e.waitUntil(self.skipWaiting()));\n"
        "self.addEventListener('activate', e => e.waitUntil(self.registration.unregister()));\n")
    kind, _, slug = branch.partition('/')
    badge_type = PREVIEWS[kind]
    label = re.sub(r'^(\d+)-', r'#\1 · ', slug)
    badge = ('<div style="position:fixed;bottom:max(4px,env(safe-area-inset-bottom));left:50%;'
             'transform:translateX(-50%);z-index:2147483647;pointer-events:none;background:#351954eb;'
             'color:#f2dfff;padding:2px 6px;border-radius:4px;font:600 11px monospace">'
             f'{badge_type} · {html.escape(label)} · {sha[:8]}</div>')
    page.write_text(text.replace('<body>', '<body>\n' + badge, 1)
                    .replace('<title lang="en">', f'<title lang="en">[{badge_type}] ', 1)
                    .replace('</head>', '<meta name="robots" content="noindex">\n</head>', 1))


def matches(remote, path):
    result = subprocess.run(['curl', '-fsSL', '--proto-redir', '=https', '--max-time', '30', '--max-filesize',
                             str(path.stat().st_size), remote], stdout=subprocess.PIPE)
    return result.returncode == 0 and result.stdout == path.read_bytes()


def wait_for_files(checks, delays=(3, 5, 10, 20, 40, 60, 60, 60, 0)):
    with ThreadPoolExecutor(max_workers=4) as pool:
        for delay in delays:
            results = pool.map(lambda pair: matches(*pair), checks)
            checks = [pair for pair, ok in zip(checks, results) if not ok]
            if not checks:
                return
            if delay:
                print(f'Waiting for {len(checks)} public files: {checks[0][0]}', flush=True)
                time.sleep(delay)
    raise TimeoutError(f'File not current: {checks[0][0]}')


def verify_public(folder, branch, sha):
    # Probe the same links as the browser. Never follow URLs supplied by a branch.
    base = url(site(branch))
    page = folder / 'index.html'
    assets = re.findall(r'(?:src|href)="\./((?:js/|css/)?[\w.-]+\.(?:js|css))\?v='
                        + sha + '"', page.read_text())
    if 'js/models.js' not in assets or 'css/style.css' not in assets:
        raise ValueError('Missing versioned game assets')
    wait_for_files([(preview_url(branch, sha), page)])
    wait_for_files([(base + asset + '?v=' + sha, folder / asset) for asset in assets])
    print(f'Public build verified: {site(branch)} {sha}', flush=True)


def publish(folder, name):
    if name != 'feature' and not re.fullmatch('df[0-9a-f]{10}', name):
        raise ValueError('Unexpected site')
    servers = SERVERS.split(',')
    if len(set(servers)) < 2:
        raise ValueError('Expected distinct Blossom replicas')
    blobs = {hashlib.sha256(path.read_bytes()).hexdigest(): path
             for path in folder.rglob('*') if path.is_file()}
    replicas = [(server + '/' + digest, path)
                for digest, path in blobs.items() for server in servers]
    for attempt in range(3):
        subprocess.run([NSYTE, 'deploy', '.', '--name', name, '--no-config', '--non-interactive',
                        '--skip-secrets-scan', '--servers', SERVERS, '--sync', '--concurrency', '3',
                        '--relays', RELAYS, '--sec', KEY], cwd=folder, check=True)
        try:
            # Retry isolated 404s before uploading the entire archive again.
            wait_for_files(replicas, delays=(3, 8, 15, 0))
            return
        except TimeoutError:
            if attempt == 2:
                raise


def remove(branch):
    # Only a derived, non-empty name; never delete shared Blossom blobs.
    name = site(branch)
    # nsyte 0.29.2 requires a project even with explicit --name and --relays.
    # Isolate it from both the checkout and the published files.
    with tempfile.TemporaryDirectory() as tmp:
        config = Path(tmp) / '.nsite' / 'config.json'
        config.parent.mkdir()
        config.write_text(json.dumps({'id': name, 'relays': RELAYS.split(','),
                                      'servers': SERVERS.split(',')}))
        result = subprocess.run([NSYTE, 'delete', '--name', name, '--yes', '--relays', RELAYS,
                                 '--sec', KEY], cwd=tmp, stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, text=True)
    if 'No manifest event found for named site' in result.stdout:
        return
    if result.returncode or 'Successfully deleted named site' not in result.stdout:
        raise RuntimeError(f'Could not retire {name}')


def comment(branch, sha, reason=None):
    issue = issue_for(branch)
    if not issue:
        return
    number = issue['number']
    marker = f'<!-- dogfight-preview:{site(branch)} -->'
    old = next((c for c in pages(f'issues/{number}/comments')
                if c['user']['login'] == 'github-actions[bot]' and c['body'].startswith(marker)), None)
    if reason:
        body = f'Preview retired: {reason}.'
        if reason == 'merged into develop':
            body += f' [Play Beta]({url("beta")})'
    else:
        kind = PREVIEWS[branch.partition('/')[0]].lower()
        body = (f'🟢 **[Play {kind} preview]({preview_url(branch, sha)})** · '
                f'[`{sha[:8]}`]({WEB}/commit/{sha}) · [All previews]({url("feature")})')
    body = marker + '\n' + body
    if old and old['body'] != body:
        gh(f'issues/comments/{old["id"]}', '-X', 'PATCH', '-f', 'body=' + body)
    elif not old and not reason:
        gh(f'issues/{number}/comments', '-X', 'POST', '-f', 'body=' + body)


def dashboard(rows, pending=None):
    pending = pending or {}
    cards = []
    for branch, sha in sorted((rows | pending).items()):
        issue = issue_for(branch)
        title = branch.partition('/')[2].replace('-', ' ')
        links = ''
        if issue:
            number, title = issue['number'], issue['title']
            links += f'<a href="{WEB}/issues/{number}">Ticket #{number}</a>'
        for pr in pulls(branch):
            if pr['state'] == 'open':
                n = int(pr['number'])
                links += f'<a href="{WEB}/pull/{n}">PR #{n}</a>'
        if branch in pending:
            status = '🟡 Wird veröffentlicht'
        else:
            status = '🟢 Verfügbar'
            links = f'<a class="play" href="{preview_url(branch, sha)}">▶ Spielen</a>' + links
        cards.append(f'<article><small>{html.escape(branch)} · {sha[:8]} · {status}</small>'
                     f'<h2>{html.escape(title)}</h2><nav>{links}</nav></article>')
    state = json.dumps(rows, sort_keys=True).replace('<', '\\u003c')
    template = Path(__file__).with_name('dashboard.html').read_text()
    return (template.replace('PENDING_JSON', json.dumps(pending, sort_keys=True).replace('<', '\\u003c'))
            .replace('STATE_JSON', state).replace('CARDS_HTML', ''.join(cards) or '<p>Keine aktiven Previews.</p>', 1))


def previous(page, key='previews'):
    match = re.search(rf'<script type="application/json" id="{key}">(.*?)</script>', page)
    if not match:
        if 'FEATURE · #25 · smooth-free-look · 9347f07d' in page:
            return {}  # One-time migration of the shared preview.
        raise ValueError('Missing preview inventory')
    rows = json.loads(match[1])
    for branch, sha in rows.items():
        site(branch)
        if not re.fullmatch('[0-9a-f]{40}', sha):
            raise ValueError('Invalid inventory')
    return rows


def reconcile(root, target=None):
    if target:
        site(target)  # Reject unintended branch namespaces before doing I/O.
    folder = root / 'dashboard'
    folder.mkdir()
    page = folder / 'index.html'
    subprocess.run([NSYTE, 'get', '/index.html', '-o', page, '--name', 'feature',
                    '-p', NPUB, '--relays', RELAYS, '--servers', SERVERS], check=True)
    old = page.read_text()
    rows = previous(old)
    # Legacy entries need one rebuild with versioned assets and no worker.
    pending = previous(old, 'pending') if 'id="pending"' in old else rows.copy()

    def update_dashboard():
        nonlocal old
        new = dashboard(rows, pending)
        if new != old:
            page.write_text(new)
            publish(folder, 'feature')
            old = new

    heads = {r['ref'].removeprefix('refs/heads/'): r['object']['sha']
             for kind in PREVIEWS for r in pages(f'git/matching-refs/heads/{kind}/')}
    branches = set(rows) | set(heads) | set(pending)
    if len({site(b) for b in branches}) != len(branches):
        raise ValueError('Preview name collision')
    # A stale site's retirement must not block unrelated live updates.
    ordered = [target] if target else sorted(
        branches, key=lambda b: (b not in heads or merged(pulls(b), heads[b]), b))
    for branch in ordered:
        sha = heads.get(branch)
        prs = pulls(branch)
        if not sha or merged(prs, sha):
            if branch in rows or branch in pending:
                reason = 'merged into develop' if merged(prs, sha or rows.get(branch) or pending[branch]) else 'branch deleted'
                remove(branch)
                if branch in rows:
                    comment(branch, rows.pop(branch), reason)
                pending.pop(branch, None)
            continue
        if (rows.get(branch) != sha or branch in pending) and passed(branch, sha):
            pending[branch] = sha
            update_dashboard()
            staged = root / site(branch)
            staged.mkdir()
            stage(staged, branch, sha)
            publish(staged, site(branch))
            verify_public(staged, branch, sha)
            rows[branch] = sha
            del pending[branch]
            update_dashboard()
        if branch in rows and branch not in pending:
            comment(branch, rows[branch])
    update_dashboard()


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp:
        reconcile(Path(tmp), os.getenv('PREVIEW_BRANCH'))
