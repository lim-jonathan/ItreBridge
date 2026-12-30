import {
  HCP_VALUE,
  RANK_VALUE,
  SUITS,
  SUIT_ORDER,
  evaluateHandPoints,
  getLegalBids,
  getLegalCards,
  parseCard,
  resolveTrickWinner,
} from './engine.js';

/**
 * Rule-based Singapore Bridge player for the three AI seats.
 * Decides from the acting seat's own hand plus public table state; runs instantly, offline.
 */
export function chooseHeuristicMove(match) {
  const game = match.game;
  if (!game || !game.currentTurn || game.currentTurn === 'South') return null;

  const seat = game.currentTurn;
  const hand = game.hands[seat];

  if (game.phase === 'bidding') {
    return chooseHeuristicBid(game, seat, hand);
  }
  if (game.phase === 'call_partner') {
    return chooseHeuristicPartnerCard(game, seat, hand);
  }
  if (game.phase === 'playing') {
    return chooseHeuristicCard(game, seat, hand);
  }
  return null;
}

function chooseHeuristicBid(game, seat, hand) {
  const { hcp, total, counts } = evaluateHandPoints(hand);
  const legal = getLegalBids(game);

  // Determine best suit
  let bestSuit = 'NT';
  let bestSuitScore = -1;
  for (const s of SUITS) {
    const suitCards = hand.filter((c) => parseCard(c).suit === s);
    let suitHcp = 0;
    for (const c of suitCards) suitHcp += HCP_VALUE[parseCard(c).rank] || 0;
    const score = suitCards.length * 2.4 + suitHcp * 0.45 + SUIT_ORDER[s] * 0.12;
    if (suitCards.length >= 4 && score > bestSuitScore) {
      bestSuitScore = score;
      bestSuit = s;
    }
  }

  // Check if balanced for NT
  const lens = Object.values(counts).sort((a, b) => a - b);
  const isBalanced = lens[0] >= 2 && lens[3] <= 5;
  if (isBalanced && hcp >= 15 && bestSuitScore < 13.5) {
    bestSuit = 'NT';
  }

  // Target max bid level based on combined hand strength (assuming partner has ~10-12 pts + called Ace)
  let maxLevel = 0;
  if (total >= 21) maxLevel = 4;
  else if (total >= 17) maxLevel = 3;
  else if (total >= 13) maxLevel = 2;
  else if (total >= 10) maxLevel = 1;

  // If we already hold the highest bid, pass
  if (game.highestBid && game.highestBid.seat === seat) {
    return { actionType: 'bid', pass: true };
  }

  if (maxLevel === 0) {
    return { actionType: 'bid', pass: true };
  }

  // Find lowest legal bid in our best suit up to maxLevel
  const candidate = legal.find(
    (b) => b.type === 'BID' && b.suit === bestSuit && b.level <= maxLevel,
  );
  if (candidate) {
    return { actionType: 'bid', level: candidate.level, suit: candidate.suit };
  }

  // Or if strong enough for NT one level up
  if (isBalanced && hcp >= 16) {
    const ntCand = legal.find(
      (b) => b.type === 'BID' && b.suit === 'NT' && b.level <= maxLevel,
    );
    if (ntCand) {
      return { actionType: 'bid', level: ntCand.level, suit: ntCand.suit };
    }
  }

  return { actionType: 'bid', pass: true };
}

function chooseHeuristicPartnerCard(game, seat, hand) {
  const handSet = new Set(hand);
  const trump = game.contract.suit === 'NT' ? null : game.contract.suit;

  // 1. If trump contract and missing Ace/King/Queen of trumps, call highest missing trump
  if (trump) {
    for (const rank of ['A', 'K', 'Q', 'J']) {
      const code = `${rank}${trump}`;
      if (!handSet.has(code)) {
        return { actionType: 'call_partner', card: code };
      }
    }
  }

  // 2. Otherwise call an Ace we don't hold (preferring a suit where we have length or K/Q)
  const missingAces = SUITS.filter((s) => !handSet.has(`A${s}`));
  if (missingAces.length > 0) {
    missingAces.sort((a, b) => {
      const scoreA =
        (handSet.has(`K${a}`) ? 3 : 0) +
        hand.filter((c) => parseCard(c).suit === a).length;
      const scoreB =
        (handSet.has(`K${b}`) ? 3 : 0) +
        hand.filter((c) => parseCard(c).suit === b).length;
      return scoreB - scoreA;
    });
    return { actionType: 'call_partner', card: `A${missingAces[0]}` };
  }

  // 3. All 4 Aces held! Call highest missing King
  for (const s of SUITS) {
    if (!handSet.has(`K${s}`)) {
      return { actionType: 'call_partner', card: `K${s}` };
    }
  }

  // 4. Fallback: first missing Queen
  for (const s of SUITS) {
    if (!handSet.has(`Q${s}`)) {
      return { actionType: 'call_partner', card: `Q${s}` };
    }
  }

  return { actionType: 'call_partner', card: hand[0] };
}

function chooseHeuristicCard(game, seat, hand) {
  const legal = getLegalCards(game, seat);
  if (legal.length === 1) {
    return { actionType: 'play_card', card: legal[0] };
  }

  const trump = game.trumpSuit;
  const isDeclarerSide = seat === game.declarer || seat === game.partnerSeat;

  // Sort legal cards low-to-high by rank
  const byRankAsc = [...legal].sort(
    (a, b) => RANK_VALUE[parseCard(a).rank] - RANK_VALUE[parseCard(b).rank],
  );

  // Leading a trick
  if (game.currentTrick.length === 0) {
    // King (Declarer) calling partner: lead a low trump to draw out the called high trump!
    if (
      seat === game.declarer &&
      trump &&
      !game.partnerRevealed &&
      game.calledCard &&
      parseCard(game.calledCard).suit === trump
    ) {
      const trumps = legal
        .filter((c) => parseCard(c).suit === trump)
        .sort((a, b) => RANK_VALUE[parseCard(a).rank] - RANK_VALUE[parseCard(b).rank]);
      if (trumps.length > 0) {
        return { actionType: 'play_card', card: trumps[0] };
      }
    }

    // Prefer cashing an Ace in a non-trump suit
    const nonTrumpAce = legal.find((c) => {
      const p = parseCard(c);
      return p.rank === 'A' && p.suit !== trump;
    });
    if (nonTrumpAce) return { actionType: 'play_card', card: nonTrumpAce };

    // If declarer and trump is broken, pull trumps if holding high trump
    if (seat === game.declarer && trump && game.trumpBroken) {
      const highTrump = legal
        .filter((c) => parseCard(c).suit === trump)
        .sort((a, b) => RANK_VALUE[parseCard(b).rank] - RANK_VALUE[parseCard(a).rank])[0];
      if (highTrump && RANK_VALUE[parseCard(highTrump).rank] >= 12) {
        return { actionType: 'play_card', card: highTrump };
      }
    }

    // Lead from longest non-trump suit (4th-ish / low card)
    const nonTrumps = legal.filter((c) => parseCard(c).suit !== trump);
    const pool = nonTrumps.length > 0 ? nonTrumps : legal;
    const suitGroups = {};
    for (const c of pool) {
      const s = parseCard(c).suit;
      (suitGroups[s] ||= []).push(c);
    }
    const longest = Object.values(suitGroups).sort((a, b) => b.length - a.length)[0];
    longest.sort((a, b) => RANK_VALUE[parseCard(a).rank] - RANK_VALUE[parseCard(b).rank]);
    return { actionType: 'play_card', card: longest[0] };
  }

  // Following a trick
  // If King led a low trump to call partner and we hold the called card, reveal it!
  if (
    game.currentTrick[0]?.partnerCallLead &&
    game.calledCard &&
    legal.includes(game.calledCard)
  ) {
    return { actionType: 'play_card', card: game.calledCard };
  }

  const currentWinner = resolveTrickWinner(game.currentTrick, trump);
  const partnerIsWinning =
    (isDeclarerSide &&
      (currentWinner === game.declarer ||
        (game.partnerRevealed && currentWinner === game.partnerSeat))) ||
    (!isDeclarerSide &&
      game.partnerRevealed &&
      currentWinner !== game.declarer &&
      currentWinner !== game.partnerSeat);

  // If partner is already winning (especially 4th seat), play lowest legal card
  if (partnerIsWinning && game.currentTrick.length >= 2) {
    return { actionType: 'play_card', card: byRankAsc[0] };
  }

  // Find winning cards among legal plays
  const winningCards = legal.filter((c) => {
    const sim = [...game.currentTrick, { seat, card: c }];
    return resolveTrickWinner(sim, trump) === seat;
  });

  if (winningCards.length > 0) {
    // Win as cheaply as possible (prefer non-trump win over trump win if both exist)
    winningCards.sort((a, b) => {
      const pa = parseCard(a);
      const pb = parseCard(b);
      const aTrump = trump && pa.suit === trump ? 1 : 0;
      const bTrump = trump && pb.suit === trump ? 1 : 0;
      if (aTrump !== bTrump) return aTrump - bTrump;
      return RANK_VALUE[pa.rank] - RANK_VALUE[pb.rank];
    });
    return { actionType: 'play_card', card: winningCards[0] };
  }

  // Cannot win — discard lowest non-trump card (keep trumps & honours)
  const nonTrumpDiscards = byRankAsc.filter((c) => parseCard(c).suit !== trump);
  return {
    actionType: 'play_card',
    card: nonTrumpDiscards.length > 0 ? nonTrumpDiscards[0] : byRankAsc[0],
  };
}
