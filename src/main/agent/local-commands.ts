import os from 'node:os';
import path from 'node:path';

export type LocalCommand =
  | { kind: 'scroll'; deltaY: number; label: string }
  | { kind: 'open_app'; app: string; label: string }
  | { kind: 'open_folder'; folderPath: string; label: string }
  | { kind: 'open_url'; url: string; label: string }
  | { kind: 'key'; keys: string[]; label: string }
  | { kind: 'type'; text: string; label: string }
  | { kind: 'label'; text: string }
  | { kind: 'show_numbers' }
  | { kind: 'clear_overlay' }
  | { kind: 'click_number'; index: number; button: 'left' | 'right'; double: boolean }
  | { kind: 'point_control'; query: string }
  | { kind: 'save_workflow'; name: string; steps: string[] }
  | { kind: 'run_workflow'; name: string };

const FOLDER_ALIASES: Record<string, string> = {
  desktop: 'Desktop',
  downloads: 'Downloads',
  download: 'Downloads',
  unduhan: 'Downloads',
  documents: 'Documents',
  document: 'Documents',
  dokumen: 'Documents',
  pictures: 'Pictures',
  picture: 'Pictures',
  gambar: 'Pictures',
  videos: 'Videos',
  video: 'Videos'
};

const APP_ALIASES: Record<string, { win: string; mac: string; linux: string; label: string }> = {
  calculator: { win: 'calc', mac: 'Calculator', linux: 'gnome-calculator', label: 'Calculator' },
  kalkulator: { win: 'calc', mac: 'Calculator', linux: 'gnome-calculator', label: 'Calculator' },
  calc: { win: 'calc', mac: 'Calculator', linux: 'gnome-calculator', label: 'Calculator' },
  notepad: { win: 'notepad', mac: 'TextEdit', linux: 'gedit', label: 'Notepad' },
  notes: { win: 'notepad', mac: 'Notes', linux: 'gedit', label: 'Notes' },
  catatan: { win: 'notepad', mac: 'Notes', linux: 'gedit', label: 'Notepad' },
  files: { win: 'explorer', mac: 'Finder', linux: 'nautilus', label: 'File Explorer' },
  explorer: { win: 'explorer', mac: 'Finder', linux: 'nautilus', label: 'File Explorer' },
  'file explorer': { win: 'explorer', mac: 'Finder', linux: 'nautilus', label: 'File Explorer' },
  berkas: { win: 'explorer', mac: 'Finder', linux: 'nautilus', label: 'File Explorer' },
  chrome: { win: 'chrome', mac: 'Google Chrome', linux: 'google-chrome', label: 'Chrome' },
  'google chrome': { win: 'chrome', mac: 'Google Chrome', linux: 'google-chrome', label: 'Chrome' },
  edge: { win: 'msedge', mac: 'Microsoft Edge', linux: 'microsoft-edge', label: 'Edge' },
  settings: { win: 'ms-settings:', mac: 'System Settings', linux: 'gnome-control-center', label: 'Settings' },
  pengaturan: { win: 'ms-settings:', mac: 'System Settings', linux: 'gnome-control-center', label: 'Settings' },
  spotify: { win: 'spotify:', mac: 'Spotify', linux: 'spotify', label: 'Spotify' },
  discord: { win: 'discord:', mac: 'Discord', linux: 'discord', label: 'Discord' },
  vscode: { win: 'code', mac: 'Visual Studio Code', linux: 'code', label: 'VS Code' },
  'vs code': { win: 'code', mac: 'Visual Studio Code', linux: 'code', label: 'VS Code' },
  paint: { win: 'mspaint', mac: 'Preview', linux: 'gimp', label: 'Paint' },
  terminal: { win: 'wt', mac: 'Terminal', linux: 'x-terminal-emulator', label: 'Terminal' }
};

function primaryMod(platform: NodeJS.Platform): string {
  return platform === 'darwin' ? 'Cmd' : 'Ctrl';
}

function resolveShortcutTable(platform: NodeJS.Platform): Record<string, { keys: string[]; label: string }> {
  const mod = primaryMod(platform);
  return {
    copy: { keys: [mod, 'C'], label: 'Copy' },
    salin: { keys: [mod, 'C'], label: 'Salin' },
    paste: { keys: [mod, 'V'], label: 'Paste' },
    tempel: { keys: [mod, 'V'], label: 'Tempel' },
    cut: { keys: [mod, 'X'], label: 'Cut' },
    potong: { keys: [mod, 'X'], label: 'Potong' },
    undo: { keys: [mod, 'Z'], label: 'Undo' },
    urungkan: { keys: [mod, 'Z'], label: 'Undo' },
    redo: { keys: [mod, 'Y'], label: 'Redo' },
    'select all': { keys: [mod, 'A'], label: 'Select All' },
    'pilih semua': { keys: [mod, 'A'], label: 'Pilih Semua' },
    save: { keys: [mod, 'S'], label: 'Save' },
    simpan: { keys: [mod, 'S'], label: 'Simpan' },
    'new tab': { keys: [mod, 'T'], label: 'New Tab' },
    'tab baru': { keys: [mod, 'T'], label: 'Tab Baru' },
    'close tab': { keys: [mod, 'W'], label: 'Close Tab' },
    'tutup tab': { keys: [mod, 'W'], label: 'Tutup Tab' },
    'next tab': { keys: ['Ctrl', 'Tab'], label: 'Next Tab' },
    'tab berikutnya': { keys: ['Ctrl', 'Tab'], label: 'Tab Berikutnya' },
    'previous tab': { keys: ['Ctrl', 'Shift', 'Tab'], label: 'Previous Tab' },
    'tab sebelumnya': { keys: ['Ctrl', 'Shift', 'Tab'], label: 'Tab Sebelumnya' },
    refresh: { keys: [mod, 'R'], label: 'Refresh' },
    reload: { keys: [mod, 'R'], label: 'Reload' },
    'muat ulang': { keys: [mod, 'R'], label: 'Muat Ulang' },
    'zoom in': { keys: [mod, 'Plus'], label: 'Zoom In' },
    perbesar: { keys: [mod, 'Plus'], label: 'Perbesar' },
    'zoom out': { keys: [mod, 'Minus'], label: 'Zoom Out' },
    perkecil: { keys: [mod, 'Minus'], label: 'Perkecil' },
    find: { keys: [mod, 'F'], label: 'Find' },
    bold: { keys: [mod, 'B'], label: 'Bold' },
    'bold the selection': { keys: [mod, 'B'], label: 'Bold' },
    italic: { keys: [mod, 'I'], label: 'Italic' },
    back: { keys: ['Alt', 'Left'], label: 'Back' },
    kembali: { keys: ['Alt', 'Left'], label: 'Kembali' },
    forward: { keys: ['Alt', 'Right'], label: 'Forward' },
    'switch window': { keys: ['Alt', 'Tab'], label: 'Switch Window' },
    'ganti jendela': { keys: ['Alt', 'Tab'], label: 'Ganti Jendela' }
  };
}

let lastScrollDelta = -360;
let lastScrollAt = 0;

/**
 * OpenSky-style zero-latency local command matcher (English + Indonesian).
 * Executes instant desktop navigation, app launch, UIA numbers, labels, and shortcuts in <10ms with ZERO AI tokens.
 */
export function matchLocalCommand(
  rawInput: string,
  platform: NodeJS.Platform = process.platform
): LocalCommand | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  const cleaned = trimmed.replace(/[.!?。]+$/u, '').trim();
  const lower = cleaned.toLowerCase();

  // 1. Direct type / ketik
  const typeMatch = /^(?:type|ketik)\s+([\s\S]+)$/i.exec(trimmed);
  if (typeMatch?.[1]?.trim()) {
    return { kind: 'type', text: typeMatch[1], label: `Type "${typeMatch[1].slice(0, 32)}"` };
  }

  // 2. Direct HUD label / tandai
  const labelMatch = /^(?:label|tandai)\s+([\s\S]+)$/i.exec(cleaned);
  if (labelMatch?.[1]?.trim()) {
    return { kind: 'label', text: labelMatch[1].trim() };
  }

  // 3. UIA numbered overlay ("show numbers" / "tampilkan nomor")
  if (/^(?:show numbers|numbers|tampilkan nomor|lihat nomor|nomor)$/i.test(lower)) {
    return { kind: 'show_numbers' };
  }
  if (/^(?:hide numbers|clear|clear overlay|hapus tanda|bersihkan)$/i.test(lower)) {
    return { kind: 'clear_overlay' };
  }

  // 4. Click numbered control ("click 2", "klik 3", "double click 4", "right click 1")
  const numClick = /^(?:(double|right)\s+)?(?:click|klik)\s+#?(\d+)$/i.exec(lower);
  if (numClick) {
    const mod = (numClick[1] || '').toLowerCase();
    return {
      kind: 'click_number',
      index: Number(numClick[2]),
      button: mod === 'right' ? 'right' : 'left',
      double: mod === 'double'
    };
  }

  // 5. Point to named control via UIA ("point to Save", "tunjuk tombol Search")
  const pointMatch = /^(?:point to|tunjuk|tunjukkan)\s+(?:the\s+|tombol\s+)?(.+?)(?:\s+button)?$/i.exec(cleaned);
  if (pointMatch?.[1]?.trim()) {
    return { kind: 'point_control', query: pointMatch[1].trim() };
  }

  // 6. Workflows ("save workflow morning: open browser; open notepad" / "run workflow morning")
  const saveWf = /^(?:save workflow|simpan workflow)\s+([^:]+):\s*(.+)$/i.exec(cleaned);
  if (saveWf) {
    const steps = saveWf[2]
      .split(/[;\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (steps.length > 0) {
      return { kind: 'save_workflow', name: saveWf[1].trim(), steps };
    }
  }
  const runWf = /^(?:run workflow|jalankan workflow)\s+(.+)$/i.exec(cleaned);
  if (runWf?.[1]?.trim()) {
    return { kind: 'run_workflow', name: runWf[1].trim() };
  }

  // 7. Scroll commands + follow-up "a little more" / "lagi" within 15s
  if (
    /^(?:a little more|more|lagi|sedikit lagi)$/i.test(lower) &&
    Date.now() - lastScrollAt < 15000
  ) {
    lastScrollAt = Date.now();
    return { kind: 'scroll', deltaY: lastScrollDelta, label: 'Scroll more' };
  }
  const scrollMatch =
    /^(?:scroll|gulir)(?:\s+ke)?\s+(down|up|bawah|atas)(?:\s+(a bit|sedikit|\d+))?$/i.exec(lower);
  if (scrollMatch) {
    const dir = scrollMatch[1].toLowerCase();
    const isUp = dir === 'up' || dir === 'atas';
    const amtRaw = scrollMatch[2]?.toLowerCase();
    const magnitude =
      amtRaw === 'a bit' || amtRaw === 'sedikit'
        ? 220
        : amtRaw && /^\d+$/.test(amtRaw)
          ? Math.max(80, Math.min(2400, Number(amtRaw)))
          : 440;
    const deltaY = isUp ? magnitude : -magnitude;
    lastScrollDelta = deltaY;
    lastScrollAt = Date.now();
    return {
      kind: 'scroll',
      deltaY,
      label: isUp ? `Scroll up (${magnitude})` : `Scroll down (${magnitude})`
    };
  }

  // 8. Open browser / URL / folder / app (only exact single-target opens so complex requests like "buka youtube dan cari lofi" go to AI!)
  const openMatch =
    /^(?:open|buka)(?:\s+up)?(?:\s+(?:my|the|aplikasi|folder))?\s+([a-z0-9 .:\/_-]+?)(?:\s+(?:app|folder))?$/i.exec(
      lower
    );
  if (openMatch) {
    const target = openMatch[1].trim();
    if (target === 'browser' || target === 'web browser') {
      return { kind: 'open_url', url: 'https://www.google.com', label: 'Open Browser' };
    }
    if (target in FOLDER_ALIASES) {
      const folderName = FOLDER_ALIASES[target];
      return {
        kind: 'open_folder',
        folderPath: path.join(os.homedir(), folderName),
        label: `Open ${folderName}`
      };
    }
    if (target in APP_ALIASES) {
      const entry = APP_ALIASES[target];
      const cmd =
        platform === 'win32' ? entry.win : platform === 'darwin' ? entry.mac : entry.linux;
      return { kind: 'open_app', app: cmd, label: `Open ${entry.label}` };
    }
  }

  // 9. Exact OS shortcut phrases
  const shortcuts = resolveShortcutTable(platform);
  if (lower in shortcuts) {
    const s = shortcuts[lower];
    return { kind: 'key', keys: s.keys, label: s.label };
  }

  // 10. Explicit key chord ("press ctrl+c", "tekan enter")
  const pressMatch = /^(?:press|tekan)\s+([a-z0-9 +\-]+)$/i.exec(lower);
  if (pressMatch) {
    const keys = pressMatch[1]
      .replace(/\s*\+\s*/g, '+')
      .split(/[+\s]+/)
      .map((k) => k.trim())
      .filter(Boolean);
    if (keys.length > 0 && keys.length <= 4) {
      return { kind: 'key', keys, label: `Press ${keys.join(' + ')}` };
    }
  }

  return null;
}
