'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Keep diagnostics independent: a crashed renderer must not hide the assertion.
module.exports = async function capture(send, evaluate, exceptions, error) {
  const dir = process.env.BROWSER_ARTIFACT_DIR;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  const report = { commit: process.env.GITHUB_SHA, error: error.stack, exceptions };
  const save = () => fs.writeFileSync(path.join(dir, 'failure.json'), JSON.stringify(report, null, 2));
  save();
  await Promise.allSettled([
    evaluate(`({
      viewport: [innerWidth, innerHeight], camera: inputOpts.cameraMode,
      lock: lockedTargetId, details: document.body.classList.contains('touch-details'),
      player: playerPlane?.pos, targets: planes.map(p => ({id:p.id, alive:p.alive, pos:p.pos}))
    })`).then(state => { report.state = state; save(); }),
    send('Page.captureScreenshot').then(({ data }) =>
      fs.writeFileSync(path.join(dir, 'failure.png'), Buffer.from(data, 'base64')))
  ]);
};
