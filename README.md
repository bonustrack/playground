# Playground

A serverless multiplayer dot-grid playground built as a static site with `@stage-labs/kit`, `@stage-labs/config`, and WebRTC (`trystero`).

## Features

- Infinite pan-and-zoom dot grid (drag to pan, scroll or pinch to zoom around the cursor, keyboard `+` / `-` / `0`, and zoom controls in the bottom bar)
- Live peer-to-peer multiplayer cursors with colored name pills over WebRTC (no backend server required; each room has its own `#/<name>` route, share that URL to join the same room; opening the site without a room creates a new one with a random name)
- Off-screen peer pills to jump directly to another participant's cursor on the infinite canvas
- Things anyone can place, move, resize and remove: text (`T`), photos (file picker, paste or drop; resized in the browser and sent peer to peer), emoji stickers and YouTube videos
- Watch together: a YouTube tile whose play, pause and seek follow whoever last used the player, with a queue anyone can add to and a small radio size
- Emoji reactions that burst from your cursor (`1` to `8`) and cursor chat (`/`)
- Shared drawing with a pen (freehand, line, arrow, rectangle and circle; colors and thicknesses), a stroke eraser and undo, synced live and sent to late joiners
- Room chat in the style of StarCraft 2: `Enter` opens an input at the bottom, messages float for ten seconds, and reopening shows the history
- Tooltips with key hints on every control, and shortcuts for tools, adding things, layering, chat and reactions
- Shared webcam tiles with audio, and a chime when someone joins or leaves the room
- Poker (no-limit Texas hold'em, 2 to 9 seats) with a locked deck: every player's browser adds its own lock and shuffles, and a card opens only when the other players unlock it, so hands stay hidden (`src/poker/`)
- Chess with clocks, premoves, arrows, takebacks, a computer opponent and a game review; the Stockfish engine downloads only when it is needed (`src/chess/`)
- Mister White, the word game where one player does not know the word, with secret cards and sealed votes (`src/misterwhite/`)
- Camera backgrounds (two blurs, 12 photos or your own image) and photo filters that combine (hats, hair, glasses, 12 beards, 9 mustaches, a mask, a cigarette, with hair and beard colors), run in the browser with MediaPipe (`src/effects/`)
- Right click (long press on touch) menu for the canvas and everything on it
- Dice, a coin and a spinner whose results come from every player's device (commit, then reveal), so nobody can pick the outcome (`src/rollEngine.ts`)
- The die and the coin are thrown in 3D with Three.js and a physics simulation, loaded only when one is on the canvas; the simulated throw is relabelled so it lands on the fair result (`src/components/DiceLayer.tsx`)
- A shared timer, raised hands, a wave and confetti, high fives when cursors meet, and trails behind fast cursors
- A room background and a party mode with a banner, shared by everyone in the room
- Screen sharing as a tile on the canvas
- Webcams in a fixed strip at the top left, outside the canvas; the camera is requested as soon as you join a room
- An obstacle race in 3D (Three.js and cannon-es, loaded on demand): everyone in the room races jelly beans over moving platforms, sweepers, punching walls, falling tiles, spinning disks and fake doors, with checkpoints, a shared countdown and a finish order (`src/race/`)
- Sunset City, an open-world 3D game loaded on demand: everyone plays a jelly bean wearing their camera face, with cars to drive or steal, weapons, pedestrians, traffic, police and a wanted level, day and night, and buildings to walk into (gun stores, 24/7 markets, a club, a hotel with a rooftop, a bank, a car garage and a barber with a dozen beard and mustache styles); every sound is generated in the browser (`src/city/`)
- Profile with a name, a color and an avatar (a blockie from Stamp or an uploaded image), saved in `localStorage`
- Responsive HUD for phones and tablets: one top bar and one bottom bar
- Light and dark themes powered by `@stage-labs/kit` (`KitThemeProvider`, Calibre typography, Central Icons, and Kit components)
- Formatting, typechecking, and type-aware linting configured via `@stage-labs/config`

## Commands

```sh
bun install
bun run dev
bun run build
bun run check
bun run lint
bun run fmt
```

Deploy the static `dist/` directory to any static host (GitHub Pages, Cloudflare Pages, Netlify, Vercel, or S3).
