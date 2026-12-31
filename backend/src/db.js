import mysql from 'mysql2/promise';
import { config } from './config.js';

export const db = mysql.createPool({
  host: config.database.host,
  port: config.database.port,
  database: config.database.name,
  user: config.database.user,
  password: config.database.password,
  waitForConnections: true,
  connectionLimit: config.database.connectionLimit,
  queueLimit: 100,
  connectTimeout: config.database.connectTimeoutMs,
  charset: 'utf8mb4',
  dateStrings: true,
  multipleStatements: false,
  ...(config.database.ssl ? { ssl: config.database.ssl } : {}),
});

export async function withTransaction(callback) {
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function closeDatabase() {
  await db.end();
}
