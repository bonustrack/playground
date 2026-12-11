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
- Files and photos in the chat: the paperclip button, `Cmd`/`Ctrl` + `V` or drag and drop (several at once, with or without text). Photos show inline and open full size on a tap; other files get a card with their size, who shared them and a Download button, with real progress, Retry, and "Waiting for someone who has this file" when nobody online has it (`src/files/`)
- File explorer, a Dropbox-like activity for everything shared in the room (chat files, Playground photos and uploads): folders with a breadcrumb, rename and move by drag, grid and list views, sort by name, date, size or uploader, search, type filters, multi-select, upload button and drop anywhere, previews for images, video, audio, plain text and PDF, download one or several, and how many devices have each file (`src/files/Explorer.tsx`)
- Tooltips with key hints on every control, and shortcuts for tools, adding things, layering, chat and reactions
- Shared webcam tiles with audio, and a chime when someone joins or leaves the room
- Activity invites: when someone starts or joins an activity you are not in, a small invite says so with a one-click Join; several players are grouped into one invite, it hides by itself and leaves a dot on Activities until you look (`src/meet/useActivityInvites.ts`)
- A floating window that keeps the call in view while you are in another tab or app: on desktop Chrome and Edge it opens by itself when you switch tabs, with the tiles and mute, camera and leave buttons; on phones and other browsers, More > Floating window shows a live picture of the call in picture-in-picture (loaded only when used, `src/floating/`)
- Poker (no-limit Texas hold'em, 2 to 9 seats) with a locked deck: every player's browser adds its own lock and shuffles, and a card opens only when the other players unlock it, so hands stay hidden (`src/poker/`)
- Chess with clocks, premoves, arrows, takebacks, a computer opponent and a game review; the Stockfish engine downloads only when it is needed (`src/chess/`)
- Mister White, the word game where one player does not know the word, with secret cards and sealed votes (`src/misterwhite/`)
- Bataille corse, the French slap card game for 2 to 8 players with optional bots and variants: slaps go to the fastest reaction timed on each screen, not the fastest connection, and the deck is shuffled from every player's sealed secret number, though a modified browser could still cheat (`src/bataille/`)
- Président, the French climbing card game for 3 to 8 players with bots (easy, normal, hard): the first out becomes Président and takes the best cards from the Pauvre next round, with ou rien, révolution, no finishing on a 2 and the classic role names in the settings. The whole deck is dealt with Poker's locked deck, so a hand only opens on its owner's screen and every played card opens for everyone with proof. One player's browser referees and plays the bots, and the next player in line keeps a copy to take over, so those two could see the bots' cards and the cards of a player who left from the game menu. A player who leaves from the menu or closes the activity hands their cards to a bot and can take the seat back. If a tab closes or a connection drops, nobody can open that hand, so the player's turns are skipped until they come back (`src/president/`)
- La Coinche (belote coinchée), the French team card game for 4 players with bots (easy, normal, hard) in any empty seat: partners sit across, bid 80 to 160, Capot or Générale with a trump suit, Sans atout or Tout atout, Coinche and Surcoinche, Belote and Rebelote, must-follow and must-trump rules with dimmed cards that explain why, a turn timer, the last trick, a score sheet and a choice between scoring the points made or the contract only. Hands are dealt with Poker's locked deck in 3-3-2 or 3-2-3 packets, so a hand only opens on its owner's screen. One player's browser referees and plays the bots, and the next player in line keeps a copy to take over, so those two could see the bots' cards; after each hand every browser checks that each card played followed the rules. A player who leaves from the menu hands their cards to a bot; if a tab closes mid-hand, the hand is dealt again with a bot in that seat until the player comes back (`src/coinche/`)
- Croquis, a draw-and-guess party game for 2 to 12 players. In Free for all everyone draws in turn, picking one of three secret words (easy, medium or hard); guessers score by speed, the drawer scores for each player who finds it, letters show up as time runs out, and the game ends on a podium with a gallery of the drawings. In Teams, Red and Blue roll a category square (object, action, place, person) or an Everyone plays round where both teams draw the same word and race. Drawings stream live with smoothing, 14 colors, brush sizes, eraser, fill and undo, work with a mouse, touch or Apple Pencil, and late joiners get the current drawing. Guesses ignore case, accents, plurals and articles, accept English -ing and -ed forms and a word or two around the answer ("castle please"), near misses get a private "close!", guesses that hold the answer never reach the other players, and correct guesses stay hidden. Only the drawer's browser knows the word: it locks in a salted fingerprint at the start, judges every guess and reveals the word and salt at the end so everyone can check it. If the drawer leaves mid-round, the round ends and the word is rebuilt from random shares the drawer handed to the other players, none of which says anything alone. The blanks and the category are shared, so someone reading the word lists in the app's code can narrow the word down and pin some words down outright; the word's level stays private until someone finds it. A player who scripts guesses through the word list could still find the word, and all the other players pooling their shares could rebuild it early. French and English lists of 400+ words each (`src/croquis/`)
- Fausse piste, the picture-card bluffing game: one secret word, one bluffer nobody can identify, a locked deck and sealed votes (`src/piste/`)
- Camera backgrounds (two blurs, 12 photos, 45 fun places from a presidential office or the Moon to a sauna or a hamster cage, or your own image) and photo filters that combine (26 hats, hoods and helmets, a bald head and 16 hairstyles including a mullet, 60 clothes and costumes from knight armour and a Santa suit to t-shirts, hoodies, jackets and dresses, 12 ready-made looks such as a medieval king or a samurai, 4 glasses, 12 beards, 9 mustaches, a mask, a cigarette and a joint, with hair and beard colors), run in the browser with MediaPipe (`src/effects/`). A hair model hides your own hair under Bald, the hairstyles and helmets, and keeps it in front of clothes; a body model fits clothes to your shoulders. Both load only when a filter needs them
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

Deploy on Netlify: `netlify.toml` builds `dist/` and ships the `GET /api/ice` function from `netlify/functions/`. The static `dist/` also runs on any other host, without the relay server below.

## Connections

- People find each other through 12 public nostr relays (`src/net/signaling/`). People already in a call also pass introductions along, so a newcomer only needs one working path to someone in the room. A device clock that is off by 10 s or more is corrected from the server time (the page itself or `/api/ice`); if neither can be read and relays reject the time, the app asks you to fix the clock.
- A relay server (TURN) is configured from the start for browsers and networks that block direct connections (`src/net/ice.ts`). Credentials come from `/api/ice` (`netlify/functions/ice.mts`): set `CF_TURN_KEY_ID` and `CF_TURN_KEY_API_TOKEN` (Cloudflare Realtime TURN) or `METERED_DOMAIN` and `METERED_API_KEY` in the Netlify environment, then redeploy. Without them, calls use direct connections only. Cloudflare credentials expire after 24 hours and the app renews them before that. Metered returns the account's static credentials, so they only stop working when you rotate them in the Metered dashboard. A failed request is retried after 5 s, 30 s and then every 2 minutes, and if the credentials arrive after you joined while nobody is connected yet, the app joins again with them. Under `bun run dev` and `vite preview`, `/api/ice` answers with an empty list.
- `VITE_SIGNAL_URL` (build time, comma separated `wss://` URLs) adds a self-hosted signaling relay that speaks the trystero ws-relay protocol.
- The lobby and the call say when the meeting network can't be reached or when someone is here but can't connect. When a working connection drops, the person's tile stays with "Reconnecting to <name>…" for up to 45 s. More > Copy connection details copies a report to share. Errors are also logged in the console as `[playground] <code>`.

## Files

Files never touch a server. Everything lives in `src/files/` and loads only when a room has files or you share one.

- Each file is a record in the room's shared state (`files` namespace of the board app records): name, size, type, content hash, uploader, time, source (chat, playground or explorer) and folder. Records reach late joiners with the rest of the room and are also kept on the device, so a reload or an empty room still lists them. Folders are records too.
- Content is addressed by hash: the file is cut into 256 KB chunks, each chunk is hashed with SHA-256, and the file id is the SHA-256 of that list. Peers fetch the list first, check it against the id, then pull chunks from every online peer that has the file (up to 4 requests per peer and 16 at once, with the data channel's own backpressure underneath) and check each chunk before keeping it. A peer that sends a bad chunk is dropped for that file. Chunks travel on the existing `asset` request channel that Playground photos use, under `f:<hash>:<chunk>` keys that older versions simply answer with nothing.
- Peers announce which files they hold (24-character hash prefixes) and answer a newcomer's request for that list, which gives "On 3 devices" and "Not available right now". A transfer with nobody to ask waits and resumes by itself when someone who has the file comes back.
- Downloaded and shared files are cached per room in IndexedDB (`playground-files`), at most 512 MB across rooms, least recently used first, never evicting your own uploads in the current room.
- Limits: 50 MB per file, 10 files per chat message, 200 files per person and 500 files per room, 100 folders, 8 folder levels. Only thumbnails (at most 64 KB, made by the uploader's browser for photos) download automatically; full files download when you open or download them. Each peer serves at most 8 chunks at once and about 16 MB/s to any one person, and accepts at most 30 availability messages per person every 10 s.
- Safety: names are cleaned (no path characters, control or direction-override characters, 120 characters at most). HTML, SVG, XML and script files never get a preview, a thumbnail or a typed blob URL: they only download, as `application/octet-stream`, like every download. Photo previews are checked against their real format, PDFs must start with `%PDF-`, text is shown as plain text, and every incoming record, message and chunk is validated.
- Older versions of the app keep working in the same room: they see a short "Shared report.pdf" line in the chat, keep and pass on the records, and ignore the rest.
