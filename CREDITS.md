# Credits & Asset Notes

## Original game

- **Title:** 枪火军团 · GATEFRONT
- **Author:** 相宁 ([@xiangning0](https://x.com/xiangning0))
- **Original page:** <https://xiangnningm.pages.dev>
- **Original author link shown in the game:** <https://x.com/xiangning0>

This repository is an unofficial, non-commercial fan recreation made for study and local play. It is not affiliated with or endorsed by the original author.

This local build is presented under the new title **末日机甲 (DOOM MECH)**. The original title, author and source are still credited above and on the title screen.

## Assets bundled from the public original page

The following files were taken from the publicly served page and are used to make the fan recreation visually close to the original:

| Local path | Source | Notes |
| --- | --- | --- |
| `assets/cover.webp` | original `assets/cover-835e07450db7.webp` | title-screen cover illustration |
| `assets/author.png` | original `assets/author.png` | author avatar used in the credit pill |
| `assets/sprites/pilot0.webp` | original inline `quick.pilot0` | hero portrait / in-game pilot art; left half mirrored into a symmetric front-facing pose for this 2D build |
| `assets/sprites/rifle.webp`, `gatling.webp` | original inline `quick` images | home button art |
| `assets/sprites/boss0.webp` … `boss4.webp` | original inline sprites | boss illustrations |
| `assets/sprites/unit*.webp` | original inline sprites | squad illustrations |
| `assets/sprites/npc-*.webp` | original inline sprites | enemy illustrations |
| `assets/sprites/<gear-id>.webp` | original inline sprites / public asset paths | weapon, ammo, sidearm, armor and ally icons |
| `assets/board-seed.json` | original public endpoint `/api/v2/board?both=1` | a static snapshot of the public leaderboard (nicknames, scores, distances, boss counts, builds) |

The original page does not state an open-source licence for its artwork or branding. These assets remain the property of their respective author(s). If you plan to publish or redistribute this recreation, obtain permission from the original author or replace the assets with your own.

## Code and content written for this recreation

The following were newly implemented for this project:

- `index.html`, `css/style.css`
- `js/app.js`, `js/game.js`, `js/data.js`, `js/i18n.js`, `js/storage.js`, `js/audio.js`
- `server.mjs`, `scripts/check.mjs`
- all README, test and documentation text

No original JavaScript bundle was copied into this repository. The original game was used as a behavioural reference for layout, flow, names and balance ideas; the runtime is an independent Canvas 2D / WebAudio implementation.

## Third-party software

Runtime: none beyond the browser and Node.js (for the local static server).  
Development-time checks in this workspace used `playwright-core` for headless Chrome automation; it is not required to run or check the game.
