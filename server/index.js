import { config } from './config.js';
import { getDb } from './db/database.js';
import { seedDatabaseIfEmpty } from './db/seed.js';
import { createApp } from './app.js';

getDb();
seedDatabaseIfEmpty();

const app = createApp();
app.listen(config.port, '0.0.0.0', () => {
  console.log(`CESFAM Contigo API escuchando en http://localhost:${config.port}`);
});
