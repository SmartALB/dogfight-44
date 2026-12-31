import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import preview as p


class PreviewTests(unittest.TestCase):
    branch = 'feat/25-look'
    sha = '1' * 40

    @patch.object(p, 'issue_for', return_value=None)
    @patch.object(p, 'pulls', return_value=[])
    def test_scoped_update_preserves_unrelated_preview(self, pulls, issue):
        other = 'fix/42-other'
        old = p.dashboard({other: self.sha})
        head = {'ref': 'refs/heads/' + self.branch, 'object': {'sha': self.sha}}
        with (tempfile.TemporaryDirectory() as tmp,
              patch.object(p, 'pages', return_value=[head]),
              patch.object(p, 'passed', return_value=True) as passed,
              patch.object(p, 'stage'), patch.object(p, 'publish'),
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
                  patch.object(p, 'remove') as remove, patch.object(p, 'comment') as comment,
                  patch.object(p.subprocess, 'run', side_effect=lambda args, **kw: args[4].write_text(page))):
                p.reconcile(Path(tmp))
                if action == 'failed':
                    publish.assert_not_called()
                    comment.assert_called_once_with(self.branch, self.sha)
                elif action == 'update':
                    self.assertEqual([c.args[1] for c in publish.call_args_list], [p.site(self.branch), 'feature'])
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
        self.assertIn(p.url(p.site(self.branch)), args[-1])
        pages.return_value = [{'id': 42, 'user': {'login': 'github-actions[bot]'}, 'body': args[-1][5:]}]
        p.comment(self.branch, self.sha)
        gh.assert_called_once()
        p.comment(self.branch, self.sha, 'merged into develop')
        self.assertEqual(gh.call_args.args[:3], ('issues/comments/42', '-X', 'PATCH'))
        self.assertIn(p.url('beta'), gh.call_args.args[-1])
        self.assertNotIn(p.url(p.site(self.branch)), gh.call_args.args[-1])


if __name__ == '__main__':
    unittest.main()
