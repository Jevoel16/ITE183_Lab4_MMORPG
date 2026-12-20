/**
 * GL2D — Realms of Etheryn
 * A WebGL2 drawing context with the part of the Canvas 2D API the renderer uses
 * (rects, paths, arcs, ellipses, gradients, sprites, text, transforms, alpha).
 * Every pixel of the game canvas is drawn by the shaders below:
 *   - shapes fill through the stencil buffer, so any polygon fills correctly
 *   - lines are built as quads on the CPU (with dashes and round joints)
 *   - gradients are evaluated per pixel in the fragment shader
 *   - sprites are textures, uploaded once per frame canvas
 *   - text is rasterised once per string into a cached texture
 * See docs/rendering.md.
 */
'use strict';

const VERTEX_SHADER = `#version 300 es
in vec2 a_pos;
in vec2 a_uv;
uniform vec2 u_res;
out vec2 v_uv;
out vec2 v_pos;
void main() {
    v_uv = a_uv;
    v_pos = a_pos;
    vec2 clip = a_pos / u_res * 2.0 - 1.0;
    gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
}`;

// Paint modes: 0 solid colour, 1 texture, 2 linear gradient, 3 radial gradient, 4 texture silhouette
const FRAGMENT_SHADER = `#version 300 es
precision mediump float;
in vec2 v_uv;
in vec2 v_pos;
uniform int u_mode;
uniform vec4 u_color;
uniform sampler2D u_tex;
uniform float u_alpha;
uniform float u_gray;
uniform vec4 u_grad;
uniform vec4 u_stops;
uniform vec4 u_stopColor[4];
uniform int u_stopCount;
out vec4 outColor;

vec4 gradientAt(float t) {
    t = clamp(t, 0.0, 1.0);
    vec4 c = u_stopColor[0];
    for (int i = 1; i < 4; i++) {
        if (i >= u_stopCount) break;
        float a = u_stops[i - 1];
        float b = u_stops[i];
        if (t >= a) c = mix(u_stopColor[i - 1], u_stopColor[i], clamp((t - a) / max(b - a, 0.00001), 0.0, 1.0));
    }
    return c;
}

void main() {
    vec4 c = u_color;
    if (u_mode == 1) {
        c = texture(u_tex, v_uv);
    } else if (u_mode == 2) {
        vec2 d = u_grad.zw - u_grad.xy;
        c = gradientAt(dot(v_pos - u_grad.xy, d) / max(dot(d, d), 0.00001));
    } else if (u_mode == 3) {
        c = gradientAt((distance(v_pos, u_grad.xy) - u_grad.z) / max(u_grad.w - u_grad.z, 0.00001));
    } else if (u_mode == 4) {
        c = vec4(u_color.rgb, u_color.a * texture(u_tex, v_uv).a);
    }
    float grey = dot(c.rgb, vec3(0.299, 0.587, 0.114));
    c.rgb = mix(c.rgb, vec3(grey), u_gray);
    outColor = vec4(c.rgb, c.a * u_alpha);
}`;

const MODE = { COLOR: 0, TEXTURE: 1, LINEAR: 2, RADIAL: 3, SILHOUETTE: 4 };
const TEXT_CACHE_LIMIT = 400;

// ─── Pure helpers (tested in test/gl2d.test.js) ────────────────────────────────

/** '#rgb', '#rrggbb', 'rgb(...)' or 'rgba(...)' → [r, g, b, a] in 0..1, or null. */
function parseCssColor(text) {
    const s = String(text).trim();
    let m = /^#([0-9a-f]{3})$/i.exec(s);
    if (m) return [...m[1]].map(h => parseInt(h + h, 16) / 255).concat(1);
    m = /^#([0-9a-f]{6})$/i.exec(s);
    if (m) return [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255).concat(1);
    m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(s);
    if (m) return [m[1] / 255, m[2] / 255, m[3] / 255, m[4] === undefined ? 1 : Number(m[4])];
    return null;
}

/** Points along an ellipse arc (canvas angles, clockwise unless ccw). */
function arcPoints(cx, cy, rx, ry, rotation, start, end, ccw) {
    let span = end - start;
    const full = Math.PI * 2;
    if (!ccw && span < 0) span = (span % full) + full;
    if (ccw && span > 0) span = (span % full) - full;
    if (Math.abs(end - start) >= full) span = ccw ? -full : full;
    const steps = Math.min(128, Math.max(6, Math.ceil(Math.abs(span) * Math.max(rx, ry) / 3)));
    const cos = Math.cos(rotation), sin = Math.sin(rotation);
    const points = [];
    for (let i = 0; i <= steps; i++) {
        const a = start + span * (i / steps);
        const x = Math.cos(a) * rx, y = Math.sin(a) * ry;
        points.push([cx + x * cos - y * sin, cy + x * sin + y * cos]);
    }
    return points;
}

/** Split a polyline into the "on" pieces of a dash pattern. */
function dashPolyline(points, pattern) {
    if (!pattern.length || pattern.every(v => v <= 0)) return [points];
    const pieces = [];
    let index = 0, left = pattern[0], on = true, current = [points[0]];
    for (let i = 1; i < points.length; i++) {
        let [x0, y0] = points[i - 1];
        const [x1, y1] = points[i];
        let len = Math.hypot(x1 - x0, y1 - y0);
        while (len > 0) {
            const step = Math.min(left, len);
            const t = step / len;
            x0 += (x1 - x0) * t; y0 += (y1 - y0) * t;
            len -= step; left -= step;
            if (on) current.push([x0, y0]);
            if (left <= 0) {
                if (on && current.length > 1) pieces.push(current);
                on = !on;
                index = (index + 1) % pattern.length;
                left = pattern[index];
                current = [[x0, y0]];
            }
        }
    }
    if (on && current.length > 1) pieces.push(current);
    return pieces;
}

/** Two triangles per segment, `width` px wide. */
function strokeTriangles(points, width) {
    const out = [];
    const half = width / 2;
    for (let i = 1; i < points.length; i++) {
        const [x0, y0] = points[i - 1], [x1, y1] = points[i];
        const len = Math.hypot(x1 - x0, y1 - y0);
        if (len === 0) continue;
        const nx = -(y1 - y0) / len * half, ny = (x1 - x0) / len * half;
        out.push(x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny,
                 x0 + nx, y0 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny);
    }
    return out;
}

// ─── The context ───────────────────────────────────────────────────────────────

class GL2D {
    /** A WebGL2 context for the canvas, or null when the browser has no WebGL2. */
    static create(canvas) {
        const gl = canvas.getContext('webgl2', { stencil: true, antialias: true, premultipliedAlpha: false });
        return gl ? new GL2D(canvas, gl) : null;
    }

    constructor(canvas, gl) {
        this.canvas = canvas;
        this.gl = gl;
        this.program = this._program(VERTEX_SHADER, FRAGMENT_SHADER);
        this.loc = {};
        for (const name of ['u_res', 'u_mode', 'u_color', 'u_tex', 'u_alpha', 'u_gray', 'u_grad', 'u_stops', 'u_stopColor', 'u_stopCount']) {
            this.loc[name] = gl.getUniformLocation(this.program, name);
        }
        this.buffer = gl.createBuffer();
        this.vao = gl.createVertexArray();
        gl.bindVertexArray(this.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        const pos = gl.getAttribLocation(this.program, 'a_pos');
        const uv = gl.getAttribLocation(this.program, 'a_uv');
        gl.enableVertexAttribArray(pos);
        gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 16, 0);
        gl.enableVertexAttribArray(uv);
        gl.vertexAttribPointer(uv, 2, gl.FLOAT, false, 16, 8);
        gl.useProgram(this.program);
        gl.enable(gl.BLEND);

        this.textures = new WeakMap();
        this.textCache = new Map();
        this.colorCache = new Map();
        // Only used to rasterise text and to normalise unusual colour strings
        this.scratch = document.createElement('canvas').getContext('2d');
        document.fonts?.addEventListener?.('loadingdone', () => this._dropText());

        this.stack = [];
        this.state = {
            fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1,
            font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic',
            lineDash: [], transform: [1, 0, 0, 1, 0, 0], shadowColor: 'rgba(0,0,0,0)', shadowBlur: 0,
            filter: 'none', globalCompositeOperation: 'source-over', imageSmoothingEnabled: true,
        };
        this.path = [];
    }

    // ── Canvas-style state properties ──
    get fillStyle() { return this.state.fillStyle; }
    set fillStyle(v) { this.state.fillStyle = v; }
    get strokeStyle() { return this.state.strokeStyle; }
    set strokeStyle(v) { this.state.strokeStyle = v; }
    get lineWidth() { return this.state.lineWidth; }
    set lineWidth(v) { this.state.lineWidth = v; }
    get globalAlpha() { return this.state.globalAlpha; }
    set globalAlpha(v) { this.state.globalAlpha = v; }
    get font() { return this.state.font; }
    set font(v) { this.state.font = v; }
    get textAlign() { return this.state.textAlign; }
    set textAlign(v) { this.state.textAlign = v; }
    get textBaseline() { return this.state.textBaseline; }
    set textBaseline(v) { this.state.textBaseline = v; }
    get shadowColor() { return this.state.shadowColor; }
    set shadowColor(v) { this.state.shadowColor = v; }
    get shadowBlur() { return this.state.shadowBlur; }
    set shadowBlur(v) { this.state.shadowBlur = v; }
    get filter() { return this.state.filter; }
    set filter(v) { this.state.filter = v; }
    get globalCompositeOperation() { return this.state.globalCompositeOperation; }
    set globalCompositeOperation(v) { this.state.globalCompositeOperation = v; }
    get imageSmoothingEnabled() { return this.state.imageSmoothingEnabled; }
    set imageSmoothingEnabled(v) { this.state.imageSmoothingEnabled = v; }

    save() {
        this.stack.push({ ...this.state, lineDash: [...this.state.lineDash], transform: [...this.state.transform] });
    }

    restore() {
        if (this.stack.length) this.state = this.stack.pop();
    }

    setLineDash(pattern) { this.state.lineDash = [...pattern]; }

    // ── Transforms ──
    translate(x, y) { this._multiply([1, 0, 0, 1, x, y]); }
    scale(x, y) { this._multiply([x, 0, 0, y, 0, 0]); }
    rotate(a) { this._multiply([Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]); }

    _multiply([a2, b2, c2, d2, e2, f2]) {
        const [a, b, c, d, e, f] = this.state.transform;
        this.state.transform = [
            a * a2 + c * b2, b * a2 + d * b2,
            a * c2 + c * d2, b * c2 + d * d2,
            a * e2 + c * f2 + e, b * e2 + d * f2 + f,
        ];
    }

    _apply(x, y) {
        const [a, b, c, d, e, f] = this.state.transform;
        return [a * x + c * y + e, b * x + d * y + f];
    }

    /** How much the transform scales lengths (for line widths and radii). */
    _scale() {
        const [a, b, c, d] = this.state.transform;
        return Math.sqrt(Math.abs(a * d - b * c)) || 1;
    }

    // ── Paths ──
    beginPath() { this.path = []; }

    moveTo(x, y) { this.path.push({ points: [this._apply(x, y)], closed: false }); }

    lineTo(x, y) {
        if (!this.path.length) return this.moveTo(x, y);
        this.path[this.path.length - 1].points.push(this._apply(x, y));
    }

    closePath() {
        if (this.path.length) this.path[this.path.length - 1].closed = true;
    }

    rect(x, y, w, h) {
        this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath();
    }

    arc(x, y, r, start, end, ccw = false) { this.ellipse(x, y, r, r, 0, start, end, ccw); }

    ellipse(x, y, rx, ry, rotation, start, end, ccw = false) {
        const points = arcPoints(x, y, rx, ry, rotation, start, end, ccw).map(([px, py]) => this._apply(px, py));
        if (!this.path.length) this.path.push({ points: [], closed: false });
        this.path[this.path.length - 1].points.push(...points);
    }

    fill() {
        const shapes = this.path.filter(s => s.points.length >= 3);
        if (!shapes.length) return;
        if (this._hasShadow()) this._withPaint(this.state.shadowColor, 0.35, () => this._strokeShapes(shapes, this.state.shadowBlur));
        const triangles = [];
        for (const { points } of shapes) {
            const [x0, y0] = points[0];
            for (let i = 1; i < points.length - 1; i++) {
                triangles.push(x0, y0, points[i][0], points[i][1], points[i + 1][0], points[i + 1][1]);
            }
        }
        // Even-odd coverage in the stencil, then paint every covered pixel once
        this._stencilCover(triangles, this.gl.INVERT, this.state.fillStyle);
    }

    stroke() {
        const shapes = this.path.filter(s => s.points.length >= 2);
        if (!shapes.length) return;
        const width = this.state.lineWidth * this._scale();
        if (this._hasShadow()) this._withPaint(this.state.shadowColor, 0.4, () => this._strokeShapes(shapes, width + this.state.shadowBlur * 0.8));
        this._strokeShapes(shapes, width, this.state.strokeStyle);
    }

    _strokeShapes(shapes, width, paint = null) {
        const triangles = [];
        const dash = this.state.lineDash.map(v => v * this._scale());
        for (const { points, closed } of shapes) {
            const line = closed ? [...points, points[0]] : points;
            for (const piece of dashPolyline(line, dash)) {
                triangles.push(...strokeTriangles(piece, width));
                // Round joints so thick zig-zags have no gaps
                if (width >= 3) for (let i = 1; i < piece.length - 1; i++) triangles.push(...this._disc(piece[i], width / 2));
            }
        }
        this._stencilCover(triangles, this.gl.REPLACE, paint ?? this._paintOverride);
    }

    _disc([cx, cy], r) {
        const out = [];
        const steps = 8;
        for (let i = 0; i < steps; i++) {
            const a0 = (i / steps) * Math.PI * 2, a1 = ((i + 1) / steps) * Math.PI * 2;
            out.push(cx, cy, cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
        }
        return out;
    }

    // ── Rectangles ──
    fillRect(x, y, w, h) {
        const corners = [this._apply(x, y), this._apply(x + w, y), this._apply(x + w, y + h), this._apply(x, y + h)];
        this._paintVertices(this._quad(corners, [[0, 0], [1, 0], [1, 1], [0, 1]]), this.state.fillStyle);
    }

    clearRect(x, y, w, h) {
        const { gl, canvas } = this;
        // The renderer only ever clears the whole canvas, once per frame
        if (x <= 0 && y <= 0 && x + w >= canvas.width && y + h >= canvas.height) {
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.clearColor(0, 0, 0, 0);
            gl.clearStencil(0);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
        }
    }

    // ── Images ──
    drawImage(img, ...args) {
        if (!img || !img.width || img.complete === false) return;
        let sx = 0, sy = 0, sw = img.width, sh = img.height, dx, dy, dw = img.width, dh = img.height;
        if (args.length === 2) [dx, dy] = args;
        else if (args.length === 4) [dx, dy, dw, dh] = args;
        else [sx, sy, sw, sh, dx, dy, dw, dh] = args;

        const texture = this._texture(img);
        const uv = [[sx / img.width, sy / img.height], [(sx + sw) / img.width, sy / img.height],
            [(sx + sw) / img.width, (sy + sh) / img.height], [sx / img.width, (sy + sh) / img.height]];
        const corners = [this._apply(dx, dy), this._apply(dx + dw, dy), this._apply(dx + dw, dy + dh), this._apply(dx, dy + dh)];
        const vertices = this._quad(corners, uv);

        if (this._hasShadow()) this._drawGlow(texture, dx, dy, dw, dh, uv);
        this._useTexture(texture);
        this._draw(vertices, MODE.TEXTURE, {});
    }

    /** A tinted silhouette around the sprite, standing in for shadowBlur. */
    _drawGlow(texture, dx, dy, dw, dh, uv) {
        const r = Math.min(this.state.shadowBlur / 3, 8);
        const color = this._color(this.state.shadowColor);
        this._useTexture(texture);
        for (const [ox, oy] of [[-r, 0], [r, 0], [0, -r], [0, r]]) {
            const corners = [this._apply(dx + ox, dy + oy), this._apply(dx + dw + ox, dy + oy),
                this._apply(dx + dw + ox, dy + dh + oy), this._apply(dx + ox, dy + dh + oy)];
            this._draw(this._quad(corners, uv), MODE.SILHOUETTE, { color: [color[0], color[1], color[2], color[3] * 0.45] });
        }
    }

    _texture(img) {
        const { gl } = this;
        let texture = this.textures.get(img);
        if (!texture) {
            texture = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
            this.textures.set(img, texture);
        }
        return texture;
    }

    _useTexture(texture) {
        const { gl } = this;
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        // Pixel art stays crisp when smoothing is off, like the 2D canvas
        const filter = this.state.imageSmoothingEnabled ? gl.LINEAR : gl.NEAREST;
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    }

    // ── Text ──
    measureText(text) {
        this.scratch.font = this.state.font;
        return this.scratch.measureText(text);
    }

    fillText(text, x, y) { this._text(String(text), x, y, 'fill', this.state.fillStyle); }

    strokeText(text, x, y) { this._text(String(text), x, y, 'stroke', this.state.strokeStyle); }

    _text(text, x, y, kind, style) {
        if (!text) return;
        const entry = this._textTexture(text, kind, typeof style === 'string' ? style : '#000');
        let left = x;
        if (this.state.textAlign === 'center') left -= entry.width / 2;
        else if (this.state.textAlign === 'right' || this.state.textAlign === 'end') left -= entry.width;
        let top = y - entry.ascent - entry.pad;
        if (this.state.textBaseline === 'middle') top += (entry.ascent - entry.descent) / 2;
        else if (this.state.textBaseline === 'top') top += entry.ascent;
        left -= entry.pad;
        const corners = [this._apply(left, top), this._apply(left + entry.w, top),
            this._apply(left + entry.w, top + entry.h), this._apply(left, top + entry.h)];
        const saved = this.state.imageSmoothingEnabled;
        this.state.imageSmoothingEnabled = true;
        this._useTexture(entry.texture);
        this.state.imageSmoothingEnabled = saved;
        this._draw(this._quad(corners, [[0, 0], [1, 0], [1, 1], [0, 1]]), MODE.TEXTURE, {});
    }

    /** Rasterise a string once and keep it as a texture. */
    _textTexture(text, kind, style) {
        const lineWidth = kind === 'stroke' ? this.state.lineWidth : 0;
        const key = `${kind}|${this.state.font}|${style}|${lineWidth}|${text}`;
        const hit = this.textCache.get(key);
        if (hit) {
            // Re-insert so the least recently used string is evicted first
            this.textCache.delete(key);
            this.textCache.set(key, hit);
            return hit;
        }
        const ctx = this.scratch;
        ctx.font = this.state.font;
        const m = ctx.measureText(text);
        const ascent = Math.ceil(m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent ?? 12);
        const descent = Math.ceil(m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent ?? 4);
        const pad = Math.ceil(lineWidth) + 2;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.ceil(m.width) + pad * 2);
        canvas.height = Math.max(1, ascent + descent + pad * 2);
        const c = canvas.getContext('2d');
        c.font = this.state.font;
        c.textBaseline = 'alphabetic';
        c.lineJoin = 'round';
        if (kind === 'stroke') {
            c.strokeStyle = style;
            c.lineWidth = lineWidth;
            c.strokeText(text, pad, pad + ascent);
        } else {
            c.fillStyle = style;
            c.fillText(text, pad, pad + ascent);
        }
        const entry = { texture: this._texture(canvas), w: canvas.width, h: canvas.height, width: m.width, ascent, descent, pad };
        this.textCache.set(key, entry);
        if (this.textCache.size > TEXT_CACHE_LIMIT) {
            const [oldKey, old] = this.textCache.entries().next().value;
            this.gl.deleteTexture(old.texture);
            this.textCache.delete(oldKey);
        }
        return entry;
    }

    _dropText() {
        for (const entry of this.textCache.values()) this.gl.deleteTexture(entry.texture);
        this.textCache.clear();
    }

    // Gradients are plain objects; the shader evaluates them per pixel
    createLinearGradient(x0, y0, x1, y1) { return makeGradient('linear', [x0, y0, x1, y1]); }
    createRadialGradient(x0, y0, r0, x1, y1, r1) { return makeGradient('radial', [x1, y1, r0, r1]); }

    // ── Drawing internals ──

    _hasShadow() {
        return this.state.shadowBlur > 0 && this._color(this.state.shadowColor)[3] > 0;
    }

    _withPaint(style, alphaScale, draw) {
        this._paintOverride = style;
        const alpha = this.state.globalAlpha;
        this.state.globalAlpha = alpha * alphaScale;
        draw();
        this.state.globalAlpha = alpha;
        this._paintOverride = null;
    }

    _quad(corners, uv) {
        const v = i => [corners[i][0], corners[i][1], uv[i][0], uv[i][1]];
        return [...v(0), ...v(1), ...v(2), ...v(0), ...v(2), ...v(3)];
    }

    /** Mark the triangles in the stencil, then paint the covered area once (no double-blended overlaps). */
    _stencilCover(xy, stencilOp, paint) {
        if (!xy.length) return;
        const { gl } = this;
        gl.enable(gl.STENCIL_TEST);
        gl.colorMask(false, false, false, false);
        gl.stencilFunc(gl.ALWAYS, 1, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, stencilOp);
        this._draw(toVertices(xy), MODE.COLOR, {});
        gl.colorMask(true, true, true, true);

        // Cover the bounding box, painting where the stencil is set and clearing it as it goes
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let i = 0; i < xy.length; i += 2) {
            minX = Math.min(minX, xy[i]); maxX = Math.max(maxX, xy[i]);
            minY = Math.min(minY, xy[i + 1]); maxY = Math.max(maxY, xy[i + 1]);
        }
        gl.stencilFunc(gl.NOTEQUAL, 0, 0xff);
        gl.stencilOp(gl.KEEP, gl.KEEP, gl.ZERO);
        this._paintVertices(this._quad([[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]], [[0, 0], [1, 0], [1, 1], [0, 1]]), paint);
        gl.disable(gl.STENCIL_TEST);
    }

    /** Draw vertices with a colour string or a gradient. */
    _paintVertices(vertices, paint) {
        if (paint && typeof paint === 'object' && paint.kind) {
            this._draw(vertices, paint.kind === 'linear' ? MODE.LINEAR : MODE.RADIAL, { gradient: paint });
        } else {
            this._draw(vertices, MODE.COLOR, { color: this._color(paint) });
        }
    }

    _draw(vertices, mode, { color = [1, 1, 1, 1], gradient = null }) {
        const { gl, loc } = this;
        gl.uniform2f(loc.u_res, this.canvas.width, this.canvas.height);
        gl.uniform1i(loc.u_mode, mode);
        gl.uniform4fv(loc.u_color, color);
        gl.uniform1i(loc.u_tex, 0);
        gl.uniform1f(loc.u_alpha, this.state.globalAlpha);
        gl.uniform1f(loc.u_gray, /grayscale/.test(this.state.filter) ? 1 : 0);
        if (gradient) this._setGradient(gradient);
        if (this.state.globalCompositeOperation === 'lighter') gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        else gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STREAM_DRAW);
        gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 4);
    }

    _setGradient(g) {
        const { gl, loc } = this;
        const stops = [...g.stops].sort((a, b) => a[0] - b[0]).slice(0, 4);
        const offsets = [0, 0, 0, 0], colors = new Float32Array(16);
        stops.forEach(([offset, css], i) => {
            offsets[i] = offset;
            colors.set(this._color(css), i * 4);
        });
        // Gradient geometry follows the transform in effect when it is used
        let params;
        if (g.kind === 'linear') {
            params = [...this._apply(g.coords[0], g.coords[1]), ...this._apply(g.coords[2], g.coords[3])];
        } else {
            const s = this._scale();
            params = [...this._apply(g.coords[0], g.coords[1]), g.coords[2] * s, g.coords[3] * s];
        }
        gl.uniform4fv(loc.u_grad, params);
        gl.uniform4fv(loc.u_stops, offsets);
        gl.uniform4fv(loc.u_stopColor, colors);
        gl.uniform1i(loc.u_stopCount, stops.length);
    }

    _color(css) {
        if (Array.isArray(css)) return css;
        const key = String(css);
        let rgba = this.colorCache.get(key);
        if (!rgba) {
            rgba = parseCssColor(key);
            if (!rgba) {
                // Named colours and other formats: let the browser normalise them
                this.scratch.fillStyle = '#000';
                this.scratch.fillStyle = key;
                rgba = parseCssColor(this.scratch.fillStyle) ?? [0, 0, 0, 1];
            }
            this.colorCache.set(key, rgba);
        }
        return rgba;
    }

    _program(vsSource, fsSource) {
        const { gl } = this;
        const compile = (type, source) => {
            const shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
            return shader;
        };
        const program = gl.createProgram();
        gl.attachShader(program, compile(gl.VERTEX_SHADER, vsSource));
        gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fsSource));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
        return program;
    }
}

function makeGradient(kind, coords) {
    return {
        kind, coords, stops: [],
        addColorStop(offset, color) { this.stops.push([offset, color]); },
    };
}

/** [x, y, x, y, ...] → vertices with zero texture coordinates. */
function toVertices(xy) {
    const out = new Array((xy.length / 2) * 4);
    for (let i = 0, j = 0; i < xy.length; i += 2, j += 4) {
        out[j] = xy[i]; out[j + 1] = xy[i + 1]; out[j + 2] = 0; out[j + 3] = 0;
    }
    return out;
}

if (typeof module !== 'undefined') module.exports = { parseCssColor, arcPoints, dashPolyline, strokeTriangles };
