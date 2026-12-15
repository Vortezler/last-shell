import { defineConfig } from 'vitest/config';

export default defineConfig({ test: { include: ['tests/sql/**/*.test.ts'], testTimeout: 60000, hookTimeout: 120000 } });
