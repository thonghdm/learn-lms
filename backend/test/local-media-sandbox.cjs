const { mkdtemp, rm } = require('node:fs/promises');
const { basename, dirname, join, resolve } = require('node:path');
const { tmpdir } = require('node:os');

async function createLocalMediaSandbox() {
  const root = resolve(tmpdir());
  const prefix = 'lets-learn-media-';
  const directory = await mkdtemp(join(root, prefix));
  return {
    directory,
    async cleanup() {
      const target = resolve(directory);
      if (dirname(target) !== root || !basename(target).startsWith(prefix))
        throw new Error('Refusing to remove an unexpected media sandbox path');
      await rm(target, { recursive: true, force: true });
    },
  };
}
module.exports = { createLocalMediaSandbox };
