// Talks to the server, keeps track of which screen to show, and handles clicks and keys.

const screen = document.getElementById('screen');
const rulesBox = document.getElementById('rules');
const banner = document.getElementById('banner');

const ui = {
  rules: null,        // charts and rules text from constants.py
  bid: 0,
  message: '',        // problem to show next to the bid or on the menu
  rulesPage: null,
  copied: false
};
let state = null;     // latest message from the server; null means the welcome screen
let socket = null;
let seat = null;      // {code, token, name} once you have joined a table
let retries = 0;
let clockEnds = null;
let incoming = [];    // states from the server that haven't been shown yet
let stepTimer = null; // set while a round is being played out step by step
let roomFromLink = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);

////////////////////////////////////////////////////////////////
// saved seats: this tab remembers its seat, and the browser remembers the most recent one
////////////////////////////////////////////////////////////////

function readSaved(storage, key) {
  try { return JSON.parse(storage.getItem(key)); } catch { return null; }
}

function save(storage, key, value) {
  try { value === null ? storage.removeItem(key) : storage.setItem(key, JSON.stringify(value)); } catch { /* private browsing */ }
}

function rememberSeat(newSeat) {
  seat = newSeat;
  save(sessionStorage, 'seat', newSeat);
  save(localStorage, 'seat', newSeat);
  if (newSeat) save(localStorage, 'name', newSeat.name);
  history.replaceState(null, '', newSeat ? `/?room=${newSeat.code}` : '/');
}

////////////////////////////////////////////////////////////////
// connection
////////////////////////////////////////////////////////////////

function connect(firstMessage) {
  if (socket) { socket.onclose = null; socket.close(); }
  const mine = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  socket = mine;
  showBanner(seat ? 'Reconnecting…' : 'Connecting…');
  mine.onopen = () => mine.send(JSON.stringify(firstMessage));
  mine.onmessage = event => { if (socket === mine) receive(JSON.parse(event.data)); };
  mine.onclose = () => {
    if (socket !== mine) return;
    socket = null;
    if (!seat) {
      showBanner('');
      ui.message = "Couldn't reach the server. Try again.";
      render();
      return;
    }
    showBanner('Connection lost. Reconnecting…');
    setTimeout(resume, Math.min(8000, 500 * 2 ** retries++));
  };
}

function resume() {
  if (seat && socket === null) connect({type: 'resume', code: seat.code, token: seat.token});
}

function send(message) {
  if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function receive(message) {
  if (message.type === 'joined') {
    retries = 0;
    showBanner('');
    ui.message = '';
    rememberSeat({code: message.code, token: message.token, name: message.name});
  } else if (message.type === 'state') {
    message.receivedAt = performance.now();
    incoming.push(message);
    showNext();
  } else if (message.type === 'error') {
    showBanner('');
    ui.message = message.message;
    render();
  } else if (message.type === 'gone') {
    leaveTable('That table has closed.');
  } else if (message.type === 'replaced') {
    // the same seat is open in another tab, so let that one have it
    socket.onclose = null;
    socket.close();
    socket = null;
    seat = null;
    save(sessionStorage, 'seat', null);
    stopSteps();
    state = null;
    ui.message = 'Your seat was opened in another tab.';
    render();
  }
}

// A finished round arrives as a single message. These steps play it out so people can follow it:
// everyone's bid, then the prize, then the revealed gem, then the next card.
function stepsBetween(before, after) {
  if (!before || !before.game || !after.game || document.hidden) return [];
  const old = before.game, next = after.game;
  const record = next.lastRound;
  const sameRound = next.round === old.round;
  const justWon = old.phase === 'bidding' && next.phase === 'chooseGem' && sameRound;
  const finished = next.phase === 'bidding' ? next.round === old.round + 1 : next.phase === 'gameOver' && sameRound && old.phase !== 'gameOver';
  if (record === null || !(justWon || finished)) return [];

  const steps = [];
  const add = (time, game) => steps.push({time, view: {...after, game}});
  const still = old.players.map((player, i) => ({...player, waiting: false, away: next.players[i].away}));
  let game = {...old, phase: 'resolving', timeLeft: null, players: still};
  if (old.phase === 'bidding') {
    game = {...game, lastRound: {...record, revealed: null}, hideWinner: true};
    add(1000, game);
    if (justWon) return steps;
    game = {...game, hideWinner: false, auctionGems: old.auctionGems.slice(record.gemsTaken.length),
      players: still.map((player, i) => {
        const {coins, collection, loans, payout} = next.players[i];
        return {...player, coins, collection, loans, payout};
      })};
    add(1000, game);
  }
  const winner = record.winnerIndex;
  const color = record.revealed;
  const gotMission = next.players[winner].missions.length > old.players[winner].missions.length;
  if (color !== null || gotMission) {
    const display = {...game.display}, values = {...game.values}, hand = [...game.hand];
    if (color !== null) {
      display[color]++;
      values[color] = ui.rules.charts[after.settings.chart][Math.min(5, display[color])];
      if (winner === game.you) hand.splice(hand.indexOf(color), 1);
    }
    add(1000, {...game, display, values, hand, lastRound: record, missions: next.missions,
      players: game.players.map((player, i) => ({...player, missions: next.players[i].missions,
        handSize: player.handSize - (i === winner && color !== null ? 1 : 0)}))});
  }
  return steps;
}

function showNext() {
  if (stepTimer !== null || incoming.length === 0) return;
  const sameTurn = (a, b) => a.game && b.game && a.game.round === b.game.round && a.game.phase === b.game.phase;
  let next = incoming.shift();
  while (incoming.length > 0 && sameTurn(next, incoming[0])) next = incoming.shift();
  const steps = stepsBetween(state, next);
  const play = () => {
    stepTimer = null;
    if (steps.length === 0) {
      show(next);
      showNext();
      return;
    }
    const step = steps.shift();
    show(step.view);
    stepTimer = setTimeout(play, step.time * pace);
  };
  play();
}

function stopSteps() {
  clearTimeout(stepTimer);
  stepTimer = null;
  incoming = [];
}

function show(next) {
  const before = state;
  const game = next.game;
  if (!game || !before || !before.game || game.round !== before.game.round) {
    ui.bid = 0;
    ui.message = '';
  }
  if (game && game.phase !== 'bidding') ui.message = '';
  clockEnds = game && game.timeLeft !== null ? next.receivedAt + game.timeLeft * 1000 : null;
  state = next;
  const places = findPlaces();
  const changedScreen = render();
  if (changedScreen) window.scrollTo(0, 0);
  animateChange(before && before.game, game, places, changedScreen);
}

function leaveTable(message) {
  if (socket) { socket.onclose = null; socket.close(); socket = null; }
  rememberSeat(null);
  roomFromLink = '';
  stopSteps();
  state = null;
  ui.message = message;
  showBanner('');
  render();
}

function showBanner(text) {
  banner.textContent = text;
  banner.hidden = text === '';
}

// free hosts go to sleep without traffic, so check in while a table is open
setInterval(() => { if (seat) send({type: 'ping'}); }, 60000);
// phones pause pages in the background; reconnect right away when they come back
document.addEventListener('visibilitychange', () => { if (!document.hidden) resume(); });

setInterval(updateClock, 250);
function updateClock() {
  const label = document.querySelector('[data-clock]');
  if (!label || clockEnds === null) return;
  // the timer includes a few extra seconds for the round animation, so don't count those
  const total = state.settings.timer;
  const left = Math.min(total, Math.max(0, (clockEnds - performance.now()) / 1000));
  label.textContent = `${Math.ceil(left)}s`;
  label.classList.toggle('hurry', left <= 5);
  document.querySelector('[data-clock-bar]').style.transform = `scaleX(${left / total})`;
}

////////////////////////////////////////////////////////////////
// screens
////////////////////////////////////////////////////////////////

const tall = window.matchMedia('(max-aspect-ratio: 4/5)');
tall.addEventListener('change', render);

function render() {
  // returns true when a different screen came up
  if (!ui.rules) return false;
  let name, html;
  if (state === null) [name, html] = ['welcome', welcomeScreen()];
  else if (state.game === null) [name, html] = ['lobby', lobbyScreen()];
  else if (state.game.phase === 'gameOver') [name, html] = ['over', gameOverScreen()];
  else if (tall.matches) [name, html] = ['tall', drawTallBoard(state, ui)];
  else [name, html] = ['board', drawBoard(state, ui)];
  const changed = screen.dataset.name !== name;
  screen.dataset.name = name;
  setMusicWanted(state !== null && state.game !== null);
  if (changed) screen.innerHTML = html;
  else patch(screen, html);
  updateClock();
  return changed;
}

function patch(element, html) {
  // update the page in place, so running animations, focus and typed text survive
  const template = document.createElement('template');
  template.innerHTML = html;
  matchChildren(element, template.content);
}

function matchChildren(oldParent, newParent) {
  const oldKids = [...oldParent.childNodes];
  const newKids = [...newParent.childNodes];
  newKids.forEach((fresh, i) => {
    const old = oldKids[i];
    if (!old) oldParent.appendChild(fresh);
    else if (old.nodeName !== fresh.nodeName || (old.dataset && old.dataset.at !== fresh.dataset.at)) old.replaceWith(fresh);
    else if (old.nodeType === Node.TEXT_NODE) {
      if (old.nodeValue !== fresh.nodeValue) old.nodeValue = fresh.nodeValue;
    } else if (old.nodeType === Node.ELEMENT_NODE) {
      for (const {name} of [...old.attributes]) {
        if (!fresh.hasAttribute(name) && !old.hasAttribute('data-clock-bar')) old.removeAttribute(name);
      }
      for (const {name, value} of fresh.attributes) {
        if (old.getAttribute(name) !== value) old.setAttribute(name, value);
      }
      if (!old.hasAttribute('data-clock')) matchChildren(old, fresh);
    }
  });
  oldKids.slice(newKids.length).forEach(old => old.remove());
}

function button(label, action, {filled = false, big = false, value = '', disabled = false, id = '', quiet = false} = {}) {
  return `<button type="button" ${id && `id="${id}"`} class="button ${filled ? 'filled' : ''} ${big ? 'big' : ''} ${quiet ? 'quiet' : ''}" data-act="${action}" data-value="${value}" ${disabled ? 'disabled' : ''}>${escapeText(label)}</button>`;
}

function gemImage(color) {
  return `<img src="/static/images/${color}.png" alt="${color}">`;
}

function welcomeScreen() {
  const last = readSaved(localStorage, 'seat');
  const name = escapeText(readSaved(localStorage, 'name') || '');
  const rejoin = last && (!roomFromLink || last.code === roomFromLink)
    ? button(`Rejoin ${last.code} as ${last.name}`, 'rejoin', {filled: true}) : '';
  const create = button('Create a table', 'create', {filled: !roomFromLink && !rejoin});
  const join = `<div><label for="code">Have a table code?</label><div class="row">
    <input id="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD" value="${roomFromLink}">
    ${button('Join', 'join', {filled: Boolean(roomFromLink) && !rejoin})}</div></div>`;
  return `<div class="page">
    <div class="gems">${ui.rules.colors.map(gemImage).join('')}</div>
    <h1>MegaGem</h1>
    <p class="muted">A gem auction game of hidden information, played live</p>
    <div class="start panel">
      ${rejoin}
      <div><label for="name">Your name</label>
      <input id="name" maxlength="${ui.rules.maxNameLength}" autocomplete="nickname" value="${name}"></div>
      ${roomFromLink ? join + create : create + join}
      <p class="error" role="alert">${escapeText(ui.message)}</p>
      ${button('How to play', 'rules', {quiet: true})}
    </div>
    <p class="credits">Based on MegaGem by Richard Garfield and Jane Street<br>
      Gem art by <a href="https://wishowaty.itch.io/free-shiny-gems-icon-pack">Wishowaty</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>) · Background by EvaMichalkova on Pixabay</p>
  </div>`;
}

function chips(name, choices, labelFor = String, isAllowed = () => true) {
  return `<div class="chips">${choices.map(choice => {
    const on = state.settings[name] === choice;
    return `<button type="button" class="chip ${on ? 'on' : ''}" aria-pressed="${on}" data-act="setting" data-value="${name}:${choice}"
      ${state.isHost && isAllowed(choice) ? '' : 'disabled'}>${labelFor(choice)}</button>`;
  }).join('')}</div>`;
}

function lobbyScreen() {
  const {people, settings, isHost, hostName, code} = state;
  const numBots = settings.tableSize - people.length;
  const seats = people.map(person => `<div data-at="seat-${escapeText(person.name)}" class="seat ${person.you ? 'you' : ''}"><span class="name">${escapeText(person.name)}</span>
    <span class="tag">${[person.you && 'YOU', person.host && 'HOST', !person.connected && 'AWAY'].filter(Boolean).join(' · ')}</span></div>`);
  for (let i = 0; i < numBots; i++) {
    seats.push(`<div data-at="seat-bot-${i}" class="seat bot"><span class="name">${ui.rules.botNames[i]}</span><span class="tag">bot, unless someone joins</span></div>`);
  }
  const startLabel = numBots === 0 ? 'Start' : `Start with ${numBots} bot${numBots === 1 ? '' : 's'}`;
  const values = ui.rules.charts[settings.chart];
  return `<div class="page">
    <h1 class="small">MegaGem</h1>
    <div class="invite">
      <div><h3>Table code</h3><div class="roomcode">${code}</div></div>
      ${button(ui.copied ? 'Link copied ✓' : 'Copy invite link', 'copy')}
    </div>
    <div class="lobby">
      <div class="panel">
        <h3>At the table</h3>
        ${seats.join('')}
      </div>
      <div class="panel">
        <div><h3>Seats</h3>${chips('tableSize', ui.rules.tableSizes, String, size => size >= people.length)}</div>
        <div><h3>Value chart</h3>${chips('chart', Object.keys(ui.rules.charts))}</div>
        <p>${escapeText(ui.rules.chartDescriptions[settings.chart])}</p>
        <table><tr><th scope="row">IN DISPLAY</th>${values.map((v, i) => `<td>${i === 5 ? '5+' : i}</td>`).join('')}</tr>
          <tr><th scope="row">EACH WORTH</th>${values.map(v => `<td class="gold">$${v}</td>`).join('')}</tr></table>
        ${numBots > 0 ? `<div><h3>Bot difficulty</h3>${chips('difficulty', [1, 2, 3], level => ui.rules.difficultyNames[level])}</div>` : ''}
        <div><h3>Turn timer</h3>${chips('timer', ui.rules.timerChoices, seconds => seconds === 0 ? 'OFF' : `${seconds}s`)}</div>
      </div>
    </div>
    <p class="error" role="alert">${escapeText(ui.message)}</p>
    <div class="actions">
      ${isHost ? button(startLabel, 'start', {filled: true, big: true}) : `<p>Waiting for ${escapeText(hostName)} to start the game</p>`}
    </div>
    <div class="actions">${button('How to play', 'rules', {quiet: true})}${button('Leave table', 'leave', {quiet: true})}</div>
  </div>`;
}

function gameOverScreen() {
  const game = state.game;
  const ranking = game.ranking.map(index => ({...game.players[index], you: index === game.you}));
  const topScore = ranking[0].score;
  const winners = ranking.filter(player => player.score === topScore);
  const names = winners.map(player => player.you ? 'you' : player.name);
  let winnerText;
  if (winners.length > 1) winnerText = `Tie between ${names.join(' and ')} at $${topScore}!`;
  else winnerText = winners[0].you ? `You win with $${topScore}!` : `${names[0]} wins with $${topScore}!`;

  const rows = ranking.map((player, i) => {
    const gems = ui.rules.colors.map(color => [color, player.collection.filter(gem => gem === color).length]).filter(([, count]) => count > 0)
      .map(([color, count]) => `<span>${gemImage(color)}<span style="display:block">×${count}<br><b class="gold">$${count * game.values[color]}</b></span></span>`);
    const bonus = player.missions.reduce((sum, mission) => sum + mission.points, 0);
    const other = player.payout - player.loans;
    return `<div class="score ${player.score === topScore ? 'won' : ''}" style="animation-delay:${0.3 + (ranking.length - i) * 0.25}s">
      <div class="rank">${i + 1}</div>
      <div class="name">${escapeText(player.name)}${player.you ? ' (you)' : ''}</div>
      <div class="coins" data-label="COINS">$${player.coins}</div>
      <div class="won-gems">${gems.join('') || '<span class="muted">none</span>'}</div>
      <div data-label="MISSIONS">${bonus ? `${player.missions.length} · <b class="gold">+$${bonus}</b>` : '-'}</div>
      <div data-label="LOAN/INV">${other > 0 ? `+$${other}` : other < 0 ? `-$${-other}` : '-'}</div>
      <div class="total" data-total="${player.score}">$${player.score}</div></div>`;
  });
  return `<div class="page">
    <h1 class="small">Game Over</h1>
    <h2>${escapeText(winnerText)}</h2>
    <div class="panel"><h3>Value display</h3><div class="values">${ui.rules.colors.map(color =>
      `<div>${gemImage(color)}x${game.display[color]}<br><span class="gold">$${game.values[color]}</span></div>`).join('')}</div></div>
    <div class="scores">
      <div class="heads"><span>RANK</span><span>PLAYER</span><span>COINS</span><span>GEMS</span><span>MISSIONS</span><span>LOAN/INV</span><span>TOTAL</span></div>
      ${rows.join('')}
    </div>
    <div class="actions">
      ${state.isHost ? button('Play again', 'lobby', {filled: true, big: true}) : `<p>Waiting for ${escapeText(state.hostName)} to set up another game</p>`}
    </div>
    <div class="actions">${button(musicOn ? 'Turn music off' : 'Turn music on', 'music', {quiet: true})}${button('Leave table', 'leave', {quiet: true})}</div>
  </div>`;
}

function renderRules() {
  rulesBox.hidden = ui.rulesPage === null;
  if (ui.rulesPage === null) return;
  const pages = ui.rules.rulesPages;
  const page = pages[ui.rulesPage];
  const html = `<div class="page" role="dialog" aria-modal="true" aria-label="How to play">
    <h1 class="small">How to Play</h1>
    <div class="panel"><div class="leaf" data-at="leaf-${ui.rulesPage}"><h2>${escapeText(page.title)}</h2>${page.lines.map(line => `<p>${escapeText(line)}</p>`).join('')}</div>
      <div class="dots">${pages.map((p, i) => `<i class="${i === ui.rulesPage ? 'on' : ''}"></i>`).join('')}</div></div>
    <div class="actions">${button(ui.rulesPage === 0 ? 'Close' : 'Back', 'prevPage')}
      ${button(ui.rulesPage === pages.length - 1 ? 'Done' : 'Next', 'nextPage', {filled: true, id: 'nextPage'})}</div>
    <p class="muted">left / right arrows to flip pages · Esc to close</p></div>`;
  const opening = !rulesBox.contains(document.activeElement);
  patch(rulesBox, html);
  if (opening) document.getElementById('nextPage').focus();
}

function turnPage(step) {
  const page = ui.rulesPage + step;
  ui.rulesPage = page < 0 || page >= ui.rules.rulesPages.length ? null : page;
  renderRules();
}

////////////////////////////////////////////////////////////////
// actions
////////////////////////////////////////////////////////////////

function canBidNow() {
  return state && state.game && state.game.phase === 'bidding' && state.game.yourBid === null;
}

function changeBid(amount) {
  if (!canBidNow()) return;
  const most = state.game.maxBid;
  const wanted = ui.bid + amount;
  ui.message = wanted > most ? `You can only bid up to $${most}` : '';
  setBid(wanted);
}

function setBid(amount) {
  const bid = Math.max(0, Math.min(state.game.maxBid, amount));
  const changed = bid !== ui.bid;
  ui.bid = bid;
  render();
  if (changed) move(at('bid'), [{transform: 'scale(1.22)'}, {transform: 'scale(1)'}], 180);
}

// drag anywhere along the slider to set a bid
let dragging = false;
function dragBid(event) {
  const track = document.querySelector('[data-track]');
  if (!dragging || !track || !canBidNow()) return;
  const box = track.getBoundingClientRect();
  ui.message = '';
  setBid(Math.round((event.clientX - box.left) / box.width * state.game.maxBid));
}
document.addEventListener('pointerdown', event => {
  dragging = Boolean(event.target.closest('[data-slider]'));
  dragBid(event);
});
document.addEventListener('pointermove', dragBid);
document.addEventListener('pointerup', () => { dragging = false; });
document.addEventListener('pointercancel', () => { dragging = false; });

function enterTable(message) {
  const name = document.getElementById('name').value.trim();
  if (name === '') {
    ui.message = 'Enter your name first.';
    render();
    document.getElementById('name').focus();
    return;
  }
  save(localStorage, 'name', name);
  ui.message = '';
  connect({...message, name});
}

async function copyLink() {
  const link = `${location.origin}/?room=${state.code}`;
  try {
    await navigator.clipboard.writeText(link);
    ui.copied = true;
    render();
    setTimeout(() => { ui.copied = false; render(); }, 2000);
  } catch {
    window.prompt('Copy this link and send it to your friends:', link);
  }
}

const actions = {
  create: () => enterTable({type: 'create'}),
  join: () => {
    const code = document.getElementById('code').value.trim().toUpperCase();
    if (code.length !== 4) {
      ui.message = 'Table codes have 4 letters.';
      render();
      return;
    }
    enterTable({type: 'join', code});
  },
  rejoin: () => { seat = readSaved(localStorage, 'seat'); resume(); },
  copy: copyLink,
  setting: value => {
    const [name, choice] = value.split(':');
    send({type: 'setting', name, value: name === 'chart' ? choice : Number(choice)});
  },
  start: () => send({type: 'start'}),
  lobby: () => send({type: 'lobby'}),
  change: value => changeBid(Number(value)),
  bid: () => { if (canBidNow()) send({type: 'bid', round: state.game.round, amount: ui.bid}); },
  reveal: color => send({type: 'reveal', round: state.game.round, color}),
  leave: () => {
    const playing = state.game && state.game.phase !== 'gameOver';
    if (playing && !window.confirm('Leave this game? A bot will finish it for you, and you can\'t come back.')) return;
    send({type: 'leave'});
    leaveTable('');
  },
  music: () => { toggleMusic(); render(); },
  rules: () => { ui.rulesPage = 0; renderRules(); },
  prevPage: () => turnPage(-1),
  nextPage: () => turnPage(1)
};

document.addEventListener('click', event => {
  const target = event.target.closest('[data-act]');
  if (target && !target.disabled) actions[target.dataset.act](target.dataset.value);
});

document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key;
  if (ui.rulesPage !== null) {
    if (key === 'ArrowRight') turnPage(1);
    else if (key === 'ArrowLeft') turnPage(-1);
    else if (key === 'Escape') { ui.rulesPage = null; renderRules(); }
    return;
  }
  const target = event.target;
  if (target.tagName === 'INPUT') {
    if (key === 'Enter' && !event.repeat) {
      const joining = target.id === 'code' || document.getElementById('code').value.trim() !== '';
      actions[joining ? 'join' : 'create']();
    }
    return;
  }
  if (!state || !state.game) return;
  // SVG buttons don't react to the keyboard by themselves
  if ((key === 'Enter' || key === ' ') && target.closest && target.closest('g[data-act]')) {
    event.preventDefault();
    if (!event.repeat || target.closest('[data-act="change"]')) actions[target.closest('g').dataset.act](target.closest('g').dataset.value);
    return;
  }
  const game = state.game;
  if (canBidNow()) {
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      event.preventDefault();
      changeBid(key === 'ArrowUp' ? 1 : -1);
    } else if (key === 'Enter' && !event.repeat && target.tagName !== 'BUTTON') {
      actions.bid();
    }
  } else if (isChoosing(game) && /^[1-9]$/.test(key)) {
    const color = game.hand[Number(key) - 1];
    if (color) actions.reveal(color);
  }
});

////////////////////////////////////////////////////////////////
// start
////////////////////////////////////////////////////////////////

async function begin() {
  try {
    ui.rules = await (await fetch('/rules.json')).json();
  } catch {
    showBanner("Couldn't load the game. Refresh the page to try again.");
    return;
  }
  render();
  // refreshing the page puts you straight back in your seat
  const saved = readSaved(sessionStorage, 'seat');
  if (saved && (!roomFromLink || saved.code === roomFromLink)) {
    seat = saved;
    resume();
  }
}
begin();
