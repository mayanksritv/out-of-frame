# Out of Frame

A 2D puzzle-platformer built for desktop and mobile browsers. Guide **Ila**, a young trail-keeper with a lantern, through 12 forest rooms to the glowing exit arch. The edge of the screen is a doorway: walking off an open edge wraps Ila to the opposite side while reshaping the forest's rules.

---

## Game Objective

Reach the glowing exit arch in each of the 12 rooms using as few edge crossings as possible:
- **3 Rings**: Crossings at or under **Par**
- **2 Rings**: **Par + 1** crossings
- **1 Ring**: Any completion

Earning rings awards **Shards**, which unlock new cloaks and lantern glow colours in the **Outfits** screen.

---

## How to Play

### Controls

| Action | Desktop (Keyboard) | Phone (Touch) |
| --- | --- | --- |
| Move Left / Right | `A` / `D` or `←` / `→` | Bottom-left `◀` / `▶` buttons |
| Jump (hold for higher) | `Space`, `W`, or `↑` | Bottom-right `▲` button |
| Restart Room | `R` | Pause menu → Restart Room |
| Pause / Back | `Esc` | Top-right `❚❚` button |
| Mute / Unmute | `M` | Settings → Sound Mute |
| Fullscreen | `F` | Menu → Fullscreen |
| Debug Overlay | `Shift+D`, `F3`, or `` ` `` | — |

On phones, the game plays in **landscape mode**; rotating to portrait pauses the game and displays a rotate prompt. Touch buttons appear automatically when touch input is detected and can be resized, re-positioned (left-handed mode), or faded in **Settings**.

---

## The Four Forest Rules

Each open screen edge toggles a modular rule when Ila's hitbox crosses fully past it (crossing the same edge again turns it off; rooms 1–10 allow **1** active rule, while rooms 11–12 allow **2**):

1. **Left Edge — Upside-Down Canopy (Blue)**: Flips gravity so Ila falls upward and walks on the ceiling.
2. **Right Edge — Still Water (Violet)**: Mirrors the room geometry, hazards, and exit left-to-right while keeping Ila's screen position.
3. **Top Edge — Mist Hollow (Coral)**: Slows world time for patrolling beetles and laser cycles to `0.4x`, while Ila stays at `1.0x`.
4. **Bottom Edge — Moonroot (Mint)**: Makes phase walls (`S`) passable and solidifies ghost roots (`G`).

---

## Technologies

- **HTML5 Canvas 2D** at a fixed `960×540` (16:9) logical resolution with letterboxing and `devicePixelRatio` capped at `2`.
- **Vanilla JavaScript (ES Modules)** with a `1/120 s` fixed-timestep physics loop and zero-allocation particle pool.
- **Web Audio API** for procedural sound effects and an ambient forest pad (no audio files).
- **Vite** (`base: './'`) for static bundling compatible with GitHub Pages, Netlify, and Vercel.
- **Node.js Built-in Test Runner** (`node --test`) for unit tests, level validation, and a 0-1 BFS level solver.

---

## How to Run, Test, and Build

```bash
# Install dependencies
npm install

# Start local dev server (add --host to test on a phone on the same Wi-Fi)
npm run dev

# Run unit tests, level validator, and 12-level BFS solver
npm test

# Build static production bundle into dist/
npm run build

# Preview production build locally
npm run preview
```

---

## Assumptions & Known Limitations

- **Debug shortcut**: Since `D` is bound to moving right, the debug overlay (`FPS`, hitboxes, tile grid, active rules) is toggled with `Shift+D`, `F3`, or `` ` ``.
- **Static BFS solver scope**: The 0-1 BFS solver in `src/solver.js` models static geometry, gates, thorns, and rule crossings without time-dependent drone/laser phasing, so levels with timed hazards (`level07`, `level08`, `level12`) or pure horizontal reflection (`level05`) emit expected par-comparison warnings.
- **Mobile fullscreen**: Fullscreen API availability depends on the mobile browser (iOS Safari restricts `requestFullscreen` on non-video elements).
- **Outfit animation frames**: `ila-blue`, `ila-violet`, and `ila-rainbow` include `idle.png`; movement/jump frames fall back to the default `ila/` frames or code-drawn vector fallbacks.

---

## AI and Asset Disclosure

- **Code**: AI assistance was used for code.
- **Images**: All images in `public/assets` were generated with ChatGPT image generation.
- **Audio**: All sound effects and ambient music are synthesized in the browser using the Web Audio API (no external audio files).
- **Libraries & Licences**:
  - **Vite** (MIT License) — development server and static bundler.
  - **Fredoka** (SIL Open Font License, optional Google Font with system-font fallback).
