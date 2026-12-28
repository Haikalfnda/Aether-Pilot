import type { AgentPlanResponse } from '../../shared/types';

const windowsApps = new Map([
  ['notepad', 'notepad'],
  ['kalkulator', 'calc'],
  ['calculator', 'calc'],
  ['calc', 'calc'],
  ['paint', 'mspaint'],
  ['explorer', 'explorer'],
  ['file explorer', 'explorer'],
  ['chrome', 'chrome'],
  ['google chrome', 'chrome'],
  ['edge', 'msedge'],
  ['microsoft edge', 'msedge'],
  ['firefox', 'firefox'],
  ['spotify', 'spotify'],
  ['pengaturan', 'ms-settings:'],
  ['settings', 'ms-settings:'],
  ['vs code', 'code'],
  ['visual studio code', 'code']
]);

const sites = new Map([
  ['youtube', 'https://www.youtube.com/'],
  ['google', 'https://www.google.com/'],
  ['gmail', 'https://mail.google.com/'],
  ['whatsapp web', 'https://web.whatsapp.com/']
]);

// Only complete, unambiguous launch requests. Never pass user text as a program or arguments.
export function quickLaunch(goal: string, platform: NodeJS.Platform): AgentPlanResponse | undefined {
  const match =
    /^(?:(?:tolong|please) )?(?:buka(?:kan)?|jalankan|open|launch) (?:aplikasi )?(.+?)\s*[.!]?$/i.exec(
      goal.trim().replace(/[ \t]+/g, ' ')
    );
  if (!match) return;
  const name = match[1].toLowerCase();
  const app = platform === 'win32' && windowsApps.get(name);
  const url = sites.get(name);
  if (!app && !url) return;
  return {
    thought: 'Perintah langsung',
    statusMessage: `Buka ${match[1]}`,
    action: {
      type: 'plugin_tool',
      pluginId: 'builtin.launcher',
      toolName: app ? 'launch_app' : 'open_url',
      args: app ? { app } : { url }
    },
    riskLevel: 'safe',
    endAfterBatch: true
  };
}
