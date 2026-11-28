/**
 * Sprites — Realms of Etheryn
 * Loads the class sprite sheets made with spritegen (public/sprites/*.toml)
 * and hands out frames recoloured to each player's chosen colour.
 *
 * Every sheet is one row of 18x36 frames: idle, walk-1, walk-2.
 * Reserved key colours are swapped per player, each base with a 65% shade:
 *   #ff00ff / #b000b0  the chosen colour
 *   #00ffff / #00b0b0  skin tone
 *   #ffff00 / #b0b000  hair colour
 * Everything else (monsters, NPCs, companions, projectiles) is listed in
 * SHEETS and drawn through getSprite; item icons are one 16x16 PNG each.
 */

const SPRITE_W = 18;
const SPRITE_H = 36;
const SPRITE_FRAMES = { idle: 0, 'walk-1': 1, 'walk-2': 2 };
const SPRITE_CLASSES = ['warrior', 'mage', 'paladin', 'healer'];
const KEY_BASE  = [255, 0, 255];
const KEY_SHADE = [176, 0, 176];
const KEY_SKIN  = [0, 255, 255];
const KEY_SKIN_SHADE = [0, 176, 176];
const KEY_HAIR  = [255, 255, 0];
const KEY_HAIR_SHADE = [176, 176, 0];
const DEFAULT_LOOK = { skin: '#e8c88a', hair: '#6a4020' };

// key → sheet path, frame size and frame names (in sheet order)
const SHEETS = {
    goblin:        { src: 'monsters/goblin-sheet.png',      w: 16, h: 22, frames: ['idle', 'walk-1', 'walk-2', 'attack'] },
    goblin_king:   { src: 'monsters/goblin-king-sheet.png', w: 32, h: 46, frames: ['idle', 'walk-1', 'walk-2', 'attack'] },
    seraphel:      { src: 'npcs/seraphel-sheet.png', w: 18, h: 28, frames: ['idle-1', 'idle-2'] },
    brom:          { src: 'npcs/brom-sheet.png',     w: 18, h: 28, frames: ['idle-1', 'idle-2'] },
    hilda:         { src: 'npcs/hilda-sheet.png',    w: 18, h: 28, frames: ['idle-1', 'idle-2'] },
    pip:           { src: 'npcs/pip-sheet.png',      w: 18, h: 28, frames: ['idle-1', 'idle-2'] },
    fox:           { src: 'companions/fox-sheet.png',  w: 12, h: 10, frames: ['walk-1', 'walk-2'] },
    owl:           { src: 'companions/owl-sheet.png',  w: 12, h: 10, frames: ['walk-1', 'walk-2'] },
    wisp:          { src: 'companions/wisp-sheet.png', w: 12, h: 10, frames: ['walk-1', 'walk-2'] },
    fireball:      { src: 'projectiles/fireball-sheet.png',    w: 9, h: 9, frames: ['frame-1', 'frame-2'] },
    'holy-bolt':   { src: 'projectiles/holy-bolt-sheet.png',   w: 9, h: 9, frames: ['frame-1', 'frame-2'] },
    'arcane-bolt': { src: 'projectiles/arcane-bolt-sheet.png', w: 9, h: 9, frames: ['frame-1', 'frame-2'] },
    spear:         { src: 'projectiles/spear-sheet.png', w: 24, h: 5, frames: ['spear'] },
    // world: sky, parallax layers, ground tiles and props
    'arena-banner': { src: 'world/arena-banner-sheet.png', w: 14, h: 56, frames: ['frame-1', 'frame-2'] },
    'far-arena': { src: 'world/far-arena-sheet.png', w: 96, h: 32, frames: ['far'] },
    'ground-arena': { src: 'world/ground-arena-sheet.png', w: 16, h: 16, frames: ['ground'] },
    'sky-arena': { src: 'world/sky-arena-sheet.png', w: 64, h: 48, frames: ['sky'] },
    'dead-tree-deep': { src: 'world/dead-tree-deep-sheet.png', w: 42, h: 52, frames: ['tree'] },
    'dead-tree-forest': { src: 'world/dead-tree-forest-sheet.png', w: 42, h: 52, frames: ['tree'] },
    'eyes': { src: 'world/eyes-sheet.png', w: 8, h: 2, frames: ['open', 'shut'] },
    'far-deep': { src: 'world/far-deep-sheet.png', w: 96, h: 32, frames: ['far'] },
    'far-forest': { src: 'world/far-forest-sheet.png', w: 96, h: 32, frames: ['far'] },
    'far-market': { src: 'world/far-market-sheet.png', w: 96, h: 32, frames: ['far'] },
    'far-town': { src: 'world/far-town-sheet.png', w: 96, h: 32, frames: ['far'] },
    'fountain': { src: 'world/fountain-sheet.png', w: 42, h: 28, frames: ['frame-1', 'frame-2'] },
    'ground-deep': { src: 'world/ground-deep-sheet.png', w: 16, h: 16, frames: ['ground'] },
    'ground-forest': { src: 'world/ground-forest-sheet.png', w: 16, h: 16, frames: ['ground'] },
    'ground-market': { src: 'world/ground-market-sheet.png', w: 16, h: 16, frames: ['ground'] },
    'ground-town': { src: 'world/ground-town-sheet.png', w: 16, h: 16, frames: ['ground'] },
    'lantern-string': { src: 'world/lantern-string-sheet.png', w: 100, h: 26, frames: ['frame-1', 'frame-2'] },
    'moon-deep': { src: 'world/moon-deep-sheet.png', w: 12, h: 12, frames: ['moon'] },
    'moon-forest': { src: 'world/moon-forest-sheet.png', w: 12, h: 12, frames: ['moon'] },
    'portal': { src: 'world/portal-sheet.png', w: 24, h: 34, frames: ['frame-1', 'frame-2', 'frame-3', 'frame-4'] },
    'signpost': { src: 'world/signpost-sheet.png', w: 44, h: 34, frames: ['signpost'] },
    'skull': { src: 'world/skull-sheet.png', w: 9, h: 8, frames: ['skull'] },
    'sky-deep': { src: 'world/sky-deep-sheet.png', w: 64, h: 48, frames: ['sky'] },
    'sky-forest': { src: 'world/sky-forest-sheet.png', w: 64, h: 48, frames: ['sky'] },
    'sky-market': { src: 'world/sky-market-sheet.png', w: 64, h: 48, frames: ['sky'] },
    'sky-town': { src: 'world/sky-town-sheet.png', w: 64, h: 48, frames: ['sky'] },
    'stall-armor': { src: 'world/stall-armor-sheet.png', w: 66, h: 60, frames: ['stall'] },
    'stall-consumable': { src: 'world/stall-consumable-sheet.png', w: 66, h: 60, frames: ['stall'] },
    'stall-weapon': { src: 'world/stall-weapon-sheet.png', w: 66, h: 60, frames: ['stall'] },
    'throne': { src: 'world/throne-sheet.png', w: 50, h: 66, frames: ['throne'] },
    'torch': { src: 'world/torch-sheet.png', w: 7, h: 22, frames: ['frame-1', 'frame-2'] },
    'town-hall': { src: 'world/town-hall-sheet.png', w: 74, h: 62, frames: ['town-hall'] },
};

/** Icon path for an item id (public/sprites/items/<id>.toml is the source). */
function itemIconSrc(itemId) {
    return `/sprites/items/${itemId}-sheet.png`;
}

/** Parse '#rgb' or '#rrggbb' into [r, g, b]; anything else gives the default blue. */
function parseHex(color) {
    let hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color ?? '')?.[1] ?? '4fc3f7';
    if (hex.length === 3) hex = [...hex].map(c => c + c).join('');
    return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
}

/** The shade colour: the same hue at 65% brightness. */
function shadeOf(rgb) {
    return rgb.map(v => Math.round(v * 0.65));
}

/** [key, replacement] pairs for one player's colour, skin and hair. */
function recolourPairs(color, look = {}) {
    const pairs = [];
    for (const [key, shadeKey, hex] of [
        [KEY_BASE, KEY_SHADE, color],
        [KEY_SKIN, KEY_SKIN_SHADE, look.skin ?? DEFAULT_LOOK.skin],
        [KEY_HAIR, KEY_HAIR_SHADE, look.hair ?? DEFAULT_LOOK.hair],
    ]) {
        const rgb = parseHex(hex);
        pairs.push([key, rgb], [shadeKey, shadeOf(rgb)]);
    }
    return pairs;
}

class SpriteSheets {
    constructor() {
        this.sheets = {};
        this.cache  = new Map();
        for (const cls of SPRITE_CLASSES) {
            const img = new Image();
            img.src = `/sprites/${cls}-sheet.png`;
            this.sheets[cls] = img;
        }
        this.extra = {};
        for (const [key, sheet] of Object.entries(SHEETS)) {
            const img = new Image();
            img.src = `/sprites/${sheet.src}`;
            this.extra[key] = img;
        }
    }

    /**
     * One frame of a SHEETS sprite as a canvas at 1x, or null while loading.
     * `frame` is a frame name or an index (wraps around); `flash` whitens it.
     */
    getSprite(key, frame, flash = false) {
        const sheet = SHEETS[key];
        const img = this.extra[key];
        if (!sheet || !img.complete || img.naturalWidth === 0) return null;
        const index = typeof frame === 'number'
            ? frame % sheet.frames.length
            : Math.max(0, sheet.frames.indexOf(frame));

        const cacheKey = `sheet|${key}|${index}|${flash}`;
        if (this.cache.has(cacheKey)) return this.cache.get(cacheKey);
        const canvas = document.createElement('canvas');
        canvas.width = sheet.w;
        canvas.height = sheet.h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, index * sheet.w, 0, sheet.w, sheet.h, 0, 0, sheet.w, sheet.h);
        if (flash) {
            ctx.globalCompositeOperation = 'source-atop';
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, sheet.w, sheet.h);
        }
        this.cache.set(cacheKey, canvas);
        return canvas;
    }

    /** An <img> of an item's 16x16 icon, scaled with crisp pixels by CSS. */
    itemIcon(item) {
        const img = document.createElement('img');
        img.className = 'item-icon';
        img.src = itemIconSrc(item.id);
        img.alt = '';
        img.width = 16;
        img.height = 16;
        return img;
    }

    /**
     * One recoloured frame as an 18x36 canvas, or null while the sheet loads.
     * @param {string} cls     class id (unknown ids use the warrior)
     * @param {string} color   player colour, '#rgb' or '#rrggbb'
     * @param {string} frame   'idle' | 'walk-1' | 'walk-2'
     * @param {boolean} flash  white silhouette for the hit flash
     * @param {{skin?:string, hair?:string}} look  skin and hair colours
     */
    getFrame(cls, color, frame, flash, look = {}) {
        const img = this.sheets[cls] ?? this.sheets.warrior;
        if (!img.complete || img.naturalWidth === 0) return null;

        const key = `${cls}|${color}|${look.skin}|${look.hair}|${frame}|${flash}`;
        if (this.cache.has(key)) return this.cache.get(key);

        const canvas = document.createElement('canvas');
        canvas.width  = SPRITE_W;
        canvas.height = SPRITE_H;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, (SPRITE_FRAMES[frame] ?? 0) * SPRITE_W, 0, SPRITE_W, SPRITE_H, 0, 0, SPRITE_W, SPRITE_H);

        // Swap the reserved key colours for the player's colour, skin and hair
        const pairs = recolourPairs(color, look);
        const data  = ctx.getImageData(0, 0, SPRITE_W, SPRITE_H);
        const px    = data.data;
        for (let i = 0; i < px.length; i += 4) {
            const rgb  = [px[i], px[i + 1], px[i + 2]];
            const pair = pairs.find(([from]) => sameRgb(rgb, from));
            if (pair) [px[i], px[i + 1], px[i + 2]] = pair[1];
        }
        ctx.putImageData(data, 0, 0);

        if (flash) {
            ctx.globalCompositeOperation = 'source-atop';
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, SPRITE_W, SPRITE_H);
        }

        this.cache.set(key, canvas);
        return canvas;
    }
}

function sameRgb(a, b) {
    return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

if (typeof window !== 'undefined') window.Sprites = new SpriteSheets();
if (typeof module !== 'undefined') module.exports = { parseHex, shadeOf, recolourPairs, SHEETS, itemIconSrc };
