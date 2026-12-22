import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import JSZip from 'jszip';
import { RtmParser } from './rtmParser';
import { calculateDifficultyStats } from './difficultyStats';
import { partsFromParsed } from './mapParts';
import { toArchiveTimes } from './rtmRebuild';
import { ZIP_LIMITS } from '../../../../shared/zipValidator';

// Raw file JSON, since the tests also write broken fields
type Raw = Record<string, unknown>;

// The parser logs every failure bare before rethrowing it, so keep the run quiet
beforeAll(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterAll(() => vi.restoreAllMocks());

const parser = new RtmParser();

const baseMeta = (overrides: Raw = {}): Raw => ({
  mapsetId: 'set1',
  songName: 'Song',
  artistName: 'Artist',
  audioFile: 'song.mp3',
  backgroundFiles: ['bg.jpg'],
  difficulties: [{ filename: 'easy.json' }],
  ...overrides,
});

const diff = (overrides: Raw = {}): Raw => ({
  mapsetId: 'set1',
  diffId: 'd-easy',
  name: 'Easy',
  overallDifficulty: 5,
  notes: [],
  typingSections: [],
  ...overrides,
});

// Builds an .rtm in memory: meta.json, the difficulty JSONs, and any extra files
interface RtmContents {
  meta?: Raw;
  diffs?: Record<string, Raw | string>;
  // null leaves out a default file
  files?: Record<string, string | null>;
  prefix?: string;
}

const buildRtm = async ({ meta = baseMeta(), diffs = { 'easy.json': diff() }, files = {}, prefix = '' }: RtmContents = {}) => {
  const zip = new JSZip();
  zip.file(`${prefix}meta.json`, JSON.stringify(meta));
  for (const [name, data] of Object.entries(diffs)) {
    zip.file(`${prefix}${name}`, typeof data === 'string' ? data : JSON.stringify(data));
  }
  const defaults = { 'song.mp3': 'AUDIO', 'bg.jpg': 'IMAGE' };
  for (const [name, data] of Object.entries({ ...defaults, ...files })) {
    if (data !== null) zip.file(`${prefix}${name}`, data);
  }
  return zip.generateAsync({ type: 'arraybuffer' });
};

const parse = async (opts?: RtmContents) => parser.parseRtmFile(await buildRtm(opts));

describe('parseRtmFile: input checks', () => {
  it('rejects an empty buffer', async () => {
    await expect(parser.parseRtmFile(new ArrayBuffer(0))).rejects.toThrow(/empty/);
  });

  it('rejects a file too small to be a zip', async () => {
    await expect(parser.parseRtmFile(new ArrayBuffer(50))).rejects.toThrow(/too small/);
  });

  it('rejects data without the PK signature', async () => {
    await expect(parser.parseRtmFile(new ArrayBuffer(200))).rejects.toThrow(/PK signature/);
  });

  it('rejects an unsupported input type', async () => {
    await expect(parser.parseRtmFile({} as Blob)).rejects.toThrow(/Invalid input data type/);
  });

  it('accepts a Blob as well as an ArrayBuffer', async () => {
    const buf = await buildRtm();
    const result = await parser.parseRtmFile(new Blob([buf]));
    expect(result.mapsetId).toBe('set1');
  });

  it('parses an open archive exactly as it parses that archive written out', async () => {
    // This is how the editor opens a stored map (rtmRebuild.buildRtmArchive)
    const zip = new JSZip();
    zip.file('meta.json', JSON.stringify(baseMeta()));
    zip.file('easy.json', JSON.stringify(diff({
      notes: [{ type: 'tap', key: 'a', startTime: 1000 }, { type: 'hold', key: 's', startTime: 2000, endTime: 2500 }],
    })));
    zip.file('song.mp3', 'AUDIO');
    zip.file('bg.jpg', 'IMAGE');

    const open = await parser.parseRtmFile(zip);
    const written = await parser.parseRtmFile(await zip.generateAsync({ type: 'arraybuffer' }));
    expect(open.difficulties).toEqual(written.difficulties);
    expect(open.difficulties[0].notes.map(n => n.startTime)).toEqual([1, 2]);
    expect(open.audioFile.name).toBe(written.audioFile.name);
    expect(open.audioFile.size).toBe(written.audioFile.size);
  });
});

describe('a stored map written back out (rtmRebuild.toArchiveTimes)', () => {
  it('keeps its burst notes, back among the notes in ms', async () => {
    const parsed = await parse({ diffs: { 'easy.json': diff({
      notes: [
        { type: 'tap', key: 'a', time: 1000 },
        { type: 'burst', key: 's', keys: ['s', 'd'], startTime: 2000, endTime: 3000, count: 8 },
      ],
    }) } });
    const stored = partsFromParsed(parsed, { key: 'set1' }).difficulties[0].json;
    expect(stored.bursts).toHaveLength(1);

    const written = toArchiveTimes(stored);
    expect(written).not.toHaveProperty('bursts');
    expect(written.notes).toContainEqual(expect.objectContaining({ type: 'burst', keys: ['s', 'd'], startTime: 2000, endTime: 3000, count: 8 }));

    const reparsed = await parse({ diffs: { 'easy.json': diff({ notes: written.notes }) } });
    expect(reparsed.difficulties[0].bursts).toEqual(parsed.difficulties[0].bursts);
    expect(reparsed.difficulties[0].notes).toEqual(parsed.difficulties[0].notes);
  });
});

describe('parseRtmFile: zip safety limits (shared/zipValidator)', () => {
  it('rejects an archive with more files than ZIP_LIMITS.maxFileCount', async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < ZIP_LIMITS.maxFileCount; i++) files[`hitsounds/h${i}.wav`] = 'x';
    // meta.json + easy.json + song + bg + maxFileCount extras, which is over the limit
    await expect(parse({ files })).rejects.toThrow(/Too many files/);
  });

  it('accepts an archive at a modest file count', async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 20; i++) files[`hitsounds/h${i}.wav`] = 'x';
    await expect(parse({ files })).resolves.toBeTruthy();
  });
});

describe('parseRtmFile: meta.json', () => {
  it('reads the mapset fields and fills defaults', async () => {
    const r = await parse();
    expect(r).toMatchObject({
      mapsetId: 'set1',
      songName: 'Song',
      artistName: 'Artist',
      mapper: 'Unknown Mapper',
      description: '',
      tags: '',
      language: 'instrumental',
      explicit: false,
      duration: 0,
      previewTime: -1,
      timingPoints: null,
      videoFile: null,
      hasVideo: false,
      videoStartTime: 0,
      hitsoundsData: null,
    });
    expect(r.metadata.songName).toBe('Song');
  });

  it('falls back from mapper to creatorName', async () => {
    const r = await parse({ meta: baseMeta({ creatorName: 'Old Creator' }) });
    expect(r.mapper).toBe('Old Creator');
  });

  it('keeps a preview point of 0 (start of song) rather than treating it as unset', async () => {
    const r = await parse({ meta: baseMeta({ previewTime: 0 }) });
    expect(r.previewTime).toBe(0);
  });

  it.each(['mapsetId', 'songName', 'artistName', 'audioFile', 'difficulties'])(
    'rejects a meta.json missing %s',
    async (field) => {
      const meta = baseMeta();
      delete meta[field];
      await expect(parse({ meta })).rejects.toThrow(new RegExp(`Missing required field in meta.json: ${field}`));
    },
  );

  it('rejects an empty difficulties list', async () => {
    await expect(parse({ meta: baseMeta({ difficulties: [] }) })).rejects.toThrow(/at least one difficulty/);
  });

  it('rejects an archive without meta.json', async () => {
    const zip = new JSZip();
    zip.file('song.mp3', 'AUDIO'.repeat(40));
    const buf = await zip.generateAsync({ type: 'arraybuffer' });
    await expect(parser.parseRtmFile(buf)).rejects.toThrow(/meta.json not found/);
  });

  it('finds meta.json and its siblings inside a subfolder', async () => {
    const r = await parse({ prefix: 'My Map/' });
    expect(r.mapsetId).toBe('set1');
    expect(r.audioFile.name).toBe('song.mp3');
    expect(r.difficulties).toHaveLength(1);
  });

  it('extracts the mapset audio as a typed File', async () => {
    const r = await parse();
    expect(r.audioFile.type).toBe('audio/mpeg');
    expect(await r.audioFile.text()).toBe('AUDIO');
  });

  it('finds the audio case-insensitively', async () => {
    const r = await parse({ files: { 'song.mp3': null, 'SONG.MP3': 'AUDIO' } });
    expect(await r.audioFile.text()).toBe('AUDIO');
  });

  it('fails the whole map when the mapset audio is missing', async () => {
    await expect(parse({ files: { 'song.mp3': null } })).rejects.toThrow(/Audio file "song.mp3" not found/);
  });

  it('extracts listed backgrounds and skips missing ones', async () => {
    const r = await parse({ meta: baseMeta({ backgroundFiles: ['bg.jpg', 'missing.png'] }) });
    expect(r.backgroundFiles).toHaveLength(1);
    expect(r.backgroundFiles[0].filename).toBe('bg.jpg');
    expect(r.backgroundFiles[0].file.type).toBe('image/jpeg');
  });

  it('makes no object URLs, since nothing that reads the result would revoke them', async () => {
    const createObjectURL = vi.spyOn(URL, 'createObjectURL');
    try {
      await parse({
        meta: baseMeta({ videoFile: 'clip.mp4' }),
        files: { 'clip.mp4': 'VIDEO' },
      });
      expect(createObjectURL).not.toHaveBeenCalled();
    } finally {
      createObjectURL.mockRestore();
    }
  });

  it('treats a non-array backgroundFiles as none', async () => {
    const r = await parse({ meta: baseMeta({ backgroundFiles: 'bg.jpg' }) });
    expect(r.backgroundFiles).toEqual([]);
  });

  it('extracts the mapset video and its start time', async () => {
    const r = await parse({
      meta: baseMeta({ videoFile: 'clip.mp4', videoStartTime: 1500 }),
      files: { 'clip.mp4': 'VIDEO' },
    });
    expect(r.hasVideo).toBe(true);
    expect(r.videoStartTime).toBe(1500);
    expect(r.videoFile!.filename).toBe('clip.mp4');
    expect(r.videoFile!.file.type).toBe('video/mp4');
  });

  it('skips a video in an unsupported format but still reports one exists', async () => {
    const r = await parse({ meta: baseMeta({ videoFile: 'clip.avi' }), files: { 'clip.avi': 'VIDEO' } });
    expect(r.videoFile).toBeNull();
    expect(r.hasVideo).toBe(true);
  });

  it('continues without a video that is missing from the archive', async () => {
    const r = await parse({ meta: baseMeta({ videoFile: 'clip.mp4' }) });
    expect(r.videoFile).toBeNull();
  });
});

describe('parseRtmFile: timing points', () => {
  it('passes canonical timing points (time in seconds) through', async () => {
    const tps = [{ time: 0.5, bpm: 120 }, { time: 10, bpm: 180 }];
    const r = await parse({ meta: baseMeta({ timingPoints: tps }) });
    expect(r.timingPoints).toEqual(tps);
  });

  it('recovers the grid origin of a legacy point that stored it in offset (ms)', async () => {
    const r = await parse({ meta: baseMeta({ timingPoints: [{ time: 0, offset: 250, bpm: 140 }] }) });
    expect(r.timingPoints).toEqual([{ time: 0.25, offset: 250, bpm: 140 }]);
  });

  it('is null when meta.json has no timing points array', async () => {
    const r = await parse({ meta: baseMeta({ timingPoints: 'nope' }) });
    expect(r.timingPoints).toBeNull();
  });

  it('passes bpm and offset through untouched', async () => {
    const r = await parse({ meta: baseMeta({ bpm: 128, offset: 42 }) });
    expect(r.bpm).toBe(128);
    expect(r.offset).toBe(42);
  });
});

describe('parseRtmFile: difficulties', () => {
  it('drops a difficulty without a diffId', async () => {
    const meta = baseMeta({ difficulties: [{ filename: 'easy.json' }, { filename: 'hard.json' }] });
    const noId = diff({ name: 'Hard' });
    delete noId.diffId;
    const r = await parse({ meta, diffs: { 'easy.json': diff(), 'hard.json': noId } });
    expect(r.difficulties.map(d => d.name)).toEqual(['Easy']);
  });

  it('drops difficulties missing mapsetId or name too, and fails when none survive', async () => {
    const meta = baseMeta({ difficulties: [{ filename: 'a.json' }, { filename: 'b.json' }] });
    const a = diff(); delete a.mapsetId;
    const b = diff(); delete b.name;
    await expect(parse({ meta, diffs: { 'a.json': a, 'b.json': b } })).rejects.toThrow(/No valid difficulty files found/);
  });

  it('drops a difficulty whose file is missing or is not JSON', async () => {
    const meta = baseMeta({ difficulties: [{ filename: 'easy.json' }, { filename: 'gone.json' }, { filename: 'bad.json' }] });
    const r = await parse({ meta, diffs: { 'easy.json': diff(), 'bad.json': '{not json' } });
    expect(r.difficulties).toHaveLength(1);
  });

  it('finds a difficulty saved with a doubled .json.json extension', async () => {
    const r = await parse({ diffs: { 'easy.json.json': diff() } });
    expect(r.difficulties[0].diffId).toBe('d-easy');
  });

  it('keeps the meta.json order of difficulties (sorting happens elsewhere)', async () => {
    const meta = baseMeta({ difficulties: [{ filename: 'hard.json' }, { filename: 'easy.json' }] });
    const r = await parse({
      meta,
      diffs: {
        'hard.json': diff({ diffId: 'h', name: 'Hard', starRating: 5 }),
        'easy.json': diff({ starRating: 1 }),
      },
    });
    expect(r.difficulties.map(d => d.diffId)).toEqual(['h', 'd-easy']);
  });

  it('passes OD and star ratings, including the NC/HT variants, through without defaults', async () => {
    const r = await parse({
      diffs: {
        'easy.json': diff({
          overallDifficulty: 6,
          overallDifficultyNC: 8.5,
          overallDifficultyHT: 3.25,
          starRating: 2.1,
          starRatingNC: 3.4,
          starRatingHT: 1.2,
          isServerCalculated: true,
          starRatingVersion: 'v7',
        }),
      },
    });
    expect(r.difficulties[0]).toMatchObject({
      overallDifficulty: 6,
      overallDifficultyNC: 8.5,
      overallDifficultyHT: 3.25,
      starRating: 2.1,
      starRatingNC: 3.4,
      starRatingHT: 1.2,
      isServerCalculated: true,
      starRatingVersion: 'v7',
      filename: 'easy.json',
    });
  });

  it('leaves an absent OD undefined (no default fallback)', async () => {
    const d = diff(); delete d.overallDifficulty;
    const r = await parse({ diffs: { 'easy.json': d } });
    expect(r.difficulties[0].overallDifficulty).toBeUndefined();
    expect(r.difficulties[0].overallDifficultyNC).toBeUndefined();
  });

  it('converts note and typing-section times from ms to seconds', async () => {
    const r = await parse({
      diffs: {
        'easy.json': diff({
          notes: [
            { key: 'a', type: 'tap', startTime: 1000 },
            { key: 's', type: 'catch', time: 2500, catchStart: true, hitsound: 'clap' },
            { key: 'd', type: 'hold', startTime: 3000, endTime: 4500, catchEnd: true },
          ],
          typingSections: [{ startTime: 5000, endTime: 7000, text: 'hello world' }],
        }),
      },
    });
    const [tap, catchNote, hold] = r.difficulties[0].notes;
    expect(tap.startTime).toBe(1);
    expect(catchNote).toMatchObject({ startTime: 2.5, catchStart: true, hitsound: 'clap' });
    // The file's `time` becomes startTime, so there's one start per note in memory
    expect(catchNote).not.toHaveProperty('time');
    expect(hold).toMatchObject({ startTime: 3, endTime: 4.5, catchEnd: true });
    const [section] = r.difficulties[0].typingSections;
    expect(section).toMatchObject({ startTime: 5, endTime: 7, text: 'hello world' });
    // The generated id is built from the ms values, before they're converted
    expect(section.id).toBe('typing_0_5000_7000');
  });

  it('keeps an authored typing-section id', async () => {
    const r = await parse({
      diffs: { 'easy.json': diff({ typingSections: [{ id: 'mine', startTime: 0, endTime: 1000, text: 'a' }] }) },
    });
    expect(r.difficulties[0].typingSections[0].id).toBe('mine');
  });

  it('computes stats from the converted notes', async () => {
    const r = await parse({
      diffs: {
        'easy.json': diff({
          notes: [
            { key: 'a', type: 'tap', startTime: 1000 },
            { key: 's', type: 'catch', time: 2000 },
            { key: 'd', type: 'hold', startTime: 3000, endTime: 6000 },
          ],
          typingSections: [{ startTime: 4000, endTime: 8000, text: 'x' }],
        }),
      },
    });
    expect(r.difficulties[0].stats).toEqual({ tapCount: 1, catchCount: 1, holdCount: 1, typingCount: 1, length: 7 });
  });

  it('defaults custom keys from meta.json, layers and bookmarks for old maps', async () => {
    const r = await parse({ meta: baseMeta({ customKeysEnabled: true, spacebarEnabled: true }) });
    expect(r.difficulties[0]).toMatchObject({
      customKeysEnabled: true,
      numberRowEnabled: false,
      spacebarEnabled: true,
      layersEnabled: false,
      bookmarks: [],
    });
    expect(r.difficulties[0].layers).toHaveLength(1);
  });

  it('prefers a difficulty’s own custom key flags over meta.json', async () => {
    const r = await parse({
      meta: baseMeta({ customKeysEnabled: true }),
      diffs: { 'easy.json': diff({ customKeysEnabled: false, numberRowEnabled: true }) },
    });
    expect(r.difficulties[0].customKeysEnabled).toBe(false);
    expect(r.difficulties[0].numberRowEnabled).toBe(true);
  });
});

describe('parseRtmFile: per-difficulty files', () => {
  const twoDiffs = (hardOverrides: Raw): RtmContents & { meta: Raw } => ({
    meta: baseMeta({ difficulties: [{ filename: 'easy.json' }, { filename: 'hard.json' }] }),
    diffs: {
      'easy.json': diff(),
      'hard.json': diff({ diffId: 'd-hard', name: 'Hard', ...hardOverrides }),
    },
  });

  it('a difficulty without its own files carries none of the per-difficulty fields', async () => {
    const r = await parse();
    const d = r.difficulties[0];
    expect(d.audioFile).toBeUndefined();
    expect(d.audioData).toBeUndefined();
    expect(d.timingPoints).toBeUndefined();
    expect(d.videoFile).toBeUndefined();
    expect(d.bgFile).toBeUndefined();
  });

  it('extracts a difficulty’s own song with its timing, bpm, offset and preview point', async () => {
    const opts = twoDiffs({
      audioFile: 'other.ogg',
      timingPoints: [{ time: 0, offset: 100, bpm: 200 }],
      bpm: 200,
      offset: 100,
      previewTime: 0,
    });
    opts.files = { 'other.ogg': 'OTHER' };
    const r = await parse(opts);
    const hard = r.difficulties[1];
    expect(hard.audioFile).toBe('other.ogg');
    expect(hard.audioData!.type).toBe('audio/ogg');
    expect(await hard.audioData!.text()).toBe('OTHER');
    expect(hard.timingPoints).toEqual([{ time: 0.1, offset: 100, bpm: 200 }]);
    expect(hard.bpm).toBe(200);
    expect(hard.offset).toBe(100);
    expect(hard.previewTime).toBe(0);
    // The mapset's song is still the mapset's
    expect(r.audioFile.name).toBe('song.mp3');
  });

  it('a difficulty naming the mapset song is treated as having no own song', async () => {
    const r = await parse(twoDiffs({ audioFile: 'song.mp3', bpm: 999 }));
    expect(r.difficulties[1].audioFile).toBeUndefined();
    expect(r.difficulties[1].bpm).toBeUndefined();
  });

  it('falls back to the mapset song when a difficulty’s own song is missing', async () => {
    const r = await parse(twoDiffs({ audioFile: 'gone.mp3' }));
    expect(r.difficulties).toHaveLength(2);
    expect(r.difficulties[1].audioFile).toBeUndefined();
  });

  it('a difficulty’s own timingPoints that are not an array come through as null', async () => {
    const opts = twoDiffs({ audioFile: 'other.ogg' });
    opts.files = { 'other.ogg': 'OTHER' };
    const r = await parse(opts);
    expect(r.difficulties[1].timingPoints).toBeNull();
    expect(r.difficulties[1].previewTime).toBe(-1);
  });

  it('difficulties sharing an own song share one extracted File', async () => {
    const meta = baseMeta({ difficulties: [{ filename: 'a.json' }, { filename: 'b.json' }] });
    const r = await parse({
      meta,
      diffs: {
        'a.json': diff({ diffId: 'a', name: 'A', audioFile: 'other.ogg' }),
        'b.json': diff({ diffId: 'b', name: 'B', audioFile: 'other.ogg' }),
      },
      files: { 'other.ogg': 'OTHER' },
    });
    expect(r.difficulties[0].audioData).toBe(r.difficulties[1].audioData);
  });

  it('passes a difficulty’s bgFile through as named', async () => {
    const opts = twoDiffs({ bgFile: 'hard-bg.png' });
    opts.files = { 'hard-bg.png': 'IMG' };
    const r = await parse(opts);
    expect(r.difficulties[1].bgFile).toBe('hard-bg.png');
    expect(r.difficulties[0].bgFile).toBeUndefined();
  });

  it('extracts a difficulty’s own video with its start time', async () => {
    const opts = twoDiffs({ videoFile: 'hard.webm', videoStartTime: '250' });
    opts.files = { 'hard.webm': 'VID' };
    const r = await parse(opts);
    const hard = r.difficulties[1];
    expect(hard.videoFile).toBe('hard.webm');
    expect(hard.videoData!.type).toBe('video/webm');
    expect(hard.videoStartTime).toBe(250);
  });

  it('skips a difficulty’s own video in an unsupported format or missing', async () => {
    const opts = twoDiffs({ videoFile: 'hard.mkv' });
    opts.files = { 'hard.mkv': 'VID' };
    expect((await parse(opts)).difficulties[1].videoFile).toBeUndefined();
    expect((await parse(twoDiffs({ videoFile: 'gone.mp4' }))).difficulties[1].videoFile).toBeUndefined();
  });

  it('a difficulty naming the mapset video is treated as having no own video', async () => {
    const opts = twoDiffs({ videoFile: 'clip.mp4', videoStartTime: 99 });
    opts.meta.videoFile = 'clip.mp4';
    opts.files = { 'clip.mp4': 'VID' };
    const r = await parse(opts);
    expect(r.difficulties[1].videoFile).toBeUndefined();
    expect(r.difficulties[1].videoStartTime).toBeUndefined();
  });
});

describe('parseRtmFile: hitsounds', () => {
  it('extracts audio files under hitsounds/ when meta.json says there are custom hitsounds', async () => {
    const r = await parse({
      meta: baseMeta({ hasCustomHitsounds: true }),
      files: { 'hitsounds/clap.wav': 'C', 'hitsounds/notes.txt': 'ignored' },
    });
    expect(r.hitsoundsData).toBeInstanceOf(Map);
    expect([...r.hitsoundsData!.keys()]).toEqual(['clap.wav']);
  });

  it('ignores hitsounds/ unless hasCustomHitsounds is set', async () => {
    const r = await parse({ files: { 'hitsounds/clap.wav': 'C' } });
    expect(r.hitsoundsData).toBeNull();
  });

  it('is null when the flag is set but the folder is absent', async () => {
    const r = await parse({ meta: baseMeta({ hasCustomHitsounds: true }) });
    expect(r.hitsoundsData).toBeNull();
  });
});

describe('calculateDifficultyStats', () => {
  it('measures length from the first object to the last end, holds by endTime or duration', () => {
    const stats = calculateDifficultyStats(
      [
        { type: 'click', startTime: 2 },
        { type: 'slider', startTime: 3, duration: 4 },
      ],
      [],
    );
    expect(stats).toEqual({ tapCount: 1, catchCount: 0, holdCount: 1, typingCount: 0, length: 5 });
  });

  it('is zero-length with no objects', () => {
    expect(calculateDifficultyStats([], []).length).toBe(0);
  });
});
