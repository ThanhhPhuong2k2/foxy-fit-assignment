import http from 'http';
import { Express } from 'express';

import config from './config';
import logger from './logger';
import { getPrisma, closePrisma } from './lib/prisma';

export class Server {
  private httpServer: http.Server;
  private app: Express;

  constructor(app: Express) {
    this.app = app;
    this.httpServer = http.createServer(app);
  }

  async start(): Promise<void> {
    try {
      // Test database connection
      logger.info('Testing database connection...');
      const prisma = getPrisma();
      await prisma.$connect();
      logger.info('Database connection successful');

      // Start HTTP server
      this.httpServer.listen(config.port, () => {
        logger.info(`Server running on port ${config.port}`, {
          env: config.nodeEnv,
          database: config.databaseUrl.split('//')[1]?.split('@')[0],
        });
      });
    } catch (error) {
      logger.error('Failed to start server', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }

  async stop(): Promise<void> {
    logger.info('Shutting down server...');

    return new Promise((resolve) => {
      this.httpServer.close(async () => {
        logger.info('HTTP server closed');
        await closePrisma();
        logger.info('Database connection closed');
        resolve();
      });
    });
  }

  getApp(): Express {
    return this.app;
  }
}
