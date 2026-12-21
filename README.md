# Kakada Island 🦀🏝️

A little multiplayer 3D island for Krithya, Mahek and Ritika. Each crab scuttles out of her own house on the seabed, swims up to the island, chats in speech bubbles, sends walkie-talkie messages read out in squeaky crab voices, digs for treasure and finds the others on the corner map.

## Personal links
Each friend opens her own link once; after that her phone remembers her crab and drops her straight in.

- Krithya → `…/kakada-island/#krithya`
- Mahek → `…/kakada-island/#mahek`
- Ritika → `…/kakada-island/#ritika`

## Turn on multiplayer (Firebase, free — about 10 minutes)
Without this the game runs in **demo mode**: it works, but crabs only see each other in tabs of the same browser.

1. https://console.firebase.google.com → **Add project** (Analytics not needed).
2. **Build → Authentication → Get started → Sign-in method → Anonymous → Enable.**
3. **Authentication → Settings → Authorized domains → Add** `tejasdesignerwork.github.io`.
4. **Build → Realtime Database → Create database** → *Singapore (asia-southeast1)* → locked mode.
5. In the database **Rules** tab paste the contents of `database.rules.json` → **Publish**.
6. **Project settings ⚙️ → Your apps → Web `</>`** → register → copy the `firebaseConfig` object (must include `databaseURL`).
7. Paste it into `config.js` (`export const FIREBASE_CONFIG = { … }`), commit, push. Done.

## Controls
| | Phone (landscape) | Computer |
|---|---|---|
| Walk | left thumb | WASD / arrows |
| Look | drag right side · pinch | drag · scroll |
| Swim up (sea) / Hop (land) | hold **Swim** / tap **Hop** | hold Space / Space |
| Swim up to the island / Dive under | teal button | E |
| Dig · Wave | buttons | F · G |
| Chat · Walkie-talkie | Chat · Talk | Enter · T |
| Map | tap to enlarge | M |

Walkie-talkie: on Chrome (desktop & Android) you can speak; elsewhere you type. Friends hear it in a crab voice.

## Files
`index.html` page · `game.js` game · `sea.js` underwater world · `platform.js` multiplayer layer · `config.js` Firebase settings · `assets/` models, textures, fonts and the scanned ground maps.
