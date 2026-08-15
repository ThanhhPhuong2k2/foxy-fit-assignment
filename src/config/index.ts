import 'dotenv/config';

export interface AppConfig {
  nodeEnv: string;
  port: number;
  databaseUrl: string;
  logLevel: string;
}

export function loadConfig(): AppConfig {
  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: parseInt(process.env.PORT || '3000', 10),
    databaseUrl: process.env.DATABASE_URL || '',
    logLevel: process.env.LOG_LEVEL || 'info',
  };
}

const config = loadConfig();

if (!config.databaseUrl) {
  throw new Error('DATABASE_URL environment variable is not set');
}

export default config;
