import { describe, expect, it } from 'vitest';
import { matchLocalCommand } from '../src/main/agent/local-commands';

describe('matchLocalCommand (OpenSky-style instant zero-AI commands)', () => {
  it('matches scroll commands in English and Indonesian plus follow-up', () => {
    expect(matchLocalCommand('scroll down')).toEqual({
      kind: 'scroll',
      deltaY: -440,
      label: 'Scroll down (440)'
    });
    expect(matchLocalCommand('gulir ke atas 600')).toEqual({
      kind: 'scroll',
      deltaY: 600,
      label: 'Scroll up (600)'
    });
    expect(matchLocalCommand('a little more')?.kind).toBe('scroll');
  });

  it('matches instant apps, folders, and shortcuts without calling AI', () => {
    const calc = matchLocalCommand('buka kalkulator', 'win32');
    expect(calc).toEqual({ kind: 'open_app', app: 'calc', label: 'Open Calculator' });

    const dl = matchLocalCommand('open downloads', 'win32');
    expect(dl?.kind).toBe('open_folder');

    const tab = matchLocalCommand('next tab', 'win32');
    expect(tab).toEqual({ kind: 'key', keys: ['Ctrl', 'Tab'], label: 'Next Tab' });
  });

  it('matches UIA show numbers, click N, point to control, and workflows', () => {
    expect(matchLocalCommand('show numbers')).toEqual({ kind: 'show_numbers' });
    expect(matchLocalCommand('klik 4')).toEqual({
      kind: 'click_number',
      index: 4,
      button: 'left',
      double: false
    });
    expect(matchLocalCommand('point to Search button')).toEqual({
      kind: 'point_control',
      query: 'Search'
    });
    expect(matchLocalCommand('save workflow demo: open notepad; type hello')).toEqual({
      kind: 'save_workflow',
      name: 'demo',
      steps: ['open notepad', 'type hello']
    });
  });

  it('leaves multi-step natural language goals for the AI engine', () => {
    expect(matchLocalCommand('Buka YouTube dan cari lagu lofi hip hop')).toBeNull();
    expect(matchLocalCommand('Help me format this spreadsheet column')).toBeNull();
  });
});
