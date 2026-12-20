# Rendering

The game canvas is drawn with WebGL2. `public/js/renderer.js` decides what to draw each frame; `public/js/gl2d.js` turns those draw calls into WebGL2.

## How gl2d.js works

`GL2D` offers the small part of the Canvas 2D API the renderer uses (`fillRect`, paths, `arc`, `ellipse`, `drawImage`, `fillText`, gradients, `save`/`restore`, transforms, `globalAlpha`). The renderer keeps its drawing code; only its context changes, in the `CanvasRenderer` constructor.

One shader program draws everything. The fragment shader has five paint modes: solid colour, texture, linear gradient, radial gradient and a tinted silhouette (used for glows).

| Canvas call | WebGL2 version |
|---|---|
| `fillRect`, `drawImage` | Two triangles; sprites are textures uploaded once per frame canvas, with `NEAREST` filtering so pixel art stays sharp |
| `fill()` | A triangle fan into the stencil buffer (even-odd), then one quad painted where the stencil is set. Concave shapes such as the crown fill correctly |
| `stroke()` | Each segment becomes a quad of the line width, with round joints for thick lines; dashes are cut on the CPU. Drawn through the stencil so overlaps don't double up the alpha |
| Gradients | Worked out per pixel in the shader, up to four colour stops |
| `fillText`, `strokeText` | Each string is drawn once into a small canvas and kept as a texture (the 400 most recent strings) |
| `shadowBlur` | Approximated: a wider, faint stroke for lines and shapes, a tinted silhouette for sprites |
| `filter = 'grayscale(1)'` | A grey mix in the shader (downed players) |

The frame is cleared with `gl.clear`, so nothing carries over between frames.

## What still uses the 2D canvas

- `sprites.js` recolours sprite sheets on offscreen 2D canvases. Those canvases become WebGL textures.
- The HUD minimap and the inventory portrait are small HTML canvases outside the game view.

If a browser has no WebGL2, the renderer falls back to the plain 2D context and logs `Canvas 2D fallback (no WebGL2)`. The console shows `[Renderer] WebGL2` when WebGL2 is in use.

## Tests

`test/gl2d.test.js` covers the pure helpers: colour parsing, arc points, dash splitting and stroke triangles. The shaders themselves are checked by playing the game.
