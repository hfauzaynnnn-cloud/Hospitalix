import { defineConfig } from '@prisma/config';
import { env } from 'process';

export default defineConfig({
  migrate: {
    connectionString: env.DATABASE_URL,
  },
});
