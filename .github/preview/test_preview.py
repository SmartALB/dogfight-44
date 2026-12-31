import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import preview as p


class PreviewTests(unittest.TestCase):
    branch = 'feat/25-look'
    sha = '1' * 40

    @patch.object(p.time, 'sleep')
    @patch.object(p, 'matches')
    @patch.object(p.subprocess, 'run')
    def test_partial_replica_retry(self, deploy, matches, sleep):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'index.html'
            path.write_text('test')
            matches.side_effect = [True, False, True]
            p.publish(path.parent, 'feature')
            deploy.assert_called_once()
            self.assertEqual(matches.call_count, 3)
            sleep.assert_called_once()

    @patch.object(p.time, 'sleep')
    @patch.object(p, 'matches')
    def test_preview_cache_and_public_checks(self, matches, sleep):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            page = folder / 'index.html'
            page.write_text('<head><link href="./css/style.css"></head><body>'
                            '<script src="./js/models.js"></script><script>' + p.REGISTER + '</script>')
            p.prepare_preview(folder, self.branch, self.sha)
            text = page.read_text()
            self.assertNotIn(p.REGISTER, text)
            self.assertIn('unregister()', text)
            self.assertIn('unregister()', (folder / 'sw.js').read_text())
            for path in ('css/style.css', 'js/models.js'):
                self.assertIn(path + '?v=' + self.sha, text)
            seen = []

            def available(remote, path):
                seen.append(path.name)
                return path.name != 'models.js' or seen.count('models.js') == 2

            matches.side_effect = available
            p.verify_public(folder, self.branch, self.sha)
            self.assertEqual(seen[0], 'index.html')
            self.assertEqual(seen.count('models.js'), 2)
            self.assertEqual(seen.count('style.css'), 1)
            sleep.assert_called_once()

    @patch.object(p, 'issue_for', return_value=None)
    @patch.object(p, 'pulls', return_value=[])
    def test_stale_gateway_never_announces_build(self, pulls, issue):
        head = {'ref': 'refs/heads/' + self.branch, 'object': {'sha': self.sha}}
        old = p.dashboard({self.branch: '2' * 40})
        with (tempfile.TemporaryDirectory() as tmp,
              patch.object(p, 'pages', return_value=[head]),
              patch.object(p, 'passed', return_value=True),
              patch.object(p, 'stage'), patch.object(p, 'publish'),
              patch.object(p, 'verify_public', side_effect=RuntimeError('stale')),
              patch.object(p, 'comment') as comment,
              patch.object(p.subprocess, 'run', side_effect=lambda args, **kw: args[4].write_text(old))):
            with self.assertRaisesRegex(RuntimeError, 'stale'):
                p.reconcile(Path(tmp))
            comment.assert_not_called()
            page = (Path(tmp) / 'dashboard/index.html').read_text()
            self.assertEqual(p.previous(page), {self.branch: '2' * 40})
            self.assertEqual(p.previous(page, 'pending'), {self.branch: self.sha})
            self.assertIn('Wird veröffentlicht', page)
            self.assertNotIn('▶ Spielen', page)

    @patch.object(p, 'issue_for', return_value=None)
    @patch.object(p, 'pulls', return_value=[])
    def test_scoped_update_preserves_unrelated_preview(self, pulls, issue):
        other = 'fix/42-other'
        old = p.dashboard({other: self.sha})
        head = {'ref': 'refs/heads/' + self.branch, 'object': {'sha': self.sha}}
        with (tempfile.TemporaryDirectory() as tmp,
              patch.object(p, 'pages', return_value=[head]),
              patch.object(p, 'passed', return_value=True) as passed,
              patch.object(p, 'stage'), patch.object(p, 'publish'), patch.object(p, 'verify_public'),
              patch.object(p, 'remove') as remove, patch.object(p, 'comment') as comment,
              patch.object(p.subprocess, 'run', side_effect=lambda args, **kw: args[4].write_text(old))):
            p.reconcile(Path(tmp), self.branch)
            passed.assert_called_once_with(self.branch, self.sha)
            comment.assert_called_once_with(self.branch, self.sha)
            remove.assert_not_called()
            self.assertEqual(p.previous((Path(tmp) / 'dashboard/index.html').read_text()),
                             {other: self.sha, self.branch: self.sha})

    def test_scoped_cleanup(self):
        self.assertNotEqual(p.site(self.branch), p.site('feat/25-other'))
        self.assertLessEqual(len(p.url(p.site(self.branch)).split('/')[2].split('.')[0]), 63)
        with patch.object(p.subprocess, 'run') as run:
            for name in ('', 'main', 'develop', 'feature', 'beta', 'fix/', 'bugfix/', 'ci/146-test'):
                with self.assertRaises(ValueError):
                    p.remove(name)
            run.assert_not_called()
            run.return_value.returncode = 0
            run.return_value.stdout = 'Successfully deleted named site'
            p.remove(self.branch)
            args = run.call_args.args[0]
            self.assertEqual(args[1:4], ['delete', '--name', p.site(self.branch)])
            self.assertNotIn('--include-blobs', args)

    def test_retirement_project(self):
        projects = []

        def check_project(args, *, cwd, **kwargs):
            config = Path(cwd) / '.nsite' / 'config.json'
            projects.append(config)
            self.assertEqual(json.loads(config.read_text()), {
                'id': p.site(self.branch), 'relays': p.RELAYS.split(','), 'servers': p.SERVERS.split(',')
            })
            self.assertEqual(args[args.index('--name') + 1], p.site(self.branch))
            return p.subprocess.CompletedProcess(args, 1, 'No manifest event found for named site')

        with patch.object(p.subprocess, 'run', side_effect=check_project):
            p.remove(self.branch)
        self.assertFalse(projects[0].exists())

    def test_preview_types(self):
        branches = ['feat/146-look', 'fix/146-look', 'bugfix/146-look']
        self.assertEqual(len(set(map(p.site, branches))), 3)
        for branch in branches:
            self.assertEqual(p.ticket(branch), 146)
            with self.subTest(branch=branch):
                self.check_lifecycle(branch)
        self.assertIsNone(p.ticket('ci/146-look'))

    @patch.object(p, 'issue_for', return_value={'number': 25, 'title': 'Look <up>'})
    @patch.object(p, 'pulls', return_value=[])
    def check_lifecycle(self, branch, pulls, issue):
        self.branch = branch
        rows = {self.branch: self.sha}
        page = p.dashboard(rows)
        self.assertEqual(p.previous(page), rows)
        self.assertIn('Look &lt;up&gt;', page)
        self.assertIn(p.url(p.site(self.branch)), page)
        self.assertIn('/issues/25', page)
        head = [{'ref': 'refs/heads/' + self.branch, 'object': {'sha': '2' * 40}}]
        for action in ('failed', 'update', 'deleted', 'merged'):
            prs = [{'merged_at': 'today', 'head': {'sha': '2' * 40}, 'state': 'closed'}]
            pulls.return_value = prs if action == 'merged' else []
            with (tempfile.TemporaryDirectory() as tmp,
                  patch.object(p, 'pages', side_effect=lambda path: head if action != 'deleted'
                               and path == 'git/matching-refs/heads/' + branch.split('/')[0] + '/' else []),
                  patch.object(p, 'passed', return_value=action != 'failed'),
                  patch.object(p, 'stage'), patch.object(p, 'publish') as publish,
                  patch.object(p, 'verify_public') as verify,
                  patch.object(p, 'remove') as remove, patch.object(p, 'comment') as comment,
                  patch.object(p.subprocess, 'run', side_effect=lambda args, **kw: args[4].write_text(page))):
                p.reconcile(Path(tmp))
                if action == 'failed':
                    publish.assert_not_called()
                    comment.assert_called_once_with(self.branch, self.sha)
                elif action == 'update':
                    self.assertEqual([c.args[1] for c in publish.call_args_list], ['feature', p.site(self.branch), 'feature'])
                    verify.assert_called_once()
                    comment.assert_called_once_with(self.branch, '2' * 40)
                else:
                    remove.assert_called_once_with(self.branch)
                    self.assertEqual(p.previous((Path(tmp) / 'dashboard/index.html').read_text()), {})
                    self.assertIn(action, comment.call_args.args[2])

    @patch.object(p, 'issue_for', return_value={'number': 25})
    @patch.object(p, 'pages')
    @patch.object(p, 'gh')
    def test_one_comment_per_feature(self, gh, pages, issue):
        pages.return_value = []
        p.comment(self.branch, self.sha)
        args = gh.call_args.args
        self.assertEqual(args[:3], ('issues/25/comments', '-X', 'POST'))
        self.assertIn(p.preview_url(self.branch, self.sha), args[-1])
        pages.return_value = [{'id': 42, 'user': {'login': 'github-actions[bot]'}, 'body': args[-1][5:]}]
        p.comment(self.branch, self.sha)
        gh.assert_called_once()
        p.comment(self.branch, self.sha, 'merged into develop')
        self.assertEqual(gh.call_args.args[:3], ('issues/comments/42', '-X', 'PATCH'))
        self.assertIn(p.url('beta'), gh.call_args.args[-1])
        self.assertNotIn(p.url(p.site(self.branch)), gh.call_args.args[-1])


if __name__ == '__main__':
    unittest.main()
