// Leaving the editor closes the audio context, and the next screen opens a new one
// The built-in sounds have to survive that without a connection
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import hitsoundManager from './hitsoundManager';
import { soundManager } from './soundManager';

// The real settings need a browser
vi.mock('./settingsManager', () => ({ default: { get: () => true } }));

const makeContext = () => ({
  decodeAudioData: vi.fn(() => Promise.resolve({} as AudioBuffer)),
}) as unknown as AudioContext;

const online = () => Promise.resolve(new Response(new ArrayBuffer(8)));
const offline = () => Promise.reject(new TypeError('Failed to fetch'));
const fetchMock = vi.fn<() => Promise<Response>>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  hitsoundManager.defaultHitsounds.clear();
  hitsoundManager.defaultHoldLoops.clear();
  hitsoundManager.clearCustomHitsounds();
  hitsoundManager.audioContext = null;
  hitsoundManager.initialized = false;
  soundManager.dispose();
  soundManager.sounds = {};
});
afterEach(() => vi.unstubAllGlobals());

describe('built-in sounds across audio contexts', () => {
  it('keeps the hitsounds when a new context opens offline', async () => {
    fetchMock.mockImplementation(online);
    await hitsoundManager.initialize(makeContext());
    expect(hitsoundManager.getHitsound('normal', 'hitnormal')).toBeDefined();

    fetchMock.mockImplementation(offline);
    await hitsoundManager.initialize(makeContext());
    expect(hitsoundManager.getHoldLoopSound('normal')).toBeDefined();
    expect(hitsoundManager.getHitsound('normal', 'hitnormal')).toBeDefined();
  });

  it('keeps the effect sounds after dispose', async () => {
    fetchMock.mockImplementation(online);
    await soundManager.init(makeContext());

    soundManager.dispose();
    fetchMock.mockImplementation(offline);
    await soundManager.init(makeContext());
    expect(soundManager.sounds.failsound).toBeDefined();
  });
});
