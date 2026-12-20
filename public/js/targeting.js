/**
 * Targeting — Realms of Etheryn
 * Click-to-cast: Q/W/E/R (or a skill-bar click) starts aiming a targeted
 * skill, left-click on a valid target casts it, right-click or Esc cancels.
 */

const AimStatus = Object.freeze({
    IDLE:   'idle',
    AIMING: 'aiming',
});

const NOT_AIMING = Object.freeze({ status: AimStatus.IDLE });

/** (state, event) → next state. Events: aim {skillIndex}, confirm, cancel. */
function aimTransition(state, event) {
    switch (state.status) {
        case AimStatus.IDLE:
            if (event.type === 'aim') return { status: AimStatus.AIMING, skillIndex: event.skillIndex };
            break;
        case AimStatus.AIMING:
            // Pressing the same skill again puts it away; another skill swaps
            if (event.type === 'aim') {
                return event.skillIndex === state.skillIndex
                    ? NOT_AIMING
                    : { status: AimStatus.AIMING, skillIndex: event.skillIndex };
            }
            if (event.type === 'confirm' || event.type === 'cancel') return NOT_AIMING;
            break;
    }
    return state;
}

/**
 * Why `hit` can't take `skill`, or null when it can.
 * @param {object} skill   { targeting: 'enemy'|'ally', kind }
 * @param {object|null} hit  { kind: 'monster'|'player'|..., id, entity }
 * @param {object} ctx     { enemyIds: player ids you may attack, blockedIds: players busy in someone else's fight }
 */
function targetError(skill, hit, ctx) {
    if (skill.targeting === 'enemy') {
        const ok = hit && (
            (hit.kind === 'monster' && !hit.entity.isDead && hit.entity.hp > 0) ||
            (hit.kind === 'player' && ctx.enemyIds.includes(hit.id) && !hit.entity.downed));
        return ok ? null : 'Pick an enemy.';
    }
    const wantDowned = skill.kind === 'revive';
    const ok = hit && hit.kind === 'player'
        && Boolean(hit.entity.downed) === wantDowned
        && !ctx.blockedIds.includes(hit.id);
    if (ok) return null;
    return wantDowned ? 'Pick a fallen ally.' : 'Pick an ally.';
}

/**
 * What a left-click or tap on the game canvas does. Phones have no right
 * button, so a touch or pen tap does what a right-click does on desktop.
 * @returns {'confirm'|'select'|'world'}
 */
function canvasClickAction(aiming, pointerType) {
    if (aiming) return 'confirm';
    return pointerType === 'touch' || pointerType === 'pen' ? 'world' : 'select';
}

if (typeof module !== 'undefined') module.exports = { AimStatus, NOT_AIMING, aimTransition, targetError, canvasClickAction };
