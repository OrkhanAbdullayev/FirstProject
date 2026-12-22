import { createApp } from './app.ts';
import { openDb } from './db.ts';

const port = Number(process.env.PORT ?? 4000);
const db = openDb(process.env.DB_PATH ?? 'data/tripboard.db');
const app = createApp(db, { trustProxy: Number(process.env.TRUST_PROXY ?? 0) });

const server = app.listen(port, '0.0.0.0', (error) => {
  if (error) throw error;
  console.log(`Tripboard API listening on port ${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => db.close());
    server.closeIdleConnections();
  });
}
