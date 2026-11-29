/** Process entry point. */
import { loadConfig } from './config.js';
import { createApp } from './app.js';

const config = loadConfig();
const { app } = createApp({ config });

const server = app.listen(config.port, () => {
  console.log(
    `Usiru listening on http://localhost:${config.port} (AI: ${config.geminiKey ? config.geminiModel : 'off – rule-based mode'})`,
  );
});

const shutdown = () => server.close(() => process.exit(0));
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
