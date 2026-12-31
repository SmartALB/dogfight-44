#!/usr/bin/python3 -I
"""Dry run by default; also usable as a standalone, clone-local post-merge hook."""
import json
import re
import subprocess
import sys
from pathlib import Path

REPO = 'SmartALB/dogfight-44'


def git(*args):
    return subprocess.check_output(['git', *args], text=True).strip('\n')


def cleanup(apply):
    if git('remote', 'get-url', 'origin') not in (f'https://github.com/{REPO}.git', f'git@github.com:{REPO}.git'):
        return
    # Never infer a merge from a missing upstream alone.
    pulls = json.loads(subprocess.check_output([
        'gh', 'api', f'repos/{REPO}/pulls?state=all&per_page=100', '--paginate', '--slurp'
    ], timeout=30))
    merged = {}
    for page in pulls:
        for pr in page:
            branch, base = pr['head']['ref'], pr['base']['ref']
            if (pr['merged_at'] and base in ('main', 'develop')
                    and (pr['head']['repo'] or {}).get('full_name') == REPO
                    and re.fullmatch(r'(feat|feature|fix|bugfix|hotfix|refactor|ci|docs|test)/.+', branch)):
                merged[branch, pr['head']['sha']] = base
    live = {line.split('\t')[1] for line in git('ls-remote', '--heads', 'origin').splitlines()}
    fields = '%(refname:short)%09%(objectname)%09%(upstream)%09%(worktreepath)'
    for line in git('for-each-ref', '--format=' + fields, 'refs/heads/').splitlines():
        name, sha, upstream, worktree = line.split('\t', 3)
        base = merged.get((name, sha))
        if not base or worktree or upstream != 'refs/remotes/origin/' + name or 'refs/heads/' + name in live:
            continue
        if subprocess.run(['git', 'merge-base', '--is-ancestor', sha, 'refs/remotes/origin/' + base]).returncode:
            continue
        print('Local merged branch:', name, sha[:8], flush=True)
        if apply and git('rev-parse', 'refs/heads/' + name) == sha:
            # Git checks the worktree and merge status again; never force deletion.
            subprocess.run(['git', 'branch', '-d', '--', name])
    for line in git('for-each-ref', '--format=%(refname)%09%(objectname)', 'refs/remotes/origin/').splitlines():
        ref, sha = line.split('\t')
        name = ref.removeprefix('refs/remotes/origin/')
        if (name, sha) in merged and 'refs/heads/' + name not in live:
            print('Stale remote-tracking ref:', ref, flush=True)
            if apply:
                subprocess.run(['git', 'update-ref', '--no-deref', '-d', ref, sha], check=True)


if __name__ == '__main__':
    if Path(sys.argv[0]).name == 'post-merge':
        if sys.argv[1:] == ['0'] and git('branch', '--show-current') in ('main', 'develop'):
            try:
                cleanup(True)
            except (OSError, ValueError, subprocess.SubprocessError) as error:
                print('Local cleanup stopped:', error, file=sys.stderr)
    else:
        cleanup(sys.argv[1:] == ['--apply'])
