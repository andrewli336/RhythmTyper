import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installSettingsStorage } from '../../test/storage';
import { effectiveAudioOffsetMs, offsetSeconds } from '../systems/timing/timingOffset';

describe('map offsets', () => {
  let store: Map<string, string>;
  const load = () => { vi.resetModules(); return import('./mapOffsets'); };
  beforeEach(() => { store = installSettingsStorage(); });

  it('keeps each map separate and survives a reload', async () => {
    const first = await load();
    first.setMapOffset('a', -12);
    first.setMapOffset('b', 8);
    const second = await load();
    expect([second.getMapOffset('a'), second.getMapOffset('b'), second.getMapOffset('c')]).toEqual([-12, 8, 0]);
  });

  it('drops a map set back to 0', async () => {
    const { setMapOffset } = await load();
    setMapOffset('a', 5);
    setMapOffset('a', 0);
    expect(store.get('mapOffsets')).toBe('{}');
  });

  it('ignores broken saved data', async () => {
    store.set('mapOffsets', 'not json');
    expect((await load()).getMapOffset('a')).toBe(0);
    store.set('mapOffsets', '{"a":"5","b":7}');
    const { getMapOffset } = await load();
    expect([getMapOffset('a'), getMapOffset('b')]).toEqual([0, 7]);
  });
});

describe('mapOffsetStep', () => {
  it('needs Shift, and takes the main and numpad keys', async () => {
    const { mapOffsetStep } = await import('./mapOffsets');
    const step = (key: string, shiftKey = true) => mapOffsetStep({ key, shiftKey });
    expect([step('_'), step('-'), step('+')]).toEqual([-1, -1, 1]);
    expect([step('-', false), step('=', false), step('+', false), step('a')]).toEqual([0, 0, 0, 0]);
  });
});

describe('effectiveAudioOffsetMs', () => {
  it('adds the map offset to the audio offset', () => {
    expect(effectiveAudioOffsetMs(20, -5)).toBe(15);
  });

  it('scales only the audio offset with the playback rate', () => {
    expect(offsetSeconds(effectiveAudioOffsetMs(20, 30, 1.5), 1.5)).toBeCloseTo(0.06);
  });
});
