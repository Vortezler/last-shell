# Third-party assets and software

## Assets

| Asset | Source | License | Use |
| --- | --- | --- | --- |
| `public/models/pump_action_shotgun.glb` | "3D Low-Poly Guns Pack" by Polyy (<https://polyy.ai>), copied from the Counter-Attack Web repository | CC0 1.0 (`public/models/LICENSE-polyy-guns.txt`) | The shotgun |

Everything else is original to this project:

- **Models:** the table, opponent figure, items, shells and all four arenas are built in code from simple Three.js geometry (boxes, cylinders, icosahedra, tori). No external model packs were downloaded.
- **Textures:** none are loaded. Rain on the ship's portholes and soft particle sprites are drawn on canvases at runtime.
- **Audio:** every sound (shots, clicks, heartbeat, ear ringing, ambience, thunder) is synthesized with the Web Audio API at runtime. No sample files.
- **Fonts:** system fonts only.

## Software

| Package | Version | License |
| --- | --- | --- |
| three | 0.187.0 | MIT |
| vite | 8.3.8 | MIT |
| typescript | 7.0.2 | Apache-2.0 |
| vitest | 5.1.1 | MIT |
| @playwright/test | 1.65.1 | Apache-2.0 |
| @electric-sql/pglite (tests only) | 0.6.3 | Apache-2.0 / PostgreSQL |
| @types/three, @types/node | 0.187.0, 22.20.8 | MIT |
