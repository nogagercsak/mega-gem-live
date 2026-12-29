// Background music: an original tune played by the browser itself, so there is no sound file to load.
// The whole loop is worked out once, and then repeats for as long as a game is on the screen.

const musicVolume = 0.3; // 0 is silent, 1 is as loud as it goes
const beat = 60 / 116;   // seconds, at 116 beats per minute
const tailTime = 3;      // seconds of echo after the last note

// one chord per bar: the bass note, then the notes above it (60 is middle C)
const chords = {
  Em: [40, 64, 67, 71, 76], C: [36, 60, 64, 67, 72], G: [43, 62, 67, 71, 74], D: [38, 62, 66, 69, 74],
  Am: [45, 60, 64, 69, 72], B: [35, 59, 63, 66, 71], Bm: [35, 59, 62, 66, 71]
};
// each part is 8 bars. The melody is [beat, note], and each note lasts until the next one.
const mainPart = {bars: ['Em', 'C', 'G', 'D', 'Em', 'C', 'Am', 'B'], drums: true,
  melody: [[0, 71], [0.5, 76], [1.5, 79], [2, 78], [3, 76], [4, 72], [5, 76], [5.5, 79], [6.5, 76], [7, 74],
    [8, 74], [8.5, 79], [9.5, 83], [10, 81], [11, 79], [12, 78], [13, 74], [14, 69], [15, 74],
    [16, 71], [16.5, 76], [17.5, 79], [18, 83], [19, 81], [20, 79], [21, 76], [21.5, 79], [22.5, 84], [23, 83],
    [24, 81], [25, 76], [25.5, 72], [26.5, 76], [27, 81], [28, 78], [29, 75], [30, 71]]};
const highPart = {bars: ['C', 'D', 'Bm', 'Em', 'Am', 'D', 'G', 'B'], drums: true,
  melody: [[0, 79], [1.5, 76], [2, 84], [3.5, 83], [4, 81], [5.5, 78], [6, 74], [7, 78],
    [8, 78], [9.5, 74], [10, 83], [11.5, 81], [12, 79], [13, 76], [14, 71],
    [16, 72], [16.5, 76], [17, 81], [18.5, 79], [19, 76], [20, 78], [20.5, 81], [21, 86], [22.5, 84], [23, 81],
    [24, 83], [25.5, 79], [26, 74], [27, 79], [28, 78], [29, 81], [30, 75]]};
const quietPart = {bars: ['Em', 'Em', 'C', 'C', 'Am', 'Am', 'B', 'B'], drums: false,
  melody: [[0, 83], [3, 79], [4, 76], [8, 79], [11, 76], [12, 72], [16, 76], [19, 72], [20, 69], [24, 71], [26, 75], [28, 78]]};
const song = [mainPart, highPart, mainPart, quietPart];
const pluckPattern = [1, 3, 2, 4, 3, 2, 4, 3]; // which chord note to play on each half beat

let musicOn = readMusicChoice();
let musicWanted = false; // true while a game is on the screen
let audio = null;        // browsers only allow sound after a click or key press, so this starts out empty
let loop = null;         // the finished tune
let playing = null;      // {source, volume} while the tune is playing

function readMusicChoice() {
  try { return localStorage.getItem('music') !== 'off'; } catch { return true; }
}

////////////////////////////////////////////////////////////////
// making the tune
////////////////////////////////////////////////////////////////

function playNote(output, note, start, {length, loudness, attack = 0.01, type = 'sine', pan = 0}) {
  const context = output.context;
  const tone = context.createOscillator();
  const volume = context.createGain();
  const side = context.createStereoPanner();
  tone.type = type;
  tone.frequency.value = 440 * 2 ** ((note - 69) / 12);
  volume.gain.value = 0; // silent until it starts, or there is a click
  volume.gain.setValueAtTime(0, start);
  volume.gain.linearRampToValueAtTime(loudness, start + attack);
  volume.gain.setTargetAtTime(0, start + attack, (length - attack) / 5);
  side.pan.value = pan;
  tone.connect(volume).connect(side).connect(output);
  tone.start(start);
  tone.stop(start + length);
}

function playDrum(output, start, {length, loudness, noise = null, sharpness = 0}) {
  // hats and snares are bursts of noise; the kick is a low note that drops quickly
  const context = output.context;
  const volume = context.createGain();
  volume.gain.value = 0; // silent until it starts, or there is a click
  volume.gain.setValueAtTime(loudness, start);
  volume.gain.exponentialRampToValueAtTime(0.0005, start + length);
  volume.connect(output);
  let sound;
  if (noise) {
    sound = context.createBufferSource();
    sound.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = sharpness;
    sound.connect(filter).connect(volume);
  } else {
    sound = context.createOscillator();
    sound.frequency.setValueAtTime(130, start);
    sound.frequency.exponentialRampToValueAtTime(45, start + 0.1);
    sound.connect(volume);
  }
  sound.start(start);
  sound.stop(start + length);
}

function makeNoise(context, seconds, fade) {
  const noise = context.createBuffer(2, context.sampleRate * seconds, context.sampleRate);
  for (let side = 0; side < 2; side++) {
    const samples = noise.getChannelData(side);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length) ** fade;
  }
  return noise;
}

async function makeLoop() {
  const rate = 32000;
  const loopLength = Math.round(song.length * 32 * beat * rate);
  const context = new OfflineAudioContext(2, loopLength + tailTime * rate, rate);
  const output = context.createBiquadFilter(); // takes the sharp edge off
  output.type = 'lowpass';
  output.frequency.value = 4000;
  const echo = context.createConvolver(); // fading noise makes it sound like it is in a cave
  echo.buffer = makeNoise(context, 1.5, 3);
  const echoVolume = context.createGain();
  echoVolume.gain.value = 0.2;
  output.connect(context.destination);
  output.connect(echo).connect(echoVolume).connect(context.destination);
  const drums = context.createGain(); // no echo on these, so the beat stays crisp
  drums.connect(context.destination);
  const noise = makeNoise(context, 1, 0);

  song.forEach((part, p) => {
    const partStart = p * 32 * beat;
    part.bars.forEach((name, bar) => {
      const start = partStart + bar * 4 * beat;
      const notes = chords[name];
      for (let i = 0; i < 8; i++) {
        const when = start + i * beat / 2;
        // the bass bounces between low and high
        if (part.drums) playNote(output, notes[0] + (i % 2 ? 12 : 0), when, {length: beat * 0.6, loudness: 0.24, type: 'triangle'});
        playNote(output, notes[pluckPattern[i]], when, {length: beat * 0.9, loudness: 0.045, type: 'square', pan: i % 2 ? 0.45 : -0.45});
        if (part.drums) playDrum(drums, when, {length: 0.05, loudness: i % 2 ? 0.045 : 0.025, noise, sharpness: 7000});
      }
      if (!part.drums) {
        playNote(output, notes[0] + 12, start, {length: 5 * beat, loudness: 0.2, type: 'triangle'});
        return;
      }
      for (const when of [0, 2, 2.5]) playDrum(drums, start + when * beat, {length: 0.18, loudness: 0.26});
      for (const when of [1, 3]) playDrum(drums, start + when * beat, {length: 0.13, loudness: 0.08, noise, sharpness: 1800});
    });
    part.melody.forEach(([when, note], i) => {
      const end = i + 1 < part.melody.length ? part.melody[i + 1][0] : 32;
      const start = partStart + when * beat;
      const length = Math.min(end - when, 3) * beat + 0.25;
      playNote(output, note, start, {length, loudness: 0.085, type: 'square', pan: 0.08});
      playNote(output, note, start, {length, loudness: 0.09, type: 'triangle', pan: -0.08});
    });
  });

  const rendered = await context.startRendering();
  const finished = context.createBuffer(2, loopLength, rate);
  let loudest = 0;
  for (let side = 0; side < 2; side++) {
    const from = rendered.getChannelData(side), to = finished.getChannelData(side);
    to.set(from.subarray(0, loopLength));
    // the last echoes ring over the start, so you can't hear where it repeats
    for (let i = loopLength; i < from.length; i++) to[i - loopLength] += from[i];
    for (const sample of to) loudest = Math.max(loudest, Math.abs(sample));
  }
  for (let side = 0; side < 2; side++) {
    const samples = finished.getChannelData(side);
    for (let i = 0; i < samples.length; i++) samples[i] /= loudest;
  }
  return finished;
}

////////////////////////////////////////////////////////////////
// playing it
////////////////////////////////////////////////////////////////

function updateMusic() {
  // start or stop to match what is on the screen
  const shouldPlay = musicOn && musicWanted && audio !== null && loop !== null;
  if (shouldPlay && playing === null) {
    const source = audio.createBufferSource();
    const volume = audio.createGain();
    source.buffer = loop;
    source.loop = true;
    volume.gain.setValueAtTime(0, audio.currentTime);
    volume.gain.linearRampToValueAtTime(musicVolume, audio.currentTime + 2);
    source.connect(volume).connect(audio.destination);
    source.start();
    playing = {source, volume};
  } else if (!shouldPlay && playing !== null) {
    playing.volume.gain.cancelScheduledValues(audio.currentTime);
    playing.volume.gain.setTargetAtTime(0, audio.currentTime, 0.2);
    playing.source.stop(audio.currentTime + 1.5);
    playing = null;
  }
}

function setMusicWanted(wanted) {
  musicWanted = wanted;
  updateMusic();
}

function wakeAudio() {
  if (!musicOn || !window.AudioContext) return;
  if (audio === null) {
    audio = new AudioContext();
    makeLoop().then(finished => { loop = finished; updateMusic(); }).catch(error => console.warn('No music:', error));
  }
  if (audio.state !== 'running') audio.resume().catch(() => {});
}

function toggleMusic() {
  // after a refresh the music is on but still waiting for a click, so the first click just starts it
  const waiting = musicOn && (audio === null || audio.state !== 'running');
  if (!waiting) musicOn = !musicOn;
  try { localStorage.setItem('music', musicOn ? 'on' : 'off'); } catch { /* private browsing */ }
  wakeAudio();
  updateMusic();
}

// on window so that these run after the buttons in app.js, and toggleMusic can tell if the sound was still waiting
window.addEventListener('click', wakeAudio);
window.addEventListener('keydown', wakeAudio);
document.addEventListener('visibilitychange', () => {
  // go quiet when the page is in the background
  if (audio === null) return;
  if (document.hidden) audio.suspend().catch(() => {});
  else wakeAudio();
});
