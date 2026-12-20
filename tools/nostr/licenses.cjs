const fs = require('node:fs');
const packages = ['nostr-tools', '@noble/curves', '@noble/hashes', '@noble/ciphers', '@scure/base'];
const notices = packages.map(name => {
  const dir = `node_modules/${name}`;
  const version = JSON.parse(fs.readFileSync(`${dir}/package.json`)).version;
  const license = ['LICENSE', 'LICENSE.md', 'LICENSE.txt'].find(f => fs.existsSync(`${dir}/${f}`));
  if (!license) throw Error(`Missing license: ${name}`);
  return `${name} ${version}\n${fs.readFileSync(`${dir}/${license}`, 'utf8').trim()}`;
});
fs.appendFileSync('../../js/nostr-vendor.js', `\n/*\n${notices.join('\n\n')}\n*/\n`);
