# Tripboard

A trip planner for iOS and Android. Add transport, stays, activities and
expenses, see them as a day-by-day plan, keep the tickets in one place, and
share the trip with friends inside the app.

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

After pulling a new version, run `npm install` in both folders and restart both.
The server and the app have to be updated together. When the server starts with a
database from an older version, it saves a copy next to it (`*.before-v2`) and
then converts it.

## How it fits together

Transport, stays, activities and other expenses are one kind of record, an
*item*, that can have a price, passengers and files. The tabs are views of the
same items, so nothing is entered twice:

- **Plan**: items that have a day. "Plan for me" suggests a day and time for
  activities without one, and each day opens as a route in Google Maps.
- **Transport**, **Stay**, **Activities**: items of that kind.
- **Tickets**: the files of all items.
- **Expenses**: all items with a cost, by category and by passenger. An expense
  in the category Transport is a transport item, and so on.

A boarding pass barcode fills in the flight. It holds the route, date, flight
number, seat and booking reference, but no times.

*Passengers* are the people who travel, with or without an account. Their phone,
email and passport details live in the profile of whoever entered them. Another
user's details are visible only after they agree, and until they stop sharing.
Others on a trip see only names.

## How sharing works

The trip owner opens **People** on a trip and either:

- invites a friend by email, with edit or view access. The invitation shows up in
  the friend's app. The server does not send emails.
- creates a trip code for a group. Whoever enters it can view the trip, and the
  owner can then let them edit.

Open screens check for friends' changes every 15 seconds. The last loaded trips
stay readable without a connection, and so do tickets once the Tickets tab has
been opened; making changes needs one.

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
   It holds passport details and tickets without encryption of its own, so limit
   who can reach the disk and the backups.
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

## Data

Cities come from [GeoNames](https://www.geonames.org) (CC BY 4.0), airports from
[OurAirports](https://ourairports.com/data/) and the map from
[Natural Earth](https://www.naturalearthdata.com) (both public domain).
