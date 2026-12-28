import { beforeEach, describe, expect, it, vi } from 'vitest';
import { captureScreen, matchScreenSource } from '../src/main/screen-capture';

const { getSources } = vi.hoisted(() => ({ getSources: vi.fn() }));
vi.mock('electron', () => {
  const displays = [11, 22].map((id) => ({
    id,
    scaleFactor: 1,
    bounds: { x: 0, y: 0, width: 1600, height: 900 }
  }));
  return {
    desktopCapturer: { getSources },
    screen: { getAllDisplays: () => displays, getPrimaryDisplay: () => displays[0] }
  };
});

function thumbnail(id: number, empty = false) {
  return {
    display_id: String(id),
    thumbnail: {
      isEmpty: () => empty,
      getSize: () => ({ width: 1024, height: 576 }),
      toJPEG: () => Buffer.from(String(id))
    }
  };
}

describe('Screen capture', () => {
  beforeEach(() => getSources.mockReset());

  it('never substitutes an unnamed or unrelated monitor', () => {
    expect(matchScreenSource([{ display_id: '' }], 22)).toBeUndefined();
    expect(matchScreenSource([thumbnail(11)], 22)).toBeUndefined();
  });

  it('rejects disconnected monitors before requesting pixels', async () => {
    await expect(captureScreen(99)).rejects.toThrow('tidak terhubung');
    expect(getSources).not.toHaveBeenCalled();
  });

  it('keeps simultaneous captures on separate displays independent', async () => {
    getSources.mockResolvedValue([thumbnail(11), thumbnail(22)]);
    const frames = await Promise.all([captureScreen(22), captureScreen(11)]);
    expect(frames.map((s) => s.display.id)).toEqual([22, 11]);
    expect(frames.map((s) => Buffer.from(s.base64Jpeg, 'base64').toString())).toEqual(['22', '11']);
    expect(getSources).toHaveBeenCalledWith(
      expect.objectContaining({
        thumbnailSize: { width: 1024, height: 576 }
      })
    );
  });

  it('rejects an empty thumbnail', async () => {
    getSources.mockResolvedValue([thumbnail(11, true)]);
    await expect(captureScreen()).rejects.toThrow('Layar tidak tersedia');
  });
});
