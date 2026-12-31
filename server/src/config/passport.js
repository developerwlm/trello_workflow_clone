import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import env from './env.js';
import User from '../models/User.js';
import AppError from '../utils/AppError.js';
import { generateUniqueUsername } from '../utils/username.js';

export function isGoogleOAuthConfigured() {
  return Boolean(env.googleClientId && env.googleClientSecret);
}

/**
 * Finds an existing user by googleId or email (automatic email-based account linking),
 * or creates a new user when no matching account exists.
 */
export async function findOrLinkGoogleUser(profile) {
  const googleId = profile?.id;
  if (!googleId) {
    throw new AppError('Invalid Google profile received', 400);
  }

  const emailEntry = profile.emails?.[0];
  const email = emailEntry?.value?.trim()?.toLowerCase();
  if (!email) {
    throw new AppError('Google account did not provide an email address', 400);
  }

  const isEmailVerified =
    profile._json?.email_verified !== false && emailEntry?.verified !== false;
  if (!isEmailVerified) {
    throw new AppError('Google account email is not verified', 403);
  }

  const displayName = profile.displayName?.trim() || email.split('@')[0];
  const avatarUrl = profile.photos?.[0]?.value || '';

  // 1. Existing user already linked to this Google account
  let user = await User.findOne({ googleId });
  if (user) {
    let changed = false;
    if (!user.avatarUrl && avatarUrl) {
      user.avatarUrl = avatarUrl;
      changed = true;
    }
    if (changed) {
      await user.save();
    }
    return user;
  }

  // 2. Existing email/password user with matching verified email -> link without duplicating
  user = await User.findOne({ email });
  if (user) {
    user.googleId = googleId;
    if (!user.avatarUrl && avatarUrl) {
      user.avatarUrl = avatarUrl;
    }
    await user.save();
    return user;
  }

  // 3. Brand new user via Google Sign-Up
  const username = await generateUniqueUsername(email || displayName);
  user = await User.create({
    name: displayName,
    username,
    email,
    googleId,
    avatarUrl,
  });

  return user;
}

export function configurePassport() {
  if (!isGoogleOAuthConfigured()) {
    return passport;
  }

  passport.use(
    new GoogleStrategy(
      {
        clientID: env.googleClientId,
        clientSecret: env.googleClientSecret,
        callbackURL: env.googleCallbackUrl,
      },
      async (_accessToken, _refreshToken, profile, done) => {
        try {
          const user = await findOrLinkGoogleUser(profile);
          return done(null, user);
        } catch (err) {
          return done(err, null);
        }
      }
    )
  );

  return passport;
}

export default passport;
