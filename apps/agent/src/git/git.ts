import simpleGit, { SimpleGit } from 'simple-git';
import * as path from 'path';
import * as fs from 'fs/promises';
import * as crypto from 'crypto';
import { ErrorCodes, createError } from '@fivem-ai/shared';

export class GitActions {
  private rootPath: string;
  private git: SimpleGit;

  constructor(rootPath: string) {
    this.rootPath = path.resolve(rootPath);
    this.git = simpleGit(this.rootPath);
  }

  /**
   * Check if directory is a git repo
   */
  async isRepo(): Promise<boolean> {
    try {
      const isRepo = await this.git.checkIsRepo();
      return isRepo;
    } catch {
      return false;
    }
  }

  /**
   * Initialize git repo if not exists
   */
  async ensureRepo(): Promise<void> {
    const isRepo = await this.isRepo();
    if (!isRepo) {
      await this.git.init();
      await this.git.addConfig('user.email', 'agent@fivem-ai.dev');
      await this.git.addConfig('user.name', 'FiveM AI Agent');
    }
  }

  /**
   * Create a checkpoint before applying changes
   */
  async checkpoint(changeId: string, message?: string): Promise<{
    changeId: string;
    sha: string;
    branch: string;
  }> {
    await this.ensureRepo();

    try {
      // Add all changes
      await this.git.add('.');

      // Create commit
      const commitMessage = message || `Checkpoint: Change ${changeId}`;
      const result = await this.git.commit(commitMessage);

      const branch = await this.git.revparse(['--abbrev-ref', 'HEAD']);

      return {
        changeId,
        sha: result.commit,
        branch: branch.trim(),
      };
    } catch (error: any) {
      // No changes to commit is okay
      if (error.message?.includes('nothing to commit')) {
        // Get current HEAD
        const sha = await this.git.revparse(['HEAD']);
        const branch = await this.git.revparse(['--abbrev-ref', 'HEAD']);
        
        return {
          changeId,
          sha: sha.trim(),
          branch: branch.trim(),
        };
      }
      
      throw createError(ErrorCodes.GIT_CHECKPOINT_FAILED, error.message);
    }
  }

  /**
   * Rollback to a previous checkpoint
   */
  async rollback(sha: string, expectedFiles: Array<{ path: string; sha256: string }>): Promise<{
    sha: string;
    rolledBackFiles: string[];
    success: boolean;
    error?: string;
    retryable?: boolean;
  }> {
    let mutationStarted = false;
    try {
      if (!/^[0-9a-f]{40,64}$/i.test(sha)) {
        throw new Error('Invalid checkpoint identifier');
      }
      if (!Array.isArray(expectedFiles) || expectedFiles.length === 0) {
        throw new Error('No changed files were provided for restore');
      }

      const head = (await this.git.revparse(['HEAD'])).trim();
      if (head !== sha) {
        throw new Error('This is no longer the latest checkpoint. Restore newer changes first.');
      }

      const expectedByPath = new Map<string, string>();
      const rootRealPath = await fs.realpath(this.rootPath);
      for (const file of expectedFiles) {
        const relativePath = file.path.replace(/\\/g, '/');
        const resolved = path.resolve(this.rootPath, relativePath);
        if (
          !relativePath ||
          path.isAbsolute(relativePath) ||
          relativePath.split('/').some((part) => part === '..' || part.toLowerCase() === '.git') ||
          resolved === this.rootPath ||
          !resolved.startsWith(`${this.rootPath}${path.sep}`) ||
          !/^[0-9a-f]{64}$/i.test(file.sha256) ||
          expectedByPath.has(relativePath)
        ) {
          throw new Error('Invalid or duplicate file in restore request');
        }
        expectedByPath.set(relativePath, file.sha256.toLowerCase());
      }

      const status = await this.git.status();
      for (const entry of status.files) {
        const relativePath = entry.path.replace(/\\/g, '/');
        if (!expectedByPath.has(relativePath)) {
          throw new Error(`Restore stopped because another file changed: ${relativePath}`);
        }
        if (entry.index !== ' ' && entry.index !== '?') {
          throw new Error(`Restore stopped because ${relativePath} has staged changes`);
        }
      }

      // Verify every current file against the exact post-apply content. This
      // prevents a restore from overwriting edits made after the approved change.
      for (const [relativePath, expectedHash] of expectedByPath) {
        const absolutePath = path.resolve(this.rootPath, relativePath);
        const realPath = await fs.realpath(absolutePath);
        if (!realPath.startsWith(`${rootRealPath}${path.sep}`)) {
          throw new Error(`Restore stopped because ${relativePath} resolves outside the server folder`);
        }
        const content = await fs.readFile(absolutePath);
        const actualHash = crypto.createHash('sha256').update(content).digest('hex');
        if (actualHash !== expectedHash) {
          throw new Error(`Restore stopped because ${relativePath} changed after apply`);
        }
      }

      const newFiles: string[] = [];
      for (const relativePath of expectedByPath.keys()) {
        const tracked = await this.git.raw([
          'ls-tree', '-r', '--name-only', '-z', sha, '--', relativePath,
        ]);
        if (!tracked.split('\0').includes(relativePath)) newFiles.push(relativePath);
      }

      // The checkpoint contains the exact pre-apply contents. The checks above
      // guarantee that --hard can only discard this change's known post-image.
      mutationStarted = true;
      await this.git.reset(['--hard', sha]);
      for (const relativePath of newFiles) {
        const absolutePath = path.resolve(this.rootPath, relativePath);
        const realPath = await fs.realpath(absolutePath);
        if (!realPath.startsWith(`${rootRealPath}${path.sep}`)) {
          throw new Error(`Restore stopped because ${relativePath} resolves outside the server folder`);
        }
        await fs.unlink(absolutePath);
      }

      return {
        sha,
        rolledBackFiles: [...expectedByPath.keys()],
        success: true,
      };
    } catch (error: any) {
      if (!mutationStarted) {
        return {
          sha,
          rolledBackFiles: [],
          success: false,
          retryable: true,
          error: error?.message || 'Restore preconditions were not met',
        };
      }
      throw createError(ErrorCodes.GIT_ROLLBACK_FAILED, error.message);
    }
  }

  /**
   * Get current status
   */
  async status(): Promise<{
    isRepo: boolean;
    branch?: string;
    clean?: boolean;
    ahead?: number;
    behind?: number;
  }> {
    const isRepo = await this.isRepo();
    
    if (!isRepo) {
      return { isRepo: false };
    }

    const status = await this.git.status();
    
    return {
      isRepo: true,
      branch: status.current || undefined,
      clean: status.isClean(),
      ahead: status.ahead,
      behind: status.behind,
    };
  }
}
