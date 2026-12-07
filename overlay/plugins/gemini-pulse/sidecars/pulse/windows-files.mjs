import { execFile } from 'node:child_process';
import { realpathSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

const drivePath = /^[a-zA-Z]:[\\/][^<>:"|?*\x00-\x1f]+$/;
const viewable = new Set(['.txt', '.md', '.csv', '.json', '.yaml', '.yml', '.log', '.pdf', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp', '.mp4', '.mp3', '.wav', '.docx', '.xlsx', '.pptx']);

export function validateWindowsPath(candidate) {
  if (process.platform !== 'win32' || !drivePath.test(candidate)) return '';
  try {
    const resolved = realpathSync.native(candidate);
    return drivePath.test(resolved) ? resolved : '';
  } catch {
    return '';
  }
}

export function openWindowsFile(action, targetPath) {
  return new Promise((resolve) => {
    if (!targetPath) return resolve({ ok: false, error: 'path_not_found' });
    const isDir = statSync(targetPath, { throwIfNoEntry: false })?.isDirectory();
    const windows = process.env.SystemRoot || 'C:\\Windows';
    const explorer = join(windows, 'explorer.exe');
    if (action === 'reveal' || isDir) {
      execFile(explorer, isDir ? [targetPath] : ['/select,' + targetPath], () => resolve({ ok: true, path: targetPath }));
      return;
    }
    if (!viewable.has(extname(targetPath).toLowerCase())) {
      return resolve({ ok: false, error: 'reveal_only', path: targetPath });
    }
    const program = action === 'open-with' ? join(windows, 'System32', 'rundll32.exe') : explorer;
    const args = action === 'open-with' ? ['shell32.dll,OpenAs_RunDLL', targetPath] : [targetPath];
    execFile(program, args, () => resolve({ ok: true, path: targetPath }));
  });
}
