export const SEATS = ['South', 'West', 'North', 'East'];
export const SEAT_NAMES = {
  South: 'You',
  West: 'William',
  North: 'Howard',
  East: 'Hin',
};

export const SUITS = ['C', 'D', 'H', 'S'];
export const BID_SUITS = ['C', 'D', 'H', 'S', 'NT'];
export const SUIT_ORDER = { C: 0, D: 1, H: 2, S: 3, NT: 4 };
export const SUIT_SYMBOLS = { C: '♣', D: '♦', H: '♥', S: '♠', NT: 'NT' };

export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
export const RANK_VALUE = {
  '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8,
  '9': 9, '10': 10, J: 11, Q: 12, K: 13, A: 14,
};

export const HCP_VALUE = { A: 4, K: 3, Q: 2, J: 1 };

export function parseCard(card) {
  if (typeof card !== 'string' || card.length < 2 || card.length > 3) {
    throw new Error(`Invalid card: ${card}`);
  }
  const suit = card.slice(-1).toUpperCase();
  const rank = card.slice(0, -1).toUpperCase();
  if (!SUITS.includes(suit) || !RANKS.includes(rank)) {
    throw new Error(`Invalid card: ${card}`);
  }
  return { rank, suit, code: `${rank}${suit}` };
}

export function normalizeCard(card) {
  return parseCard(card.trim()).code;
}

export function nextSeat(seat) {
  const idx = SEATS.indexOf(seat);
  return SEATS[(idx + 1) % 4];
}

export function sortHand(cards) {
  // Club - Diamond - Heart - Spade, ascending from 2 (left) to Ace (right)
  const displaySuitOrder = { C: 0, D: 1, H: 2, S: 3 };
  return [...cards].sort((a, b) => {
    const pa = parseCard(a);
    const pb = parseCard(b);
    if (displaySuitOrder[pa.suit] !== displaySuitOrder[pb.suit]) {
      return displaySuitOrder[pa.suit] - displaySuitOrder[pb.suit];
    }
    return RANK_VALUE[pa.rank] - RANK_VALUE[pb.rank];
  });
}

export function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push(`${rank}${suit}`);
    }
  }
  return deck;
}

/** Unbiased random integer in [0, max) from the browser's crypto RNG. */
function randomInt(max) {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limit);
  return buf[0] % max;
}

export function shuffleDeck(deck) {
  const arr = [...deck];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function evaluateHandPoints(cards) {
  let hcp = 0;
  const counts = { C: 0, D: 0, H: 0, S: 0 };
  for (const c of cards) {
    const { rank, suit } = parseCard(c);
    hcp += HCP_VALUE[rank] || 0;
    counts[suit] += 1;
  }
  let lengthPts = 0;
  for (const suit of SUITS) {
    if (counts[suit] > 4) lengthPts += counts[suit] - 4;
  }
  return { hcp, lengthPts, total: hcp + lengthPts, counts };
}

export function bidNumericValue(level, suit) {
  return (level - 1) * 5 + SUIT_ORDER[suit];
}

export function formatBid(bid) {
  if (!bid || bid.type === 'PASS') return 'Pass';
  return `${bid.level}${SUIT_SYMBOLS[bid.suit]}`;
}

export function createInitialMatchState() {
  return {
    version: 1,
    roundNumber: 0,
    dealer: 'North', // so on round 1 dealer advances to East -> South leads auction!
    scores: { South: 0, West: 0, North: 0, East: 0 },
    roundHistory: [],
    settings: {
      washRuleEnabled: true,
      gameSpeed: 'normal', // 'slow' | 'normal' | 'fast'
    },
    game: null,
  };
}

export function dealNewRound(match, { keepDealer = false, washMessage = '' } = {}) {
  const dealer = keepDealer && match.game ? match.game.dealer : nextSeat(match.dealer);
  match.dealer = dealer;
  if (!keepDealer) {
    match.roundNumber += 1;
  }

  let hands = null;
  let washNotes = washMessage ? [washMessage] : [];
  let attempts = 0;

  // Use RNG shuffle and reject any deal where any of the 4 players has < 4 points (no wash needed)
  while (attempts < 200) {
    attempts += 1;
    const deck = shuffleDeck(createDeck());
    const dealt = {
      South: sortHand(deck.slice(0, 13)),
      West: sortHand(deck.slice(13, 26)),
      North: sortHand(deck.slice(26, 39)),
      East: sortHand(deck.slice(39, 52)),
    };

    const anyoneUnder4 = SEATS.some((s) => evaluateHandPoints(dealt[s]).total < 4);
    if (anyoneUnder4) continue;

    hands = dealt;
    break;
  }

  if (!hands) {
    const deck = shuffleDeck(createDeck());
    hands = {
      South: sortHand(deck.slice(0, 13)),
      West: sortHand(deck.slice(13, 26)),
      North: sortHand(deck.slice(26, 39)),
      East: sortHand(deck.slice(39, 52)),
    };
  }

  const initialHands = {
    South: [...hands.South],
    West: [...hands.West],
    North: [...hands.North],
    East: [...hands.East],
  };

  const firstBidder = nextSeat(dealer);

  match.game = {
    id: `round_${match.roundNumber}_${Date.now()}`,
    roundNumber: match.roundNumber,
    dealer,
    phase: 'bidding',
    hands,
    initialHands,
    currentTurn: firstBidder,
    firstBidder,
    auction: [],
    highestBid: null, // { seat, level, suit }
    consecutivePasses: 0,
    declarer: null,
    contract: null, // { level, suit }
    calledCard: null,
    partnerSeat: null,
    isSolo: false,
    partnerRevealed: false,
    trumpSuit: null, // 'C'|'D'|'H'|'S'|null
    trumpBroken: false,
    currentTrick: [], // [{ seat, card }]
    lastTrick: null, // { trickNumber, plays, winner }
    trickHistory: [],
    tricksWon: { South: 0, West: 0, North: 0, East: 0 },
    statusMessage: washNotes.length
      ? washNotes[washNotes.length - 1]
      : `Round ${match.roundNumber} dealt. ${SEAT_NAMES[firstBidder]} to bid.`,
    summary: null,
    updatedAt: new Date().toISOString(),
  };

  return match.game;
}

export function getLegalBids(game) {
  if (!game || game.phase !== 'bidding') return [];
  const legal = [{ type: 'PASS' }];
  const minVal = game.highestBid
    ? bidNumericValue(game.highestBid.level, game.highestBid.suit) + 1
    : 0;

  for (let level = 1; level <= 7; level++) {
    for (const suit of BID_SUITS) {
      if (bidNumericValue(level, suit) >= minVal) {
        legal.push({ type: 'BID', level, suit });
      }
    }
  }
  return legal;
}

export function canDeclarerLeadTrumpToCallPartner(game, seat) {
  return Boolean(
    game &&
    seat === game.declarer &&
    game.trumpSuit &&
    !game.partnerRevealed &&
    game.calledCard &&
    parseCard(game.calledCard).suit === game.trumpSuit,
  );
}

export function getLegalCards(game, seat) {
  if (!game || game.phase !== 'playing' || game.currentTurn !== seat) return [];
  const hand = game.hands[seat] || [];
  if (hand.length === 0) return [];

  if (game.currentTrick.length === 0) {
    // Leading a trick
    if (game.trumpSuit && !game.trumpBroken && !canDeclarerLeadTrumpToCallPartner(game, seat)) {
      const nonTrumps = hand.filter((c) => parseCard(c).suit !== game.trumpSuit);
      if (nonTrumps.length > 0) return nonTrumps;
    }
    return [...hand];
  }

  // Following a trick
  const ledSuit = parseCard(game.currentTrick[0].card).suit;
  const matching = hand.filter((c) => parseCard(c).suit === ledSuit);
  if (matching.length > 0) return matching;
  return [...hand];
}

export function resolveTrickWinner(plays, trumpSuit) {
  const ledSuit = parseCard(plays[0].card).suit;
  let best = plays[0];
  let bestParsed = parseCard(best.card);

  for (let i = 1; i < plays.length; i++) {
    const p = plays[i];
    const parsed = parseCard(p.card);

    const bestIsTrump = trumpSuit && bestParsed.suit === trumpSuit;
    const currIsTrump = trumpSuit && parsed.suit === trumpSuit;

    if (currIsTrump && !bestIsTrump) {
      best = p;
      bestParsed = parsed;
    } else if (currIsTrump && bestIsTrump) {
      if (RANK_VALUE[parsed.rank] > RANK_VALUE[bestParsed.rank]) {
        best = p;
        bestParsed = parsed;
      }
    } else if (!bestIsTrump && parsed.suit === ledSuit) {
      if (RANK_VALUE[parsed.rank] > RANK_VALUE[bestParsed.rank]) {
        best = p;
        bestParsed = parsed;
      }
    }
  }
  return best.seat;
}

export function applyWashDecision(match, decision) {
  const game = match.game;
  if (!game || game.phase !== 'wash_check') {
    throw new Error('Not currently in wash_check phase.');
  }
  if (decision === 'wash') {
    return dealNewRound(match, {
      keepDealer: true,
      washMessage: 'You called a Wash — hands reshuffled & redealt.',
    });
  }
  game.phase = 'bidding';
  game.currentTurn = game.firstBidder;
  game.statusMessage = `Playing hand. ${SEAT_NAMES[game.firstBidder]} to bid.`;
  game.updatedAt = new Date().toISOString();
  return game;
}

export function applyBid(match, seat, action) {
  const game = match.game;
  if (!game || game.phase !== 'bidding') {
    throw new Error('Not in bidding phase.');
  }
  if (game.currentTurn !== seat) {
    throw new Error(`It is ${game.currentTurn}'s turn, not ${seat}'s.`);
  }

  const isPass =
    action === 'PASS' ||
    action?.type === 'PASS' ||
    action?.pass === true;

  if (isPass) {
    game.auction.push({ seat, type: 'PASS' });
    game.consecutivePasses += 1;

    if (!game.highestBid && game.consecutivePasses >= 4) {
      return dealNewRound(match, {
        keepDealer: false,
        washMessage: 'All 4 players passed — washed & redealt.',
      });
    }

    if (game.highestBid && game.consecutivePasses >= 3) {
      game.declarer = game.highestBid.seat;
      game.contract = {
        level: game.highestBid.level,
        suit: game.highestBid.suit,
      };
      game.phase = 'call_partner';
      game.currentTurn = game.declarer;
      game.statusMessage = `${SEAT_NAMES[game.declarer]} won the contract (${formatBid(game.contract)}). Waiting for partner card call.`;
      game.updatedAt = new Date().toISOString();
      return game;
    }

    game.currentTurn = nextSeat(seat);
    game.statusMessage = `${SEAT_NAMES[seat]} passed. ${SEAT_NAMES[game.currentTurn]} to bid.`;
    game.updatedAt = new Date().toISOString();
    return game;
  }

  const level = Number(action.level);
  const suit = String(action.suit || '').toUpperCase();
  if (!Number.isInteger(level) || level < 1 || level > 7 || !BID_SUITS.includes(suit)) {
    throw new Error(`Invalid bid: level=${action.level}, suit=${action.suit}`);
  }
  if (
    game.highestBid &&
    bidNumericValue(level, suit) <= bidNumericValue(game.highestBid.level, game.highestBid.suit)
  ) {
    throw new Error(`Bid ${level}${suit} must outrank ${game.highestBid.level}${game.highestBid.suit}.`);
  }

  const bidObj = { seat, type: 'BID', level, suit };
  game.auction.push(bidObj);
  game.highestBid = { seat, level, suit };
  game.consecutivePasses = 0;

  if (level === 7 && suit === 'NT') {
    // Highest possible bid — end auction immediately
    game.declarer = seat;
    game.contract = { level, suit };
    game.phase = 'call_partner';
    game.currentTurn = seat;
    game.statusMessage = `${SEAT_NAMES[seat]} bid 7NT! Waiting for partner card call.`;
  } else {
    game.currentTurn = nextSeat(seat);
    game.statusMessage = `${SEAT_NAMES[seat]} bid ${formatBid(bidObj)}. ${SEAT_NAMES[game.currentTurn]} to bid.`;
  }
  game.updatedAt = new Date().toISOString();
  return game;
}

export function applyCallPartner(match, seat, rawCard) {
  const game = match.game;
  if (!game || game.phase !== 'call_partner') {
    throw new Error('Not in call_partner phase.');
  }
  if (game.declarer !== seat) {
    throw new Error(`Only declarer (${game.declarer}) can call a partner.`);
  }
  const card = normalizeCard(rawCard);

  let holder = null;
  for (const s of SEATS) {
    if (game.hands[s].includes(card)) {
      holder = s;
      break;
    }
  }
  if (!holder) {
    throw new Error(`Card ${card} not found in any hand.`);
  }

  game.calledCard = card;
  game.partnerSeat = holder;
  game.isSolo = holder === seat;
  game.partnerRevealed = false;
  game.trumpSuit = game.contract.suit === 'NT' ? null : game.contract.suit;
  game.trumpBroken = false;
  game.phase = 'playing';

  // Opening lead: Declarer leads in NT; left of Declarer leads in trump contracts
  game.currentTurn = game.contract.suit === 'NT' ? game.declarer : nextSeat(game.declarer);

  const p = parseCard(card);
  game.statusMessage = `${SEAT_NAMES[seat]} called ${p.rank}${SUIT_SYMBOLS[p.suit]}. ${SEAT_NAMES[game.currentTurn]} leads.`;
  game.updatedAt = new Date().toISOString();
  return game;
}

export function applyPlayCard(match, seat, rawCard) {
  const game = match.game;
  if (!game || game.phase !== 'playing') {
    throw new Error('Not in playing phase.');
  }
  if (game.currentTurn !== seat) {
    throw new Error(`It is ${game.currentTurn}'s turn, not ${seat}'s.`);
  }

  const card = normalizeCard(rawCard);
  const legal = getLegalCards(game, seat);
  if (!legal.includes(card)) {
    throw new Error(`Illegal card ${card} for ${seat}. Legal cards: ${legal.join(', ')}`);
  }

  // Remove card from hand
  game.hands[seat] = game.hands[seat].filter((c) => c !== card);
  game.currentTrick.push({ seat, card });

  const parsed = parseCard(card);
  let note = '';

  const isPartnerCallTrumpLead =
    game.currentTrick.length === 1 &&
    seat === game.declarer &&
    game.trumpSuit &&
    parsed.suit === game.trumpSuit &&
    !game.partnerRevealed &&
    game.calledCard &&
    parseCard(game.calledCard).suit === game.trumpSuit;

  if (isPartnerCallTrumpLead) {
    game.trumpBroken = true;
    game.currentTrick[0].partnerCallLead = true;
    note += ` Calling partner (${parseCard(game.calledCard).rank}${SUIT_SYMBOLS[game.trumpSuit]})!`;
  }

  if (card === game.calledCard && !game.partnerRevealed) {
    game.partnerRevealed = true;
    note = game.isSolo
      ? ` ${SEAT_NAMES[seat]} was playing Solo!`
      : ` ${SEAT_NAMES[seat]} is revealed as ${SEAT_NAMES[game.declarer]}'s partner!`;
  }

  if (
    game.trumpSuit &&
    !game.trumpBroken &&
    game.currentTrick.length > 1 &&
    parsed.suit === game.trumpSuit &&
    parseCard(game.currentTrick[0].card).suit !== game.trumpSuit
  ) {
    game.trumpBroken = true;
    note += ` Trumps (${SUIT_SYMBOLS[game.trumpSuit]}) broken!`;
  }

  if (game.currentTrick.length < 4) {
    game.currentTurn = nextSeat(seat);
    game.statusMessage = `${SEAT_NAMES[seat]} played ${parsed.rank}${SUIT_SYMBOLS[parsed.suit]}.${note} ${SEAT_NAMES[game.currentTurn]}'s turn.`;
    game.updatedAt = new Date().toISOString();
    return game;
  }

  // Complete trick
  const winner = resolveTrickWinner(game.currentTrick, game.trumpSuit);
  const trickNumber = game.trickHistory.length + 1;
  const completed = {
    trickNumber,
    plays: [...game.currentTrick],
    winner,
  };
  game.tricksWon[winner] += 1;
  game.lastTrick = completed;
  game.trickHistory.push(completed);
  game.currentTrick = [];

  // Check if either side has already reached their winning trick count!
  const targetTricks = 6 + game.contract.level;
  const defenderTarget = 8 - game.contract.level;
  const declarerTricks = game.isSolo
    ? game.tricksWon[game.declarer]
    : game.tricksWon[game.declarer] + game.tricksWon[game.partnerSeat];
  const defenderTricks = trickNumber - declarerTricks;

  const declarerReachedTarget = declarerTricks >= targetTricks;
  const defendersReachedTarget = defenderTricks >= defenderTarget;

  if (!declarerReachedTarget && !defendersReachedTarget && trickNumber < 13) {
    game.currentTurn = winner;
    game.statusMessage = `${SEAT_NAMES[winner]} won trick ${trickNumber}.${note} ${SEAT_NAMES[winner]} leads.`;
    game.updatedAt = new Date().toISOString();
    return game;
  }

  // Round over — one side has clinched victory!
  game.phase = 'round_over';
  game.currentTurn = null;
  game.partnerRevealed = true;

  const declarerWon = declarerReachedTarget;
  const basePoints = Math.pow(2, game.contract.level - 1);

  const delta = { South: 0, West: 0, North: 0, East: 0 };
  if (declarerWon) {
    if (game.isSolo) {
      delta[game.declarer] = basePoints * 2;
    } else {
      delta[game.declarer] = basePoints;
      delta[game.partnerSeat] = basePoints;
    }
  } else {
    for (const s of SEATS) {
      if (s !== game.declarer && s !== game.partnerSeat) {
        delta[s] = basePoints;
      }
    }
  }

  for (const s of SEATS) {
    match.scores[s] += delta[s];
  }

  const initialHands = game.initialHands
    ? {
        South: sortHand(game.initialHands.South),
        West: sortHand(game.initialHands.West),
        North: sortHand(game.initialHands.North),
        East: sortHand(game.initialHands.East),
      }
    : null;

  const summary = {
    roundNumber: game.roundNumber,
    contract: game.contract,
    declarer: game.declarer,
    partnerSeat: game.partnerSeat,
    isSolo: game.isSolo,
    calledCard: game.calledCard,
    targetTricks,
    defenderTarget,
    declarerTricks,
    defenderTricks,
    tricksPlayed: trickNumber,
    tricksWon: { ...game.tricksWon },
    declarerWon,
    pointsAwarded: delta,
    initialHands,
  };
  game.summary = summary;
  match.roundHistory.unshift(summary);
  if (match.roundHistory.length > 30) match.roundHistory.length = 30;

  const southOnDeclarerSide = game.declarer === 'South' || game.partnerSeat === 'South';
  const southWon = southOnDeclarerSide ? declarerWon : !declarerWon;
  game.statusMessage = southWon
    ? `You win! ${SEAT_NAMES[game.declarer]}${game.isSolo ? ' (Solo)' : ` & ${SEAT_NAMES[game.partnerSeat]}`} took ${declarerTricks}/${targetTricks} tricks.`
    : `You lose! ${SEAT_NAMES[game.declarer]}${game.isSolo ? ' (Solo)' : ` & ${SEAT_NAMES[game.partnerSeat]}`} took ${declarerTricks}/${targetTricks} tricks.`;
  game.updatedAt = new Date().toISOString();
  return game;
}

/**
 * Returns the UI-safe view for the human player (South).
 * NEVER exposes West/North/East hands!
 */
export function buildHumanView(match) {
  const game = match.game;
  const base = {
    roundNumber: match.roundNumber,
    scores: match.scores,
    roundHistory: match.roundHistory.slice(0, 12),
    settings: {
      washRuleEnabled: match.settings.washRuleEnabled,
      gameSpeed: match.settings.gameSpeed || 'normal',
    },
    seatNames: SEAT_NAMES,
    game: null,
  };

  if (!game) return base;

  const southPoints = evaluateHandPoints(game.hands.South);
  const isSouthTurn = game.currentTurn === 'South';
  const isAiTurn = Boolean(game.currentTurn && game.currentTurn !== 'South');

  // South knows if South is the secret partner even before partnerRevealed
  const southIsSecretPartner =
    game.partnerSeat === 'South' && game.declarer !== 'South' && Boolean(game.calledCard);

  base.game = {
    id: game.id,
    roundNumber: game.roundNumber,
    dealer: game.dealer,
    phase: game.phase,
    currentTurn: game.currentTurn,
    isSouthTurn,
    isAiTurn,
    southHand: sortHand(game.hands.South),
    southPoints,
    handCounts: {
      South: game.hands.South.length,
      West: game.hands.West.length,
      North: game.hands.North.length,
      East: game.hands.East.length,
    },
    auction: game.auction,
    highestBid: game.highestBid,
    declarer: game.declarer,
    contract: game.contract,
    calledCard: game.calledCard,
    partnerSeat: game.partnerRevealed ? game.partnerSeat : null,
    partnerRevealed: game.partnerRevealed,
    isSolo: game.partnerRevealed ? game.isSolo : false,
    southIsSecretPartner,
    trumpSuit: game.trumpSuit,
    trumpBroken: game.trumpBroken,
    currentTrick: game.currentTrick,
    lastTrick: game.lastTrick,
    tricksCompleted: game.trickHistory.length,
    tricksWon: game.tricksWon,
    legalBids: isSouthTurn && game.phase === 'bidding' ? getLegalBids(game) : [],
    legalCards: isSouthTurn && game.phase === 'playing' ? getLegalCards(game, 'South') : [],
    statusMessage: game.statusMessage,
    summary: game.summary,
    updatedAt: game.updatedAt,
  };

  return base;
}
