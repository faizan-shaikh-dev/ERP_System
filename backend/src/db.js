import mysql from 'mysql2/promise';
import { config } from './config.js';

const poolConfig = process.env.DATABASE_URL || {
  host: config.database.host,
  port: config.database.port,
  database: config.database.name,
  user: config.database.user,
  password: config.database.password,
};

export const db = mysql.createPool({
  ...poolConfig,
  waitForConnections: true,
  connectionLimit: config.database.connectionLimit,
  queueLimit: 100,
  connectTimeout: config.database.connectTimeoutMs,
  charset: 'utf8mb4',
  dateStrings: true,
  multipleStatements: false,
  ...(config.database.ssl ? { ssl: config.database.ssl } : {}),
});