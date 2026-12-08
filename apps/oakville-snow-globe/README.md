# Oakville Marina — 3D Christmas Snow Globe

An interactive 3D WebGL Christmas snow globe depicting the **Oakville Marina / Oakville Harbour waterfront** on frozen Lake Ontario, built with pure HTML5, CSS, and modular ES-module JavaScript powered by Three.js.

## Features

- **Oakville Waterfront Miniature**: Faithfully models the curved Tannery Park crescent beach and armour-stone breakwater, West Pier turnaround and inner harbour jetty, the long East Pier topped by the red-roofed **Oakville Pierhead Lighthouse**, the Sixteen Mile Creek low waterfront bridge, and tiny historic pierhead & marina boathouses (with zero high-rises).
- **Frozen Lake Ontario & Harbour Ice**: Procedural crystal ice sheet with frost drifts, hairline ice cracks, and clearcoat reflections catching the colored holiday lights.
- **Sparse Winter Boats**: Floating timber marina docks with 6 sparsely moored wintering sailboats and small cruisers frozen into the basin.
- **Colorful Waterfront Flashing Lights**: ~245 festive bulbs strung along both piers, the crescent boardwalk, lighthouse gallery, marina dock pilings, sailboat stays, shoreline Christmas trees, and tiny cottage eaves, paired with additive radial glow halos and 4 dynamic ice-reflecting point lights (`Twinkle`, `Harbour Chase`, `Festive Sparkle`, and `Warm Glow`).
- **Falling Snow & Shake Physics**: 1,400 delicate snowflakes circulating strictly inside the spherical glass dome (`Gentle`, `Flurry`, and `Blizzard` presets) plus an interactive **Shake** impulse with damped rocking wobble.
- **Crystal Dome & Heirloom Pedestal**: Turned walnut pedestal with brushed brass collars and an engraved `"OAKVILLE MARINA"` nameplate under a Fresnel-shaded crystal glass dome.

## Controls

| Action | Control / Shortcut |
| :--- | :--- |
| Orbit camera | Click + drag (or touch drag) |
| Zoom in / out | Mouse wheel / pinch |
| Shake snow globe | **Shake** button or `Space` |
| Pause / resume rotation | **Spinning / Paused** button or `P` |
| Cycle light modes | **Twinkle / Chase / Sparkle / Warm Glow** button or `L` |
| Cycle snow intensity | **Flurry / Blizzard / Gentle** button or `S` |
| Reset camera view | **Reset View** button or `R` |

## Architecture

- [`index.html`](index.html): Semantic page shell with Three.js importmap (`0.170.0`).
- [`style.css`](style.css): Deep winter-night glassmorphic HUD styling.
- [`globe-logic.js`](globe-logic.js): Pure ES module implementing spherical snow containment (`SnowSimulation`), damped wobble physics (`ShakeWobble`), deterministic festive light animation (`computeLightState`), and globe bounds helpers.
- [`marina-scene.js`](marina-scene.js): Procedural canvas textures, Oakville shoreline/pier/lighthouse/boat geometry builders, instanced lights + halos, snowfall points, and Fresnel glass dome shader.
- [`app.js`](app.js): WebGL renderer setup, responsive camera/OrbitControls, animation loop, and keyboard/HUD bindings.
- [`globe-logic.test.js`](globe-logic.test.js): Native Node.js test suite verifying spherical containment, shake decay, wobble convergence, and light state invariants.

## Running Unit Tests

```bash
node --test apps/oakville-snow-globe/globe-logic.test.js
```

## Running Locally

Because ES modules load via HTTP, serve the app using the centralized script in `apps/`:

```bash
cd apps/oakville-snow-globe
../serve.sh
```

Then open [http://127.0.0.1:8080/](http://127.0.0.1:8080/) in your browser.
