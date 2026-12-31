import User from '../models/User.js';

export function normalizeUsernameBase(seed = '') {
  const cleaned = String(seed)
    .toLowerCase()
    .split('@')[0]
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);

  if (cleaned.length >= 3) return cleaned;
  return `${cleaned || 'user'}_tb`.slice(0, 32);
}

export async function generateUniqueUsername(seedText, excludeUserId = null) {
  const base = normalizeUsernameBase(seedText);
  let candidate = base;
  let counter = 1;

  // eslint-disable-next-line no-constant-condition
  while (true) {
    const query = { username: candidate };
    if (excludeUserId) {
      query._id = { $ne: excludeUserId };
    }
    const exists = await User.exists(query);
    if (!exists) return candidate;
    counter += 1;
    candidate = `${base.slice(0, 34)}${counter}`;
  }
}
