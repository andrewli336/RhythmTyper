# SoundTouch Audio Worklet — vendored fork

These two files are **third-party code with local patches**, not first-party
source. They live here rather than under `src/` so they are not counted or
grepped as ours, and so ESLint skips them (`eslint.config.js` ignores `vendor`).

| File | Origin |
|---|---|
| `scheduled-soundtouch-worklet.js` | SoundTouch Audio Worklet **v0.1.27**, Babel-compiled `dist` bundle |
| `scheduled-soundtouch-audio-node.js` | same release, the `AudioWorkletNode` wrapper |

Copyright (c) Olli Parviainen, Ryan Berdeen, Jakub Fiala, Steve 'Cutter' Blades,
Dance Cuts LLC. Licensed **LGPL 2.1** (full banner retained at the top of each
file).

## Do not replace these with the npm package

`@soundtouchjs/audio-worklet` at the same version will **reintroduce the
double-time and half-time bugs** these patches fix. The fork is deliberate.

## Local patches

One architectural change plus four correctness fixes, applied across
`7964fa31`, `2fbec1c9`, `ede518bd`, `e715f9d0`, `082e1aca`, `3a4d9e61`
(worklet) and `aec7dae7`, `d8ef7072`, `8c8fd6cc` (node). Every `//` line
comment in these files marks a local edit — Babel output contains none.

1. **The worklet pulls from the buffer instead of being fed by a source node.**
   `numberOfInputs: 0` at `scheduled-soundtouch-audio-node.js:191`, with the
   read path at `scheduled-soundtouch-worklet.js:1340` and `:1362`
   (buffer size comes from `outputs`, since there are no inputs).
2. **Duration is checked against `sourcePosition`, not `playbackPosition`**
   (`worklet:1382`, `:1406`). At slower tempos the filter produces more output
   than input consumed, so the old check ended playback early — this is the
   half-time fix.
3. **`playbackDurationSamples` means *source* duration**, not tempo-adjusted
   output duration (`audio-node:292`). Pairs with patch 2.
4. **Stretch uses the audio buffer's real sample rate**, not the AudioWorklet's
   global rate (`worklet:1298`) — some devices hand back decoded audio that was
   never resampled to the AudioContext rate.
5. **Defensive guard on an uninitialised `outputs` array** (`worklet:1345`),
   returning `true` to keep the worklet alive rather than throwing.
6. `export { createScheduledSoundTouchNode }` appended for Vite
   (`audio-node:344`) — the upstream build is UMD only.

## How they load

They are loaded two different ways, coupled by one string:

- The **worklet** is imported as raw text
  (`src/core/managers/audio/audioInitializer.js`, `?raw`), wrapped in a Blob and
  registered via `audioWorklet.addModule()`. Vite never parses it.
- The **node** is a normal ESM import
  (`src/core/managers/audio/playbackController.js`, `soundTouchPlayer.js`).

The processor name **`'scheduled-soundtouch-worklet'`** ties
`registerProcessor(...)` at the end of the worklet to the `AudioWorkletNode`
construction at `audio-node:191`. Renaming either one silently breaks playback.
