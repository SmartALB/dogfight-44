import unittest
from unittest.mock import patch

import lifecycle as lc


class LifecycleTests(unittest.TestCase):
    name = 'feat/93-cockpit-position'
    sha = 'a' * 40
    issue = {'number': 93, 'labels': [{'name': 'enhancement'}, {'name': 'in-beta'}]}
    pr = {'merged_at': '2026-12-30', 'merge_commit_sha': 'b' * 40,
          'base': {'ref': 'develop'}, 'head': {'ref': name, 'sha': sha, 'repo': {'full_name': lc.REPO}}}

    def test_links(self):
        self.assertEqual(lc.numbers(self.name, 'Fixes #93\nCloses #158.'), {93, 158})
        self.assertEqual(lc.numbers('fix/arena-invite', 'Addresses CodeQL alert #4 on PR #142.'), set())

    @patch.object(lc, 'ancestor', return_value=True)
    def test_cleanup(self, ancestor):
        branches = {self.name: {'protected': False, 'commit': {'sha': self.sha}}}
        self.assertEqual(list(lc.merged_topics([self.pr])), [self.pr])
        self.assertTrue(lc.removable(self.pr, branches, set()))
        self.assertFalse(lc.removable(self.pr, branches, {self.name}))
        branches[self.name]['protected'] = True
        self.assertFalse(lc.removable(self.pr, branches, set()))
        branches[self.name] = {'protected': False, 'commit': {'sha': 'c' * 40}}
        self.assertFalse(lc.removable(self.pr, branches, set()))
        for changes in ({'ref': 'main'}, {'ref': 'develop'}, {'repo': {'full_name': 'fork/repo'}}):
            self.assertEqual(list(lc.merged_topics([{**self.pr, 'head': self.pr['head'] | changes}])), [])
        ancestor.return_value = False
        self.assertEqual(list(lc.merged_topics([self.pr])), [])

    def test_deployment_gates(self):
        jobs = [{'name': 'nsite / Check and synchronize Blossom replicas', 'conclusion': 'success'}]
        self.assertTrue(lc.deployed(jobs, False))
        self.assertFalse(lc.deployed(jobs, True))
        jobs.extend([{'name': 'pages', 'conclusion': 'success'},
                     {'name': 'release / Verify, Package & Publish GitHub Release', 'conclusion': 'skipped'}])
        self.assertFalse(lc.deployed(jobs, True))
        jobs[-1]['conclusion'] = 'success'
        self.assertTrue(lc.deployed(jobs, True))

    @patch.object(lc, 'api')
    @patch.object(lc, 'pages', return_value=[])
    def test_preview_requires_current_bot_link(self, pages, api):
        active = [(self.name, self.sha)]
        lc.reconcile_issue(self.issue, active, [])
        api.assert_any_call('issues/93/labels', 'POST', labels=['in-progress'])
        site = lc.hashlib.sha256(self.name.encode()).hexdigest()[:10]
        pages.return_value = [{'body': f'<!-- dogfight-preview:df{site} -->\n[Play](?v={self.sha})',
                               'user': {'login': 'github-actions[bot]'}, 'id': 42}]
        lc.reconcile_issue(self.issue, active, [])
        api.assert_any_call('issues/93/labels', 'POST', labels=['in-preview'])

    @patch.object(lc, 'api')
    @patch.object(lc, 'pages', return_value=[])
    @patch.object(lc, 'deployment')
    @patch.object(lc, 'ancestor', return_value=True)
    def test_only_close_after_published_release(self, ancestor, deployment, pages, api):
        deployment.side_effect = [(None, None), (self.sha, None)]
        lc.reconcile_issue(self.issue, [], [self.pr])
        self.assertIn(lc.BETA, api.call_args.kwargs['body'])
        self.assertEqual(api.call_count, 1)
        deployment.side_effect = [(self.sha, 'v1.2.3')]
        lc.reconcile_issue(self.issue, [], [self.pr])
        api.assert_any_call('issues/93/labels/in-beta', 'DELETE')
        api.assert_called_with('issues/93', 'PATCH', state='closed', state_reason='completed')
        self.assertIn('v1.2.3', api.call_args_list[1].kwargs['body'])
        self.assertNotIn('labels/enhancement', str(api.call_args_list))
        api.reset_mock()
        pages.side_effect = [[], [{'event': 'reopened', 'created_at': '2026-12-31'}]]
        lc.reconcile_issue(self.issue, [], [self.pr])
        api.assert_not_called()


if __name__ == '__main__':
    unittest.main()
