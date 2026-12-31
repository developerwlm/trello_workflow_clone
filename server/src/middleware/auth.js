import authenticateZeroTrust from '../security/authentication/authMiddleware.js';

export const requireAuth = authenticateZeroTrust;

export default requireAuth;
