import readline from 'node:readline/promises';
import argon2 from 'argon2';
import { db, closeDatabase } from '../src/db.js';

function askHidden(prompt) {
  const input = process.stdin;
  if (!input.isTTY || typeof input.setRawMode !== 'function') {
    throw new Error('Run this command from the VS Code terminal so the password can be hidden.');
  }

  return new Promise((resolve, reject) => {
    let value = '';
    process.stdout.write(prompt);
    input.setEncoding('utf8');
    input.setRawMode(true);
    input.resume();

    const finish = (error) => {
      input.removeListener('data', onData);
      input.setRawMode(false);
      process.stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };

    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === '\u0003') return finish(new Error('Cancelled.'));
        if (character === '\r' || character === '\n') return finish();
        if (character === '\u007f' || character === '\b') value = value.slice(0, -1);
        else if (character >= ' ' && character !== '\u007f') value += character;
      }
    };

    input.on('data', onData);
  });
}

const prompts = readline.createInterface({ input: process.stdin, output: process.stdout });

try {
  const [existingUsers] = await db.execute('SELECT id FROM app_users LIMIT 1');
  if (existingUsers.length > 0) {
    throw new Error('An admin account already exists. Bootstrap stopped without changing the database.');
  }

  const username = (await prompts.question('Admin username: ')).trim();
  const displayName = (await prompts.question('Admin display name: ')).trim();
  if (username.length < 3 || username.length > 100) throw new Error('Username must be 3 to 100 characters.');
  if (!displayName || displayName.length > 200) throw new Error('Display name must be 1 to 200 characters.');

  const password = await askHidden('Admin password (minimum 8 characters; hidden): ');
  const confirmation = await askHidden('Confirm password (hidden): ');
  if (password.length < 8) throw new Error('Password must be at least 8 characters.');
  if (password !== confirmation) throw new Error('Passwords did not match.');

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  await db.execute(
    'INSERT INTO app_users (username, display_name, password_hash, role, is_active) VALUES (?, ?, ?, \'admin\', TRUE)',
    [username, displayName, passwordHash],
  );
  console.log('Admin account created. The password was not displayed or saved in the project files.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  prompts.close();
  await closeDatabase();
}
