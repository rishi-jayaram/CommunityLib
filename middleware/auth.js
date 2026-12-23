const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { db } = require('../db/database');

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret() {
  return process.env.JWT_SECRET || EPHEMERAL_FALLBACK_SECRET;
}

/**
 * Sign an 8-hour JWT for an authenticated user.
 */
function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role },
    getJwtSecret(),
    { expiresIn: '8h' }
  );
}

/**
 * Verify Bearer JWT and attach sanitized user object to req.user.
 */
async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const payload = jwt.verify(token, getJwtSecret());
    const user = await db.get(
      'SELECT id, name, email, role, neighborhood, bio, profile_photo_url, created_at FROM users WHERE id = ?',
      [payload.sub]
    );

    if (!user) {
      return res.status(401).json({ error: 'User account not found' });
    }

    req.user = user;
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/**
 * Restrict route access to users with a specific role (e.g., 'librarian').
 */
function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (req.user.role !== role) {
      return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
    }
    return next();
  };
}

module.exports = { signToken, requireAuth, requireRole };
