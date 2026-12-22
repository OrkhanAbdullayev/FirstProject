// Runs on EAS before a build. Without a server address the app would install
// but be unable to sign in, so stop early instead.
const url = process.env.EXPO_PUBLIC_API_URL ?? '';

if (process.env.EAS_BUILD_PROFILE !== 'development' && !/^https:\/\/[^\s/<>]+\/?$/.test(url)) {
  console.error(
    `EXPO_PUBLIC_API_URL must be the server's https:// address, but it is "${url}".\n` +
      'Set it with "npx eas-cli@latest env:set". See "Release" in README.md.',
  );
  process.exit(1);
}
