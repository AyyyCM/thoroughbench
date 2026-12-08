# Thoroughbench — Interactive 3D Horse (Three.js)

A realistic interactive 3D horse scene built with Three.js (r160, vendored locally — no network needed at runtime).

## Run

```bash
cd thoroughbench
python3 -m http.server 8123
# open http://localhost:8123/
```

Any static file server works (ES modules require http, not file://).

## Controls

| Input | Action |
|-------|--------|
| `W` / `S` or `↑` / `↓` | speed up / brake |
| `A` / `D` or `←` / `→` | steer |
| `Shift` | boost |
| `Space` | jump |
| Click ground | send horse to that point |
| Click horse | hop |
| Drag / wheel | orbit / zoom camera |

HUD: pause/play, speed slider, gait presets (walk/trot/canter/gallop), coat tint, follow-cam and dust toggles, live FPS / gait / position badges.

## Structure

- `index.html` — page + daisyUI 5 HUD (vendored CSS + Tailwind browser build)
- `js/main.js` — scene: sky dome, sun + shadows, IBL (RoomEnvironment), procedural grass/dirt, fenced arena, trees/rocks, morph-target gallop animation (`models/Horse.glb`, official three.js asset), WASD/waypoint/jump controls, dust particle system, follow camera
- `models/Horse.glb` — animated horse (morph targets, clip `horse_A_`)
- `vendor/` — three.module.js, OrbitControls, GLTFLoader, RoomEnvironment, BufferGeometryUtils, daisyui.css, tailwind-browser.js
