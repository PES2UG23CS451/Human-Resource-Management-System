import app from './app';
import { config } from './config/env';
import { prisma } from './lib/prisma';

async function start(): Promise<void> {
  await prisma.$connect();
  const server = app.listen(config.API_PORT, '0.0.0.0', () => {
    console.info(`PeopleDesk API listening on port ${config.API_PORT}`);
  });
  const shutdown = (signal: string) => {
    console.info(`${signal} received; closing API server.`);
    server.close(() => {
      void prisma.$disconnect().finally(() => process.exit(0));
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch(async (error: unknown) => {
  console.error('Unable to start the API. Check DATABASE_URL, JWT_SECRET, and database availability.', error);
  await prisma.$disconnect();
  process.exitCode = 1;
});
