// Put into the page by page.mjs, in the place where the game's loop would start. It plays every sound of SOUND_LIST into memory,
// faster than real time, measures it, and makes a list with play buttons. Nobody has to listen for the numbers; only ears can
// say whether a sound is good.
//
// SOUND_LIST comes from list.js: [{ name, says, play, each, seconds }]. play: makes the sound, as the game does. each: called 60
// times a second instead, for music and surroundings. seconds: how long to record (2 if left out). alone: true for a sound that never
// comes together with the others, as two weapons of which the hero has one. Both see everything in the
// page. forgetSounds(): lets go of audio nodes that the game itself keeps, since every recording has an audio context of its own.
//
// REAL_ROUND, also from list.js, is a real round that plays itself: { begin, step, seconds }. begin: starts one, and another when it is
// over. step: called before each picture, and presses the keys or moves for the player. The whole round is recorded, and the page
// shows the moment in which most begins at once, as the player would hear it. Without REAL_ROUND, every sound is played at once instead.
const RATE_ = 48000;
// A compressor that has just begun damps everything for a moment, and in silence it stands still. So each recording begins with a
// second that isn't shown, in which a signal nobody could hear keeps it awake, as the music does in the game.
const LEAD = 1;

// began: takes the time at which each tone or noise begins.
function pretendLive(offline, began = []) {
  return new Proxy(offline, {
    get(target, name) {
      if (name === 'state') return 'running';
      if (name === 'resume' || name === 'suspend') return () => {};
      if (name === 'createOscillator' || name === 'createBufferSource')
        return () => {
          const node = target[name]();
          node.start = (at = 0, ...more) => {
            began.push(Math.max(at, target.currentTime));
            Object.getPrototypeOf(node).start.call(node, at, ...more);
          };
          return node;
        };
      const value = target[name];
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

// Calls each(n) sixty times a second while it records, n from 0. What the game puts off is done at its time in the recording.
async function record(seconds, each, began) {
  const offline = new OfflineAudioContext(2, (LEAD + seconds) * RATE_, RATE_);
  const later = [];
  const real = [window.setTimeout, window.clearTimeout];
  let broke = null;
  _audio = pretendLive(offline, began);
  _places = null;
  Object.assign(score_, { bus: null, loud: undefined, next: 0 });
  forgetSounds();
  let id = -1;
  const act = n => {
    window.setTimeout = (what, ms = 0) => (later.push({ at: offline.currentTime + ms / 1000, what, id: --id }), id);
    window.clearTimeout = which => {
      const at = later.findIndex(l => l.id === which);
      if (at >= 0) later.splice(at, 1);
      else real[1].call(window, which);
    };
    performance.now = () => offline.currentTime * 1000;
    try {
      for (const one of later.filter(l => l.at <= offline.currentTime)) {
        if (!later.includes(one)) continue; // called off by the one before
        later.splice(later.indexOf(one), 1);
        one.what();
      }
      each(n);
    } catch (error) {
      broke ??= error;
    } finally {
      [window.setTimeout, window.clearTimeout] = real;
      delete performance.now;
    }
  };
  const faint = offline.createConstantSource();
  faint.offset.value = 1e-5;
  faint.connect(speakers());
  faint.start();
  const wait = n =>
    offline.suspend(LEAD + n / 60).then(() => {
      if (!broke) act(n);
      if (n + 1 < seconds * 60) wait(n + 1);
      offline.resume();
    });
  wait(0);
  const all = await offline.startRendering();
  const buffer = new AudioBuffer({ length: seconds * RATE_, numberOfChannels: 2, sampleRate: RATE_ });
  for (const side of [0, 1]) buffer.copyToChannel(all.getChannelData(side).subarray(LEAD * RATE_), side);
  _mixers.delete(_audio);
  _audio = null;
  if (broke) throw broke;
  return buffer;
}

function recordOne({ play, each, seconds = 2 }) {
  state = 'playing';
  return record(seconds, n => {
    if (play) n || play();
    else each();
  });
}

// A round as it is played, without its pictures. Cut out: three seconds around the half second in which most tones and noises begin.
async function recordRound({ begin, step, seconds = 120 }) {
  const began = [];
  const drawn = [renderer, composer].filter(Boolean);
  for (const one of drawn) one.render = () => {};
  let idle = 0;
  const all = await record(
    seconds,
    n => {
      window.SOUNDS_AT = `a round, second ${Math.floor(n / 60)} of ${seconds}`;
      idle = ['playing', 'ending'].includes(state) ? 0 : idle + 1;
      if (!n || idle > 120) {
        begin();
        idle = 0;
      }
      step();
      _frame(1 / 60);
    },
    began,
  );
  for (const one of drawn) delete one.render;
  const times = began.map(t => t - LEAD).sort((a, b) => a - b);
  let first = 0;
  let most = [0, 0];
  times.forEach((t, n) => {
    while (times[first] < t - 0.5) first++;
    if (n - first + 1 > most[0]) most = [n - first + 1, times[first]];
  });
  const from = Math.max(0, Math.min(seconds - 3, most[1] - 0.5));
  const buffer = new AudioBuffer({ length: 3 * RATE_, numberOfChannels: 2, sampleRate: RATE_ });
  for (const side of [0, 1]) {
    const start = Math.round(from * RATE_);
    buffer.copyToChannel(all.getChannelData(side).subarray(start, start + buffer.length), side);
  }
  const whole = measure(all);
  return {
    buffer,
    clipped: whole.clipped,
    says: `From second ${from.toFixed(1)} of ${seconds}, played by the computer: ${most[0]} tones and noises begin within half a second. Highest peak in all ${seconds} seconds: ${whole.peak}`,
  };
}

// peak: the loudest sample, of 1. loud: the loudest 0.4 seconds, in decibels below the loudest there can be. long: until it is a
// thousandth of its peak. hz: how bright, from how often the wave crosses zero. clipped: how often the wave is cut flat, three samples or
// more in a row at the very top. One sample that touches it can't be heard, and the mixer bends whatever is too loud to stay below 1.
function measure(buffer) {
  const sides = [0, 1].map(n => buffer.getChannelData(n));
  const mono = sides[0].map((v, i) => (v + sides[1][i]) / 2);
  let peak = 0;
  let clipped = 0;
  for (const side of sides)
    for (let i = 0, flat = 0; i < side.length; i++) {
      peak = Math.max(peak, Math.abs(side[i]));
      flat = Math.abs(side[i]) >= 0.999 ? flat + 1 : 0;
      if (flat === 3) clipped++;
    }
  const span = Math.round(0.4 * RATE_);
  let sum = 0;
  let most = 0;
  let last = 0;
  let crossings = 0;
  mono.forEach((v, i) => {
    sum += v * v - (i >= span ? mono[i - span] ** 2 : 0);
    most = Math.max(most, sum);
    if (Math.abs(v) > peak / 1000) last = i;
    if (i && v > 0 !== mono[i - 1] > 0 && Math.abs(v - mono[i - 1]) > peak / 300) crossings++;
  });
  return {
    peak: Number(peak.toFixed(3)),
    loud: Number((10 * Math.log10(most / span + 1e-12)).toFixed(1)),
    long: Number((last / RATE_).toFixed(2)),
    hz: last ? Math.round(crossings / 2 / (last / RATE_)) : 0,
    clipped,
  };
}

// Its shape, as wide and as high as the picture: the numbers say how long and how loud.
function wave(buffer, { peak, long }) {
  const canvas = document.createElement('canvas');
  canvas.width = 420;
  canvas.height = 44;
  const ink = canvas.getContext('2d');
  const all = [0, 1].map(n => buffer.getChannelData(n).subarray(0, Math.ceil(Math.max(0.05, long) * RATE_)));
  const data = all[0].map((v, i) => (Math.abs(v) > Math.abs(all[1][i]) ? v : all[1][i]) / (peak || 1));
  ink.fillStyle = PALETTE.accent;
  for (let x = 0; x < canvas.width; x++) {
    let most = 0;
    for (let i = Math.floor((x / canvas.width) * data.length); i < ((x + 1) / canvas.width) * data.length; i++)
      most = Math.max(most, Math.abs(data[i]));
    ink.fillRect(x, 22 - most * 22, 1, Math.max(1, most * 44));
  }
  return canvas;
}

async function showSounds() {
  const box = document.createElement('main');
  const style = document.createElement('style');
  style.textContent = `body { overflow: auto !important; } body > :not(main) { display: none !important; } main { padding: 20px; font: 15px sans-serif; color: var(--text); }
    main table { border-collapse: collapse; } main td, main th { padding: 5px 12px; text-align: left; border-bottom: 1px solid var(--edge); } main button { pointer-events: auto; }
    main .bad { color: var(--red-text); font-weight: 700; } main canvas { display: block; }`;
  document.head.append(style);
  box.innerHTML = `<h1>${NAME.replace('-sounds', '')}: every sound</h1><p>Recorded at full volume, by the code that plays them in the game. Loudness is that of the loudest 0.4 seconds, in decibels (0 is the most there can be). Brightness is a rough pitch.</p>
    <p><button id="all-in-turn">Play all, one after the other</button> <button id="no-more">Stop</button></p><table><tr><th></th><th>Sound</th><th>When</th><th>Picture</th><th>Peak</th><th>Loudness</th><th>Length</th><th>Brightness</th></tr></table>`;
  document.body.append(box);
  const table = box.querySelector('table');
  const numbers = [];
  let speaker_ = null;
  let playing_ = null;
  let run = 0;
  const stop = () => {
    playing_?.stop();
    playing_ = null;
  };
  const start = buffer =>
    new Promise(done => {
      stop();
      speaker_ ??= new AudioContext();
      playing_ = speaker_.createBufferSource();
      playing_.buffer = buffer;
      playing_.connect(speaker_.destination);
      playing_.onended = done;
      playing_.start();
    });
  const buffers = [];
  const everything = {
    name: 'All of them at once',
    says: 'Never in the game: shows that nothing crackles',
    play: () => SOUND_LIST.forEach(one => one.alone || one.play?.()),
    seconds: 3,
  };
  const round = typeof REAL_ROUND === 'undefined' ? null : { name: 'The busiest moment of a round', round: REAL_ROUND };
  for (const one of [...SOUND_LIST, round ?? everything]) {
    const row = document.createElement('tr');
    table.append(row);
    window.SOUNDS_AT = one.name;
    const real_ = one.round ? await recordRound(one.round) : null;
    const buffer = real_?.buffer ?? (await recordOne(one));
    const found = { ...measure(buffer), ...(real_ && { clipped: real_.clipped }) };
    if (real_) one.says = real_.says;
    numbers.push({ name: one.name, ...found, ...(real_ && { says: real_.says }) });
    buffers.push([row, buffer]);
    const button = document.createElement('button');
    button.textContent = '▶';
    button.setAttribute('aria-label', `Play: ${one.name}`);
    button.onclick = () => {
      run++;
      start(buffer);
    };
    const cells = [
      button,
      one.name,
      one.says ?? '',
      wave(buffer, found),
      found.peak,
      `${found.loud} dB`,
      `${found.long} s`,
      `${found.hz} Hz`,
    ];
    row.append(
      ...cells.map(cell => {
        const td = document.createElement('td');
        td.append(cell);
        return td;
      }),
    );
    if (found.clipped || found.peak < 0.001) {
      row.children[4].className = 'bad';
      row.children[4].append(found.clipped ? ` ${found.clipped} clipped` : ' silent');
    }
  }
  $('no-more').onclick = () => {
    run++;
    stop();
  };
  $('all-in-turn').onclick = async () => {
    const mine = ++run;
    for (const [row, buffer] of buffers) {
      if (mine !== run) return;
      row.scrollIntoView({ block: 'center' });
      await start(buffer);
    }
  };
  window.SOUNDS = numbers;
}

showSounds().catch(error => {
  window.SOUNDS_BROKE = `${window.SOUNDS_AT}: ${error.stack ?? error}`;
  console.error(error);
});
