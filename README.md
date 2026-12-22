# Tripboard

A trip planner for iOS and Android. Add plane, train and bus tickets, places to
visit and expenses, see them as a day-by-day plan, and share the trip with
friends inside the app.

- `mobile/`: the app (Expo SDK 58, React Native, TypeScript)
- `server/`: the API that stores accounts and shared trips (Node, Express, SQLite)

## Run it on your phone

You need Node 22.18 or newer, and the Expo Go app on a phone that is on the same
Wi-Fi as your computer.

```bash
cd server && npm install && npm start      # API on port 4000
cd mobile && npm install && npm start      # in a second terminal, then scan the QR code
```

The app finds the API on the computer running `npm start`. To use another
address, copy `mobile/.env.example` to `mobile/.env.local` and change it.

## How sharing works

The trip owner opens **Share** on a trip and either:

- invites a friend by email, with edit or view access. The invitation shows up in
  the friend's app. The server does not send emails.
- creates a trip code for a group. Whoever enters it can view the trip, and the
  owner can then let them edit.

Open screens check for friends' changes every 15 seconds. The last loaded trips
stay readable without a connection; making changes needs one.

## Checks

```bash
cd server && npm run typecheck && npm test
cd mobile && npm run typecheck && npm test && npx expo lint
```

## Release

1. Host `server/` somewhere with HTTPS and a persistent disk. The `Dockerfile`
   keeps the database in `/data`. Settings: `PORT` (4000), `DB_PATH`, and
   `TRUST_PROXY=1` when it runs behind one reverse proxy, so that rate limits
   count real client addresses. Run a single instance, and back up the database.
   Check it by opening `https://<address>/health`.
2. In `mobile/`, link the project to Expo and save the server's address:

   ```bash
   npx eas-cli@latest init
   npx eas-cli@latest env:set --name EXPO_PUBLIC_API_URL --value https://<address> --environment production --visibility plaintext
   ```

3. For iPhone, run `npx testflight`. It builds the app and uploads it to
   TestFlight, and needs a paid Apple Developer account. For an Android APK, save
   the address for the `preview` environment too, then run
   `npx eas-cli@latest build --platform android --profile preview`.

The address is built into the app, so changing it needs a new build.

Email addresses are not verified and there is no password reset, because both
need an email provider. Add them before opening the app to the public: until
then, anyone can register with an address that is not theirs and see the
invitations sent to it.
