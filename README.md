# خزنة (khazna)

Cash, wallet and machine tracking for a mobile phone shop. Static site, no build step: plain HTML, CSS and JavaScript modules with Firebase (Firestore and Email/Password Auth).

- `js/money.js` holds every money calculation; `npm test` checks it.
- `firestore.rules` enforces the permissions; `npm run test:rules` checks them (needs the Firebase CLI and Java).
- Local run: `firebase emulators:start --project demo-khazna`, then serve this folder on `localhost`. On `localhost` the app only talks to the emulator.
- Release: **change `VERSION` in `sw.js`**, then push. Phones show "في نسخة جديدة".
- Deploy rules and indexes: `firebase deploy --only firestore`.

The user guide is in [GUIDE.ar.md](GUIDE.ar.md).
