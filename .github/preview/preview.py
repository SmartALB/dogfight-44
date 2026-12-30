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
    page = folder / 'index.html'
    text = page.read_text()
    if '<body>' not in text:
        raise ValueError('Missing badge anchor')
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


def publish(folder, name):
    if name != 'feature' and not re.fullmatch('df[0-9a-f]{10}', name):
        raise ValueError('Unexpected site')
    for attempt in range(3):
        subprocess.run([NSYTE, 'deploy', '.', '--name', name, '--no-config', '--non-interactive',
                        '--skip-secrets-scan', '--servers', SERVERS, '--sync', '--concurrency', '1',
                        '--relays', RELAYS, '--sec', KEY], cwd=folder, check=True)
        if name == 'feature':
            digest = hashlib.sha256((folder / 'index.html').read_bytes()).digest()
            if all(hashlib.sha256(subprocess.run(
                    ['curl', '-fsSL', '--max-time', '30', '--retry', '2', server + '/' + digest.hex()],
                    stdout=subprocess.PIPE).stdout).digest() == digest for server in SERVERS.split(',')):
                return
        else:
            result = subprocess.run(['bash', 'tools/deploy-nsite.sh', folder, '--check'])
            if result.returncode == 0:
                return
            if result.returncode != 2:
                result.check_returncode()
    raise RuntimeError('Incomplete replicas')


def remove(branch):
    # Only a derived, non-empty name; never delete shared Blossom blobs.
    name = site(branch)
    result = subprocess.run([NSYTE, 'delete', '--name', name, '--yes', '--relays', RELAYS,
                             '--sec', KEY], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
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
        body = (f'🟣 **[Play {kind} preview]({url(site(branch))})** · '
                f'[`{sha[:8]}`]({WEB}/commit/{sha}) · [All previews]({url("feature")})')
    body = marker + '\n' + body
    if old and old['body'] != body:
        gh(f'issues/comments/{old["id"]}', '-X', 'PATCH', '-f', 'body=' + body)
    elif not old and not reason:
        gh(f'issues/{number}/comments', '-X', 'POST', '-f', 'body=' + body)


def dashboard(rows):
    cards = []
    for branch, sha in sorted(rows.items()):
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
        cards.append(f'<article><small>{html.escape(branch)} · {sha[:8]}</small>'
                     f'<h2>{html.escape(title)}</h2><nav><a class="play" href="{url(site(branch))}">'
                     f'▶ Spielen</a>{links}</nav></article>')
    state = json.dumps(rows, sort_keys=True).replace('<', '\\u003c')
    template = Path(__file__).with_name('dashboard.html').read_text()
    return template.replace('STATE_JSON', state).replace('CARDS_HTML', ''.join(cards) or '<p>Keine aktiven Previews.</p>', 1)


def previous(page):
    match = re.search(r'<script type="application/json" id="previews">(.*?)</script>', page)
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
    heads = {r['ref'].removeprefix('refs/heads/'): r['object']['sha']
             for kind in PREVIEWS for r in pages(f'git/matching-refs/heads/{kind}/')}
    branches = set(rows) | set(heads)
    if len({site(b) for b in branches}) != len(branches):
        raise ValueError('Preview name collision')
    for branch in ([target] if target else sorted(branches)):
        sha = heads.get(branch)
        prs = pulls(branch)
        if not sha or merged(prs, sha):
            if branch in rows:
                reason = 'merged into develop' if merged(prs, sha or rows[branch]) else 'branch deleted'
                remove(branch)
                comment(branch, rows[branch], reason)
                del rows[branch]
            continue
        if rows.get(branch) != sha and passed(branch, sha):
            staged = root / site(branch)
            staged.mkdir()
            stage(staged, branch, sha)
            publish(staged, site(branch))
            rows[branch] = sha
    new = dashboard(rows)
    if new != old:
        page.write_text(new)
        publish(folder, 'feature')
    for branch, sha in rows.items():
        if not target or target == branch:
            comment(branch, sha)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as tmp:
        reconcile(Path(tmp), os.getenv('PREVIEW_BRANCH'))
