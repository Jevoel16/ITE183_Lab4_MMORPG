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
 * Companion sheets (public/sprites/companions) are two 12x10 frames.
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
const COMPANION_W = 12;
const COMPANION_H = 10;
const COMPANIONS = ['fox', 'owl', 'wisp'];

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
        this.companions = {};
        for (const kind of COMPANIONS) {
            const img = new Image();
            img.src = `/sprites/companions/${kind}-sheet.png`;
            this.companions[kind] = img;
        }
    }

    /** Companion sheet image and the source x of frame 0 or 1, or null while loading. */
    getCompanion(kind, frame) {
        const img = this.companions[kind];
        if (!img || !img.complete || img.naturalWidth === 0) return null;
        return { img, sx: (frame % 2) * COMPANION_W, w: COMPANION_W, h: COMPANION_H };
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
if (typeof module !== 'undefined') module.exports = { parseHex, shadeOf, recolourPairs };
