import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify<string, Buffer, number, Buffer>(scrypt);

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password.normalize('NFKC'), salt, 64);
  return `${salt.toString('base64')}:${hash.toString('base64')}`;
}

// Compared against when the email is unknown, so that login takes the same
// time whether or not an account exists.
const decoy = await hashPassword(randomBytes(16).toString('hex'));

export async function verifyPassword(password: string, stored: string | undefined): Promise<boolean> {
  const [salt = '', hash = ''] = (stored ?? decoy).split(':');
  const actual = await scryptAsync(password.normalize('NFKC'), Buffer.from(salt, 'base64'), 64);
  return timingSafeEqual(actual, Buffer.from(hash, 'base64')) && stored !== undefined;
}

export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

// No 0/O or 1/I/L: people read these codes aloud.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newJoinCode = () =>
  Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
