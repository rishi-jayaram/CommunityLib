require('dotenv').config();

const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const bcrypt = require('bcryptjs');

const { db, isPostgres } = require('./db/database');
const { seedDatabase } = require('./db/seed');
const { signToken, requireAuth, requireRole } = require('./middleware/auth');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set('trust proxy', 1);

const VALID_CONDITIONS = new Set(['New', 'Good', 'Fair', 'Worn']);
const VALID_LISTING_TYPES = new Set(['donate', 'borrow', 'exchange']);
const VALID_BOOK_STATUSES = new Set(['AVAILABLE', 'REQUESTED', 'ACTIVE_LOAN', 'EXCHANGED', 'CLAIMED']);
const VALID_TX_TYPES = new Set(['borrow', 'exchange', 'donation_claim']);

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://cdn.tailwindcss.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'https:', 'data:']
      }
    }
  })
);
app.use(cors());
app.use(express.json({ limit: '100kb' }));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again later.' }
});

async function writeAudit(actorId, action, targetType, targetId, details, executor = db) {
  await executor.run(
    `INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
     VALUES (?, ?, ?, ?, ?)`,
    [actorId ?? null, action, targetType ?? null, targetId ?? null, details ?? null]
  );
}

function sanitizeUser(userRow) {
  if (!userRow) return null;
  return {
    id: userRow.id,
    name: userRow.name,
    email: userRow.email,
    role: userRow.role,
    neighborhood: userRow.neighborhood,
    bio: userRow.bio || '',
    profile_photo_url: userRow.profile_photo_url || '',
    created_at: userRow.created_at
  };
}

function parsePositiveInt(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  let str = String(value);
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// =======================
// Health Check
// =======================

app.get('/api/health', async (req, res) => {
  await db.get('SELECT 1 AS ok');
  return res.json({
    status: 'ok',
    database: isPostgres ? 'postgresql' : 'sqlite',
    timestamp: new Date().toISOString()
  });
});

// =======================
// Auth Routes
// =======================

app.post('/api/auth/register', authLimiter, async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const neighborhood = typeof req.body?.neighborhood === 'string' ? req.body.neighborhood.trim() : '';

  if (!name || name.length < 2) {
    return res.status(400).json({ error: 'Name must be at least 2 characters' });
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Valid email address is required' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  const existing = await db.get('SELECT id FROM users WHERE email = ?', [email]);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const result = await db.run(
    `INSERT INTO users (name, email, password_hash, role, neighborhood)
     VALUES (?, ?, ?, 'member', ?)`,
    [name, email, passwordHash, neighborhood || null]
  );

  const user = await db.get(
    'SELECT id, name, email, role, neighborhood, bio, profile_photo_url, created_at FROM users WHERE id = ?',
    [result.lastInsertRowid]
  );

  await writeAudit(
    user.id,
    'USER_REGISTERED',
    'user',
    user.id,
    `New member registered (${user.neighborhood || 'No neighborhood'}).`
  );
  const token = signToken(user);
  return res.status(201).json({ token, user: sanitizeUser(user) });
});

app.post('/api/auth/login', authLimiter, async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = await db.get('SELECT * FROM users WHERE email = ?', [email]);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  await writeAudit(user.id, 'USER_LOGIN', 'user', user.id, `${user.role} signed in.`);
  const token = signToken(user);
  return res.json({ token, user: sanitizeUser(user) });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

app.put('/api/auth/profile', requireAuth, async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const neighborhood = typeof req.body?.neighborhood === 'string' ? req.body.neighborhood.trim() : '';
  const bio = typeof req.body?.bio === 'string' ? req.body.bio.trim() : '';
  const photoUrl = typeof req.body?.profile_photo_url === 'string' ? req.body.profile_photo_url.trim() : '';

  if (name.length < 2 || name.length > 100) {
    return res.status(400).json({ error: 'Name must be between 2 and 100 characters' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ error: 'Enter a valid email address' });
  }
  if (neighborhood.length > 120 || bio.length > 500) {
    return res.status(400).json({ error: 'Neighborhood must be 120 characters or less and bio 500 characters or less' });
  }
  if (photoUrl) {
    try {
      const parsed = new URL(photoUrl);
      if (!['http:', 'https:'].includes(parsed.protocol) || photoUrl.length > 2048) throw new Error('invalid');
    } catch {
      return res.status(400).json({ error: 'Profile photo must be a valid HTTP or HTTPS image URL' });
    }
  }

  const duplicate = await db.get('SELECT id FROM users WHERE email = ? AND id <> ?', [email, req.user.id]);
  if (duplicate) return res.status(409).json({ error: 'That email address is already used by another account' });

  try {
    await db.run(
      `UPDATE users
       SET name = ?, email = ?, neighborhood = ?, bio = ?, profile_photo_url = ?
       WHERE id = ?`,
      [name, email, neighborhood || null, bio || null, photoUrl || null, req.user.id]
    );
  } catch (err) {
    if (err.code === '23505' || /unique constraint/i.test(err.message || '')) {
      return res.status(409).json({ error: 'That email address is already used by another account' });
    }
    throw err;
  }

  const user = await db.get(
    'SELECT id, name, email, role, neighborhood, bio, profile_photo_url, created_at FROM users WHERE id = ?',
    [req.user.id]
  );
  await writeAudit(user.id, 'USER_PROFILE_UPDATED', 'user', user.id, 'Member updated profile details.');
  return res.json({ user: sanitizeUser(user) });
});

app.put('/api/auth/password', requireAuth, authLimiter, async (req, res) => {
  const currentPassword = typeof req.body?.current_password === 'string' ? req.body.current_password : '';
  const newPassword = typeof req.body?.new_password === 'string' ? req.body.new_password : '';
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: 'Current and new passwords are required' });
  }
  if (newPassword.length < 8 || newPassword.length > 128) {
    return res.status(400).json({ error: 'New password must be between 8 and 128 characters' });
  }

  const user = await db.get('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
  if (!user || !bcrypt.compareSync(currentPassword, user.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect' });
  }
  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [bcrypt.hashSync(newPassword, 10), req.user.id]);
  await writeAudit(req.user.id, 'USER_PASSWORD_CHANGED', 'user', req.user.id, 'Member changed account password.');
  return res.json({ message: 'Password updated successfully' });
});

// =======================
// Books (Catalog) Routes
// =======================

app.get('/api/books', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const type = typeof req.query.type === 'string' ? req.query.type.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const mineOnly = req.query.mine === 'true';

  const clauses = [];
  const params = [];

  if (q) {
    clauses.push(
      '(LOWER(b.title) LIKE LOWER(?) OR LOWER(b.author) LIKE LOWER(?) OR LOWER(COALESCE(b.isbn, \'\')) LIKE LOWER(?) OR LOWER(b.category) LIKE LOWER(?))'
    );
    const like = `%${q}%`;
    params.push(like, like, like, like);
  }

  if (type) {
    if (!VALID_LISTING_TYPES.has(type)) {
      return res.status(400).json({ error: 'Invalid listing type filter' });
    }
    clauses.push('b.listing_type = ?');
    params.push(type);
  }

  if (category) {
    clauses.push('b.category = ?');
    params.push(category);
  }

  if (status) {
    if (!VALID_BOOK_STATUSES.has(status)) {
      return res.status(400).json({ error: 'Invalid status filter' });
    }
    clauses.push('b.status = ?');
    params.push(status);
  }

  if (mineOnly) {
    const ownerId = parsePositiveInt(req.query.owner_id);
    if (!ownerId) {
      return res.status(400).json({ error: 'Valid owner_id required for mine filter' });
    }
    clauses.push('b.owner_id = ?');
    params.push(ownerId);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await db.all(
    `SELECT
      b.id, b.title, b.author, b.isbn, b.category, b.condition,
      b.listing_type, b.status, b.owner_id, b.description, b.created_at,
      u.name AS owner_name, u.neighborhood AS owner_neighborhood
    FROM books b
    JOIN users u ON u.id = b.owner_id
    ${whereSql}
    ORDER BY b.created_at DESC, b.id DESC`,
    params
  );

  return res.json({ books: rows });
});

app.get('/api/books/:id', async (req, res) => {
  const bookId = parsePositiveInt(req.params.id);
  if (!bookId) {
    return res.status(400).json({ error: 'Invalid book ID' });
  }

  const book = await db.get(
    `SELECT
      b.id, b.title, b.author, b.isbn, b.category, b.condition,
      b.listing_type, b.status, b.owner_id, b.description, b.created_at,
      u.name AS owner_name, u.neighborhood AS owner_neighborhood
    FROM books b
    JOIN users u ON u.id = b.owner_id
    WHERE b.id = ?`,
    [bookId]
  );

  if (!book) {
    return res.status(404).json({ error: 'Book not found' });
  }

  return res.json({ book });
});

app.post('/api/books', requireAuth, async (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const author = typeof req.body?.author === 'string' ? req.body.author.trim() : '';
  const isbn = typeof req.body?.isbn === 'string' ? req.body.isbn.trim() : '';
  const category = typeof req.body?.category === 'string' ? req.body.category.trim() : '';
  const condition = typeof req.body?.condition === 'string' ? req.body.condition.trim() : 'Good';
  const listingType = typeof req.body?.listing_type === 'string' ? req.body.listing_type.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';

  if (!title || !author || !category) {
    return res.status(400).json({ error: 'Title, author, and category are required' });
  }
  if (!VALID_CONDITIONS.has(condition)) {
    return res.status(400).json({ error: 'Invalid condition value' });
  }
  if (!VALID_LISTING_TYPES.has(listingType)) {
    return res.status(400).json({ error: 'Invalid listing_type (must be donate, borrow, or exchange)' });
  }

  const result = await db.run(
    `INSERT INTO books (title, author, isbn, category, condition, listing_type, status, owner_id, description)
     VALUES (?, ?, ?, ?, ?, ?, 'AVAILABLE', ?, ?)`,
    [title, author, isbn || null, category, condition, listingType, req.user.id, description || null]
  );

  const created = await db.get(
    `SELECT
      b.id, b.title, b.author, b.isbn, b.category, b.condition,
      b.listing_type, b.status, b.owner_id, b.description, b.created_at,
      u.name AS owner_name, u.neighborhood AS owner_neighborhood
    FROM books b
    JOIN users u ON u.id = b.owner_id
    WHERE b.id = ?`,
    [result.lastInsertRowid]
  );

  await writeAudit(
    req.user.id,
    'BOOK_CREATED',
    'book',
    created.id,
    `Added "${created.title}" (${created.listing_type}).`
  );

  return res.status(201).json({ book: created });
});

app.delete('/api/books/:id', requireAuth, async (req, res) => {
  const bookId = parsePositiveInt(req.params.id);
  if (!bookId) {
    return res.status(400).json({ error: 'Invalid book ID' });
  }

  const book = await db.get('SELECT * FROM books WHERE id = ?', [bookId]);
  if (!book) {
    return res.status(404).json({ error: 'Book not found' });
  }
  if (Number(book.owner_id) !== Number(req.user.id) && req.user.role !== 'librarian') {
    return res.status(403).json({ error: 'Only the book owner or a librarian can delete this listing' });
  }
  if (book.status !== 'AVAILABLE') {
    return res.status(409).json({ error: 'Cannot delete a book that is currently requested, loaned, or claimed' });
  }

  await db.run('DELETE FROM books WHERE id = ?', [bookId]);
  await writeAudit(req.user.id, 'BOOK_DELETED', 'book', bookId, `Deleted listing "${book.title}".`);
  return res.json({ message: 'Book listing deleted' });
});

// =======================
// Transactions Routes
// =======================

function expectedTxTypeForListing(listingType) {
  if (listingType === 'donate') return 'donation_claim';
  if (listingType === 'exchange') return 'exchange';
  return 'borrow';
}

app.post('/api/transactions', requireAuth, async (req, res) => {
  const bookId = parsePositiveInt(req.body?.book_id);
  const offeredBookId = req.body?.offered_book_id ? parsePositiveInt(req.body.offered_book_id) : null;
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

  if (!bookId) {
    return res.status(400).json({ error: 'Valid book_id is required' });
  }
  if (req.body?.offered_book_id && !offeredBookId) {
    return res.status(400).json({ error: 'Invalid offered_book_id' });
  }

  const outcome = await db.transaction(async (tx) => {
    const book = await tx.get('SELECT * FROM books WHERE id = ?', [bookId]);
    if (!book) {
      return { status: 404, body: { error: 'Book not found' } };
    }
    if (Number(book.owner_id) === Number(req.user.id)) {
      return { status: 409, body: { error: 'You cannot request your own book' } };
    }
    if (book.status !== 'AVAILABLE') {
      return { status: 409, body: { error: `Book is currently ${book.status} and cannot be requested` } };
    }

    const expectedType = expectedTxTypeForListing(book.listing_type);
    const requestedType = typeof req.body?.type === 'string' ? req.body.type.trim() : expectedType;

    if (!VALID_TX_TYPES.has(requestedType) || requestedType !== expectedType) {
      return {
        status: 400,
        body: { error: `This book is listed for "${book.listing_type}" and requires a "${expectedType}" request` }
      };
    }

    let offeredTitle = null;
    if (requestedType === 'exchange') {
      if (!offeredBookId) {
        return { status: 400, body: { error: 'Please select one of your available books to offer in exchange' } };
      }
      if (offeredBookId === bookId) {
        return { status: 400, body: { error: 'Offered book cannot be the same as the requested book' } };
      }
      const offered = await tx.get('SELECT * FROM books WHERE id = ?', [offeredBookId]);
      if (!offered || Number(offered.owner_id) !== Number(req.user.id)) {
        return { status: 403, body: { error: 'Offered book must belong to you' } };
      }
      if (offered.status !== 'AVAILABLE') {
        return { status: 409, body: { error: 'Offered book must currently be AVAILABLE' } };
      }
      offeredTitle = offered.title;
    }

    const insertResult = await tx.run(
      `INSERT INTO transactions (book_id, requester_id, type, offered_book_id, status, notes)
       VALUES (?, ?, ?, ?, 'PENDING', ?)`,
      [bookId, req.user.id, requestedType, offeredBookId, notes || null]
    );

    await tx.run(`UPDATE books SET status = 'REQUESTED' WHERE id = ?`, [bookId]);

    const txId = insertResult.lastInsertRowid;
    const detailText = offeredTitle
      ? `Created ${requestedType} request for "${book.title}" offering "${offeredTitle}".`
      : `Created ${requestedType} request for "${book.title}".`;
    await writeAudit(req.user.id, 'REQUEST_CREATED', 'transaction', txId, detailText, tx);

    const createdTx = await tx.get('SELECT * FROM transactions WHERE id = ?', [txId]);
    return { status: 201, body: { transaction: createdTx } };
  });

  return res.status(outcome.status).json(outcome.body);
});

app.get('/api/transactions/my', requireAuth, async (req, res) => {
  const incoming = await db.all(
    `SELECT
      t.id, t.book_id, t.requester_id, t.type, t.offered_book_id,
      t.status, t.due_date, t.returned_at, t.notes, t.created_at,
      b.title AS book_title, b.author AS book_author, b.listing_type, b.status AS book_status, b.condition AS book_condition,
      req_u.name AS requester_name, req_u.neighborhood AS requester_neighborhood,
      ob.title AS offered_book_title, ob.author AS offered_book_author
    FROM transactions t
    JOIN books b ON b.id = t.book_id
    JOIN users req_u ON req_u.id = t.requester_id
    LEFT JOIN books ob ON ob.id = t.offered_book_id
    WHERE b.owner_id = ?
    ORDER BY t.created_at DESC, t.id DESC`,
    [req.user.id]
  );

  const outgoing = await db.all(
    `SELECT
      t.id, t.book_id, t.requester_id, t.type, t.offered_book_id,
      t.status, t.due_date, t.returned_at, t.notes, t.created_at,
      b.title AS book_title, b.author AS book_author, b.listing_type, b.status AS book_status, b.condition AS book_condition,
      own_u.name AS owner_name, own_u.neighborhood AS owner_neighborhood,
      ob.title AS offered_book_title, ob.author AS offered_book_author
    FROM transactions t
    JOIN books b ON b.id = t.book_id
    JOIN users own_u ON own_u.id = b.owner_id
    LEFT JOIN books ob ON ob.id = t.offered_book_id
    WHERE t.requester_id = ?
    ORDER BY t.created_at DESC, t.id DESC`,
    [req.user.id]
  );

  return res.json({ incoming, outgoing });
});

app.patch('/api/transactions/:id/decision', requireAuth, async (req, res) => {
  const txId = parsePositiveInt(req.params.id);
  const decision = typeof req.body?.decision === 'string' ? req.body.decision.trim().toUpperCase() : '';
  const dueDaysRaw = req.body?.due_days !== undefined ? Number(req.body.due_days) : 14;

  if (!txId) {
    return res.status(400).json({ error: 'Invalid transaction ID' });
  }
  if (decision !== 'APPROVE' && decision !== 'REJECT') {
    return res.status(400).json({ error: 'Decision must be APPROVE or REJECT' });
  }
  if (!Number.isFinite(dueDaysRaw) || dueDaysRaw < 1 || dueDaysRaw > 90) {
    return res.status(400).json({ error: 'due_days must be between 1 and 90' });
  }
  const dueDays = Math.round(dueDaysRaw);

  const outcome = await db.transaction(async (tx) => {
    const existingTx = await tx.get('SELECT * FROM transactions WHERE id = ?', [txId]);
    if (!existingTx) {
      return { status: 404, body: { error: 'Transaction not found' } };
    }

    const book = await tx.get('SELECT * FROM books WHERE id = ?', [existingTx.book_id]);
    if (!book) {
      return { status: 404, body: { error: 'Associated book not found' } };
    }
    if (Number(book.owner_id) !== Number(req.user.id) && req.user.role !== 'librarian') {
      return { status: 403, body: { error: 'Only the book owner or a librarian can decide this request' } };
    }
    if (existingTx.status !== 'PENDING') {
      return { status: 409, body: { error: `Transaction is already ${existingTx.status}` } };
    }

    if (decision === 'REJECT') {
      await tx.run(`UPDATE transactions SET status = 'REJECTED' WHERE id = ?`, [txId]);
      await tx.run(`UPDATE books SET status = 'AVAILABLE' WHERE id = ?`, [book.id]);
      await writeAudit(
        req.user.id,
        'REQUEST_REJECTED',
        'transaction',
        txId,
        `Rejected ${existingTx.type} request for "${book.title}".`,
        tx
      );
      const updated = await tx.get('SELECT * FROM transactions WHERE id = ?', [txId]);
      return { status: 200, body: { transaction: updated } };
    }

    if (existingTx.type === 'borrow') {
      const dueDateIso = new Date(Date.now() + dueDays * 86400000).toISOString();
      await tx.run(`UPDATE transactions SET status = 'APPROVED', due_date = ? WHERE id = ?`, [dueDateIso, txId]);
      await tx.run(`UPDATE books SET status = 'ACTIVE_LOAN' WHERE id = ?`, [book.id]);
      await writeAudit(
        req.user.id,
        'REQUEST_APPROVED',
        'transaction',
        txId,
        `Approved borrow for "${book.title}" (due in ${dueDays} days).`,
        tx
      );
    } else if (existingTx.type === 'exchange') {
      if (existingTx.offered_book_id) {
        const offered = await tx.get('SELECT * FROM books WHERE id = ?', [existingTx.offered_book_id]);
        if (!offered || offered.status !== 'AVAILABLE') {
          return { status: 409, body: { error: 'The offered book is no longer available for exchange' } };
        }
        await tx.run(`UPDATE books SET status = 'EXCHANGED' WHERE id = ?`, [offered.id]);
      }
      await tx.run(`UPDATE transactions SET status = 'APPROVED' WHERE id = ?`, [txId]);
      await tx.run(`UPDATE books SET status = 'EXCHANGED' WHERE id = ?`, [book.id]);
      await writeAudit(
        req.user.id,
        'EXCHANGE_APPROVED',
        'transaction',
        txId,
        `Approved exchange for "${book.title}".`,
        tx
      );
    } else if (existingTx.type === 'donation_claim') {
      await tx.run(`UPDATE transactions SET status = 'APPROVED' WHERE id = ?`, [txId]);
      await tx.run(`UPDATE books SET status = 'CLAIMED' WHERE id = ?`, [book.id]);
      await writeAudit(
        req.user.id,
        'DONATION_CLAIMED',
        'transaction',
        txId,
        `Approved donation claim for "${book.title}".`,
        tx
      );
    }

    const updated = await tx.get('SELECT * FROM transactions WHERE id = ?', [txId]);
    return { status: 200, body: { transaction: updated } };
  });

  return res.status(outcome.status).json(outcome.body);
});

app.patch('/api/transactions/:id/return', requireAuth, async (req, res) => {
  const txId = parsePositiveInt(req.params.id);
  const returnedCondition = typeof req.body?.condition === 'string' ? req.body.condition.trim() : '';
  const returnNotes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

  if (!txId) {
    return res.status(400).json({ error: 'Invalid transaction ID' });
  }
  if (returnedCondition && !VALID_CONDITIONS.has(returnedCondition)) {
    return res.status(400).json({ error: 'Invalid returned condition' });
  }

  const outcome = await db.transaction(async (tx) => {
    const existingTx = await tx.get('SELECT * FROM transactions WHERE id = ?', [txId]);
    if (!existingTx) {
      return { status: 404, body: { error: 'Transaction not found' } };
    }

    const book = await tx.get('SELECT * FROM books WHERE id = ?', [existingTx.book_id]);
    if (!book) {
      return { status: 404, body: { error: 'Associated book not found' } };
    }
    if (Number(book.owner_id) !== Number(req.user.id) && req.user.role !== 'librarian') {
      return { status: 403, body: { error: 'Only the book owner or a librarian can mark this book returned' } };
    }
    if (existingTx.type !== 'borrow' || existingTx.status !== 'APPROVED') {
      return { status: 409, body: { error: 'Only an approved active borrow can be marked as returned' } };
    }

    const returnedAt = new Date().toISOString();
    const updatedNotes = returnNotes
      ? (existingTx.notes ? `${existingTx.notes} | Return: ${returnNotes}` : `Return: ${returnNotes}`)
      : existingTx.notes;

    await tx.run(
      `UPDATE transactions
       SET status = 'RETURNED', returned_at = ?, notes = ?
       WHERE id = ?`,
      [returnedAt, updatedNotes || null, txId]
    );

    const nextCondition = returnedCondition || book.condition;
    await tx.run(
      `UPDATE books
       SET status = 'AVAILABLE', condition = ?
       WHERE id = ?`,
      [nextCondition, book.id]
    );

    await writeAudit(
      req.user.id,
      'BOOK_RETURNED',
      'transaction',
      txId,
      `Marked "${book.title}" as returned (condition: ${nextCondition}).`,
      tx
    );

    const updated = await tx.get('SELECT * FROM transactions WHERE id = ?', [txId]);
    return { status: 200, body: { transaction: updated } };
  });

  return res.status(outcome.status).json(outcome.body);
});

// =======================
// Librarian / Admin Routes
// =======================

app.get('/api/admin/overview', requireAuth, requireRole('librarian'), async (req, res) => {
  const totalBooks = Number((await db.get('SELECT COUNT(*) AS count FROM books')).count);
  const availableBooks = Number(
    (await db.get(`SELECT COUNT(*) AS count FROM books WHERE status = 'AVAILABLE'`)).count
  );
  const activeLoans = Number(
    (await db.get(`SELECT COUNT(*) AS count FROM books WHERE status = 'ACTIVE_LOAN'`)).count
  );
  const overdueLoans = Number(
    (
      await db.get(
        `SELECT COUNT(*) AS count
         FROM transactions
         WHERE type = 'borrow' AND status = 'APPROVED' AND due_date IS NOT NULL AND due_date < ?`,
        [new Date().toISOString()]
      )
    ).count
  );
  const completedExchanges = Number(
    (await db.get(`SELECT COUNT(*) AS count FROM transactions WHERE type = 'exchange' AND status = 'APPROVED'`)).count
  );
  const completedDonations = Number(
    (
      await db.get(`SELECT COUNT(*) AS count FROM transactions WHERE type = 'donation_claim' AND status = 'APPROVED'`)
    ).count
  );
  const returnedLoans = Number(
    (await db.get(`SELECT COUNT(*) AS count FROM transactions WHERE status = 'RETURNED'`)).count
  );
  const pendingRequests = Number(
    (await db.get(`SELECT COUNT(*) AS count FROM transactions WHERE status = 'PENDING'`)).count
  );
  const totalUsers = Number((await db.get('SELECT COUNT(*) AS count FROM users')).count);

  return res.json({
    overview: {
      totalBooks,
      availableBooks,
      activeLoans,
      overdueLoans,
      completedExchanges,
      completedDonations,
      returnedLoans,
      pendingRequests,
      totalUsers
    }
  });
});

app.get('/api/admin/audit-logs', requireAuth, requireRole('librarian'), async (req, res) => {
  const logs = await db.all(
    `SELECT
      a.id, a.actor_id, a.action, a.target_type, a.target_id, a.details, a.created_at,
      u.name AS actor_name, u.role AS actor_role
    FROM audit_logs a
    LEFT JOIN users u ON u.id = a.actor_id
    ORDER BY a.created_at DESC, a.id DESC
    LIMIT 100`
  );

  return res.json({ logs });
});

app.get('/api/admin/export-csv', requireAuth, requireRole('librarian'), async (req, res) => {
  const rows = await db.all(
    `SELECT
      t.id AS transaction_id,
      t.type,
      t.status,
      b.title AS book_title,
      b.author AS book_author,
      b.category,
      b.condition,
      own.name AS owner_name,
      req_u.name AS requester_name,
      ob.title AS offered_book_title,
      t.due_date,
      t.returned_at,
      t.notes,
      t.created_at
    FROM transactions t
    JOIN books b ON b.id = t.book_id
    JOIN users own ON own.id = b.owner_id
    JOIN users req_u ON req_u.id = t.requester_id
    LEFT JOIN books ob ON ob.id = t.offered_book_id
    ORDER BY t.created_at DESC, t.id DESC`
  );

  const headers = [
    'transaction_id',
    'type',
    'status',
    'book_title',
    'book_author',
    'category',
    'condition',
    'owner_name',
    'requester_name',
    'offered_book_title',
    'due_date',
    'returned_at',
    'notes',
    'created_at'
  ];

  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCsvCell(row[h])).join(','));
  }

  await writeAudit(req.user.id, 'CSV_EXPORTED', 'system', null, `Exported ${rows.length} transaction records to CSV.`);

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="transactions.csv"');
  return res.status(200).send(lines.join('\r\n'));
});

// Serve static frontend
app.use(express.static(path.join(__dirname, 'public')));

// API 404 fallback
app.use('/api', (req, res) => {
  return res.status(404).json({ error: 'API endpoint not found' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err);
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body' });
  }
  return res.status(500).json({ error: 'Internal server error' });
});

async function startServer() {
  await seedDatabase();
  if (require.main === module) {
    app.listen(PORT, () => {
      console.log(
        `Community Library & Book Exchange running at http://localhost:${PORT} (${isPostgres ? 'PostgreSQL' : 'SQLite'})`
      );
    });
  }
}

app.ready = startServer();

if (require.main === module) {
  app.ready.catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = app;
