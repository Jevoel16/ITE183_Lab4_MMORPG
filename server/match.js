'use strict';

const MAX_TEAM = 4;
const CHALLENGE_MS = 20000;
const COUNTDOWN_MS = 3000;

const MatchStatus = Object.freeze({
    PENDING:   'pending',
    COUNTDOWN: 'countdown',
    FIGHTING:  'fighting',
    ENDED:     'ended',
});

/**
 * (match, event) → next match. Events:
 *   accept {now}          pending → countdown (fight starts COUNTDOWN_MS later)
 *   decline / expire      pending → ended, no winner
 *   start                 countdown → fighting
 *   win {team}            countdown | fighting → ended, `team` (0 or 1) won
 * Anything else returns the same match, so callers can compare to spot a rejected event.
 */
function matchTransition(match, event) {
    switch (match.status) {
        case MatchStatus.PENDING:
            if (event.type === 'accept') {
                return { ...match, status: MatchStatus.COUNTDOWN, startsAt: event.now + COUNTDOWN_MS };
            }
            if (event.type === 'decline' || event.type === 'expire') {
                return { ...match, status: MatchStatus.ENDED, winner: null, reason: event.type };
            }
            break;
        case MatchStatus.COUNTDOWN:
            if (event.type === 'start') return { ...match, status: MatchStatus.FIGHTING };
            if (event.type === 'win') return { ...match, status: MatchStatus.ENDED, winner: event.team, reason: event.reason };
            break;
        case MatchStatus.FIGHTING:
            if (event.type === 'win') return { ...match, status: MatchStatus.ENDED, winner: event.team, reason: event.reason };
            break;
        case MatchStatus.ENDED:
            break;
    }
    return match;
}

/**
 * A new challenge between two teams of player ids (a party, or one player).
 * Teams must be the same size, 1 to MAX_TEAM, with nobody on both.
 */
function createMatch(id, challengers, defenders, now) {
    if (challengers.length !== defenders.length) {
        return { error: `Teams must be the same size (${challengers.length} vs ${defenders.length}).` };
    }
    if (challengers.length > MAX_TEAM) return { error: `Teams can have at most ${MAX_TEAM} players.` };
    if (challengers.some(p => defenders.includes(p))) return { error: "You can't challenge your own party." };
    return {
        match: {
            id, status: MatchStatus.PENDING, teams: [[...challengers], [...defenders]],
            expires: now + CHALLENGE_MS, startsAt: 0, winner: null, reason: null,
        },
    };
}

/** 0 or 1 for a player in the match, otherwise -1. */
function teamOf(match, playerId) {
    return match.teams.findIndex(team => team.includes(playerId));
}

/** True if a and b fight on opposite sides of a live match. */
function areEnemies(match, a, b) {
    if (!match || match.status !== MatchStatus.FIGHTING) return false;
    const ta = teamOf(match, a), tb = teamOf(match, b);
    return ta !== -1 && tb !== -1 && ta !== tb;
}

/** The winning team once every member of the other one is down or gone, else null. */
function winnerIfOver(match, isOut) {
    const out = match.teams.map(team => team.every(isOut));
    if (out[0] && !out[1]) return 1;
    if (out[1] && !out[0]) return 0;
    return null;
}

/** Spawn spots: team 0 on the left facing right, team 1 on the right facing left. */
function arenaSpawns(match, width) {
    const spots = {};
    match.teams.forEach((team, t) => team.forEach((id, i) => {
        const fromEdge = 300 + i * 90;
        spots[id] = t === 0
            ? { x: fromEdge, facing: 'right' }
            : { x: width - fromEdge, facing: 'left' };
    }));
    return spots;
}

module.exports = {
    MAX_TEAM, CHALLENGE_MS, COUNTDOWN_MS, MatchStatus,
    matchTransition, createMatch, teamOf, areEnemies, winnerIfOver, arenaSpawns,
};
