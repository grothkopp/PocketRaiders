# PocketRaiders

An extraction shooter for the phone. You live 140 metres down in an old mine. You go up, take what you can carry, and try to reach a lift before the machines or somebody else reach you.

Play: https://grothkopp.github.io/PocketRaiders/ (hold the phone sideways; on an iPhone, "Add to Home Screen" gives you fullscreen)

## Controls

| | Phone | Desk |
|---|---|---|
| Walk, run | left thumb, push past the ring to run | WASD, Shift |
| Aim, fire | right thumb, push outward to fire; tap for a quick shot | right mouse button aims, left fires |
| Roll (also over low cover), crouch | buttons | Space, C |
| Search, call the lift, help up | big button when something is in reach | E |
| Throw | drag the button; hold it to choose | G, X to choose |
| Bandage, reload, swap, lamp | buttons | H, R, Q, F |
| Bag, map, pause | buttons, tap the compass for the map | I, M, Esc |

Stand still for a moment in a quiet spot and the camera looks up. Crows take off when somebody walks past, letters hang on posts, and once per raid the place itself wakes up.

## Working on it

```
npm install
npm run dev      # http://localhost:5173
npm test         # simulation, maps, save game
node tools/smoke.cjs [portrait|small|desk]   # plays a short raid with real touches, needs Playwright and npm run dev
bun tools/balance.ts 16 '{"ease":1}'          # how often a clumsy player comes home, 0 hard, 1 normal, 2 quiet shift
npm run build    # type check, then dist/
```

Every push to `main` runs the tests, builds the game and publishes `dist/` (see `.github/workflows/pages.yml`). Pull requests are tested and built, but not published.

## How it is put together

- `src/sim` is the whole game without a picture: maps, machines, raiders, loot, sound that others can hear. It runs in Node, takes one `Cmd` per raider and step, and reports what happened as events. Bots and the player use the same `Raider` and the same commands, so a bot can later be replaced by a real player.
  `happenings.ts` has the big event of each map, the crows and the letters.
- `src/view` reads a raid and draws it with three.js. All models are built in code (`models.ts`, `props.ts`).
- `src/audio` synthesizes every sound and the music when the game starts. There are no audio files.
- `src/data` holds items, machines, recipes, texts. Texts are `[English, German]`.
  `ease.ts` holds every number that makes a raid harder or more forgiving.
- `src/meta` is the save game (kept in the browser), crafting, trade and jobs.
- `src/ui` and `src/game` are screens, HUD, input and the raid loop.

Tools, with the dev server running: `node tools/bake.cjs [items|machines|home|maps]` renders the pictures in `src/assets`; `tools/view.html` is a bench for looking at single frames.

## Licences

Everything in this repository was made for it, except: three.js (MIT), Barlow Condensed and Big Shoulders Stencil Display (SIL Open Font License 1.1).
