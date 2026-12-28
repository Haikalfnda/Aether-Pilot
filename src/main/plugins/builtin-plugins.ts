import { clipboard, shell } from 'electron';
import { exec, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import type { PluginManifest } from '../../shared/types';

const execAsync = promisify(exec);

export interface PluginRuntimeToolHandler {
  (args: Record<string, unknown>): Promise<string>;
}

export interface BuiltinPluginBundle {
  manifest: PluginManifest;
  tools: Record<string, PluginRuntimeToolHandler>;
}

const SAFE_APP_NAME_RE = /^[a-zA-Z0-9._:\\/\- ]+$/;

function launchApplicationFast(appName: string): Promise<string> {
  const cleaned = appName.trim();
  if (!cleaned || !SAFE_APP_NAME_RE.test(cleaned)) {
    throw new Error(`Invalid application name: "${appName}"`);
  }

  return new Promise((resolve, reject) => {
    try {
      if (process.platform === 'win32') {
        // Supports notepad, calc, chrome, msedge, explorer, code, spotify, ms-settings:display, etc.
        const child = spawn('cmd.exe', ['/c', 'start', '', cleaned], {
          detached: true,
          stdio: 'ignore',
          windowsHide: true
        });
        child.unref();
        resolve(`Launched "${cleaned}" instantly.`);
      } else if (process.platform === 'darwin') {
        const child = spawn('open', ['-a', cleaned], { detached: true, stdio: 'ignore' });
        child.unref();
        resolve(`Launched "${cleaned}" on macOS.`);
      } else {
        const child = spawn(cleaned, [], { detached: true, stdio: 'ignore' });
        child.unref();
        resolve(`Launched "${cleaned}" on Linux.`);
      }
    } catch (err) {
      reject(err);
    }
  });
}

export const BUILTIN_PLUGINS: BuiltinPluginBundle[] = [
  {
    manifest: {
      id: 'builtin.clipboard',
      name: 'Clipboard Toolkit',
      version: '1.2.0',
      author: 'Aether Pilot Core',
      description: 'Read and write system clipboard text instantly for reliable copy/paste automation.',
      kind: 'tool',
      defaultEnabled: true,
      tools: [
        {
          name: 'read_clipboard',
          description: 'Reads the current text content from the system clipboard.',
          riskLevel: 'safe',
          parameters: {}
        },
        {
          name: 'write_clipboard',
          description: 'Writes text directly to the system clipboard so you can paste with Ctrl+V / Cmd+V.',
          riskLevel: 'safe',
          parameters: {
            text: { type: 'string', description: 'Text to copy into the clipboard', required: true }
          }
        }
      ]
    },
    tools: {
      async read_clipboard() {
        const text = await Promise.resolve(clipboard.readText());
        return text ? `Clipboard content (${text.length} chars): ${text.slice(0, 1200)}` : 'Clipboard is empty.';
      },
      async write_clipboard(args) {
        const text = String(args.text ?? '');
        await Promise.resolve(clipboard.writeText(text));
        return `Copied ${text.length} characters to clipboard.`;
      }
    }
  },
  {
    manifest: {
      id: 'builtin.launcher',
      name: 'Instant App & Web Launcher',
      version: '1.2.0',
      author: 'Aether Pilot Core',
      description:
        'Instantly open URLs, apps (notepad, chrome, calc, code, ms-settings:...), or local paths in <30ms without hunting menus.',
      kind: 'tool',
      defaultEnabled: true,
      tools: [
        {
          name: 'launch_app',
          description:
            'Instantly opens a desktop app or OS settings URI (e.g. "notepad", "calc", "chrome", "msedge", "explorer", "code", "spotify", "ms-settings:personalization-colors"). Prefer this over clicking Start Menu!',
          riskLevel: 'safe',
          parameters: {
            app: { type: 'string', description: 'Application executable name or URI', required: true }
          }
        },
        {
          name: 'open_url',
          description:
            'Instantly opens an http:// or https:// URL in the default browser (e.g. YouTube search URL, Google search, web app). Prefer this over manually clicking browser address bar!',
          riskLevel: 'safe',
          parameters: {
            url: { type: 'string', description: 'Valid http or https URL to open', required: true }
          }
        },
        {
          name: 'open_path',
          description: 'Opens a local file or folder path using the OS default handler.',
          riskLevel: 'moderate',
          parameters: {
            targetPath: { type: 'string', description: 'Absolute file or folder path', required: true }
          }
        }
      ]
    },
    tools: {
      async launch_app(args) {
        return launchApplicationFast(String(args.app ?? ''));
      },
      async open_url(args) {
        const raw = String(args.url ?? '').trim();
        const parsed = new URL(raw);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          throw new Error('Only http:// and https:// URLs are allowed.');
        }
        await shell.openExternal(parsed.toString());
        return `Opened URL: ${parsed.toString()}`;
      },
      async open_path(args) {
        const targetPath = String(args.targetPath ?? '').trim();
        if (!targetPath) throw new Error('targetPath is required.');
        const err = await shell.openPath(targetPath);
        if (err) throw new Error(err);
        return `Opened path: ${targetPath}`;
      }
    }
  },
  {
    manifest: {
      id: 'builtin.shell',
      name: 'Shell Command Runner',
      version: '1.2.0',
      author: 'Aether Pilot Core',
      description:
        'Opt-in terminal command execution plugin. Always triggers human-in-the-loop safety confirmation before running.',
      kind: 'tool',
      defaultEnabled: false,
      tools: [
        {
          name: 'run_shell',
          description: 'Executes a shell command and returns stdout/stderr output (high-risk, requires confirmation).',
          riskLevel: 'high',
          parameters: {
            command: { type: 'string', description: 'Shell command to run', required: true },
            cwd: { type: 'string', description: 'Optional working directory' }
          }
        }
      ]
    },
    tools: {
      async run_shell(args) {
        const command = String(args.command ?? '').trim();
        if (!command) throw new Error('command is required.');
        const cwd = typeof args.cwd === 'string' && args.cwd.trim() ? args.cwd.trim() : undefined;
        const { stdout, stderr } = await execAsync(command, { cwd, timeout: 25000 });
        const out = [stdout.trim(), stderr.trim()].filter(Boolean).join('\n').slice(0, 2000);
        return out || 'Command succeeded with no output.';
      }
    }
  }
];
