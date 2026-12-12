import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import simpleGit from 'simple-git';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { GitActions } from './git';

describe('GitActions.rollback', () => {
  let root: string;
  let checkpointSha: string;
  let originalContent: string;
  const targetPath = 'resources/shop/config.lua';
  const appliedContent = 'local discount = 0.2\n';

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'noxes-restore-'));
    const git = simpleGit(root);
    await git.init();
    await git.addConfig('user.name', 'NOXES Test');
    await git.addConfig('user.email', 'noxes-test@example.invalid');
    await git.addConfig('core.autocrlf', 'false');
    await fs.mkdir(path.dirname(path.join(root, targetPath)), { recursive: true });
    originalContent = 'local discount = 0\n';
    await fs.writeFile(path.join(root, targetPath), originalContent);
    await git.add(targetPath);
    await git.commit('baseline');
    checkpointSha = (await git.revparse(['HEAD'])).trim();
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('restores only the expected applied file to its checkpoint content', async () => {
    await fs.writeFile(path.join(root, targetPath), appliedContent);
    const sha256 = crypto.createHash('sha256').update(appliedContent).digest('hex');

    const result = await new GitActions(root).rollback(checkpointSha, [{ path: targetPath, sha256 }]);

    expect(result.success).toBe(true);
    expect(result.rolledBackFiles).toEqual([targetPath]);
    expect(await fs.readFile(path.join(root, targetPath), 'utf-8')).toBe(originalContent);
  });

  it('refuses to reset if another workspace file changed', async () => {
    await fs.writeFile(path.join(root, targetPath), appliedContent);
    await fs.writeFile(path.join(root, 'other.lua'), 'keep me\n');
    const sha256 = crypto.createHash('sha256').update(appliedContent).digest('hex');

    const result = await new GitActions(root).rollback(checkpointSha, [{ path: targetPath, sha256 }]);
    expect(result).toMatchObject({ success: false, retryable: true });
    expect(result.error).toContain('another file changed');
    expect(await fs.readFile(path.join(root, targetPath), 'utf-8')).toBe(appliedContent);
    expect(await fs.readFile(path.join(root, 'other.lua'), 'utf-8')).toBe('keep me\n');
  });

  it('refuses to overwrite later edits to the applied file', async () => {
    await fs.writeFile(path.join(root, targetPath), 'edited after apply\n');
    const oldAppliedHash = crypto.createHash('sha256').update(appliedContent).digest('hex');

    const result = await new GitActions(root).rollback(checkpointSha, [{ path: targetPath, sha256: oldAppliedHash }]);
    expect(result).toMatchObject({ success: false, retryable: true });
    expect(result.error).toContain('changed after apply');
    expect(await fs.readFile(path.join(root, targetPath), 'utf-8')).toBe('edited after apply\n');
  });

  it('refuses to discard staged edits even when the working file matches the applied diff', async () => {
    const git = simpleGit(root);
    await fs.writeFile(path.join(root, targetPath), 'staged user edit\n');
    await git.add(targetPath);
    await fs.writeFile(path.join(root, targetPath), appliedContent);
    const sha256 = crypto.createHash('sha256').update(appliedContent).digest('hex');

    const result = await new GitActions(root).rollback(checkpointSha, [{ path: targetPath, sha256 }]);
    expect(result).toMatchObject({ success: false, retryable: true });
    expect(result.error).toContain('staged changes');
    expect(await fs.readFile(path.join(root, targetPath), 'utf-8')).toBe(appliedContent);
  });

  it('removes a newly added file after verifying its applied content', async () => {
    const newPath = 'resources/shop/new.lua';
    await fs.writeFile(path.join(root, newPath), appliedContent);
    const sha256 = crypto.createHash('sha256').update(appliedContent).digest('hex');

    await new GitActions(root).rollback(checkpointSha, [{ path: newPath, sha256 }]);

    await expect(fs.access(path.join(root, newPath))).rejects.toMatchObject({ code: 'ENOENT' });
  });
});
