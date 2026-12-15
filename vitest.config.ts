import { defineConfig } from 'vitest/config';

// `npm test`: engine, bot and scenario tests. The SQL suite needs a Game Hub
// checkout with the Last Shell migration (HUB_DIR) and runs with `npm run test:sql`.
export default defineConfig({ test: { include: ['tests/*.test.ts'], testTimeout: 60000 } });
