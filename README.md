# Playground

A serverless multiplayer dot-grid playground built as a static site with `@stage-labs/kit`, `@stage-labs/config`, and WebRTC (`trystero`).

## Features

- Infinite pan-and-zoom dot grid (drag to pan, scroll or pinch to zoom around the cursor, keyboard `+` / `-` / `0`, and zoom controls in the bottom bar)
- Live peer-to-peer multiplayer cursors with colored name pills over WebRTC (no backend server required; each room has its own `#/<name>` route, share that URL to join the same room; opening the site without a room creates a new one with a random name; an old `?room=<name>` link still works and is rewritten to `#/<name>` by the first script in `index.html`, before any app code runs, so no later request or Referer carries the room name)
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
- Four in a Row on a wooden board with ivory and teal discs (teal ones carry a ring so colors never get mixed up): take a seat against a friend with an optional move timer and a running score, or play the computer (easy, normal, or hard, which searches in a background worker and plays the endings perfectly); spectators watch live, and a finished game can be replayed move by move (`src/fourrow/`)
- Backgammon on a walnut and leather board with felt points: play a friend or the computer (easy, normal, or hard, which looks at every reply you could roll and thinks in a background worker) in a single game, a 3, 5 or 7 point match with the Crawford rule, or a money game, with the doubling cube, gammons and backgammons. Pick Short for that classic game or Long for long nardy: the one-die roll-off picks who starts and the starter then rolls both dice, all fifteen checkers start on one point, both sides run the same way round, a single checker holds a point, only one checker leaves the head each turn (two on a first roll of 6-6, 4-4 or 3-3), six points in a row need an opposing checker ahead of them, there is no cube and a mars is worth two. Drag or tap checkers (legal points light up, a double-tap plays the higher die), forced moves and passes play themselves, and you can undo until you press Done. The dice come from both players' sealed secrets, so neither side can pick a roll; each board shows its owner's home at the bottom right; spectators watch live; and a player who leaves pauses the game until they return or the computer takes their seat (`src/backgammon/`)
- Mister White, the word game where one player does not know the word, with secret cards and sealed votes (`src/misterwhite/`)
- Bataille corse, the French slap card game for 2 to 8 players with optional bots and variants: slaps go to the fastest reaction timed on each screen, not the fastest connection, and the deck is shuffled from every player's sealed secret number, though a modified browser could still cheat (`src/bataille/`)
- Président, the French climbing card game for 3 to 8 players with bots (easy, normal, hard): the first out becomes Président and takes the best cards from the Pauvre next round, with ou rien, révolution, no finishing on a 2 and the classic role names in the settings. The whole deck is dealt with Poker's locked deck, so a hand only opens on its owner's screen and every played card opens for everyone with proof. One player's browser referees and plays the bots, and the next player in line keeps a copy to take over, so those two could see the bots' cards and the cards of a player who left from the game menu. A player who leaves from the menu or closes the activity hands their cards to a bot and can take the seat back. If a tab closes or a connection drops, nobody can open that hand, so the player's turns are skipped until they come back (`src/president/`)
- La Coinche (belote coinchée), the French team card game for 4 players with bots (easy, normal, hard) in any empty seat: partners sit across, bid 80 to 160, Capot or Générale with a trump suit, Sans atout or Tout atout, Coinche and Surcoinche, Belote and Rebelote, must-follow and must-trump rules with dimmed cards that explain why, a turn timer, the last trick, a score sheet and a choice between scoring the points made or the contract only. Hands are dealt with Poker's locked deck in 3-3-2 or 3-2-3 packets, so a hand only opens on its owner's screen. One player's browser referees and plays the bots, and the next player in line keeps a copy to take over, so those two could see the bots' cards; after each hand every browser checks that each card played followed the rules. A player who leaves from the menu hands their cards to a bot; if a tab closes mid-hand, the hand is dealt again with a bot in that seat until the player comes back (`src/coinche/`)
- Croquis, a draw-and-guess party game for 2 to 12 players. Choose Classic, Marseille, Sports or Space, with 650+ prompts per language across French and English. In Free for all, pick Easy, Medium, Hard or Very hard (double points). Guessers score by speed and the drawer scores for each correct guess. Teams roll a category or race to draw the same word. Settings apply on the next turn, except mode changes between games. Chat resets each turn. Drawings stay visible during the reveal and are saved in this browser’s IndexedDB by room. Download one game from results or all games from results or the lobby as a ZIP of 1200 × 900 PNGs. Clearing site data removes local drawings. The drawer judges guesses and reveals the word and salt for verification. Public blanks, difficulty, theme and category can narrow down the answer. Players pooling recovery shares could also reconstruct it early (`src/croquis/`).
- Fausse piste, the picture-card bluffing game: one secret word, one bluffer nobody can identify, a locked deck and sealed votes (`src/piste/`)
- La Pétanque on a sunny Provençal gravel court under plane trees, in 3D with a photographed village square around it: tête-à-tête, doublette or triplette for 1 to 6 players with bots (easy, normal, hard) in any empty seat, played to 13 or 11 under the official rules (cochonnet 6 to 10 m from the circle or placed by the other team, the team without the point plays, equal distances, dead boules and a cochonnet knocked out of the court). Pull back to aim and set the strength, pick a roll, a half lob, a high lob or a shot, and follow the boule as it lands in a puff of dust and clacks into the others; Measure shows every distance to the cochonnet from above. The thrower's browser runs the physics from the throw and shares the result and a short trajectory, so every screen replays the same throw and ends on the same positions; one player's browser referees and plays the bots, late joiners and reloads get the current head, and others in the call can watch (`src/petanque/`)
- Camera backgrounds (two blurs, 47 fun places from a presidential office, a jail cell or the Moon to a sauna or a hamster cage, or your own image) and photo filters that combine (26 hats, hoods and helmets, a bald head and 16 hairstyles including a mullet, 60 clothes and costumes from knight armour and a Santa suit to t-shirts, hoodies, jackets and dresses, 12 ready-made looks such as a medieval king or a samurai, 4 glasses, 12 beards, 9 mustaches, a mask, a cigarette and a joint, with hair and beard colors), run in the browser with MediaPipe (`src/effects/`). A hair model hides your own hair under Bald, the hairstyles and helmets, and keeps it in front of clothes; a body model fits clothes to your shoulders. Both load only when a filter needs them
- Right click (long press on touch) menu for the canvas and everything on it
- Dice, a coin and a spinner whose results come from every player's device (commit, then reveal), so nobody can pick the outcome (`src/rollEngine.ts`)
- The die and the coin are thrown in 3D with Three.js and a physics simulation, loaded only when one is on the canvas; the simulated throw is relabelled so it lands on the fair result (`src/components/DiceLayer.tsx`)
- A shared timer, raised hands, a wave and confetti, high fives when cursors meet, and trails behind fast cursors
- A room background and a party mode with a banner, shared by everyone in the room
- Screen sharing as a tile on the canvas
- Webcams in a fixed strip at the top left, outside the canvas; the camera is requested as soon as you join a room
- An obstacle race in 3D (Three.js and cannon-es, loaded on demand): everyone in the room races jelly beans over moving platforms, sweepers, punching walls, falling tiles, spinning disks and fake doors, with checkpoints, a shared countdown and a finish order (`src/race/`)
- Sunset City, an open-world 3D game loaded on demand: everyone plays a jelly bean wearing their camera face, with cars to drive or steal, weapons, pedestrians, traffic, police and a wanted level, day and night, and buildings to walk into (gun stores, 24/7 markets, a club, a hotel with a rooftop, a bank, a car garage and a barber with a dozen beard and mustache styles); every sound is generated in the browser (`src/city/`)
- Profile with a name, a color and an avatar (a blockie drawn in the browser, or an uploaded image), saved in `localStorage`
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

Deploy on Netlify: `netlify.toml` builds `dist/` and ships the `GET /api/ice` function from `netlify/functions/`. After the build, `scripts/headers.mjs` writes `dist/_headers`: a Content Security Policy (scripts only from the site, plus WebAssembly; WebSockets only to the signaling relay and `VITE_SIGNAL_URL`), no framing, no referrer, and camera, microphone and screen sharing for this site only. The static `dist/` also runs on any other host, without the relay server below and without those headers.

The content-hashed files in `/assets/` are served with a one-year `immutable` cache (`netlify.toml`), so repeat visits and lazy chunks load without revalidating. To keep the first load small, `vite.config.ts` swaps a few kit and library internals for web-only equivalents in `src/shims/` (no reanimated or gesture handler, no RN `Animated` in the kit spinner, one check icon instead of the kit icon registry in `CheckBox`, WOFF2 fonts, the faker first-name lists without the rest of faker), and `index.html` preloads the two fonts so text shows as soon as the lobby renders. Each replaced file is pinned by a hash: when a kit update changes one, the build stops and names the shim to review.

## Connections

- People find each other through Playground's own relay (`relay/`, `wss://relay.meet.metro.box`), one connection per room (`src/net/signaling/`). The browser turns the room name into a route that changes every day (UTC) and into keys, then encrypts every message and pads it to the same size, so the relay never learns the room name, people's names or network addresses, or which message is which. Once connected, people in a call pass introductions along to each other over their direct connections, so the relay mostly sees the first join, and someone already in a call announces themselves on the relay every 5 minutes instead of every minute. A device clock that is off by 10 s or more is corrected from the server time (the page itself or `/api/ice`), which also keeps everyone on the same day's route.
- A relay server (TURN) is configured from the start for browsers and networks that block direct connections (`src/net/ice.ts`). Credentials come from `/api/ice` (`netlify/functions/ice.mts`): set `CF_TURN_KEY_ID` and `CF_TURN_KEY_API_TOKEN` (Cloudflare Realtime TURN) or `METERED_DOMAIN` and `METERED_API_KEY` in the Netlify environment, then redeploy. Without them, calls use direct connections only. Cloudflare credentials expire after 6 hours and the app renews them before that. The only STUN server is Cloudflare's (`stun:stun.cloudflare.com:3478`), so a call without TURN still finds its public address without asking anyone else. Metered returns the account's static credentials, so they only stop working when you rotate them in the Metered dashboard. A failed request is retried after 5 s, 30 s and then every 2 minutes, and if the credentials arrive after you joined while nobody is connected yet, the app joins again with them. Under `bun run dev` and `vite preview`, `/api/ice` answers with an empty list.
- `VITE_SIGNAL_URL` (build time, one `wss://` or `ws://` origin) points the app at another copy of the relay, for example `ws://localhost:8787` with `bun relay/dev.ts`.
- The lobby and the call say when the meeting network can't be reached or when someone is here but can't connect. When a working connection drops, the person's tile stays with "Reconnecting to <name>…" for up to 45 s. More > Copy connection details copies a report to share. Errors are also logged in the console as `[playground] <code>`.

## Files

Files never touch a server. Everything lives in `src/files/` and loads only when a room has files or you share one.

- Each file is a record in the room's shared state (`files` namespace of the board app records): name, size, type, content hash, uploader, time, source (chat, playground or explorer) and folder. Records reach late joiners with the rest of the room and are also kept by the tab during the call, so a reload or an empty room still lists them. Folders are records too.
- Content is addressed by hash: the file is cut into 256 KB chunks, each chunk is hashed with SHA-256, and the file id is the SHA-256 of that list. Peers fetch the list first, check it against the id, then pull chunks from every online peer that has the file (up to 4 requests per peer and 16 at once, with the data channel's own backpressure underneath) and check each chunk before keeping it. A peer that sends a bad chunk is dropped for that file. Chunks travel on the existing `asset` request channel that Playground photos use, under `f:<hash>:<chunk>` keys that older versions simply answer with nothing.
- Peers announce which files they hold (24-character hash prefixes) and answer a newcomer's request for that list, which gives "On 3 devices" and "Not available right now". A transfer with nobody to ask waits and resumes by itself when someone who has the file comes back.
- Downloaded and shared files are cached in an IndexedDB database of the tab's own (`playground-call-files-<random id>`, guarded by a Web Lock of the same name), at most 512 MB, least recently used first, never evicting your own uploads. Leaving the call deletes it; a database whose tab was closed is deleted the next time Playground opens. Browsers without Web Locks or `indexedDB.databases()` keep the files in memory only.
- Limits: 50 MB per file, 10 files per chat message, 200 files per person and 500 files per room, 100 folders, 8 folder levels. Only thumbnails (at most 64 KB, made by the uploader's browser for photos) download automatically; full files download when you open or download them. Each peer serves at most 8 chunks at once and about 16 MB/s to any one person, and accepts at most 30 availability messages per person every 10 s.
- Safety: names are cleaned (no path characters, control or direction-override characters, 120 characters at most). HTML, SVG, XML and script files never get a preview, a thumbnail or a typed blob URL: they only download, as `application/octet-stream`, like every download. Photo previews are checked against their real format, PDFs must start with `%PDF-`, text is shown as plain text, and every incoming record, message and chunk is validated.
- Older versions of the app keep working in the same room: they see a short "Shared report.pdf" line in the chat, keep and pass on the records, and ignore the rest.

## On the device

- Nothing about a room outlives the call. Seats, game secrets, the chess, backgammon and Four in a Row backups, Sunset City progress and the files owner key live in the tab's `sessionStorage`, only so a reload picks the call back up; the rest stays in memory. Leaving the call, switching rooms or closing the tab clears all of it, memory caches included (`src/history.ts`).
- `localStorage` only keeps device settings: the profile, camera, microphone and device choices, layout, color scheme, visual effects, transcription, sound switches, poker four colors and odds, backgammon variant and auto-confirm, explorer view, coach hints, chess theme, Sunset City settings and the TURN credentials cache.
- Coming back in a new tab or on another device makes you a new player. Poker, Président and La Coinche only hand a seat back by name and avatar when the tab still holds that seat's keys; otherwise the bot or the skipped turns carry on, Poker gives the seat back once the hand is over, and you play again with fresh keys at the next hand or game. Mister White only offers a seat back when the dealer is there to seal the word again, and Fausse piste deals you in at the next round.
- On start, Playground deletes what older versions kept: remembered rooms, seats, backups, secrets, Sunset City progress and the `playground-files` database.

## Signaling relay

`relay/` is Playground's own meeting point: a Cloudflare Worker with one Durable Object per room and per day. Browsers only use it to find each other. Calls, chat, names, avatars and files always go directly between browsers (or through TURN when a network blocks that), never through the relay.

### What the relay sees, and what it cannot

- A browser turns the room name into one secret when it joins, with PBKDF2 (310,000 rounds of SHA-256), and keeps it in memory for that room only. HKDF then gives three unrelated values from it: the id the peers meet under, the route key and the message key (`src/net/signaling/seal.ts`).
- A browser connects to `wss://relay.meet.metro.box/<route>`, one connection per room. The route is 43 random-looking characters: an HMAC of the date (UTC day) under the route key. A new day gives an unrelated route, so the relay can't tell that two days belong to the same room, and it never gets the room name or a plain hash of it.
- Every message is encrypted in the browser with AES-256-GCM under the message key, bound to the route, and padded to 4 KB (16 or 64 KB for the rare large one). Announcements, offers, answers and ICE candidates all look alike: the relay can't read them or tell them apart. Each message also carries its send time inside the encryption: browsers drop messages more than 10 minutes old and any message they have already seen, so the relay can't replay them. The only other thing it receives is the word `ping` after 30 s of silence.
- The relay doesn't route by topic: each message goes to everyone else in the room, so it can't tell who talks to whom.
- Inside the encryption are trystero's own messages: random peer ids that are new on every join, and SDP and candidates that trystero encrypts once more. Names, avatars and chat are not in there.
- What it can still learn: how many connections a room has, for how long, and when messages are sent. It could also drop messages, which can delay a join but can't expose a call.
- The Worker never reads `CF-Connecting-IP`, `request.cf` (location, network) or `User-Agent`, and the room object only gets a bare upgrade request without them. Nothing is stored or logged: observability, logs, traces, Logpush and tail Workers are all off in `relay/wrangler.jsonc`, and a room keeps nothing once it empties.
- The honest floor: Cloudflare operates the edge, so like any website host it sees each connection's IP address and timing, and its dashboard still counts requests and messages (without their content). A VPN hides your IP address from Cloudflare too. And a guessable room name (like `team`) can be guessed by anyone, including whoever runs the relay; the random names the app makes can't.

### Limits

- Origins: `https://meet.metro.box`, plus `http://localhost` and `http://127.0.0.1` on any port for development. Anything else gets 403, a path that isn't a route gets 404, and a full room 503, all without a body.
- 32 connections per room.
- Binary frames of exactly 4, 16 or 64 KB. A text frame closes the connection with 1003, a frame of another size with 1008, a larger one with 1009, never with a reason.
- Each connection may send 320 frames at once (a join into a full room) and 2 more per second after that; 16 and 64 KB frames count 4 and 16. Going over closes it with 1008.
- `ping` is answered with `pong` by Cloudflare itself (`setWebSocketAutoResponse`), so keepalives don't wake the room, and idle rooms hibernate and cost nothing.

### Local development and tests

```sh
bun relay/dev.ts                                 # ws://localhost:8787, or PORT=...
VITE_SIGNAL_URL=ws://localhost:8787 bun run dev
cd relay && bun test && bunx tsc -p .
```

`relay/src/core.ts` holds all the relay logic and runs the same under Workers (`src/worker.ts`) and Bun (`dev.ts`).

### Deploy

1. Wrangler, Cloudflare's command line tool, is a download, so it's your call. `cd relay && bunx wrangler@4 --version` fetches it into Bun's cache without adding anything to the repo.
2. `bunx wrangler@4 login` opens the browser. Sign in to the Cloudflare account that has the `metro.box` zone and allow access.
3. `bunx wrangler@4 deploy` uploads the Worker, creates the room class and adds `relay.meet.metro.box` as a custom domain on `metro.box`: Cloudflare creates the DNS record and its certificate (it covers two-level names like this one). Delete any existing DNS record with that name first. For another name, change `routes` in `relay/wrangler.jsonc`.
4. Check it: `curl -i https://relay.meet.metro.box/` answers `404` with an empty body. Then run the app change locally (`bun run dev` uses the relay by default, and `localhost` is allowed), open the same room in two browsers and check that they see each other.
5. Then ship the app change that switches signaling to the relay. It uses `wss://relay.meet.metro.box`; for another URL, set `VITE_SIGNAL_URL` in the Netlify environment and redeploy.

### Cost

The Workers Free plan is enough. It allows 100,000 Worker requests and 100,000 Durable Object requests a day, 13,000 GB-s of Durable Object time a day, and only SQLite-backed Durable Objects, which is what this uses (it stores nothing). Each connection is one request of each kind, incoming messages count 20 to a request, outgoing ones are free, and hibernating rooms cost no time. In a small call each join takes 10 to 25 messages in total, then each person sends one announcement every 5 minutes and a `ping` after 30 s of silence, which Cloudflare's auto-response answers without billing. A few hundred call-hours a month (say 300 hours with 3 people) come to roughly 2,000 connections and 25,000 messages, about 5,000 requests a month: a few percent of a single day's free allowance. Even if pings were billed it would stay around 10,000 a month. If a day's limit were ever reached, new connections would fail until midnight UTC; the Workers Paid plan ($5 a month) removes that and covers this usage within its included amounts.
