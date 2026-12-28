// All the movement: gems and chips flying, cards dealing, numbers counting.
// animateChange compares what was on the table with what is there now.

let pace = 1; // 1 is normal speed, smaller is faster
const stillness = window.matchMedia('(prefers-reduced-motion: reduce)');
const flying = document.getElementById('flying');
const springy = 'cubic-bezier(.3, 1.5, .5, 1)';

function at(name) {
  return document.querySelector(`#screen [data-at="${name}"]`);
}

function findPlaces() {
  // where everything is right now, so things can fly from there after the page updates
  const places = {};
  document.querySelectorAll('#screen [data-at]').forEach(element => { places[element.dataset.at] = element.getBoundingClientRect(); });
  return places;
}

function move(element, keyframes, duration, {delay = 0, easing = 'ease-out'} = {}) {
  if (!element || stillness.matches) return null;
  return element.animate(keyframes, {duration: duration * pace, delay: delay * pace, easing, fill: 'backwards'});
}

function fly(element, from, to, {delay = 0, duration = 750, size = 0} = {}) {
  // carry something across the screen in an arc
  if (!from || !to || stillness.matches) return;
  flying.appendChild(element);
  const middle = box => [box.left + box.width / 2 - element.offsetWidth / 2, box.top + box.height / 2 - element.offsetHeight / 2];
  const [x1, y1] = middle(from), [x2, y2] = middle(to);
  const endScale = size ? size / element.offsetWidth : 1;
  const spot = (x, y, scale) => `translate(${x}px, ${y}px) scale(${scale})`;
  const flight = element.animate([
    {transform: spot(x1, y1, 1), opacity: 1},
    {transform: spot((x1 + x2) / 2, (y1 + y2) / 2 - 50, 1.25), opacity: 1, offset: 0.5},
    {transform: spot(x2, y2, endScale), opacity: 1}
  ], {duration: duration * pace, delay: delay * pace, easing: 'ease-in-out', fill: 'both'});
  flight.onfinish = () => element.remove();
}

function flyGem(color, from, target, size, delay = 0) {
  const to = target && target.getBoundingClientRect();
  if (!from || !to) return;
  const image = new Image(size, size);
  image.src = `/static/images/${color}.png`;
  fly(image, from, to, {delay, size: Math.min(to.width, to.height)});
}

function floatLabel(text, from, to, {loss = false, delay = 0, duration = 900} = {}) {
  const label = document.createElement('b');
  label.textContent = text;
  if (loss) label.className = 'loss';
  fly(label, from, to, {delay, duration});
}

function countTo(element, from, to, duration = 600, delay = 0) {
  if (!element || stillness.matches || from === to) return;
  const start = performance.now() + delay * pace;
  const step = now => {
    if (!element.isConnected) return;
    const part = Math.min(1, Math.max(0, (now - start) / (duration * pace)));
    element.textContent = `$${Math.round(from + (to - from) * part)}`;
    if (part < 1) requestAnimationFrame(step);
  };
  element.textContent = `$${from}`;
  requestAnimationFrame(step);
}

const popIn = [{transform: 'scale(0)', opacity: 0}, {transform: 'scale(1)', opacity: 1}];
const pulse = [{transform: 'scale(1)'}, {transform: 'scale(1.18)'}, {transform: 'scale(1)'}];

function dealCard() {
  // slides in from above edge-on, then turns to face you
  move(at('card'), [
    {transform: 'translateY(-120px) scaleX(.05) rotate(-8deg)', opacity: 0},
    {transform: 'translateY(0) scaleX(.05)', opacity: 1, offset: 0.45},
    {transform: 'scaleX(1)', opacity: 1}
  ], 650);
}

function animateChange(before, after, places, changedScreen) {
  if (!after) return;
  if (after.phase === 'gameOver') {
    if (changedScreen) celebrate(after);
    return;
  }
  if (changedScreen) {
    // first look at the table (also after a refresh or turning a phone)
    after.players.forEach((player, i) => move(at(`player-${i}`), [{transform: 'translateY(24px)', opacity: 0}, {}], 450, {delay: i * 90}));
    after.hand.forEach((color, i) => move(at(`hand-${i}`), popIn, 400, {delay: 450 + i * 90, easing: springy}));
    after.auctionGems.forEach((color, i) => move(at(`auction-${i}`), popIn, 400, {delay: 500 + i * 120, easing: springy}));
    dealCard();
    return;
  }
  if (!before) return;

  // bids: every chip slides from its owner onto the table
  if (after.hideWinner && !before.hideWinner) {
    after.players.forEach((player, i) => {
      const chip = at(`chip-${i}`), home = at(`player-${i}`);
      if (!chip || !home) return;
      const scale = chip.getScreenCTM().a;
      const a = home.getBoundingClientRect(), b = chip.getBoundingClientRect();
      const x = (a.left + a.width / 2 - b.left - b.width / 2) / scale, y = (a.top + a.height / 2 - b.top - b.height / 2) / scale;
      move(chip, [{transform: `translate(${x}px, ${y}px) scale(.3) rotate(-200deg)`, opacity: 0}, {transform: 'none', opacity: 1}], 550, {delay: i * 90, easing: 'cubic-bezier(.2, .9, .3, 1)'});
    });
  }
  const winner = winnerOf(after);
  if (before.hideWinner && !after.hideWinner) move(at(`chip-${winner}`), [{transform: 'scale(1)'}, {transform: 'scale(1.6)'}, {transform: 'scale(1)'}], 500);

  after.players.forEach((player, i) => {
    const old = before.players[i];
    const panel = at(`player-${i}`).getBoundingClientRect();
    // won gems fly to their new owner
    for (let k = old.collection.length; k < player.collection.length; k++) {
      const order = k - old.collection.length;
      const home = at(`gem-${i}-${k}`);
      flyGem(player.collection[k], places[`auction-${order}`], home, 70, order * 120);
      move(home, [{opacity: 0}, {opacity: 0}], 740, {delay: order * 120});
    }
    // coins count up or down, with the difference floating away
    if (player.coins !== old.coins) {
      const change = player.coins - old.coins;
      countTo(at(`coins-${i}`).querySelector('text'), old.coins, player.coins);
      const spot = at(`coins-${i}`).getBoundingClientRect();
      floatLabel(change > 0 ? `+$${change}` : `−$${-change}`, spot, {left: spot.left, top: spot.top - 46, width: spot.width, height: spot.height}, {loss: change < 0});
    }
    // finished missions travel to the player who completed them
    player.missions.slice(old.missions.length).forEach((mission, n) => {
      const row = before.missions.findIndex(open => JSON.stringify(open) === JSON.stringify(mission));
      floatLabel(`${mission.name} +$${mission.points}`, places[`mission-${Math.max(0, row)}`], panel, {delay: 250 + n * 200, duration: 1000});
    });
    if (old.waiting && !player.waiting && after.phase === 'bidding') move(at(`tag-${i}`), pulse, 350);
  });

  // the revealed gem goes from the winner's hand to the Value Display
  const color = after.lastRound && after.lastRound.revealed;
  if (color && after.display[color] > before.display[color]) {
    const slot = at(`show-${color}`);
    const from = winner === after.you ? places[`hand-${before.hand.indexOf(color)}`] : places[`hand-of-${winner}`];
    if (slot) flyGem(color, from, slot.querySelector('image'), 56);
    move(slot, pulse, 450, {delay: 700});
    // the new worth shows up when the gem lands
    if (slot) countTo(slot.querySelector('[data-worth]'), before.values[color], after.values[color], 250, 700);
  }

  if (after.round !== before.round) {
    dealCard();
    for (let i = before.auctionGems.length; i < after.auctionGems.length; i++) move(at(`auction-${i}`), popIn, 450, {delay: 250 + i * 100, easing: springy});
  }
  if (isChoosing(after) && !isChoosing(before)) {
    after.hand.forEach((gem, i) => move(at(`hand-${i}`), [{transform: 'none'}, {transform: 'translateY(-14px)'}, {transform: 'none'}], 450, {delay: i * 80}));
  }
}

function celebrate(game) {
  // totals count up from last place to first, then it rains gems
  const totals = document.querySelectorAll('[data-total]');
  totals.forEach((total, i) => countTo(total, 0, Number(total.dataset.total), 800, 300 + (totals.length - i) * 250));
  if (stillness.matches) return;
  const colors = Object.keys(game.display);
  for (let i = 0; i < 36; i++) {
    const size = 18 + Math.random() * 26;
    const gem = new Image(size, size);
    gem.src = `/static/images/${colors[i % colors.length]}.png`;
    gem.style.left = `${Math.random() * 100}%`;
    flying.appendChild(gem);
    const fall = gem.animate([
      {transform: 'translateY(-60px) rotate(0deg)', opacity: 1},
      {transform: `translate(${Math.random() * 120 - 60}px, ${innerHeight * 0.8}px) rotate(${Math.random() * 500 - 250}deg)`, opacity: 1, offset: 0.8},
      {transform: `translateY(${innerHeight + 60}px) rotate(400deg)`, opacity: 0}
    ], {duration: (1800 + Math.random() * 1600) * pace, delay: (1300 + Math.random() * 1200) * pace, easing: 'ease-in', fill: 'both'});
    fall.onfinish = () => gem.remove();
  }
}

// a few sparkles drifting through the cave
if (!stillness.matches) {
  for (let i = 0; i < 16; i++) {
    const mote = document.createElement('i');
    mote.style.cssText = `left:${Math.random() * 100}%;top:${35 + Math.random() * 65}%;animation-duration:${9 + Math.random() * 9}s;animation-delay:${-Math.random() * 18}s`;
    document.getElementById('cave').appendChild(mote);
  }
}
