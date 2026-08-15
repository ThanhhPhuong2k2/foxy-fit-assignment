import { createApp } from './app';
import { Server } from './server';
import logger from './logger';

async function main(): Promise<void> {
  const app = createApp();
  const server = new Server(app);

  const shutdown = async (reason?: string): Promise<void> => {
    logger.info('Shutdown signal received', { reason });
    await server.stop();
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled Rejection', { reason: String(reason) });
    shutdown('unhandledRejection');
  });

  process.on('uncaughtException', (error) => {
    logger.error('Uncaught Exception', { error: error.message });
    shutdown('uncaughtException');
  });

  try {
    await server.start();
  } catch (error) {
    logger.error('Application failed to start', {
      error: error instanceof Error ? error.message : String(error),
    });
    process.exit(1);
  }
}

main();
