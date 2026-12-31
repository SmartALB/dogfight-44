import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import beta


class BetaTests(unittest.TestCase):
    sha = '1' * 40

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        repo = Path(__file__).resolve().parents[2]
        for name in ('index.html', 'sw.js', 'three.min.js'):
            shutil.copyfile(repo / name, self.folder / name)
        for name in ('js', 'css'):
            shutil.copytree(repo / name, self.folder / name)
        beta.stage(self.folder, self.sha)

    def test_versioned_offline_assets(self):
        page = (self.folder / 'index.html').read_text()
        worker = (self.folder / 'sw.js').read_text()
        self.assertIn('BETA · 11111111', page)
        self.assertIn('beta-' + self.sha, worker)
        self.assertFalse(beta.ASSET.findall(page))
        for name in ('js/models.js', 'css/style.css', 'three.min.js'):
            link = './' + name + '?v=' + self.sha
            self.assertIn(link, page)
            self.assertIn(link, worker)

    @patch.object(beta.time, 'sleep')
    @patch.object(beta, 'matches')
    def test_stale_page_then_stale_script(self, matches, sleep):
        seen = []

        def available(pair):
            remote, path = pair
            seen.append(remote)
            return (remote != beta.BASE and path.name != 'models.js') or seen.count(remote) > 1

        matches.side_effect = available
        message = beta.verify(self.folder, self.sha)
        self.assertIn(beta.BASE + '?v=' + self.sha, message)
        self.assertEqual(seen.count(beta.BASE), 3)
        self.assertEqual(seen.count(beta.BASE + 'js/models.js?v=' + self.sha), 2)
        self.assertEqual(seen.count(beta.BASE + 'sw.js'), 1)
        self.assertEqual(sleep.call_count, 2)

    @patch.object(beta, 'matches', return_value=False)
    def test_stale_gateway_fails(self, matches):
        with self.assertRaises(TimeoutError):
            beta.verify(self.folder, self.sha, timeout=0)


if __name__ == '__main__':
    unittest.main()
