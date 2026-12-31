import readline from 'node:readline/promises';
import argon2 from 'argon2';
import { closeDatabase, withTransaction } from '../src/db.js';
import { recordAuditEvent } from '../src/lib/audit.js';
import { userModel } from '../src/models/user.model.js';

function askHidden(prompt) {
  const input = process.stdin;
  if (!input.isTTY || typeof input.setRawMode !== 'function') {
    throw new Error('Run this command from an interactive terminal so the password stays hidden.');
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
  const username = (await prompts.question('Existing admin username: ')).trim();
  const user = await userModel.findByUsername(username);
  if (!user) {
    throw new Error(`Admin user "${username}" not found.`);
  }

  const password = await askHidden('New password (minimum 8 characters; hidden): ');
  const confirmation = await askHidden('Confirm new password (hidden): ');
  if (password.length < 8) throw new Error('Password must be at least 8 characters.');
  if (password !== confirmation) throw new Error('Passwords did not match.');

  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  await withTransaction(async (conn) => {
    await userModel.invalidateActiveOtps(user.id, conn);
    const version = await userModel.updatePasswordAndRevokeSessions(user.id, passwordHash, conn);
    await recordAuditEvent(conn, {
      actorUserId: user.id,
      action: 'auth.password_reset_via_cli',
      entityType: 'app_user',
      entityId: user.id,
      afterData: { tokenVersion: version },
    });
  });

  console.log(`Password updated for "${user.username}". All existing sessions have been revoked.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  prompts.close();
  await closeDatabase();
}
