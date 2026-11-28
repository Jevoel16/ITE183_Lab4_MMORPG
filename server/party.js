'use strict';

const MAX_PARTY = 4;
const INVITE_MS = 30000;

const InviteStatus = Object.freeze({
    PENDING:  'pending',
    ACCEPTED: 'accepted',
    DECLINED: 'declined',
    EXPIRED:  'expired',
});

/** (invite, event) → next invite. Only a pending invite can change. */
function inviteTransition(invite, event) {
    if (invite.status !== InviteStatus.PENDING) return invite;
    switch (event.type) {
        case 'accept':  return { ...invite, status: InviteStatus.ACCEPTED };
        case 'decline': return { ...invite, status: InviteStatus.DECLINED };
        case 'expire':  return { ...invite, status: InviteStatus.EXPIRED };
        default:        return invite;
    }
}

/**
 * Parties and their invites, kept in memory. Every method returns plain data
 * (or { error }) so server/index.js decides who to tell.
 */
function createPartyBook(now = () => Date.now()) {
    const parties = new Map();   // partyId → { id, leaderId, members: [playerId] }
    const memberOf = new Map();  // playerId → partyId
    const invites = new Map();   // `${fromId}>${toId}` → invite
    let nextId = 1;

    const partyOf = playerId => parties.get(memberOf.get(playerId)) ?? null;
    const copy = party => party && { ...party, members: [...party.members] };

    function invite(fromId, toId) {
        if (fromId === toId) return { error: "You can't invite yourself." };
        if (partyOf(toId)) return { error: 'They are already in a party.' };
        const party = partyOf(fromId);
        if (party && party.members.length >= MAX_PARTY) return { error: `A party holds ${MAX_PARTY} players.` };
        const key = `${fromId}>${toId}`;
        const open = invites.get(key);
        if (open && open.status === InviteStatus.PENDING && open.expires > now()) {
            return { error: 'You already invited them.' };
        }
        const created = { fromId, toId, status: InviteStatus.PENDING, expires: now() + INVITE_MS };
        invites.set(key, created);
        return { invite: created };
    }

    /** Accept or decline the invite `fromId` sent to `toId`. */
    function respond(toId, fromId, accept) {
        const key = `${fromId}>${toId}`;
        let current = invites.get(key);
        if (!current) return { error: 'That invite is gone.' };
        if (current.expires <= now()) current = inviteTransition(current, { type: 'expire' });
        const next = inviteTransition(current, { type: accept ? 'accept' : 'decline' });
        invites.delete(key);
        if (next.status === InviteStatus.EXPIRED || current.status === InviteStatus.EXPIRED) {
            return { error: 'That invite expired.' };
        }
        if (next.status === InviteStatus.DECLINED) return { declined: true };

        // Accepting: join the inviter's party, or start one with them as leader
        if (partyOf(toId)) return { error: 'You are already in a party.' };
        let party = partyOf(fromId);
        if (!party) {
            party = { id: `party-${nextId++}`, leaderId: fromId, members: [fromId] };
            parties.set(party.id, party);
            memberOf.set(fromId, party.id);
        }
        if (party.members.length >= MAX_PARTY) return { error: 'That party is full.' };
        party.members.push(toId);
        memberOf.set(toId, party.id);
        return { party: copy(party) };
    }

    /** Remove a player. A party of one disbands; a leaving leader hands over to the next member. */
    function leave(playerId) {
        const party = partyOf(playerId);
        for (const key of invites.keys()) {
            if (key.startsWith(`${playerId}>`) || key.endsWith(`>${playerId}`)) invites.delete(key);
        }
        if (!party) return { party: null, removed: [] };
        party.members = party.members.filter(id => id !== playerId);
        memberOf.delete(playerId);
        if (party.members.length <= 1) {
            party.members.forEach(id => memberOf.delete(id));
            parties.delete(party.id);
            return { party: null, removed: [playerId, ...party.members] };
        }
        if (party.leaderId === playerId) party.leaderId = party.members[0];
        return { party: copy(party), removed: [playerId] };
    }

    function kick(leaderId, targetId) {
        const party = partyOf(leaderId);
        if (!party || party.leaderId !== leaderId) return { error: 'Only the party leader can remove players.' };
        if (targetId === leaderId || !party.members.includes(targetId)) return { error: "They aren't in your party." };
        return leave(targetId);
    }

    return {
        invite, respond, leave, kick,
        partyOf: id => copy(partyOf(id)),
        sameParty: (a, b) => Boolean(memberOf.get(a)) && memberOf.get(a) === memberOf.get(b),
    };
}

/** Voice signals only go between two party members who both joined voice. */
function canRelayVoice(book, voiceIds, fromId, toId) {
    return fromId !== toId && voiceIds.has(fromId) && voiceIds.has(toId) && book.sameParty(fromId, toId);
}

module.exports = { MAX_PARTY, INVITE_MS, InviteStatus, inviteTransition, createPartyBook, canRelayVoice };
