import { createTable } from './table.js';

const SUIT_SYMBOLS = { C: '♣', D: '♦', H: '♥', S: '♠', NT: 'NT' };
const SUIT_LABELS = {
  C: '♣ Clubs',
  D: '♦ Diamonds',
  H: '♥ Hearts',
  S: '♠ Spades',
  NT: 'NT No Trump',
};
const SUITS = ['C', 'D', 'H', 'S'];
const BID_SUITS = ['C', 'D', 'H', 'S', 'NT'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

const SPEED_PRESETS = {
  slow: { aiDelay: 1100, winHold: 1200, flyMs: 650 },
  normal: { aiDelay: 520, winHold: 800, flyMs: 560 },
  fast: { aiDelay: 180, winHold: 420, flyMs: 360 },
};

const uiState = {
  data: null,
  aiTimer: null,
  toastTimer: null,
  seenTrickKey: null,
  trickAnim: null, // { trick, flying: boolean }
  trickAnimTimer1: null,
  trickAnimTimer2: null,
  selectedBidLevel: null,
  selectedPartnerSuit: 'C',
};

const el = {
  roundBadge: document.getElementById('roundBadge'),
  btnMenu: document.getElementById('btnMenu'),
  menuDropdown: document.getElementById('menuDropdown'),
  speedGroup: document.getElementById('speedGroup'),
  btnLastTrick: document.getElementById('btnLastTrick'),
  btnScores: document.getElementById('btnScores'),
  btnNewDeal: document.getElementById('btnNewDeal'),
  seatNorth: document.getElementById('seatNorth'),
  seatWest: document.getElementById('seatWest'),
  seatEast: document.getElementById('seatEast'),
  seatSouth: document.getElementById('seatSouth'),
  southDock: document.getElementById('southDock'),
  southBidSlot: document.getElementById('southBidSlot'),
  southTrickZone: document.getElementById('southTrickZone'),
  myInfoBox: document.getElementById('myInfoBox'),
  southHand: document.getElementById('southHand'),
  centerArena: document.getElementById('centerArena'),
  modalBackdrop: document.getElementById('modalBackdrop'),
  modalTitle: document.getElementById('modalTitle'),
  modalBody: document.getElementById('modalBody'),
  modalClose: document.getElementById('modalClose'),
  toast: document.getElementById('toast'),
};

const table = createTable();

function getSpeedPreset() {
  const key = uiState.data?.settings?.gameSpeed || 'normal';
  return SPEED_PRESETS[key] || SPEED_PRESETS.normal;
}

function parseCard(code) {
  const suit = code.slice(-1);
  const rank = code.slice(0, -1);
  const isRed = suit === 'H' || suit === 'D';
  return { rank, suit, symbol: SUIT_SYMBOLS[suit], isRed, code };
}

function formatCardText(code) {
  if (!code) return '';
  const p = parseCard(code);
  return `${p.rank}${p.symbol}`;
}

function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.classList.remove('hidden');
  clearTimeout(uiState.toastTimer);
  uiState.toastTimer = setTimeout(() => {
    el.toast.classList.add('hidden');
  }, 2200);
}

function renderPlayingCardHtml(code, extraClass = '') {
  const p = parseCard(code);
  return `
    <div class="playing-card ${p.isRed ? 'red' : ''} ${extraClass}">
      <div class="card-corner">
        <span>${p.rank}</span>
        <span class="card-suit-small">${p.symbol}</span>
      </div>
      <div class="card-center-suit">${p.symbol}</div>
      <div class="card-corner card-corner-bottom">
        <span>${p.rank}</span>
        <span class="card-suit-small">${p.symbol}</span>
      </div>
    </div>
  `;
}

/**
 * 90-degree alternating ladder of won trick cards + big bold trick count beside it.
 */
function renderTrickLadderHtml(count) {
  let cards = '';
  for (let i = 0; i < count; i++) {
    const horiz = i % 2 === 1 ? 'horiz' : '';
    cards += `<span class="ladder-card ${horiz}" aria-hidden="true"></span>`;
  }
  return `
    <div class="trick-ladder-wrap ${count > 0 ? 'has-tricks' : ''}" title="${count} tricks won">
      ${count > 0 ? `<div class="trick-ladder">${cards}</div>` : ''}
      <span class="trick-count-big">${count}</span>
    </div>
  `;
}

function clearTrickAnim() {
  clearTimeout(uiState.trickAnimTimer1);
  clearTimeout(uiState.trickAnimTimer2);
  uiState.trickAnimTimer1 = null;
  uiState.trickAnimTimer2 = null;
  uiState.trickAnim = null;
}

function applyNewView(view, { initial = false } = {}) {
  if (!view) return;
  const g = view.game;
  const newTrickKey = g?.lastTrick ? `${g.id}:${g.lastTrick.trickNumber}` : null;

  if (initial) {
    uiState.seenTrickKey = newTrickKey;
    uiState.data = view;
    render();
    scheduleAiIfNeeded();
    return;
  }

  const trickJustCompleted =
    Boolean(newTrickKey) &&
    newTrickKey !== uiState.seenTrickKey &&
    g.lastTrick &&
    (g.phase === 'playing' || g.phase === 'round_over');

  uiState.data = view;

  if (trickJustCompleted) {
    uiState.seenTrickKey = newTrickKey;
    clearTrickAnim();
    uiState.trickAnim = { trick: g.lastTrick, flying: false };
    render();

    const preset = getSpeedPreset();
    uiState.trickAnimTimer1 = setTimeout(() => {
      if (!uiState.trickAnim) return;
      uiState.trickAnim.flying = true;
      render();

      uiState.trickAnimTimer2 = setTimeout(() => {
        uiState.trickAnim = null;
        render();
        scheduleAiIfNeeded();
      }, preset.flyMs);
    }, preset.winHold);
    return;
  }

  render();
  scheduleAiIfNeeded();
}

function stopAiTimer() {
  clearTimeout(uiState.aiTimer);
  uiState.aiTimer = null;
}

function scheduleAiIfNeeded() {
  if (uiState.trickAnim) return;
  if (!uiState.data?.game?.isAiTurn) {
    stopAiTimer();
    return;
  }
  if (uiState.aiTimer) return;

  uiState.aiTimer = setTimeout(() => {
    uiState.aiTimer = null;
    if (uiState.trickAnim || !uiState.data?.game?.isAiTurn) return;
    try {
      applyNewView(table.playAiTurn());
    } catch (err) {
      showToast(err.message);
    }
  }, getSpeedPreset().aiDelay);
}

function startNewRound(options) {
  stopAiTimer();
  clearTrickAnim();
  applyNewView(table.newRound(options), { initial: true });
}

function doHumanAction(payload) {
  if (uiState.trickAnim) return;
  try {
    applyNewView(table.playHumanAction(payload));
  } catch (err) {
    showToast(err.message);
  }
}

function getLastBidForSeat(game, seat) {
  for (let i = game.auction.length - 1; i >= 0; i--) {
    if (game.auction[i].seat === seat) return game.auction[i];
  }
  return null;
}

function hasYellowBorder(game, seat) {
  // During bidding: whoever's turn it is gets the yellow border.
  // Once bidding is won: the King (declarer) keeps the yellow border permanently!
  if (game.phase === 'bidding') {
    return game.currentTurn === seat;
  }
  return Boolean(game.declarer && game.declarer === seat);
}

function renderAiSeat(container, seat) {
  const { game, scores, seatNames } = uiState.data;
  const isTurn = !uiState.trickAnim && game.currentTurn === seat;
  const isAnimWinner = uiState.trickAnim?.trick?.winner === seat;
  const yellowRing = hasYellowBorder(game, seat);
  const isDealer = game.dealer === seat;
  const isKing = game.declarer === seat;
  const isPartner = game.partnerRevealed && game.partnerSeat === seat && !game.isSolo;
  const lastBid = game.phase === 'bidding' ? getLastBidForSeat(game, seat) : null;

  const tags = [];
  if (isDealer) tags.push('<span class="tag-mini tag-dealer">D</span>');
  if (isKing) tags.push('<span class="tag-mini tag-declarer">👑 KING</span>');
  if (isPartner) tags.push('<span class="tag-mini tag-partner">PARTNER</span>');
  if (isTurn) tags.push('<span class="tag-mini tag-thinking">…</span>');

  const bidBubbleHtml = lastBid
    ? `<div class="bid-bubble ${lastBid.type === 'PASS' ? 'pass' : ''}">${
        lastBid.type === 'PASS'
          ? 'PASS'
          : `${lastBid.level}${SUIT_SYMBOLS[lastBid.suit]}`
      }</div>`
    : '';

  const showTricks = game.phase === 'playing' || game.phase === 'round_over';
  const trickLadderHtml = showTricks ? renderTrickLadderHtml(game.tricksWon[seat]) : '';

  // Put bid bubble right beside name card (left of East, right of West/North)
  const seatCardHtml = `
    <div class="seat-card ${isTurn ? 'active-turn' : ''} ${yellowRing ? 'yellow-ring' : ''} ${isAnimWinner ? 'winner-pulse' : ''}">
      <div class="seat-titlebar">
        <span>${seatNames[seat]}</span>
      </div>
      <div class="seat-body">
        <div class="seat-stats">
          <span>🂠${game.handCounts[seat]}</span>
          <span>${scores[seat]}PT</span>
        </div>
        ${tags.length ? `<div class="seat-tags">${tags.join('')}</div>` : ''}
      </div>
    </div>
  `;

  const mainRow =
    seat === 'East'
      ? `<div class="seat-main-row">${bidBubbleHtml}${seatCardHtml}</div>`
      : `<div class="seat-main-row">${seatCardHtml}${bidBubbleHtml}</div>`;

  container.innerHTML = `${mainRow}${trickLadderHtml}`;
}

function renderTrickStage(plays, calledCard, winnerSeat = null, flying = false) {
  const { seatNames } = uiState.data;
  const bySeat = {};
  for (const p of plays) bySeat[p.seat] = p.card;

  const slot = (seat, cls) => {
    const card = bySeat[seat];
    if (!card) return `<div class="trick-slot ${cls}"></div>`;
    const classes = [];
    if (card === calledCard) classes.push('called-highlight');
    if (winnerSeat === seat) classes.push('winning-card');
    return `<div class="trick-slot ${cls}">${renderPlayingCardHtml(card, classes.join(' '))}</div>`;
  };

  const flyCls = flying && winnerSeat ? `fly-${winnerSeat}` : '';
  const bannerHtml =
    winnerSeat && !flying
      ? `<div class="trick-winner-banner">★ ${seatNames[winnerSeat].toUpperCase()} WON! ★</div>`
      : '';

  const partnerCallLead = plays.length > 0 && plays[0].partnerCallLead && !winnerSeat;
  const callBannerHtml = partnerCallLead
    ? `<div class="call-partner-banner">👑 CALLING PARTNER (${formatCardText(calledCard)})!</div>`
    : '';

  el.centerArena.innerHTML = `
    <div class="trick-stage">
      <div class="trick-grid ${flyCls}">
        ${slot('North', 'trick-slot-north')}
        ${slot('West', 'trick-slot-west')}
        ${slot('East', 'trick-slot-east')}
        ${slot('South', 'trick-slot-south')}
      </div>
      ${bannerHtml}
      ${callBannerHtml}
    </div>
  `;
}

function renderCenterArena() {
  const { game, seatNames } = uiState.data;

  if (uiState.trickAnim) {
    const { trick, flying } = uiState.trickAnim;
    renderTrickStage(trick.plays, game.calledCard, trick.winner, flying);
    return;
  }

  if (game.phase === 'wash_check') {
    el.centerArena.innerHTML = `
      <div class="arena-panel">
        <div class="retro-titlebar">
          <span>WASH (${game.southPoints.total} PTS)</span>
        </div>
        <div class="retro-body">
          <div class="bid-actions-row">
            <button id="btnPlayAnyway" class="btn btn-white">PLAY</button>
            <button id="btnWashNow" class="btn btn-pink">WASH</button>
          </div>
        </div>
      </div>
    `;
    document.getElementById('btnWashNow').onclick = () => doHumanAction({ actionType: 'wash' });
    document.getElementById('btnPlayAnyway').onclick = () => doHumanAction({ actionType: 'play_anyway' });
    return;
  }

  if (game.phase === 'bidding') {
    // No central auction table! Bids show beside each player's name.
    // Only show the 2-dropdown bid picker (Number first, then Suit) when it's YOUR turn.
    if (!game.isSouthTurn) {
      el.centerArena.innerHTML = '';
      return;
    }

    const suitsByLevel = {};
    for (const b of game.legalBids) {
      if (b.type === 'BID') {
        (suitsByLevel[b.level] ||= []).push(b.suit);
      }
    }
    const availableLevels = [1, 2, 3, 4, 5, 6, 7].filter((lvl) => suitsByLevel[lvl]?.length > 0);
    if (!availableLevels.includes(uiState.selectedBidLevel)) {
      uiState.selectedBidLevel = availableLevels[0] || null;
    }

    const levelOptionsHtml = availableLevels
      .map(
        (lvl) =>
          `<option value="${lvl}" ${lvl === uiState.selectedBidLevel ? 'selected' : ''}>${lvl} (${6 + lvl}T)</option>`,
      )
      .join('');

    const currentSuits = suitsByLevel[uiState.selectedBidLevel] || [];
    const suitOptionsHtml = currentSuits
      .map((s) => `<option value="${s}">${SUIT_LABELS[s]}</option>`)
      .join('');

    el.centerArena.innerHTML = `
      <div class="arena-panel">
        <div class="retro-titlebar">
          <span>YOUR BID</span>
        </div>
        <div class="retro-body">
          ${
            availableLevels.length
              ? `
                <div class="dual-select-row">
                  <div class="field">
                    <label for="selBidLevel">NUMBER</label>
                    <select id="selBidLevel" class="select">${levelOptionsHtml}</select>
                  </div>
                  <div class="field">
                    <label for="selBidSuit">SUIT</label>
                    <select id="selBidSuit" class="select">${suitOptionsHtml}</select>
                  </div>
                </div>
              `
              : ''
          }
          <div class="bid-actions-row">
            <button id="btnPassBid" class="btn btn-yellow">PASS</button>
            ${availableLevels.length ? '<button id="btnSubmitBid" class="btn btn-pink">BID</button>' : ''}
          </div>
        </div>
      </div>
    `;

    const selLevel = document.getElementById('selBidLevel');
    const selSuit = document.getElementById('selBidSuit');
    if (selLevel && selSuit) {
      selLevel.onchange = () => {
        uiState.selectedBidLevel = Number(selLevel.value);
        const suits = suitsByLevel[uiState.selectedBidLevel] || [];
        selSuit.innerHTML = suits
          .map((s) => `<option value="${s}">${SUIT_LABELS[s]}</option>`)
          .join('');
      };
      document.getElementById('btnSubmitBid').onclick = () =>
        doHumanAction({
          actionType: 'bid',
          level: Number(selLevel.value),
          suit: selSuit.value,
        });
    }
    document.getElementById('btnPassBid').onclick = () => doHumanAction({ actionType: 'pass' });
    return;
  }

  if (game.phase === 'call_partner') {
    if (!game.isSouthTurn) {
      el.centerArena.innerHTML = '';
      return;
    }

    const southSet = new Set(game.southHand);
    const suitOpts = SUITS.map(
      (s) =>
        `<option value="${s}" ${s === uiState.selectedPartnerSuit ? 'selected' : ''}>${SUIT_LABELS[s]}</option>`,
    ).join('');

    const buildRankOpts = (suit) =>
      RANKS.map((rank) => {
        const code = `${rank}${suit}`;
        const tag = southSet.has(code) ? ' (SOLO)' : '';
        return `<option value="${rank}">${rank}${SUIT_SYMBOLS[suit]}${tag}</option>`;
      }).join('');

    el.centerArena.innerHTML = `
      <div class="arena-panel">
        <div class="retro-titlebar">
          <span>CALL PARTNER • ${game.contract.level}${SUIT_SYMBOLS[game.contract.suit]}</span>
        </div>
        <div class="retro-body">
          <div class="dual-select-row">
            <div class="field">
              <label for="selPartnerSuit">SUIT</label>
              <select id="selPartnerSuit" class="select">${suitOpts}</select>
            </div>
            <div class="field">
              <label for="selPartnerRank">NUMBER</label>
              <select id="selPartnerRank" class="select">${buildRankOpts(uiState.selectedPartnerSuit)}</select>
            </div>
          </div>
          <div class="bid-actions-row">
            <button id="btnCallPartner" class="btn btn-pink">CALL CARD</button>
          </div>
        </div>
      </div>
    `;

    const selSuit = document.getElementById('selPartnerSuit');
    const selRank = document.getElementById('selPartnerRank');
    selRank.value = 'A';
    selSuit.onchange = () => {
      uiState.selectedPartnerSuit = selSuit.value;
      const prevRank = selRank.value;
      selRank.innerHTML = buildRankOpts(selSuit.value);
      selRank.value = prevRank || 'A';
    };
    document.getElementById('btnCallPartner').onclick = () =>
      doHumanAction({
        actionType: 'call_partner',
        card: `${selRank.value}${selSuit.value}`,
      });
    return;
  }

  if (game.phase === 'playing') {
    renderTrickStage(game.currentTrick, game.calledCard, null, false);
    return;
  }

  if (game.phase === 'round_over' && game.summary) {
    const s = game.summary;
    const southOnDeclarerSide = s.declarer === 'South' || s.partnerSeat === 'South';
    const southWon = southOnDeclarerSide ? s.declarerWon : !s.declarerWon;

    const kingTeamSeats = s.isSolo ? [s.declarer] : [s.declarer, s.partnerSeat];
    const defTeamSeats = ['South', 'West', 'North', 'East'].filter(
      (seat) => !kingTeamSeats.includes(seat),
    );

    const renderMiniHand = (seat) => {
      const cards = s.initialHands?.[seat] || [];
      if (!cards.length) return '';
      return `<div class="mini-dealt-hand">${cards
        .map((code) => {
          const p = parseCard(code);
          const isCalled = code === s.calledCard;
          return `<span class="mini-card-chip ${p.isRed ? 'red' : ''} ${isCalled ? 'called' : ''}">${p.rank}${p.symbol}</span>`;
        })
        .join('')}</div>`;
    };

    const renderPlayerCard = (seat) => {
      const role =
        seat === s.declarer
          ? '<span class="tag-mini tag-declarer">👑 KING</span>'
          : seat === s.partnerSeat && !s.isSolo
            ? '<span class="tag-mini tag-partner">★ PARTNER</span>'
            : '';
      const gain = s.pointsAwarded?.[seat] || 0;
      const tricks = s.tricksWon?.[seat] ?? game.tricksWon[seat] ?? 0;
      return `
        <div class="team-player-box">
          <div class="team-player-top">
            <span>${seatNames[seat]} ${role}</span>
            <span>${tricks}T ${gain > 0 ? `• +${gain}PT` : ''}</span>
          </div>
          ${renderMiniHand(seat)}
        </div>
      `;
    };

    el.centerArena.innerHTML = `
      <div class="round-over-view">
        <div class="round-over-hero ${southWon ? '' : 'is-lose'}">
          <h2 class="round-over-outcome">${southWon ? 'WIN' : 'LOSE'}</h2>
          <div class="round-over-sub">
            <span class="pill pill-white">${s.contract.level}${SUIT_SYMBOLS[s.contract.suit]}</span>
            <span class="pill pill-yellow">CALLED ${formatCardText(s.calledCard)}</span>
            <span class="pill pill-muted">KING TEAM ${s.declarerTricks}/${s.targetTricks}T</span>
          </div>
        </div>
        <div class="teams-split">
          <div class="team-col">
            <div class="team-col-header king-side">
              <span>👑 KING TEAM</span>
              <span>${s.declarerTricks}T ${s.declarerWon ? '★' : ''}</span>
            </div>
            ${kingTeamSeats.map(renderPlayerCard).join('')}
          </div>
          <div class="team-col">
            <div class="team-col-header def-side">
              <span>DEFENDERS</span>
              <span>${s.defenderTricks}T ${!s.declarerWon ? '★' : ''}</span>
            </div>
            ${defTeamSeats.map(renderPlayerCard).join('')}
          </div>
        </div>
        <div class="round-over-footer">
          <button id="btnDealNext" class="btn btn-pink">▶ NEXT ROUND</button>
        </div>
      </div>
    `;
    document.getElementById('btnDealNext').onclick = () => startNewRound();
  }
}

function renderMyInfoBox() {
  const { game, scores, seatNames } = uiState.data;

  // Before contract is set (bidding / wash_check)
  if (!game.contract) {
    el.myInfoBox.innerHTML = `
      <div class="my-info-title"><span>MY INFO</span><span>${scores.South}PT</span></div>
      <div class="my-info-body">
        <div class="info-row">
          <span class="info-key">HAND PTS</span>
          <span class="info-val info-val-highlight">${game.southPoints.total}</span>
        </div>
        ${
          game.highestBid
            ? `<div class="info-row">
                 <span class="info-key">TOP BID</span>
                 <span class="info-val">${game.highestBid.level}${SUIT_SYMBOLS[game.highestBid.suit]} (${seatNames[game.highestBid.seat]})</span>
               </div>`
            : ''
        }
      </div>
    `;
    return;
  }

  const targetDeclarer = 6 + game.contract.level;
  const targetDefender = 8 - game.contract.level;
  const isKing = game.declarer === 'South';
  const isSecretPartner = game.southIsSecretPartner;
  const onDeclarerSide = isKing || isSecretPartner;

  // Calculate known team tricks for South
  let myNeedLabel = '';
  let myNeedVal = '';
  if (onDeclarerSide) {
    let have = game.tricksWon.South;
    if (isSecretPartner) {
      have += game.tricksWon[game.declarer];
    } else if (isKing && game.partnerRevealed && !game.isSolo && game.partnerSeat) {
      have += game.tricksWon[game.partnerSeat];
    }
    const left = Math.max(0, targetDeclarer - have);
    myNeedLabel = 'NEED TO WIN';
    myNeedVal = `${left} MORE (${have}/${targetDeclarer})`;
  } else {
    let have = game.tricksWon.South;
    if (game.partnerRevealed) {
      for (const s of ['West', 'North', 'East']) {
        if (s !== game.declarer && s !== game.partnerSeat) {
          have += game.tricksWon[s];
        }
      }
    }
    const left = Math.max(0, targetDefender - have);
    myNeedLabel = 'DEFEND GOAL';
    myNeedVal = `${left} MORE (${have}/${targetDefender})`;
  }

  let partnerText = '—';
  if (game.calledCard) {
    const cardStr = formatCardText(game.calledCard);
    if (game.partnerRevealed) {
      partnerText = game.isSolo
        ? `${cardStr} (SOLO)`
        : `${cardStr} • ${seatNames[game.partnerSeat]}`;
    } else if (isSecretPartner) {
      partnerText = `${cardStr} • YOU!`;
    } else {
      partnerText = cardStr;
    }
  }

  el.myInfoBox.innerHTML = `
    <div class="my-info-title">
      <span>👑 ${seatNames[game.declarer]} • ${game.contract.level}${SUIT_SYMBOLS[game.contract.suit]}</span>
      <span>${scores.South}PT</span>
    </div>
    <div class="my-info-body">
      <div class="info-row">
        <span class="info-key">PARTNER</span>
        <span class="info-val">${partnerText}</span>
      </div>
      <div class="info-row">
        <span class="info-key">${myNeedLabel}</span>
        <span class="info-val info-val-highlight">${myNeedVal}</span>
      </div>
    </div>
  `;
}

function renderSouthHand() {
  const { game } = uiState.data;
  const isTurn = !uiState.trickAnim && game.currentTurn === 'South';
  const yellowRing = hasYellowBorder(game, 'South');

  el.southDock.classList.toggle('yellow-ring', yellowRing);

  const tags = [];
  if (game.dealer === 'South') tags.push('<span class="pill pill-muted">D</span>');
  if (game.declarer === 'South') tags.push('<span class="pill pill-yellow">👑 KING</span>');
  if (game.southIsSecretPartner) tags.push('<span class="pill pill-pink">★ PARTNER</span>');
  if (isTurn) tags.push('<span class="pill pill-yellow">YOUR TURN</span>');

  el.seatSouth.innerHTML = `<span>YOU</span>${tags.join('')}`;

  // Show South's latest bid beside name during bidding
  const southBid = game.phase === 'bidding' ? getLastBidForSeat(game, 'South') : null;
  el.southBidSlot.innerHTML = southBid
    ? `<div class="bid-bubble ${southBid.type === 'PASS' ? 'pass' : ''}">${
        southBid.type === 'PASS'
          ? 'PASS'
          : `${southBid.level}${SUIT_SYMBOLS[southBid.suit]}`
      }</div>`
    : '';

  // South's 90-degree trick ladder outside the name card (bottom-left of felt)
  const showTricks = game.phase === 'playing' || game.phase === 'round_over';
  el.southTrickZone.innerHTML = showTricks ? renderTrickLadderHtml(game.tricksWon.South) : '';

  const legalSet = new Set(game.legalCards || []);
  const canPlayCard = game.phase === 'playing' && isTurn;

  el.southHand.innerHTML = game.southHand
    .map((code) => {
      const playable = canPlayCard && legalSet.has(code);
      const dimmed = canPlayCard && !playable;
      const isCalled = code === game.calledCard;
      return `
        <button
          class="hand-card-btn ${playable ? 'playable' : ''} ${dimmed ? 'disabled-card' : ''}"
          data-card="${code}"
          ${playable ? '' : 'disabled'}
          role="listitem"
          aria-label="${formatCardText(code)}"
        >
          ${renderPlayingCardHtml(code, isCalled ? 'called-highlight' : '')}
        </button>
      `;
    })
    .join('');

  el.southHand.querySelectorAll('.hand-card-btn.playable').forEach((btn) => {
    btn.onclick = () => doHumanAction({ actionType: 'play_card', card: btn.dataset.card });
  });
}

function renderSpeedButtons() {
  const cur = uiState.data?.settings?.gameSpeed || 'normal';
  el.speedGroup.querySelectorAll('.speed-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.speed === cur);
  });
}

function render() {
  if (!uiState.data?.game) return;
  const { game } = uiState.data;

  el.roundBadge.textContent = `RND ${String(game.roundNumber).padStart(2, '0')}`;

  el.btnLastTrick.classList.toggle('hidden', !game.lastTrick);

  renderSpeedButtons();

  // When round is over (and trick-win animation has finished), hide the table seats & hand dock
  // so the full WIN / LOSE + 2v2 teams + dealt hands view takes center stage cleanly!
  const showRoundOverScreen = game.phase === 'round_over' && !uiState.trickAnim;
  el.seatNorth.classList.toggle('hidden', showRoundOverScreen);
  el.seatWest.classList.toggle('hidden', showRoundOverScreen);
  el.seatEast.classList.toggle('hidden', showRoundOverScreen);
  el.southTrickZone.classList.toggle('hidden', showRoundOverScreen);
  el.myInfoBox.classList.toggle('hidden', showRoundOverScreen);
  el.southDock.classList.toggle('hidden', showRoundOverScreen);

  if (!showRoundOverScreen) {
    renderAiSeat(el.seatNorth, 'North');
    renderAiSeat(el.seatWest, 'West');
    renderAiSeat(el.seatEast, 'East');
    renderMyInfoBox();
    renderSouthHand();
  }
  renderCenterArena();
}

function closeMenu() {
  el.menuDropdown.classList.add('hidden');
  el.btnMenu.setAttribute('aria-expanded', 'false');
}

function openModal(title, html) {
  closeMenu();
  el.modalTitle.textContent = title;
  el.modalBody.innerHTML = html;
  el.modalBackdrop.classList.remove('hidden');
}

function closeModal() {
  el.modalBackdrop.classList.add('hidden');
}

function showLastTrickModal() {
  const lt = uiState.data?.game?.lastTrick;
  if (!lt) return;
  const { seatNames } = uiState.data;
  const rows = lt.plays
    .map((p) => {
      const win = p.seat === lt.winner ? ' <span class="pill pill-yellow">WON</span>' : '';
      return `<tr><td>${seatNames[p.seat]}</td><td><strong>${formatCardText(p.card)}</strong>${win}</td></tr>`;
    })
    .join('');
  openModal(
    `TRICK #${lt.trickNumber}`,
    `<table class="score-table"><thead><tr><th>PLAYER</th><th>CARD</th></tr></thead><tbody>${rows}</tbody></table>`,
  );
}

function showScoresModal() {
  const { scores, seatNames, roundHistory } = uiState.data;
  const sorted = ['South', 'West', 'North', 'East'].sort((a, b) => scores[b] - scores[a]);
  const leaderRows = sorted
    .map((s, i) => `<tr><td>#${i + 1}</td><td><strong>${seatNames[s]}</strong></td><td><strong>${scores[s]}</strong></td></tr>`)
    .join('');

  const histRows = roundHistory.length
    ? roundHistory
        .map((r) => {
          const team = r.isSolo ? `${seatNames[r.declarer]} (SOLO)` : `${seatNames[r.declarer]} & ${seatNames[r.partnerSeat]}`;
          const southOnDeclarerSide = r.declarer === 'South' || r.partnerSeat === 'South';
          const southWon = southOnDeclarerSide ? r.declarerWon : !r.declarerWon;
          return `<tr><td>R${r.roundNumber}</td><td>${r.contract.level}${SUIT_SYMBOLS[r.contract.suit]}</td><td>${team}</td><td>${r.declarerTricks}/${r.targetTricks} ${southWon ? 'WIN' : 'LOSE'}</td></tr>`;
        })
        .join('')
    : '<tr><td colspan="4">NO ROUNDS YET</td></tr>';

  openModal(
    'SCORES',
    `
      <table class="score-table">
        <thead><tr><th>#</th><th>PLAYER</th><th>PTS</th></tr></thead>
        <tbody>${leaderRows}</tbody>
      </table>
      <table class="score-table">
        <thead><tr><th>RND</th><th>BID</th><th>TEAM</th><th>RES</th></tr></thead>
        <tbody>${histRows}</tbody>
      </table>
      <div class="bid-actions-row">
        <button id="btnResetScores" class="btn btn-danger">RESET SCORES</button>
      </div>
    `,
  );

  document.getElementById('btnResetScores').onclick = () => {
    closeModal();
    startNewRound({ resetMatch: true });
    showToast('SCORES RESET');
  };
}

// Hamburger menu events
el.btnMenu.onclick = (e) => {
  e.stopPropagation();
  const isOpen = !el.menuDropdown.classList.contains('hidden');
  el.menuDropdown.classList.toggle('hidden', isOpen);
  el.btnMenu.setAttribute('aria-expanded', String(!isOpen));
};

document.addEventListener('click', (e) => {
  if (!el.menuDropdown.contains(e.target) && e.target !== el.btnMenu) {
    closeMenu();
  }
});

el.speedGroup.querySelectorAll('.speed-btn').forEach((btn) => {
  btn.onclick = () => {
    uiState.data = table.setSpeed(btn.dataset.speed);
    renderSpeedButtons();
    showToast(`SPEED: ${btn.dataset.speed.toUpperCase()}`);
  };
});

el.btnLastTrick.onclick = showLastTrickModal;
el.btnScores.onclick = showScoresModal;
el.modalClose.onclick = closeModal;
el.modalBackdrop.onclick = (e) => {
  if (e.target === el.modalBackdrop) closeModal();
};

el.btnNewDeal.onclick = () => {
  closeMenu();
  startNewRound();
  showToast('NEW DEAL');
};

// Claude reloads open artifacts when a new version is published: carry the match across.
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ match: table.exportMatch() }));

function start(saved) {
  applyNewView(table.load(saved?.match), { initial: true });
}

if (hot?.ready) hot.ready(start);
else start(hot?.data);
