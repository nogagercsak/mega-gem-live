// Draws the table as SVG. This is a port of draw.py from the original game:
// same function names, positions and colors, on the same 1200 x 800 canvas.
// Elements marked data-at are the ones app.js animates.
// Phones held upright use a second arrangement built from the same pieces.

const textColor = 'rgb(235,232,225)';
const mutedColor = 'rgb(199,202,214)';
const goldColor = 'rgb(212,175,55)';
const panelColor = 'rgb(32,38,60)';
const inkColor = 'rgb(25,22,40)';
const feltColor = 'rgb(45,35,80)';
const gemColors = {pink: 'rgb(214,62,112)', green: 'rgb(58,160,84)', purple: 'rgb(146,112,220)', yellow: 'rgb(222,176,52)', blue: 'rgb(80,170,224)'};
const cardColors = {treasure: goldColor, loan: 'rgb(230,120,110)', invest: 'rgb(110,175,125)'};

// seat centers for each table size: you (bottom), then clockwise
const seatLayouts = {
  3: {seats: [[180, 712], [100, 395], [1100, 395]],
      bids: [[315, 521], [245, 395], [955, 395]],
      missions: [[270, 664], [15, 450], [1085, 450]]},
  4: {seats: [[180, 712], [100, 395], [600, 112], [1100, 395]],
      bids: [[315, 521], [245, 395], [600, 232], [955, 395]],
      missions: [[270, 664], [15, 450], [690, 64], [1085, 450]]},
  5: {seats: [[180, 712], [100, 395], [405, 112], [765, 112], [1100, 395]],
      bids: [[315, 521], [245, 395], [370, 234], [765, 234], [955, 395]],
      missions: [[270, 664], [15, 450], [495, 64], [855, 64], [1085, 450]]}
};

////////////////////////////////////////////////////////////////
// basic helpers
////////////////////////////////////////////////////////////////

function escapeText(text) {
  return String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
}

function drawText(text, x, y, {size = 16, color = textColor, font = '', bold = false, align = 'center', fit = 0, extra = ''} = {}) {
  const anchor = {left: 'start', center: 'middle', right: 'end'}[align];
  // names can be long, so squeeze them when a width is given
  const roughWidth = String(text).length * size * 0.62;
  if (fit && roughWidth > fit) size = size * fit / roughWidth;
  return `<text x="${x}" y="${y}" dy=".35em" font-size="${size}" fill="${color}" text-anchor="${anchor}"` +
    ` class="${font}" ${bold ? 'font-weight="700"' : ''} ${extra}>${escapeText(text)}</text>`;
}

function drawRect(left, top, width, height, fill, border = 'none', borderWidth = 1, opacity = 1, radius = 0) {
  // cmu_graphics draws borders inside the shape, so inset by half the border
  const inset = border === 'none' ? 0 : borderWidth / 2;
  return `<rect x="${left + inset}" y="${top + inset}" width="${width - 2 * inset}" height="${height - 2 * inset}" rx="${radius}"` +
    ` fill="${fill}" stroke="${border}" stroke-width="${borderWidth}" opacity="${opacity}"/>`;
}

function drawCircle(cx, cy, r, fill, border = 'none') {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${border}"/>`;
}

function drawPanel(left, top, width, height, highlighted = false) {
  // soft dark box behind a section (glows gold if it needs attention)
  return `<rect class="box ${highlighted ? 'lit' : ''}" x="${left}" y="${top}" width="${width}" height="${height}" rx="14" fill="url(#panelShade)"/>`;
}

function drawGem(cx, cy, color, size, opacity = 1) {
  return `<image href="/static/images/${color}.png" x="${cx - size / 2}" y="${cy - size / 2}" width="${size}" height="${size}" opacity="${opacity}"/>`;
}

function drawGemIcon(cx, cy, size) {
  // simple cut-gem shape: wide top, pointed bottom
  const s = size / 2;
  const points = [[-s, -0.3 * s], [-0.55 * s, -0.8 * s], [0.55 * s, -0.8 * s], [s, -0.3 * s], [0, s]];
  return `<polygon points="${points.map(([x, y]) => `${cx + x},${cy + y}`).join(' ')}" fill="url(#goldShine)" stroke="rgb(120,90,20)"/>` +
    `<path d="M${cx - s} ${cy - 0.3 * s}H${cx + s}" stroke="rgb(120,90,20)" stroke-width="2"/>`;
}

function drawStar(cx, cy, r, fill, opacity = 1) {
  const q = r * 0.27;
  return `<path d="M${cx} ${cy - r}L${cx + q} ${cy - q}L${cx + r} ${cy}L${cx + q} ${cy + q}L${cx} ${cy + r}` +
    `L${cx - q} ${cy + q}L${cx - r} ${cy}L${cx - q} ${cy - q}Z" fill="${fill}" opacity="${opacity}"/>`;
}

function drawPill(cx, cy, width, height, fill, radius = height / 2) {
  return `<rect x="${cx - width / 2}" y="${cy - height / 2}" width="${width}" height="${height}" rx="${radius}" fill="${fill}"/>`;
}

function drawButton(label, left, top, width, height, action, {filled = false, size = 18, value = '', name = label, round = 10} = {}) {
  return `<g class="btn ${filled ? 'filled' : ''}" data-act="${action}" data-value="${escapeText(value)}" role="button" tabindex="0" aria-label="${escapeText(name)}">` +
    `<rect x="${left}" y="${top}" width="${width}" height="${height}" rx="${round}"/>` +
    drawText(label, left + width / 2, top + height / 2, {size, bold: true, color: filled ? inkColor : goldColor}) + '</g>';
}

function svg(width, height, label, content) {
  const fade = (id, from, to) => `<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`;
  const glow = (id, from, to) => `<radialGradient id="${id}"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></radialGradient>`;
  return `<svg viewBox="0 0 ${width} ${height}" role="group" aria-label="${label}"><defs>` +
    fade('goldShine', 'white', goldColor) + fade('goldText', 'rgb(248,224,140)', 'rgb(200,155,45)') +
    fade('cardShade', 'rgb(84,70,138)', 'rgb(30,26,52)') + fade('panelShade', 'rgba(44,46,82,.9)', 'rgba(20,21,42,.92)') +
    fade('wood', 'rgb(176,128,74)', 'rgb(104,70,38)') + glow('felt', 'rgb(74,58,128)', 'rgb(36,27,68)') +
    glow('halo', 'rgba(255,255,255,.28)', 'rgba(255,255,255,0)') + `</defs>${content}</svg>`;
}

function winnerOf(game) {
  // the winner stays unknown while the bids are being turned over
  return game.lastRound !== null && !game.hideWinner ? game.lastRound.winnerIndex : -1;
}

////////////////////////////////////////////////////////////////
// main board
////////////////////////////////////////////////////////////////

function drawBoard(state, ui) {
  const game = state.game;
  const layout = seatLayouts[game.players.length];
  // every part sits in its own group so that updates line up with what is already on the page
  const parts = [
    drawTable(),
    drawTopBar(state),
    drawText('MegaGem', 600, 35, {size: 30, color: 'url(#goldText)', font: 'title', bold: true}),
    drawMissions(game, 15, 64),
    drawValueChart(state, ui, 975, 64),
    drawAuctionCard(game, 470, 330),
    drawGemsForAuction(game, 650, 330),
    drawValueDisplay(game, 600, 478),
    drawLastRoundLine(game, 600, 556),
    drawPlayers(game, layout),
    drawHand(game, 370, 645, 460, 135),
    drawBidBox(state, ui, 850, 645, 335, 135)
  ];
  return `<div class="board">` + svg(1200, 800, 'Game table', parts.map(part => `<g>${part}</g>`).join('')) + '</div>';
}

function drawTallBoard(state, ui) {
  // upright phones: opponents on top, table in the middle, your hand and bid pinned to the bottom
  const game = state.game;
  const others = game.players.length - 1;
  const tableTop = 88 + Math.ceil(others / 2) * 112;
  const cy = tableTop + 156;
  const parts = [
    drawText('MegaGem', 10, 26, {size: 26, color: 'url(#goldText)', font: 'title', bold: true, align: 'left'}),
    drawMusicButton(232, 8, 36) + drawButton('Rules', 315, 8, 72, 36, 'rules', {size: 14}) + drawButton('Leave', 398, 8, 72, 36, 'leave', {size: 14}),
    drawText(`Round ${game.round} · ${game.deckSize} gems left`, 10, 60, {size: 13, color: mutedColor, align: 'left'}) +
      drawText(`Table ${state.code}`, 470, 60, {size: 13, color: mutedColor, align: 'right'}),
    drawPill(240, cy, 464, 312, 'rgb(28,20,24)', 64) + drawPill(240, cy, 456, 304, 'url(#wood)', 60) + drawPill(240, cy, 436, 284, 'url(#felt)', 50),
    drawAuctionCard(game, 115, tableTop + 106),
    drawGemsForAuction(game, 320, tableTop + 106),
    drawValueDisplay(game, 240, tableTop + 240)
  ];
  for (let step = 1; step <= others; step++) {
    const index = (game.you + step) % game.players.length;
    parts.push(drawPlayerPanel(game, index, step % 2 === 1 ? 122.5 : 357.5, 128 + Math.floor((step - 1) / 2) * 112, 225, true));
  }
  let y = tableTop + 330;
  parts.push(drawLastRoundLine(game, 240, y, 12));
  y += 28;
  parts.push(drawPlayerPanel(game, game.you, 122.5, y + 48, 225, true), drawValueChart(state, ui, 245, y, 225));
  y += 110;
  parts.push(drawMissions(game, 10, y, 460));
  y += 40 + 26 * 4;

  const dock = `<g>${drawHand(game, 10, 8, 460, 84)}</g><g>${drawBidBox(state, ui, 10, 98, 460, 135)}</g>`;
  return `<div class="board tall">${svg(480, y, 'Game table', parts.map(part => `<g>${part}</g>`).join(''))}` +
    `<div class="dock">${svg(480, 240, 'Your hand and bid', dock)}</div></div>`;
}

function drawTable() {
  const cx = 600, cy = 395;
  return `<g class="tableShadow">${drawPill(cx, cy, 820, 430, 'rgb(28,20,24)')}</g>` + // outer rim
    drawPill(cx, cy, 806, 416, 'url(#wood)') + // wood edge
    drawPill(cx, cy, 766, 376, 'rgb(24,17,40)') + // inner shadow
    drawPill(cx, cy, 760, 370, 'url(#felt)') + // felt
    `<ellipse cx="${cx}" cy="${cy}" rx="338" ry="154" fill="none" stroke="${goldColor}" stroke-width="1.5" opacity=".22"/>`; // inner line
}

function drawTopBar(state) {
  const game = state.game;
  return drawText(`Round ${game.round}`, 20, 35, {size: 18, bold: true, align: 'left'}) +
    drawText(`${game.deckSize} gems left in the deck`, 112, 35, {size: 14, color: mutedColor, align: 'left'}) +
    drawText(`Table ${state.code}`, 932, 35, {size: 14, color: mutedColor, align: 'right'}) +
    drawMusicButton(947, 18, 34) +
    drawButton('Rules', 1030, 18, 72, 34, 'rules', {size: 14}) +
    drawButton('Leave', 1113, 18, 72, 34, 'leave', {size: 14});
}

function drawMusicButton(x, y, height) {
  return drawButton(musicOn ? '♪ On' : '♪ Off', x, y, 72, height, 'music', {size: 14, name: musicOn ? 'Turn music off' : 'Turn music on'});
}

function drawAuctionCard(game, cx, cy) {
  const card = game.auction;
  const width = 130, height = 160;
  const left = cx - width / 2, top = cy - height / 2;
  let out = `<rect class="cardShadow" x="${left}" y="${top}" width="${width}" height="${height}" rx="12" fill="url(#cardShade)" stroke="${goldColor}" stroke-width="2.5"/>` +
    drawRect(left + 7, top + 7, width - 14, height - 14, 'none', goldColor, 1, 0.45, 7) +
    drawRect(left + 14, top + 15, width - 28, 24, cardColors[card.type], 'none', 1, 1, 6) +
    drawText(card.type.toUpperCase(), cx, top + 27, {size: 19, bold: true, color: inkColor, font: 'mid'});

  let subtitle;
  if (card.type === 'treasure') {
    // once somebody has won, the gems have already left the row
    const numGems = game.phase !== 'bidding' && !game.hideWinner ? game.lastRound.gemsTaken.length : Math.min(card.gems, game.auctionGems.length);
    out += drawTreasureCenter(cx, cy + 6, numGems);
    subtitle = numGems === 1 ? 'WIN 1 GEM' : `WIN ${numGems} GEMS`;
  } else {
    out += drawText(`$${card.amount}`, cx, cy + 6, {size: 34, bold: true, color: goldColor});
    subtitle = card.type === 'loan' ? 'REPAY AT END' : 'PAYS OUT AT END';
  }
  return `<g data-at="card">${out}${drawText(subtitle, cx, top + height - 24, {size: 11, bold: true, color: goldColor})}</g>`;
}

function drawTreasureCenter(cx, cy, numGems) {
  // gem icons centered on the card plus a couple of sparkles
  const spacing = 40;
  let out = '';
  for (let i = 0; i < numGems; i++) out += drawGemIcon(cx - (numGems - 1) * spacing / 2 + i * spacing, cy, 34);
  return out + drawStar(cx - 44, cy - 26, 6, 'white', 0.8) + drawStar(cx + 44, cy + 20, 5, 'white', 0.7) + drawStar(cx, cy - 30, 4, 'white', 0.6);
}

function drawGemsForAuction(game, cx, cy) {
  const spacing = 86;
  const numGems = game.auctionGems.length;
  const card = game.auction;
  const open = game.phase === 'bidding' || game.hideWinner;
  const forSale = card.type === 'treasure' && open ? card.gems : 0;
  let out = drawText(card.type === 'treasure' ? 'UP FOR AUCTION' : 'NEXT GEMS', cx, cy - 60, {size: 11, bold: true, color: mutedColor});
  game.auctionGems.forEach((color, i) => {
    // gems you can win right now float and glow, the others wait in the background
    const x = cx - (numGems - 1) * spacing / 2 + i * spacing;
    const live = i < forSale;
    out += `<g data-at="auction-${i}"><circle cx="${x}" cy="${cy + 8}" r="50" fill="url(#halo)" opacity="${live ? 1 : 0}"/>` +
      `<g class="${live ? 'float' : ''}">${drawGem(x, cy + 8, color, 76, live ? 1 : 0.4)}</g></g>`;
  });
  if (open && forSale === 1 && numGems > 1) out += drawText('Bidding on the left gem', cx, cy + 62, {size: 12, color: mutedColor});
  return out;
}

function drawValueDisplay(game, cx, cy) {
  // one column per color: the gem, what each is worth, how many are revealed
  let out = drawText('VALUE DISPLAY', cx, cy - 42, {size: 11, bold: true, color: mutedColor});
  Object.keys(game.display).forEach((color, i) => {
    const x = cx + (i - 2) * 64;
    out += `<g data-at="show-${color}"><rect x="${x - 28}" y="${cy - 27}" width="56" height="82" rx="12" fill="rgba(12,8,30,.38)"/>` +
      drawGem(x, cy - 5, color, 36) +
      drawText(`$${game.values[color]}`, x, cy + 25, {size: 16, bold: true, color: goldColor, extra: 'data-worth'}) +
      drawText(`×${game.display[color]}`, x, cy + 43, {size: 11, color: mutedColor}) + '</g>';
  });
  return out;
}

function drawValueChart(state, ui, left, top, width = 210) {
  // the host picked the chart, so everyone else needs to see it during the game
  const values = ui.rules.charts[state.settings.chart];
  const gap = (width - 24) / values.length;
  let out = drawPanel(left, top, width, 76) +
    drawText(`VALUE CHART ${state.settings.chart}`, left + 12, top + 15, {size: 11, bold: true, color: mutedColor, align: 'left'}) +
    drawText('revealed → worth', left + width - 12, top + 15, {size: 10, color: mutedColor, align: 'right'});
  values.forEach((value, i) => {
    const x = left + 12 + gap * (i + 0.5);
    out += drawText(i === 5 ? '5+' : i, x, top + 38, {size: 13}) + drawText(`$${value}`, x, top + 58, {size: 13, bold: true, color: goldColor});
  });
  return out;
}

function drawMissions(game, left, top, width = 240) {
  // the open missions anyone can still complete
  let out = drawPanel(left, top, width, 30 + 26 * game.missions.length) +
    drawText('MISSIONS', left + 12, top + 15, {size: 11, bold: true, color: mutedColor, align: 'left'});
  game.missions.forEach((mission, i) => {
    const y = top + 40 + i * 26;
    out += `<g data-at="mission-${i}">` + drawText(mission.name, left + 12, y, {size: 13, bold: true, align: 'left'}) +
      drawText(`+$${mission.points}`, left + width - 12, y, {size: 13, bold: true, color: goldColor, align: 'right'}) +
      drawMissionNeeds(mission, left + 85, y) + '</g>';
  });
  return out;
}

function drawMissionNeeds(mission, x, y) {
  // specific missions show the exact gems; generic ones get a short label
  if (mission.kind === 'specific') return mission.gems.map((gem, i) => drawGem(x + 9 + i * 20, y, gem, 18)).join('');
  const label = {sameAny: `${mission.size} of a kind`, differentAny: `${mission.size} different`, twoPairs: '2 pairs'}[mission.kind];
  return drawText(label, x, y, {size: 11, color: mutedColor, align: 'left'});
}

function drawLastRoundLine(game, cx, cy, size = 14) {
  const record = game.lastRound;
  if (winnerOf(game) === -1) return '';
  const card = record.auction;
  const name = record.winnerIndex === game.you ? 'You' : game.players[record.winnerIndex].name;
  let prize = `the $${card.amount} ${card.type}`;
  if (card.type === 'treasure') prize = record.gemsTaken.length === 1 ? '1 gem' : `${record.gemsTaken.length} gems`;
  let message = `${name} won ${prize} for $${record.bids[record.winnerIndex]}`;
  if (record.revealed !== null) message += ` and revealed ${record.revealed}`;
  if (record.wasTie) message += ' (tie)';
  return drawText(message, cx, cy, {size, bold: true});
}

////////////////////////////////////////////////////////////////
// players
////////////////////////////////////////////////////////////////

function drawPlayers(game, layout) {
  let out = '';
  for (let step = 0; step < game.players.length; step++) {
    const index = (game.you + step) % game.players.length; // your own seat is always at the bottom
    const [cx, cy] = layout.seats[step];
    out += drawPlayerPanel(game, index, cx, cy, 170, false);
    out += `<g>${drawPlayerMissions(game.players[index], ...layout.missions[step])}</g>`;
    out += `<g>${game.lastRound !== null ? drawSeatBid(game, index, ...layout.bids[step]) : ''}</g>`;
  }
  return out;
}

function drawPlayerPanel(game, index, cx, cy, width, compact) {
  const player = game.players[index];
  const isYou = index === game.you;
  const height = 96, pad = 14;
  const left = cx - width / 2, top = cy - height / 2;
  let out = drawPanel(left, top, width, height, winnerOf(game) === index);

  out += drawText(player.name.toUpperCase(), left + pad, top + 23, {size: 20, bold: true, font: 'mid', align: 'left', fit: width - 2 * pad - 45}) +
    `<g data-at="coins-${index}">${drawText(`$${player.coins}`, left + width - pad, top + 23, {size: 18, color: goldColor, bold: true, align: 'right'})}</g>`;

  // on phones the bid chip sits inside the panel, so leave room for it
  const chipRoom = compact && game.lastRound !== null ? 42 : 0;
  out += `<g>${drawCollection(player, index, left + pad, top + 53, width - 2 * pad - chipRoom)}</g>`;
  out += `<g>${chipRoom ? drawSeatBid(game, index, left + width - 28, top + 55) : ''}</g>`;

  // footer: hand size for everyone else, then loans and investments
  const footerY = top + height - 14;
  out += `<g data-at="hand-of-${index}">${drawText(isYou ? '' : `Hand: ${player.handSize}`, left + pad, footerY, {size: 11, color: mutedColor, align: 'left'})}</g>`;
  out += drawText(getMoneyText(player, compact), left + width - pad, footerY, {size: 11, color: mutedColor, align: 'right', fit: width - 2 * pad - (isYou ? 0 : 58)});
  return `<g data-at="player-${index}" class="${player.away ? 'away' : ''}">${out}<g data-at="tag-${index}">${drawStatusTag(game, player, cx, top)}</g></g>`;
}

function drawStatusTag(game, player, cx, cy) {
  // small label on the panel's top edge showing who the table is waiting for
  let label;
  if (player.away) label = player.waiting ? 'RECONNECTING' : 'AWAY · BOT PLAYING';
  else if (player.isBot) label = 'BOT';
  else if (player.waiting) label = game.phase === 'bidding' ? 'THINKING' : 'REVEALING';
  else if (game.phase === 'bidding') label = 'BID IN';
  else return '';
  const dots = player.waiting ? 20 : 0;
  const width = label.length * 6.2 + 18 + dots;
  const ready = label === 'BID IN';
  let out = `<rect x="${cx - width / 2}" y="${cy - 9}" width="${width}" height="18" rx="9" fill="${ready ? goldColor : 'rgb(52,54,92)'}"/>` +
    drawText(label, cx - dots / 2, cy, {size: 9, bold: true, color: ready ? inkColor : mutedColor});
  for (let i = 0; i < 3 && dots; i++) {
    out += `<circle class="dot" style="animation-delay:${i * 0.18}s" cx="${cx + width / 2 - 22 + i * 6}" cy="${cy}" r="1.8" fill="${goldColor}"/>`;
  }
  return out;
}

function drawCollection(player, index, left, cy, maxWidth) {
  // every gem in one row; once they don't fit, they overlap a bit more
  const numGems = player.collection.length;
  if (numGems === 0) return drawText('no gems yet', left, cy, {size: 11, color: mutedColor, align: 'left'});
  const gemSize = 26;
  const spacing = numGems > 1 ? Math.min(29, (maxWidth - gemSize) / (numGems - 1)) : 29;
  return player.collection.map((gem, i) => `<g data-at="gem-${index}-${i}">${drawGem(left + gemSize / 2 + i * spacing, cy, gem, gemSize)}</g>`).join('');
}

function getMoneyText(player, withMissions) {
  // only mention loans/investments that apply
  const parts = [];
  const bonus = player.missions.reduce((sum, mission) => sum + mission.points, 0);
  if (withMissions && bonus > 0) parts.push(`Missions +$${bonus}`);
  if (player.loans > 0) parts.push(`Loan $${player.loans}`);
  if (player.payout > 0) parts.push(`Inv $${player.payout}`);
  return parts.join(' · ');
}

function drawSeatBid(game, index, cx, cy) {
  // round chip: solid gold for the winner; faded once the next auction is open
  const isWinner = winnerOf(game) === index;
  return `<g data-at="chip-${index}" class="bidChip" opacity="${game.phase === 'bidding' ? 0.55 : 1}">` +
    `<circle cx="${cx}" cy="${cy}" r="19" fill="${isWinner ? goldColor : 'rgb(30,30,58)'}" stroke="${isWinner ? 'rgb(255,235,160)' : mutedColor}" stroke-width="1.5"/>` +
    `<circle cx="${cx}" cy="${cy}" r="14.5" fill="none" stroke="${isWinner ? inkColor : mutedColor}" stroke-dasharray="4 5" opacity=".45"/>` +
    drawText(`$${game.lastRound.bids[index]}`, cx, cy, {size: 12, bold: true, color: isWinner ? inkColor : textColor}) + '</g>';
}

function drawPlayerMissions(player, left, top) {
  // small box next to a player's panel listing missions they've completed
  if (player.missions.length === 0) return '';
  let out = drawPanel(left, top, 95, 22 + 17 * player.missions.length) +
    drawText('MISSIONS', left + 8, top + 11, {size: 9, bold: true, color: mutedColor, align: 'left'});
  player.missions.forEach((mission, i) => {
    const y = top + 28 + i * 17;
    out += drawText(mission.name, left + 8, y, {size: 11, bold: true, align: 'left'}) +
      drawText(`+$${mission.points}`, left + 89, y, {size: 11, bold: true, color: goldColor, align: 'right'});
  });
  return out;
}

function isChoosing(game) {
  return game.phase === 'chooseGem' && game.players[game.you].waiting;
}

function drawHand(game, left, top, width, height) {
  // your gem cards, held in a slight fan. They end up in the Value Display and never score.
  const choosing = isChoosing(game);
  const cx = left + width / 2;
  const short = height < 120;
  const cardWidth = short ? 56 : 78, cardHeight = short ? 62 : 98;
  const cardY = top + (short ? 45 : 73);
  let out = drawText('YOUR HAND', cx, top + (short ? 4 : 8), {size: 11, bold: true, color: choosing ? goldColor : mutedColor});
  if (game.hand.length === 0) out += drawText('empty', cx, cardY, {size: 14, color: mutedColor});

  game.hand.forEach((color, i) => {
    const fromMiddle = i - (game.hand.length - 1) / 2;
    const x = cx + fromMiddle * (cardWidth + 10), y = cardY + fromMiddle * fromMiddle * 2;
    // clickable only when you need to pick one
    out += `<g data-at="hand-${i}" ${choosing ? `class="pick" data-act="reveal" data-value="${color}" role="button" tabindex="0" aria-label="Reveal ${color}"` : ''}>` +
      `<g transform="rotate(${fromMiddle * 2.5} ${x} ${y})"><g class="held" style="color:${gemColors[color]}">` +
      `<rect x="${x - cardWidth / 2}" y="${y - cardHeight / 2}" width="${cardWidth}" height="${cardHeight}" rx="10" fill="url(#cardShade)" stroke="${choosing ? goldColor : gemColors[color]}" stroke-width="2"/>` +
      drawGem(x, y - (choosing && !short ? 7 : 0), color, short ? 44 : 60) +
      drawText(choosing && !short ? `press ${i + 1}` : '', x, y + cardHeight / 2 - 13, {size: 11, bold: true, color: goldColor}) + '</g></g></g>';
  });
  return out;
}

function drawBidBox(state, ui, left, top, width, height) {
  const game = state.game;
  const cx = left + width / 2, right = left + width;
  const choosing = isChoosing(game);
  const bidding = game.phase === 'bidding' && game.yourBid === null;
  let out = drawPanel(left, top, width, height, choosing || bidding);
  // the timer is a thin bar that drains along the top edge
  out += `<g opacity="${game.timeLeft === null ? 0 : 1}"><rect data-clock-bar x="${left + 16}" y="${top + 3}" width="${width - 32}" height="3" rx="1.5" fill="${goldColor}"/>` +
    drawText('', right - 18, top + 18, {size: 13, bold: true, color: goldColor, align: 'right', extra: 'data-clock'}) + '</g>';

  if (bidding) {
    const trackLeft = left + 26, trackWidth = width - 52;
    const share = game.maxBid > 0 ? ui.bid / game.maxBid : 0;
    const knob = trackLeft + trackWidth * share;
    out += drawText(ui.message || `YOUR BID · UP TO $${game.maxBid}`, cx, top + 18, {size: 11, bold: true, color: ui.message ? cardColors.loan : mutedColor}) +
      drawButton('−', left + 18, top + 30, 40, 36, 'change', {value: -1, size: 22, name: 'Lower bid', round: 18}) +
      `<g data-at="bid">${drawText(`$${ui.bid}`, cx, top + 47, {size: 32, bold: true, color: goldColor})}</g>` +
      drawButton('+', right - 58, top + 30, 40, 36, 'change', {value: 1, size: 22, name: 'Raise bid', round: 18}) +
      `<g data-slider><rect x="${left + 10}" y="${top + 67}" width="${width - 20}" height="26" fill="transparent"/>` +
      `<rect data-track x="${trackLeft}" y="${top + 78}" width="${trackWidth}" height="5" rx="2.5" fill="rgba(255,255,255,.16)"/>` +
      `<rect x="${trackLeft}" y="${top + 78}" width="${knob - trackLeft}" height="5" rx="2.5" fill="${goldColor}"/>` +
      `<circle cx="${knob}" cy="${top + 80.5}" r="9" fill="url(#goldShine)" stroke="${inkColor}"/></g>` +
      drawButton(`Bid $${ui.bid}`, left + 18, top + 95, width - 36, 31, 'bid', {filled: true, size: 17});
    return `<g data-at="box-bid">${out}</g>`;
  }

  const waiting = game.players.filter(player => player.waiting).map(player => player.name).join(', ');
  const winner = winnerOf(game);
  let heading, line;
  if (choosing) [heading, line] = ['You won!', 'Pick a gem from your hand to reveal'];
  else if (game.phase === 'bidding') [heading, line] = [`You bid $${game.yourBid}`, `Waiting for ${waiting}`];
  else if (game.phase === 'chooseGem') [heading, line] = [`${game.players[winner].name} won`, 'Choosing a gem to reveal'];
  else if (winner === -1) [heading, line] = ['Bids are in', ''];
  else [heading, line] = [winner === game.you ? 'You won!' : `${game.players[winner].name} won`, ''];
  return `<g data-at="box-wait">${out}` + drawText(heading, cx, top + height / 2 - (line ? 12 : 0), {size: 24, bold: true, color: goldColor}) +
    drawText(line, cx, top + height / 2 + 18, {size: 13, color: mutedColor, fit: width * 1.15}) + '</g>';
}
