"""Reconcile Dogfight topic branches and issues. Read-only unless explicitly enabled."""
import hashlib
import json
import os
import re
import subprocess
from functools import cache

REPO = 'SmartALB/dogfight-44'
APPLY = os.getenv('APPLY') == 'true' and os.getenv('GITHUB_REPOSITORY') == REPO
TOPIC = re.compile(r'^(?:feat|feature|fix|bugfix|hotfix|refactor|ci|docs|test)/.+$')
NUMBER = re.compile(r'^[^/]+/([1-9]\d*)(?:[-/]|$)')
CLOSE = re.compile(r'^\s*(?:close[sd]?|fix(?:es|ed)?|resolve[sd]?)\s+#([1-9]\d*)\b', re.I | re.M)
LABELS = {'in-progress': '1D76DB', 'in-preview': '8957E5', 'in-beta': 'FBCA04'}
BETA = 'https://45543rrr4hoe95os1mzce730mlbwx7kxcmwd1soo1rr4nngeo5beta.nsite.lol/'
PROD = 'https://smartalb.github.io/dogfight-44/'


def api(path, method=None, **data):
    args = ['gh', 'api', f'repos/{REPO}/{path}']
    if method:
        if not APPLY:
            return
        args += ['-X', method, '--input', '-']
    out = subprocess.check_output(args, input=json.dumps(data).encode() if method else None)
    return json.loads(out) if out else None


def pages(path):
    out = subprocess.check_output(['gh', 'api', f'repos/{REPO}/{path}', '--paginate', '--slurp'])
    return [item for page in json.loads(out) for item in page]


@cache
def ancestor(sha, base):
    if not re.fullmatch('[a-f0-9]{40}', sha or ''):
        return False
    return subprocess.run(['git', 'merge-base', '--is-ancestor', sha, base]).returncode == 0


def numbers(branch, body=''):
    match = NUMBER.match(branch)
    return ({int(match[1])} if match else set()) | {int(n) for n in CLOSE.findall(body or '')}


def merged_topics(pulls):
    for pr in pulls:
        head, base = pr['head'], pr['base']['ref']
        if (pr['merged_at'] and base in ('main', 'develop') and TOPIC.fullmatch(head['ref'])
                and (head['repo'] or {}).get('full_name') == REPO
                and ancestor(pr['merge_commit_sha'], 'origin/' + base)):
            yield pr


def removable(pr, branches, busy):
    name = pr['head']['ref']
    branch = branches.get(name)
    return bool(TOPIC.fullmatch(name) and branch and not branch['protected'] and name not in busy
                and branch['commit']['sha'] == pr['head']['sha']
                and ancestor(pr['head']['sha'], pr['merge_commit_sha']))


def deployed(jobs, production):
    passed = {j['name'].split(' / ')[0] for j in jobs if j['conclusion'] == 'success'}
    return ({'pages', 'release', 'nsite'} if production else {'nsite'}) <= passed


@cache
def deployment(branch):
    # A docs-only push, a failed publication or a manual test is not a release.
    runs = api(f'actions/workflows/ci.yml/runs?branch={branch}&event=push&status=success&per_page=30')
    production = branch == 'main'
    for run in runs['workflow_runs']:
        sha = run['head_sha']
        if run['head_repository']['full_name'] != REPO or not ancestor(sha, 'origin/' + branch):
            continue
        if not deployed(api(f"actions/runs/{run['id']}/jobs?per_page=100")['jobs'], production):
            continue
        if not production:
            return sha, None
        tags = subprocess.check_output(['git', 'tag', '--points-at', sha], text=True).splitlines()
        for release in api('releases?per_page=100'):
            tag = release['tag_name']
            if (tag in tags and re.fullmatch(r'v\d+\.\d+\.\d+', tag)
                    and not release['draft'] and not release['prerelease']):
                return sha, tag
    return None, None


def label(issue, desired):
    number = issue['number']
    old = {l['name'] for l in issue['labels']} & LABELS.keys()
    if desired and desired not in old:
        print(f'#{number}: +{desired}')
        api(f'issues/{number}/labels', 'POST', labels=[desired])
    for name in old - {desired}:
        print(f'#{number}: -{name}')
        api(f'issues/{number}/labels/{name}', 'DELETE')


def note(number, comments, body):
    marker = '<!-- dogfight-lifecycle -->'
    old = next((c for c in comments if c.startswith(marker)), None)
    text = marker + '\n' + body
    if not old:
        print(f'#{number}: {body}')
        api(f'issues/{number}/comments', 'POST', body=text)
    elif old != text:
        print(f'#{number}: {body}')
        api(f'issues/comments/{comments[old]}', 'PATCH', body=text)


def reconcile_issue(issue, active, merged):
    number = issue['number']
    comments = {c['body']: c['id'] for c in pages(f'issues/{number}/comments?per_page=100')
                if c['user']['login'] == 'github-actions[bot]'}
    if active:
        ready = False
        for name, sha in active:
            site = 'df' + hashlib.sha256(name.encode()).hexdigest()[:10]
            ready |= any(c.startswith(f'<!-- dogfight-preview:{site} -->') and '?v=' + sha in c
                         for c in comments)
        label(issue, 'in-preview' if ready else 'in-progress')
        return
    if not merged:
        label(issue, None)
        return

    latest = max(pr['merged_at'] for pr in merged)
    if any(e['event'] == 'reopened' and e['created_at'] >= latest
           for e in pages(f'issues/{number}/events?per_page=100')):
        return
    commits = [pr['merge_commit_sha'] for pr in merged]
    if all(ancestor(c, 'origin/main') for c in commits):
        sha, tag = deployment('main')
        if sha and all(ancestor(c, sha) for c in commits):
            note(number, comments, f'Released in [{tag}](https://github.com/{REPO}/releases/tag/{tag}). '
                 f'[Play Dogfight ’44]({PROD})')
            label(issue, None)
            print(f'#{number}: close after {tag}')
            api(f'issues/{number}', 'PATCH', state='closed', state_reason='completed')
            return
    sha, _ = deployment('develop')
    if sha and all(ancestor(c, sha) for c in commits):
        label(issue, 'in-beta')
        if not any(c.startswith('<!-- dogfight-preview:') and BETA in c for c in comments):
            note(number, comments, f'Available for testing: [Play Beta]({BETA})')


def main():
    print('Apply' if APPLY else 'Dry run')
    branches = {b['name']: b for b in pages('branches?per_page=100')}
    for base in ('main', 'develop'):
        assert branches[base]['protected'], f'Unprotected {base}'
    pulls = pages('pulls?state=all&per_page=100')
    busy = {pr[side]['ref'] for pr in pulls if pr['state'] == 'open' for side in ('head', 'base')}
    merged = list(merged_topics(pulls))
    integrated = {(p['head']['ref'], p['head']['sha']) for p in merged}
    existing = {l['name'] for l in pages('labels?per_page=100')}
    for name, color in LABELS.items():
        if name not in existing:
            print('Create label', name)
            api('labels', 'POST', name=name, color=color)
    for issue in pages('issues?state=open&per_page=100'):
        if 'pull_request' in issue:
            continue
        n = issue['number']
        active = [(name, b['commit']['sha']) for name, b in branches.items()
                  if TOPIC.fullmatch(name) and n in numbers(name)
                  and (name, b['commit']['sha']) not in integrated]
        linked = [p for p in merged if p['base']['ref'] == 'develop'
                  and n in numbers(p['head']['ref'], p['body']) and issue['created_at'] <= p['merged_at']]
        if active or linked or any(l['name'] in LABELS for l in issue['labels']):
            reconcile_issue(issue, active, linked)

    for pr in merged:
        if not removable(pr, branches, busy):
            continue
        name, sha = pr['head']['ref'], pr['head']['sha']
        print(f"Retire {name} at {sha[:8]} (PR #{pr['number']})")
        if APPLY:
            ref = 'refs/heads/' + name
            # Compare-and-delete: reject a new push between planning and execution.
            subprocess.run(['git', 'push', f'--force-with-lease={ref}:{sha}', 'origin', ':' + ref], check=True)
        del branches[name]


if __name__ == '__main__':
    main()
