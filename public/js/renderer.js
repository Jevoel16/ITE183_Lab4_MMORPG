/**
 * Renderer — Realms of Etheryn
 * Draws the game: world, NPCs, portals, players, monsters, effects.
 * Drawing goes through GL2D (public/js/gl2d.js), a WebGL2 context with the
 * Canvas 2D calls used here, so the whole game canvas is rendered by WebGL2.
 *
 * Every room is a single horizontal ground line (room.groundY) that is
 * room.width px wide. The camera follows the local player horizontally and
 * keeps the ground a fixed distance above the bottom of the canvas.
 *
 * The class is named CanvasRenderer (not Renderer) so that the bare
 * identifier `Renderer` resolves to the window singleton below, not the class.
 */
const WORLD_THEMES = ['market', 'town', 'forest', 'deep', 'arena'];

// Sky colour above the top of the sky tile, per theme
const SKY_TOP = { market: '#2a1030', town: '#0d0520', forest: '#030308', deep: '#020102', arena: '#1a0a14' };

class CanvasRenderer {
    constructor(canvas) {
        this.canvas = canvas;
        // WebGL2 when the browser has it; the plain 2D canvas only as a fallback
        this.ctx    = GL2D.create(canvas) ?? canvas.getContext('2d');
        this.usingWebGL = this.ctx instanceof GL2D;
        console.log(`[Renderer] ${this.usingWebGL ? 'WebGL2' : 'Canvas 2D fallback (no WebGL2)'}`);
        this.camera = { x: 0, y: 0 };

        /** Distance in px from the ground line to the bottom of the canvas (room for the skill bar). */
        this.GROUND_MARGIN = 130;

        /** @type {Array<{wx,wy,value,color,big,born}>} */
        this.damageNumbers = [];
        /** @type {Array<{entityId,emote,born}>} */
        this.emotes = [];
        /** @type {Map<string,number>} entityId → hit-flash timestamp */
        this.hitFlash = new Map();
        /** @type {Map<string,{born,dir,color}>} entityId → melee slash */
        this.slashEffects = new Map();
        /** @type {Array<{fx,fy,tx,ty,color,born}>} magic bolts in flight */
        this.projectiles = [];
        /** @type {Array<{wx,wy,born,color}>} death puffs */
        this.puffs = [];
        /** @type {Array<{x,radius,color,born}>} area-of-effect rings */
        this.aoes = [];
        /** @type {Array<{points,born}>} chain lightning bolts */
        this.lightning = [];
        /** @type {Array<{x,radius,born,delay}>} falling meteors */
        this.meteors = [];
        /** @type {Array<{entityId,born}>} level-up bursts (follow the player) */
        this.levelBursts = [];
        /** @type {Array<{x,radius,born}>} boss ground-slam shockwaves */
        this.shockwaves = [];
        /** @type {Map<string,{born,delay}>} boss Crushing Blow wind-ups */
        this.windups = new Map();
    }

    /** Set the canvas pixel size (called by the layout code). */
    resize(width, height) {
        this.canvas.width  = Math.max(1, Math.floor(width));
        this.canvas.height = Math.max(1, Math.floor(height));
    }

    /** Smooth camera tracking — lerp toward player, clamped to the room. */
    updateCamera(px, room, snap = false) {
        const W = this.canvas.width, H = this.canvas.height;

        // Centre the room if it is narrower than the screen
        let targetX = px - W / 2;
        if (room.width <= W) targetX = (room.width - W) / 2;
        else targetX = Math.max(0, Math.min(room.width - W, targetX));

        this.camera.x  = snap ? targetX : this.camera.x + (targetX - this.camera.x) * 0.12;
        this.camera.y  = room.groundY + this.GROUND_MARGIN - H;
    }

    /** Convert screen coords → world coords */
    screenToWorld(sx, sy) {
        return { x: sx + this.camera.x, y: sy + this.camera.y };
    }

    /** Convert world coords → screen coords */
    worldToScreen(wx, wy) {
        return { x: wx - this.camera.x, y: wy - this.camera.y };
    }

    // ─────────────────────────────────────────────
    //  MAIN RENDER
    // ─────────────────────────────────────────────
    /**
     * @param {object} s
     * @param {string} s.selfId
     * @param {object} s.room        Room definition from the server
     * @param {object} s.roomNames   roomId → display name
     * @param {object} s.players     id → player
     * @param {object} s.monsters    id → monster
     * @param {string|null} s.targetId   Currently targeted entity
     * @param {string|null} s.hoverId    Entity under the mouse
     * @param {object} s.npcMarkers  npcId → '!' | '?'
     * @param {string[]} s.duelIds   Arena enemies' ids (or empty), marked with ⚔
     */
    render(s) {
        const { ctx } = this;
        if (!s.room) return;
        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        // World layers, back to front
        this.drawBackground(s.room.theme);
        this.drawGround(s.room);
        this.drawProps(s.room);
        this.drawExitSigns(s.room, s.roomNames || {});
        (s.room.portals || []).forEach(p => this.drawPortal(s.room, p, s.roomNames || {}, s.hoverId === p.id));
        this.drawAimRange(s);
        (s.room.npcs || []).forEach(n => this.drawNPC(s.room, n, s.npcMarkers?.[n.id], s.hoverId === n.id));
        this.drawMonsters(s);
        this.drawPlayers(s);

        // Effects on top
        this.drawLevelBursts(s);
        this.drawShockwaves();
        this.drawAoes();
        this.drawMeteors();
        this.drawLightning();
        this.drawProjectiles();
        this.drawPuffs();
        this.drawDamageNumbers();
        this.drawEmotes(s);
    }

    // ─────────────────────────────────────────────
    //  BACKGROUND (sprites in public/sprites/world)
    // ─────────────────────────────────────────────
    drawBackground(theme) {
        const { ctx, canvas } = this;
        const horizon = this._groundY();
        const key = WORLD_THEMES.includes(theme) ? theme : 'town';

        // Sky: 64x48 tile scaled to reach the horizon, top colour above it
        const skyScale = Math.ceil(horizon / 48);
        ctx.fillStyle = SKY_TOP[key];
        ctx.fillRect(0, 0, canvas.width, horizon);
        this._tileRow(`sky-${key}`, 0, skyScale, 0.1, horizon);

        // Moon over the forests, then the far mountains / tree line
        if (key === 'forest' || key === 'deep') {
            const moon = Sprites.getSprite(`moon-${key}`, 0);
            if (moon) {
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(moon, Math.round(canvas.width * 0.7 - this.camera.x * 0.05), 40, 48, 48);
            }
        }
        this._tileRow(`far-${key}`, 0, 4, 0.25, horizon);
    }

    /** Repeat one sprite frame across the canvas, bottom edge at `bottom`, scrolled by `parallax`. */
    _tileRow(key, frame, scale, parallax, bottom) {
        const img = Sprites.getSprite(key, frame);
        if (!img) return;
        const { ctx, canvas } = this;
        const w = img.width * scale, h = img.height * scale;
        const offset = -Math.round(this.camera.x * parallax) % w;
        ctx.imageSmoothingEnabled = false;
        for (let x = offset - w; x < canvas.width + w; x += w) ctx.drawImage(img, x, bottom - h, w, h);
    }

    // ─────────────────────────────────────────────
    //  GROUND
    // ─────────────────────────────────────────────
    drawGround(room) {
        const { ctx, canvas } = this;
        const W = canvas.width;
        const gy = this._groundY();
        const key = WORLD_THEMES.includes(room.theme) ? room.theme : 'town';

        // 16x16 tile at 2x, scrolled with the world
        for (let y = gy; y < canvas.height; y += 32) this._tileRow(`ground-${key}`, 0, 2, 1, y + 32);

        // Darken everything outside the room's bounds
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        const left  = -this.camera.x;
        const right = room.width - this.camera.x;
        if (left > 0)  ctx.fillRect(0, 0, left, canvas.height);
        if (right < W) ctx.fillRect(right, 0, W - right, canvas.height);
    }

    /** Screen y of the ground line */
    _groundY() {
        return this.canvas.height - this.GROUND_MARGIN;
    }

    // ─────────────────────────────────────────────
    //  PROPS (per-theme scenery)
    // ─────────────────────────────────────────────
    drawProps(room) {
        const t = Date.now();
        switch (room.theme) {
            case 'market':
                for (let wx = 150; wx < room.width; wx += 300) this._prop('lantern-string', Math.floor(t / 500), wx, 3, 190);
                (room.npcs || []).forEach(n => this._drawStall(n));
                break;
            case 'town':
                this._prop('town-hall', 0, 170);
                this._drawSignText('ETHERYN TOWN HALL', 170 - this.camera.x, this._groundY() - 164);
                [200, 900, 1300].forEach(wx => this._drawTorch(wx));
                this._prop('fountain', Math.floor(t / 300), 1000);
                break;
            case 'forest':
                [260, 560, 820, 1060, 1290, 1520].forEach(wx => this._prop('dead-tree-forest', 0, wx));
                this._drawFog('rgba(10,60,30,0.35)');
                [380, 760, 1250].forEach(wx => this._prop('skull', 0, wx, 2));
                break;
            case 'deep':
                [200, 380, 560, 720, 1350, 1500].forEach(wx => this._prop('dead-tree-deep', 0, wx));
                this._drawGlowingEyes();
                this._drawFog('rgba(70,10,10,0.4)');
                [300, 650, 900, 1300, 1420].forEach(wx => this._prop('skull', 0, wx, 2));
                this._prop('throne', 0, 1100);
                break;
            case 'arena':
                [120, 520, 1080, 1480].forEach(wx => this._prop('arena-banner', Math.floor(t / 700), wx));
                break;
        }
    }

    /** Draw a world sprite centred on world x `wx`, feet on the ground (raised by `lift` px). */
    _prop(key, frame, wx, scale = 3, lift = 0) {
        const img = Sprites.getSprite(key, frame);
        if (!img) return;
        const w = img.width * scale, h = img.height * scale;
        const sx = Math.round(wx - this.camera.x - w / 2);
        if (sx > this.canvas.width || sx + w < 0) return;
        this.ctx.imageSmoothingEnabled = false;
        this.ctx.drawImage(img, sx, this._groundY() - lift - h, w, h);
    }

    /** Dark text centred on a sprite's blank sign board. */
    _drawSignText(text, sx, sy) {
        const { ctx } = this;
        ctx.fillStyle = '#1a0a04';
        ctx.font = 'bold 11px Cinzel, serif';
        ctx.textAlign = 'center';
        ctx.fillText(text, sx, sy);
    }

    /** Torch sprite with a warm light pool around the flame. */
    _drawTorch(wx) {
        const { ctx } = this;
        const sx = wx - this.camera.x;
        const sy = this._groundY() - 60;
        const pulse = 0.18 + 0.07 * Math.sin(Date.now() / 400 + wx);
        const grd = ctx.createRadialGradient(sx, sy, 0, sx, sy, 120);
        grd.addColorStop(0, `rgba(255,160,40,${pulse})`);
        grd.addColorStop(1, 'rgba(255,80,0,0)');
        ctx.fillStyle = grd;
        ctx.fillRect(sx - 120, sy - 120, 240, 240);
        this._prop('torch', Math.floor(Date.now() / 160), wx);
    }

    /** Market stall sprite behind a shopkeeper, coloured by shop type, with its sign. */
    _drawStall(npc) {
        const labels = { weapon: 'WEAPONS', armor: 'ARMOR', consumable: 'POTIONS' };
        const shop = labels[npc.shop] ? npc.shop : 'weapon';
        this._prop(`stall-${shop}`, 0, npc.x);
        this._drawSignText(labels[shop], npc.x - this.camera.x, this._groundY() - 167);
    }

    _drawFog(color) {
        const { ctx, canvas } = this;
        const gy = this._groundY();
        const fog = ctx.createLinearGradient(0, gy - 70, 0, gy);
        fog.addColorStop(0, 'rgba(0,0,0,0)');
        fog.addColorStop(1, color);
        ctx.fillStyle = fog;
        ctx.fillRect(0, gy - 70, canvas.width, 70);
    }

    _drawGlowingEyes() {
        const t = Date.now() / 1000;

        // Pairs of red eyes blinking in the dark
        [150, 470, 640, 980, 1450].forEach((wx, i) => {
            const shut = Math.sin(t * 0.7 + i * 2) < -0.6;
            this._prop('eyes', shut ? 'shut' : 'open', wx, 2, 170 + (i % 3) * 25);
        });
    }

    // ─────────────────────────────────────────────
    //  EXITS / PORTALS
    // ─────────────────────────────────────────────
    /** Signpost and glow at each path exit */
    drawExitSigns(room, roomNames) {
        const { ctx } = this;
        const gy = this._groundY();

        ['left', 'right'].forEach(side => {
            const dest = room.exits?.[side];
            if (!dest) return;
            const wx = side === 'left' ? 70 : room.width - 70;

            // Edge glow showing the path continues
            const edgeX = side === 'left' ? -this.camera.x : room.width - this.camera.x;
            const g = ctx.createLinearGradient(edgeX, 0, edgeX + (side === 'left' ? 60 : -60), 0);
            g.addColorStop(0, 'rgba(255,220,120,0.25)');
            g.addColorStop(1, 'rgba(255,220,120,0)');
            ctx.fillStyle = g;
            ctx.fillRect(Math.min(edgeX, edgeX + (side === 'left' ? 60 : -60)), gy - 140, 60, 140);

            // Signpost sprite with the destination on its board
            this._prop('signpost', 0, wx);
            const label = `${side === 'left' ? '◀ ' : ''}${roomNames[dest] || dest}${side === 'right' ? ' ▶' : ''}`;
            this._drawSignText(label, wx - this.camera.x, gy - 102 + 18);
        });
    }

    drawPortal(room, portal, roomNames, hovered) {
        const { ctx } = this;
        const sx = portal.x - this.camera.x;
        const sy = this._groundY() - 70;

        // Brighter while hovered, then the animated swirl sprite
        if (hovered) {
            ctx.save();
            ctx.globalAlpha = 0.35;
            ctx.fillStyle = '#9040ff';
            ctx.beginPath(); ctx.ellipse(sx, sy - 10, 46, 60, 0, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
        }
        this._prop('portal', Math.floor(Date.now() / 120), portal.x);

        // Label
        ctx.fillStyle = '#c080ff';
        ctx.font = 'bold 12px Cinzel, serif';
        ctx.textAlign = 'center';
        ctx.fillText(`✦ ${roomNames[portal.to] || portal.label} ✦`, sx, sy - 52);
    }

    /** Dashed ring on the ground showing the aimed skill's reach. */
    drawAimRange(s) {
        const self = s.players?.[s.selfId];
        if (!s.aimRange || !self) return;
        const { ctx } = this;
        const sx = self.x - this.camera.x;
        const gy = this._groundY();
        ctx.save();
        ctx.strokeStyle = 'rgba(240,208,128,0.85)';
        ctx.fillStyle = 'rgba(240,208,128,0.08)';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.ellipse(sx, gy, s.aimRange, 18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
    }

    // ─────────────────────────────────────────────
    //  NPCs
    // ─────────────────────────────────────────────
    drawNPC(room, npc, marker, hovered) {
        const { ctx } = this;
        const sx = npc.x - this.camera.x;
        const sy = this._groundY();
        const t  = Date.now() / 1000;

        // Hover aura
        if (hovered) {
            const aura = ctx.createRadialGradient(sx, sy - 35, 0, sx, sy - 35, 60);
            aura.addColorStop(0, 'rgba(255,220,60,0.3)');
            aura.addColorStop(1, 'rgba(255,220,60,0)');
            ctx.fillStyle = aura;
            ctx.fillRect(sx - 60, sy - 95, 120, 120);
        }

        // NPC sprite at 3x (public/sprites/npcs), two idle frames
        const img = Sprites.getSprite(npc.id, Math.floor(t / 0.6));
        if (img) {
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(img, Math.round(sx - 27), sy - 84, 54, 84);
        }

        // Name + title tag
        ctx.font = 'bold 11px Cinzel, serif';
        const tagW = Math.max(ctx.measureText(npc.name).width, 60) + 20;
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillRect(sx - tagW / 2, sy - 110, tagW, 30);
        ctx.fillStyle = '#ffe060';
        ctx.textAlign = 'center';
        ctx.fillText(npc.name, sx, sy - 97);
        ctx.font = '9px sans-serif';
        ctx.fillStyle = '#c0b090';
        ctx.fillText(npc.title || '', sx, sy - 85);

        // Quest marker bobbing above the head
        if (marker) {
            ctx.font = 'bold 24px sans-serif';
            ctx.fillStyle = marker === '?' ? '#60ff60' : '#ffd700';
            ctx.fillText(marker, sx, sy - 118 + Math.sin(t * 4) * 3);
        }
    }

    // ─────────────────────────────────────────────
    //  MONSTERS
    // ─────────────────────────────────────────────
    drawMonsters(s) {
        const players = Object.values(s.players || {});

        Object.values(s.monsters || {}).forEach(m => {
            if (m.isDead || m.hp <= 0) return;

            // Chasing / returning monsters face where the server says; idle ones face the closest player
            let facing = m.facing === 'right' ? 1 : -1;
            const moving = m._tx !== undefined && Math.abs(m._tx - m.x) > 1;
            if (!m.aggro && !moving) {
                let best = Infinity;
                players.forEach(p => {
                    const d = Math.abs(p.x - m.x);
                    if (d < best) { best = d; facing = p.x < m.x ? -1 : 1; }
                });
            }

            const sx = m.x - this.camera.x;
            const sy = this._groundY();
            const flashing = Date.now() - (this.hitFlash.get(m.id) || 0) < 120;

            // Target ring
            if (s.targetId === m.id || s.hoverId === m.id) {
                this._drawTargetRing(sx, sy, m.width * 0.7, s.targetId === m.id);
            }

            // Body: attack frame right after a hit, walk cycle while moving
            const key = m.sprite === 'goblin_king' ? 'goblin_king' : 'goblin';
            const attacking = Date.now() - (this.slashEffects.get(m.id)?.born ?? 0) < 250;
            const frame = attacking ? 'attack'
                : moving || m.aggro ? (Math.floor(Date.now() / 180) % 2 ? 'walk-2' : 'walk-1') : 'idle';
            const body = Sprites.getSprite(key, frame, flashing);
            if (body) {
                const w = body.width * 3, h = body.height * 3;
                flipDraw(this.ctx, sx, sy, facing, () => {
                    this.ctx.imageSmoothingEnabled = false;
                    this.ctx.drawImage(body, -w / 2, -h, w, h);
                });
            }

            // Crushing Blow wind-up: pulsing red glow + warning
            const wind = this.windups.get(m.id);
            if (wind) {
                const p = (Date.now() - wind.born) / wind.delay;
                if (p >= 1) this.windups.delete(m.id);
                else {
                    this.ctx.save();
                    this.ctx.globalAlpha = 0.35 + 0.4 * p;
                    const g = this.ctx.createRadialGradient(sx, sy - m.height / 2, 0, sx, sy - m.height / 2, m.width);
                    g.addColorStop(0, 'rgba(255,40,20,0.8)');
                    g.addColorStop(1, 'rgba(255,40,20,0)');
                    this.ctx.fillStyle = g;
                    this.ctx.fillRect(sx - m.width, sy - m.height * 1.2, m.width * 2, m.height * 1.4);
                    this.ctx.restore();
                    this.ctx.fillStyle = '#ff4030';
                    this.ctx.font = 'bold 28px sans-serif';
                    this.ctx.textAlign = 'center';
                    this.ctx.fillText('!', sx, sy - m.height - 40 - p * 10);
                }
            }

            // Melee slash
            this._drawSlash(m.id, sx, sy - m.height * 0.5);

            // HP bar + name
            const barW = m.sprite === 'goblin_king' ? 100 : 50;
            const by   = sy - m.height - 18;
            const pct  = Math.max(0, m.hp / m.maxHp);
            this.ctx.fillStyle = 'rgba(0,0,0,0.6)';
            this.ctx.fillRect(sx - barW / 2 - 1, by - 1, barW + 2, 8);
            this.ctx.fillStyle = '#600000';
            this.ctx.fillRect(sx - barW / 2, by, barW, 6);
            this.ctx.fillStyle = pct > 0.5 ? '#20c020' : pct > 0.25 ? '#e0a020' : '#e02020';
            this.ctx.fillRect(sx - barW / 2, by, barW * pct, 6);
            this.ctx.fillStyle = m.sprite === 'goblin_king' ? '#ffb030' : '#ff6060';
            this.ctx.font = `bold ${m.sprite === 'goblin_king' ? 13 : 10}px sans-serif`;
            this.ctx.textAlign = 'center';
            this.ctx.fillText(m.name, sx, by - 5);
        });
    }

    // ─────────────────────────────────────────────
    //  PLAYERS
    // ─────────────────────────────────────────────
    drawPlayers(s) {
        // Draw others first so the local player is always on top
        const list = Object.values(s.players || {}).sort((a, b) =>
            (a.id === s.selfId) - (b.id === s.selfId));
        list.forEach(p => this._drawPlayer(p, s));
    }

    _drawPlayer(p, s) {
        const { ctx } = this;
        const isLocal = p.id === s.selfId;
        const sx = p.x - this.camera.x;
        const sy = this._groundY();
        const facing = p.facing === 'left' ? -1 : 1;
        const flashing = Date.now() - (this.hitFlash.get(p.id) || 0) < 120;

        // Downed players lie on the ground as a grey ghost
        if (p.downed) {
            this._drawDownedPlayer(p, sx, sy, isLocal, s);
            return;
        }

        // Ground ring: gold for self, red for target / hover
        if (s.targetId === p.id || s.hoverId === p.id) {
            this._drawTargetRing(sx, sy, 22, s.targetId === p.id);
        } else if (isLocal) {
            ctx.strokeStyle = 'rgba(255,220,60,0.5)';
            ctx.lineWidth = 3;
            ctx.beginPath(); ctx.ellipse(sx, sy + 2, 18, 5, 0, 0, Math.PI * 2); ctx.stroke();
        }

        // Blessing: soft blue aura behind the sprite
        if (p.buffs?.bless) {
            const g = ctx.createRadialGradient(sx, sy - 45, 0, sx, sy - 45, 45);
            g.addColorStop(0, 'rgba(120,170,255,0.35)');
            g.addColorStop(1, 'rgba(120,170,255,0)');
            ctx.fillStyle = g;
            ctx.fillRect(sx - 45, sy - 90, 90, 90);
        }

        // Berserk: pulsing red glow
        if (p.buffs?.berserk) {
            ctx.save();
            ctx.shadowColor = '#ff2020';
            ctx.shadowBlur  = 18 + 8 * Math.sin(Date.now() / 100);
        }

        // Companion trails behind, then the class sprite (+ the Goblin King's Crown if worn)
        this._drawCompanion(p, sx, sy, facing);
        this._drawClassSprite(p, sx, sy, facing, flashing);
        if (p.equipment?.head?.id === 'goblin_crown') this._drawCrown(p.class, sx, sy, facing);
        if (p.buffs?.berserk) ctx.restore();

        // Divine Immunity: golden dome
        if (p.buffs?.immune) {
            ctx.save();
            ctx.strokeStyle = `rgba(255,224,96,${0.6 + 0.3 * Math.sin(Date.now() / 150)})`;
            ctx.fillStyle   = 'rgba(255,224,96,0.12)';
            ctx.lineWidth   = 3;
            ctx.beginPath(); ctx.ellipse(sx, sy - 45, 36, 60, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.restore();
        }

        // Melee slash
        this._drawSlash(p.id, sx, sy - 35);

        // Stun: stars circling the head
        if (Date.now() < (p.stunnedUntil || 0)) {
            const t = Date.now() / 160;
            ctx.save();
            ctx.font = '13px sans-serif';
            ctx.textAlign = 'center';
            for (let i = 0; i < 3; i++) {
                const a = t + (Math.PI * 2 / 3) * i;
                ctx.fillStyle = '#ffe060';
                ctx.fillText('★', sx + Math.cos(a) * 16, sy - 92 + Math.sin(a) * 5);
            }
            ctx.restore();
        }

        // Attack-buff sparkles
        if (p.buffs?.atk) {
            const t = Date.now() / 300;
            for (let i = 0; i < 6; i++) {
                const a = t + (Math.PI * 2 / 6) * i;
                ctx.fillStyle = `rgba(255,${120 + i * 20},40,${0.6 + 0.4 * Math.sin(t + i)})`;
                ctx.beginPath(); ctx.arc(sx + Math.cos(a) * 24, sy - 40 + Math.sin(a) * 14, 2.5, 0, Math.PI * 2); ctx.fill();
            }
        }

        // Two-line tag: level on top (small, gold), name below (gold for self)
        const name  = p.name || '?';
        const level = `Lv ${p.level || 1}`;
        ctx.font = 'bold 11px sans-serif';
        const nameW = Math.max(ctx.measureText(name).width, 34) + 12;
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.fillRect(sx - nameW / 2, sy - 154, nameW, 30);   // high enough to clear a crown
        ctx.textAlign = 'center';
        ctx.font = 'bold 9px sans-serif';
        ctx.fillStyle = '#e0b040';
        ctx.fillText(level, sx, sy - 143);
        ctx.font = 'bold 11px sans-serif';
        ctx.fillStyle = isLocal ? '#ffe060' : '#ffffff';
        ctx.fillText(name, sx, sy - 129);

        // HP bar
        const hpW = 44;
        const hpPct = Math.max(0, (p.hp || 0) / (p.maxHp || 1));
        ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(sx - hpW / 2 - 1, sy - 122, hpW + 2, 7);
        ctx.fillStyle = '#400000';         ctx.fillRect(sx - hpW / 2, sy - 121, hpW, 5);
        ctx.fillStyle = hpPct > 0.5 ? '#20c020' : hpPct > 0.25 ? '#e0a020' : '#e02020';
        ctx.fillRect(sx - hpW / 2, sy - 121, hpW * hpPct, 5);

        // Crossed swords over arena enemies
        if (s.duelIds?.includes(p.id)) {
            ctx.font = '18px sans-serif';
            ctx.fillText('⚔️', sx, sy - 160);
        }
    }

    /**
     * Small gold crown on top of a class sprite (feet at sx, sy).
     * Height follows each class's headgear so it sits on top of it.
     */
    _drawCrown(cls, sx, sy, facing) {
        const tops = { warrior: -84, paladin: -84, healer: -84, mage: -108 };
        const top  = tops[cls] ?? -84;
        flipDraw(this.ctx, sx, sy, facing, () => {
            const ctx = this.ctx;
            ctx.fillStyle   = '#e8b820';
            ctx.strokeStyle = '#7a5a00';
            ctx.lineWidth   = 1;
            ctx.beginPath();
            ctx.moveTo(-10, top);
            [-10, -6, -3, 0, 3, 6, 10].forEach((x, i) => ctx.lineTo(x, top - (i % 2 ? 4 : 10)));
            ctx.lineTo(10, top);
            ctx.closePath();
            ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#e02030';
            ctx.beginPath(); ctx.arc(0, top - 3, 2, 0, Math.PI * 2); ctx.fill();
        });
    }

    /**
     * Draw a player's character (class sprite, colour, crown) into another
     * canvas, e.g. the inventory paper doll. Faces left so the weapon hand
     * is on the left.
     */
    drawPortrait(canvas, p, scale = 1.4) {
        const saved = this.ctx;
        const ctx   = canvas.getContext('2d');
        this.ctx    = ctx;
        const fx = canvas.width / 2, fy = canvas.height - 8;

        // Soft glow behind the figure
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const g = ctx.createRadialGradient(fx, fy - 70, 0, fx, fy - 70, 90);
        g.addColorStop(0, 'rgba(201,168,76,0.22)');
        g.addColorStop(1, 'rgba(201,168,76,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Figure, scaled up from the in-world sprite
        ctx.save();
        ctx.translate(fx, fy);
        ctx.scale(scale, scale);
        this._drawClassSprite(p, 0, 0, -1, false);
        if (p.equipment?.head?.id === 'goblin_crown') this._drawCrown(p.class, 0, 0, -1);
        ctx.restore();

        this.ctx = saved;
    }

    /** Class sprite from public/sprites, feet at (sx, sy), drawn at 3x. */
    _drawClassSprite(p, sx, sy, facing, flashing) {
        // Walk cycle while x has changed in the last 100 ms
        const now = Date.now();
        if (p._lastX !== p.x) { p._lastX = p.x; p._movedAt = now; }
        const walking = now - (p._movedAt ?? 0) < 100;
        const frame   = walking ? (Math.floor(now / 150) % 2 ? 'walk-2' : 'walk-1') : 'idle';

        const img = Sprites.getFrame(p.class, p.color, frame, flashing, { skin: p.skin, hair: p.hair });
        if (!img) return;
        flipDraw(this.ctx, sx, sy, facing, () => {
            this.ctx.imageSmoothingEnabled = false;
            this.ctx.drawImage(img, -27, -108, 54, 108);
        });
    }

    /** The hero's companion, 44 px behind them at 3x; the wisp floats. */
    _drawCompanion(p, sx, sy, facing) {
        if (!p.companion) return;
        const now = Date.now();
        const walking = now - (p._movedAt ?? 0) < 100;
        const frame = p.companion === 'wisp' || walking ? Math.floor(now / 200) % 2 : 0;
        const img = Sprites.getSprite(p.companion, frame);
        if (!img) return;
        const lift = p.companion === 'wisp' ? 40 + Math.round(4 * Math.sin(now / 300)) : 0;
        flipDraw(this.ctx, sx - facing * 44, sy - lift, facing, () => {
            this.ctx.imageSmoothingEnabled = false;
            this.ctx.drawImage(img, -18, -30, 36, 30);
        });
    }

    /** Lying, greyed-out body with a countdown tag. */
    _drawDownedPlayer(p, sx, sy, isLocal, s) {
        const { ctx } = this;

        // Revive-target ring when hovered / targeted
        if (s.targetId === p.id || s.hoverId === p.id) this._drawTargetRing(sx, sy, 40, s.targetId === p.id);

        // Sprite rotated onto its back
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.filter = 'grayscale(1)';
        ctx.translate(sx, sy - 6);
        ctx.rotate(-Math.PI / 2);
        ctx.translate(-sx, -sy);
        this._drawClassSprite(p, sx, sy, 1, false);
        ctx.restore();

        // Rising ghost wisp
        const t = (Date.now() / 1200) % 1;
        ctx.save();
        ctx.globalAlpha = 0.5 * (1 - t);
        ctx.fillStyle = '#d0e0ff';
        ctx.beginPath(); ctx.arc(sx, sy - 30 - t * 40, 8, 0, Math.PI * 2); ctx.fill();
        ctx.restore();

        // Name + countdown
        const secs = Math.max(0, Math.ceil(((p.downedUntil || 0) - Date.now()) / 1000));
        const label = `💀 ${p.name} · ${secs}s`;
        ctx.font = 'bold 11px sans-serif';
        const w = ctx.measureText(label).width + 12;
        ctx.fillStyle = 'rgba(40,0,0,0.75)';
        ctx.fillRect(sx - w / 2, sy - 70, w, 16);
        ctx.fillStyle = isLocal ? '#ffe060' : '#ffb0b0';
        ctx.textAlign = 'center';
        ctx.fillText(label, sx, sy - 58);
    }

    _drawTargetRing(sx, sy, rx, solid) {
        const { ctx } = this;
        ctx.save();
        ctx.strokeStyle = solid ? 'rgba(255,60,60,0.9)' : 'rgba(255,200,200,0.5)';
        ctx.lineWidth = solid ? 3 : 2;
        if (!solid) ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.ellipse(sx, sy + 2, rx, rx * 0.28, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
    }

    // ─────────────────────────────────────────────
    //  ATTACK EFFECTS
    // ─────────────────────────────────────────────
    /**
     * Visualise an attack between two entities. Physical = slash arc on the
     * attacker; magic = bolt flying to the target.
     */
    showAttack(attacker, target, damageType) {
        if (!attacker) return;
        const dir = target ? (target.x >= attacker.x ? 1 : -1) : 1;

        // Magic bolt
        if (damageType === 'magic' && target) {
            this.projectiles.push({
                fx: attacker.x + dir * 20, fy: attacker.y - 60,
                tx: target.x, ty: target.y - 40,
                sprite: attacker.class === 'mage' ? 'fireball' : attacker.class === 'healer' ? 'holy-bolt' : 'arcane-bolt',
                born: Date.now(),
            });
            return;
        }

        // Melee slash
        this.slashEffects.set(attacker.id, { born: Date.now(), dir, color: '#ffffff' });
    }

    /** Short burst ring for buffs / heals cast */
    showCast(entity, color) {
        if (!entity) return;
        this.puffs.push({ wx: entity.x, wy: entity.y - 40, born: Date.now(), color, ring: true });
    }

    _drawSlash(id, sx, sy) {
        const slash = this.slashEffects.get(id);
        if (!slash) return;
        const age = Date.now() - slash.born;
        if (age > 200) { this.slashEffects.delete(id); return; }

        // Fading arc in front of the attacker
        const { ctx } = this;
        const p = age / 200;
        ctx.save();
        ctx.strokeStyle = `rgba(255,240,200,${1 - p})`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        if (slash.dir > 0) ctx.arc(sx + 18, sy, 26, -1.2 + p, 0.9 + p);
        else               ctx.arc(sx - 18, sy, 26, Math.PI - 0.9 - p, Math.PI + 1.2 - p);
        ctx.stroke();
        ctx.restore();
    }

    drawProjectiles() {
        const { ctx } = this;
        const now = Date.now();

        this.projectiles = this.projectiles.filter(b => {
            const p = (now - b.born) / 250;
            if (p >= 1) return false;

            // Interpolated glowing orb (or a spear shaft)
            const x = b.fx + (b.tx - b.fx) * p - this.camera.x;
            const y = b.fy + (b.ty - b.fy) * p - this.camera.y;
            const img = Sprites.getSprite(b.spear ? 'spear' : b.sprite ?? 'arcane-bolt', Math.floor(now / 80));
            if (!img) return true;
            const w = img.width * 3, h = img.height * 3;
            ctx.save();
            ctx.imageSmoothingEnabled = false;
            ctx.translate(Math.round(x), Math.round(y));
            ctx.rotate(Math.atan2(b.ty - b.fy, b.tx - b.fx));
            ctx.drawImage(img, -w / 2, -h / 2, w, h);
            ctx.restore();
            return true;
        });
    }

    /** Telegraph a boss Crushing Blow. */
    addWindup(monsterId, delay) {
        this.windups.set(monsterId, { born: Date.now(), delay: delay || 800 });
    }

    /** Ground Slam shockwave rolling out to `radius`. */
    addShockwave(x, radius) {
        this.shockwaves.push({ x, radius, born: Date.now() });
    }

    drawShockwaves() {
        const { ctx } = this;
        const now = Date.now();
        const gy  = this._groundY();

        this.shockwaves = this.shockwaves.filter(w => {
            const p = (now - w.born) / 500;
            if (p >= 1) return false;

            // Dusty brown ring + cracks
            const sx = w.x - this.camera.x;
            ctx.save();
            ctx.globalAlpha = 1 - p;
            ctx.strokeStyle = '#c08040';
            ctx.lineWidth = 6 * (1 - p) + 2;
            ctx.beginPath(); ctx.ellipse(sx, gy, w.radius * p, 14 + 10 * p, 0, 0, Math.PI * 2); ctx.stroke();
            ctx.fillStyle = 'rgba(140,90,40,0.25)';
            ctx.fill();
            ctx.restore();
            return true;
        });
    }

    /** Spear Toss: a long brown projectile from the boss to its target. */
    addSpear(from, to) {
        if (!from || !to) return;
        this.projectiles.push({
            fx: from.x, fy: from.y - 100, tx: to.x, ty: to.y - 50,
            color: '#c0a070', born: Date.now(), spear: true,
        });
    }

    /** Golden level-up burst on a player (seen by everyone in the map). */
    addLevelBurst(entityId) {
        this.levelBursts.push({ entityId, born: Date.now() });
    }

    drawLevelBursts(s) {
        const { ctx } = this;
        const now = Date.now();
        const gy  = this._groundY();

        this.levelBursts = this.levelBursts.filter(b => {
            const p = (now - b.born) / 1600;
            const e = s.players?.[b.entityId];
            if (p >= 1 || !e) return false;
            const sx = e.x - this.camera.x, cy = gy - 50;

            ctx.save();
            ctx.globalAlpha = 1 - p;

            // Pillar of light
            const g = ctx.createLinearGradient(0, cy - 160, 0, gy);
            g.addColorStop(0, 'rgba(255,220,90,0)');
            g.addColorStop(1, 'rgba(255,220,90,0.45)');
            ctx.fillStyle = g;
            ctx.fillRect(sx - 26, cy - 160, 52, gy - cy + 160);

            // Spinning rays
            ctx.strokeStyle = '#ffe070';
            ctx.lineWidth = 3;
            ctx.shadowColor = '#ffc020'; ctx.shadowBlur = 12;
            for (let i = 0; i < 10; i++) {
                const a = (Math.PI * 2 / 10) * i + p * 2;
                const r0 = 20 + p * 30, r1 = 40 + p * 70;
                ctx.beginPath();
                ctx.moveTo(sx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.7);
                ctx.lineTo(sx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.7);
                ctx.stroke();
            }

            // Expanding ring on the ground
            ctx.beginPath();
            ctx.ellipse(sx, gy, 20 + p * 90, 6 + p * 18, 0, 0, Math.PI * 2);
            ctx.stroke();

            // Rising sparkles
            ctx.fillStyle = '#fff6c0';
            for (let i = 0; i < 8; i++) {
                const px = sx + Math.sin(i * 1.7) * 30;
                const py = gy - 20 - ((p * 140 + i * 17) % 140);
                ctx.beginPath(); ctx.arc(px, py, 2.5, 0, Math.PI * 2); ctx.fill();
            }
            ctx.restore();
            return true;
        });
    }

    /** Expanding ring for area skills (Cleave, Consecrate, Sanctuary, Blessing). */
    showAoe(x, radius, color) {
        if (x === undefined || !radius) return;
        this.aoes.push({ x, radius, color, born: Date.now() });
    }

    drawAoes() {
        const { ctx } = this;
        const now = Date.now();
        const gy  = this._groundY();

        this.aoes = this.aoes.filter(a => {
            const p = (now - a.born) / 600;
            if (p >= 1) return false;

            // Flat ellipse on the ground growing to the skill's radius
            ctx.save();
            ctx.globalAlpha = 1 - p;
            ctx.strokeStyle = a.color;
            ctx.fillStyle   = a.color;
            ctx.lineWidth   = 4;
            ctx.beginPath();
            ctx.ellipse(a.x - this.camera.x, gy, a.radius * (0.3 + 0.7 * p), 18, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.globalAlpha = 0.15 * (1 - p);
            ctx.fill();
            ctx.restore();
            return true;
        });
    }

    /** Jagged bolts through a list of entities (caster first). */
    addLightning(entities) {
        if (entities.length < 2) return;
        this.lightning.push({ points: entities.map(e => ({ x: e.x, y: e.y - 50 })), born: Date.now() });
    }

    drawLightning() {
        const { ctx } = this;
        const now = Date.now();

        this.lightning = this.lightning.filter(l => {
            const p = (now - l.born) / 350;
            if (p >= 1) return false;

            // Zig-zag segment between each pair of points
            ctx.save();
            ctx.globalAlpha = 1 - p;
            ctx.strokeStyle = '#a0d8ff';
            ctx.shadowColor = '#60b0ff'; ctx.shadowBlur = 12;
            ctx.lineWidth = 3;
            ctx.beginPath();
            for (let i = 0; i < l.points.length - 1; i++) {
                const a = l.points[i], b = l.points[i + 1];
                ctx.moveTo(a.x - this.camera.x, a.y - this.camera.y);
                for (let k = 1; k <= 5; k++) {
                    const t = k / 6;
                    ctx.lineTo(a.x + (b.x - a.x) * t - this.camera.x,
                               a.y + (b.y - a.y) * t - this.camera.y + (Math.random() * 20 - 10));
                }
                ctx.lineTo(b.x - this.camera.x, b.y - this.camera.y);
            }
            ctx.stroke();
            ctx.restore();
            return true;
        });
    }

    /** Meteor falling onto world x over `delay` ms, then an impact blast. */
    addMeteor(x, delay, radius) {
        if (x === null || x === undefined) return;
        this.meteors.push({ x, radius, delay: delay || 1500, born: Date.now() });
    }

    drawMeteors() {
        const { ctx } = this;
        const now = Date.now();
        const gy  = this._groundY();

        this.meteors = this.meteors.filter(m => {
            const age = now - m.born;
            if (age > m.delay + 700) return false;
            const sx = m.x - this.camera.x;

            // Target marker + falling fireball
            if (age < m.delay) {
                const p = age / m.delay;
                ctx.save();
                ctx.strokeStyle = `rgba(255,80,40,${0.4 + 0.4 * Math.sin(now / 80)})`;
                ctx.lineWidth = 2;
                ctx.setLineDash([8, 6]);
                ctx.beginPath(); ctx.ellipse(sx, gy, m.radius, 20, 0, 0, Math.PI * 2); ctx.stroke();
                ctx.restore();
                const fx = sx - 250 * (1 - p), fy = gy - 520 * (1 - p);
                ctx.save();
                ctx.fillStyle = '#ffb040';
                ctx.shadowColor = '#ff4000'; ctx.shadowBlur = 30;
                ctx.beginPath(); ctx.arc(fx, fy, 22, 0, Math.PI * 2); ctx.fill();
                ctx.strokeStyle = 'rgba(255,120,40,0.6)'; ctx.lineWidth = 10;
                ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx - 70, fy - 140); ctx.stroke();
                ctx.restore();
                return true;
            }

            // Impact explosion
            const p = (age - m.delay) / 700;
            ctx.save();
            ctx.globalAlpha = 1 - p;
            const g = ctx.createRadialGradient(sx, gy - 30, 0, sx, gy - 30, m.radius * (0.5 + p));
            g.addColorStop(0, 'rgba(255,240,180,0.9)');
            g.addColorStop(0.4, 'rgba(255,120,30,0.7)');
            g.addColorStop(1, 'rgba(120,20,0,0)');
            ctx.fillStyle = g;
            ctx.fillRect(sx - m.radius * 2, gy - m.radius * 2, m.radius * 4, m.radius * 2.4);
            ctx.restore();
            return true;
        });
    }

    /** Monster death puff */
    addPuff(entity, color) {
        if (!entity) return;
        this.puffs.push({ wx: entity.x, wy: entity.y - (entity.height || 60) / 2, born: Date.now(), color: color || 'rgba(160,160,160,' });
    }

    drawPuffs() {
        const { ctx } = this;
        const now = Date.now();

        this.puffs = this.puffs.filter(f => {
            const p = (now - f.born) / 500;
            if (p >= 1) return false;
            const sx = f.wx - this.camera.x, sy = f.wy - this.camera.y;

            // Ring burst (casts) or smoke puff (deaths)
            ctx.save();
            ctx.globalAlpha = 1 - p;
            if (f.ring) {
                ctx.strokeStyle = f.color; ctx.lineWidth = 3;
                ctx.beginPath(); ctx.arc(sx, sy, 10 + p * 40, 0, Math.PI * 2); ctx.stroke();
            } else {
                for (let i = 0; i < 6; i++) {
                    const a = (Math.PI * 2 / 6) * i;
                    ctx.fillStyle = f.color + (0.6 * (1 - p)) + ')';
                    ctx.beginPath(); ctx.arc(sx + Math.cos(a) * p * 40, sy + Math.sin(a) * p * 30, 12 * (1 - p) + 4, 0, Math.PI * 2); ctx.fill();
                }
            }
            ctx.restore();
            return true;
        });
    }

    /** Flash an entity white when hit */
    flash(entityId) {
        this.hitFlash.set(entityId, Date.now());
    }

    // ─────────────────────────────────────────────
    //  DAMAGE NUMBERS
    // ─────────────────────────────────────────────
    /**
     * @param {number} wx World X
     * @param {number} wy World Y
     * @param {string|number} value Text to display
     * @param {'physical'|'magic'|'heal'|'xp'|'gold'|'info'} type
     * @param {boolean} [big] Crit styling
     */
    addDamageNumber(wx, wy, value, type = 'physical', big = false) {
        const colors = {
            physical: '#ff9a3c', magic: '#5aa9ff', heal: '#40ff80',
            xp: '#c080ff', gold: '#ffd060', info: '#ffffff',
        };
        this.damageNumbers.push({
            wx: wx + (Math.random() * 16 - 8), wy,
            value,
            color: colors[type] || '#ffffff',
            big,
            born: Date.now(),
        });
    }

    drawDamageNumbers() {
        const { ctx } = this;
        const now = Date.now();

        this.damageNumbers = this.damageNumbers.filter(d => {
            const age = now - d.born;
            if (age > 1400) return false;

            // Float up and fade
            const p  = age / 1400;
            const sx = d.wx - this.camera.x;
            const sy = (d.wy - this.camera.y) - p * 50;
            ctx.save();
            ctx.globalAlpha = 1 - p;
            ctx.fillStyle = d.color;
            ctx.font = `bold ${d.big ? 22 : 15}px sans-serif`;
            ctx.textAlign = 'center';
            ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 3;
            ctx.strokeText(d.value, sx, sy);
            ctx.fillText(d.value, sx, sy);
            ctx.restore();
            return true;
        });
    }

    // ─────────────────────────────────────────────
    //  EMOTES
    // ─────────────────────────────────────────────
    addEmote(entityId, emote) {
        const emoteMap = { wave: '👋', dance: '💃', bow: '🙇', cheer: '🎉', laugh: '😂', cry: '😢' };
        this.emotes.push({ entityId, emote: emoteMap[emote] || emote, born: Date.now() });
    }

    drawEmotes(s) {
        const { ctx } = this;
        const now = Date.now();

        this.emotes = this.emotes.filter(e => {
            if (now - e.born > 2500) return false;
            const p = s.players?.[e.entityId];
            if (!p) return false;

            // Bob above the head, fade out at the end
            const progress = (now - e.born) / 2500;
            const sx = p.x - this.camera.x;
            const sy = this._groundY() - 178 - Math.sin(progress * Math.PI * 4) * 4;
            ctx.save();
            ctx.globalAlpha = progress < 0.7 ? 1 : 1 - ((progress - 0.7) / 0.3);
            ctx.font = '26px sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(e.emote, sx, sy);
            ctx.restore();
            return true;
        });
    }
}

/**
 * Translate to (sx, sy), mirror horizontally when facing left, run draw(), restore.
 * @param {CanvasRenderingContext2D} ctx
 */
function flipDraw(ctx, sx, sy, facing, draw) {
    ctx.save();
    ctx.translate(sx, sy);
    if (facing < 0) ctx.scale(-1, 1);
    draw();
    ctx.restore();
}

window.Renderer = new CanvasRenderer(document.getElementById('game-canvas'));
