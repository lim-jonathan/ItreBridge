import {
  applyBid,
  applyCallPartner,
  applyPlayCard,
  applyWashDecision,
  buildHumanView,
  createInitialMatchState,
  dealNewRound,
} from './engine.js';
import { chooseHeuristicMove } from './ai.js';

const STORAGE_KEY = 'singapore-bridge:match';
const SPEEDS = ['slow', 'normal', 'fast'];

function readStorage() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null; // storage blocked or corrupt: start a fresh match
  }
}

function writeStorage(match) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(match));
  } catch {
    // storage blocked: the match still runs in memory
  }
}

function isUsable(match) {
  return Boolean(match && match.scores && match.settings && match.game?.hands);
}

function applyMove(match, seat, move) {
  switch (move.actionType) {
    case 'pass':
      return applyBid(match, seat, { type: 'PASS' });
    case 'bid':
      return applyBid(
        match,
        seat,
        move.pass ? { type: 'PASS' } : { type: 'BID', level: move.level, suit: move.suit },
      );
    case 'call_partner':
      return applyCallPartner(match, seat, move.card);
    case 'play_card':
      return applyPlayCard(match, seat, move.card);
    default:
      throw new Error(`Unknown action: ${move.actionType}`);
  }
}

/**
 * Owns the match: applies moves, saves after each one, and hands the UI only
 * the human (South) view, so the other hands never reach the rendering code.
 */
export function createTable() {
  let match = null;

  const commit = () => {
    writeStorage(match);
    return buildHumanView(match);
  };

  return {
    load(carried) {
      match = [carried, readStorage()].find(isUsable);
      if (!match) {
        match = createInitialMatchState();
        dealNewRound(match);
      }
      return commit();
    },

    exportMatch: () => match,

    newRound({ resetMatch = false } = {}) {
      if (resetMatch) {
        const { settings } = match;
        match = createInitialMatchState();
        match.settings = settings;
      }
      dealNewRound(match);
      return commit();
    },

    playHumanAction(move) {
      if (move.actionType === 'wash') applyWashDecision(match, 'wash');
      else if (move.actionType === 'play_anyway') applyWashDecision(match, 'play');
      else applyMove(match, 'South', move);
      return commit();
    },

    playAiTurn() {
      const move = chooseHeuristicMove(match);
      if (move) applyMove(match, match.game.currentTurn, move);
      return commit();
    },

    setSpeed(speed) {
      if (SPEEDS.includes(speed)) match.settings.gameSpeed = speed;
      return commit();
    },
  };
}
