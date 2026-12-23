require('dotenv').config();

const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const bcrypt = require('bcryptjs');

const { db } = require('./db/database');
const { seedDatabase } = require('./db/seed');
const { signToken, requireAuth, requireRole } = require('./middleware/auth');

// Ensure schema exists and demo data is seeded idempotently on startup
seedDatabase();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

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
        imgSrc: ["'self'", 'data:']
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

function writeAudit(actorId, action, targetType, targetId, details) {
  db.prepare(`
    INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
    VALUES (?, ?, ?, ?, ?)
  `).run(actorId ?? null, action, targetType ?? null, targetId ?? null, details ?? null);
}

function sanitizeUser(userRow) {
  if (!userRow) return null;
  return {
    id: userRow.id,
    name: userRow.name,
    email: userRow.email,
    role: userRow.role,
    neighborhood: userRow.neighborhood,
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
// Auth Routes
// =======================

app.post('/api/auth/register', authLimiter, (req, res) => {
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

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const result = db.prepare(`
    INSERT INTO users (name, email, password_hash, role, neighborhood)
    VALUES (?, ?, ?, 'member', ?)
  `).run(name, email, passwordHash, neighborhood || null);

  const user = db
    .prepare('SELECT id, name, email, role, neighborhood, created_at FROM users WHERE id = ?')
    .get(result.lastInsertRowid);

  writeAudit(user.id, 'USER_REGISTERED', 'user', user.id, `New member registered (${user.neighborhood || 'No neighborhood'}).`);
  const token = signToken(user);
  return res.status(201).json({ token, user: sanitizeUser(user) });
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  writeAudit(user.id, 'USER_LOGIN', 'user', user.id, `${user.role} signed in.`);
  const token = signToken(user);
  return res.json({ token, user: sanitizeUser(user) });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  return res.json({ user: req.user });
});

// =======================
// Books (Catalog) Routes
// =======================

app.get('/api/books', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const type = typeof req.query.type === 'string' ? req.query.type.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const mineOnly = req.query.mine === 'true';

  const clauses = [];
  const params = [];

  if (q) {
    clauses.push('(b.title LIKE ? OR b.author LIKE ? OR b.isbn LIKE ? OR b.category LIKE ?)');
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
  const rows = db.prepare(`
    SELECT
      b.id, b.title, b.author, b.isbn, b.category, b.condition,
      b.listing_type, b.status, b.owner_id, b.description, b.created_at,
      u.name AS owner_name, u.neighborhood AS owner_neighborhood
    FROM books b
    JOIN users u ON u.id = b.owner_id
    ${whereSql}
    ORDER BY b.created_at DESC, b.id DESC
  `).all(...params);

  return res.json({ books: rows });
});

app.get('/api/books/:id', (req, res) => {
  const bookId = parsePositiveInt(req.params.id);
  if (!bookId) {
    return res.status(400).json({ error: 'Invalid book ID' });
  }

  const book = db.prepare(`
    SELECT
      b.id, b.title, b.author, b.isbn, b.category, b.condition,
      b.listing_type, b.status, b.owner_id, b.description, b.created_at,
      u.name AS owner_name, u.neighborhood AS owner_neighborhood
    FROM books b
    JOIN users u ON u.id = b.owner_id
    WHERE b.id = ?
  `).get(bookId);

  if (!book) {
    return res.status(404).json({ error: 'Book not found' });
  }

  return res.json({ book });
});

app.post('/api/books', requireAuth, (req, res) => {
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

  const result = db.prepare(`
    INSERT INTO books (title, author, isbn, category, condition, listing_type, status, owner_id, description)
    VALUES (?, ?, ?, ?, ?, ?, 'AVAILABLE', ?, ?)
  `).run(title, author, isbn || null, category, condition, listingType, req.user.id, description || null);

  const created = db.prepare(`
    SELECT
      b.id, b.title, b.author, b.isbn, b.category, b.condition,
      b.listing_type, b.status, b.owner_id, b.description, b.created_at,
      u.name AS owner_name, u.neighborhood AS owner_neighborhood
    FROM books b
    JOIN users u ON u.id = b.owner_id
    WHERE b.id = ?
  `).get(result.lastInsertRowid);

  writeAudit(
    req.user.id,
    'BOOK_CREATED',
    'book',
    created.id,
    `Added "${created.title}" (${created.listing_type}).`
  );

  return res.status(201).json({ book: created });
});

app.delete('/api/books/:id', requireAuth, (req, res) => {
  const bookId = parsePositiveInt(req.params.id);
  if (!bookId) {
    return res.status(400).json({ error: 'Invalid book ID' });
  }

  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(bookId);
  if (!book) {
    return res.status(404).json({ error: 'Book not found' });
  }
  if (book.owner_id !== req.user.id && req.user.role !== 'librarian') {
    return res.status(403).json({ error: 'Only the book owner or a librarian can delete this listing' });
  }
  if (book.status !== 'AVAILABLE') {
    return res.status(409).json({ error: 'Cannot delete a book that is currently requested, loaned, or claimed' });
  }

  db.prepare('DELETE FROM books WHERE id = ?').run(bookId);
  writeAudit(req.user.id, 'BOOK_DELETED', 'book', bookId, `Deleted listing "${book.title}".`);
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

app.post('/api/transactions', requireAuth, (req, res) => {
  const bookId = parsePositiveInt(req.body?.book_id);
  const offeredBookId = req.body?.offered_book_id ? parsePositiveInt(req.body.offered_book_id) : null;
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

  if (!bookId) {
    return res.status(400).json({ error: 'Valid book_id is required' });
  }
  if (req.body?.offered_book_id && !offeredBookId) {
    return res.status(400).json({ error: 'Invalid offered_book_id' });
  }

  const createRequestTx = db.transaction(() => {
    const book = db.prepare('SELECT * FROM books WHERE id = ?').get(bookId);
    if (!book) {
      return { status: 404, body: { error: 'Book not found' } };
    }
    if (book.owner_id === req.user.id) {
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
      const offered = db.prepare('SELECT * FROM books WHERE id = ?').get(offeredBookId);
      if (!offered || offered.owner_id !== req.user.id) {
        return { status: 403, body: { error: 'Offered book must belong to you' } };
      }
      if (offered.status !== 'AVAILABLE') {
        return { status: 409, body: { error: 'Offered book must currently be AVAILABLE' } };
      }
      offeredTitle = offered.title;
    }

    const insertResult = db.prepare(`
      INSERT INTO transactions (book_id, requester_id, type, offered_book_id, status, notes)
      VALUES (?, ?, ?, ?, 'PENDING', ?)
    `).run(bookId, req.user.id, requestedType, offeredBookId, notes || null);

    db.prepare(`UPDATE books SET status = 'REQUESTED' WHERE id = ?`).run(bookId);

    const txId = insertResult.lastInsertRowid;
    const detailText = offeredTitle
      ? `Created ${requestedType} request for "${book.title}" offering "${offeredTitle}".`
      : `Created ${requestedType} request for "${book.title}".`;
    writeAudit(req.user.id, 'REQUEST_CREATED', 'transaction', txId, detailText);

    const createdTx = db.prepare('SELECT * FROM transactions WHERE id = ?').get(txId);
    return { status: 201, body: { transaction: createdTx } };
  });

  const outcome = createRequestTx();
  return res.status(outcome.status).json(outcome.body);
});

app.get('/api/transactions/my', requireAuth, (req, res) => {
  const incoming = db.prepare(`
    SELECT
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
    ORDER BY t.created_at DESC, t.id DESC
  `).all(req.user.id);

  const outgoing = db.prepare(`
    SELECT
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
    ORDER BY t.created_at DESC, t.id DESC
  `).all(req.user.id);

  return res.json({ incoming, outgoing });
});

app.patch('/api/transactions/:id/decision', requireAuth, (req, res) => {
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

  const decideTx = db.transaction(() => {
    const tx = db.prepare('SELECT * FROM transactions WHERE id = ?').get(txId);
    if (!tx) {
      return { status: 404, body: { error: 'Transaction not found' } };
    }

    const book = db.prepare('SELECT * FROM books WHERE id = ?').get(tx.book_id);
    if (!book) {
      return { status: 404, body: { error: 'Associated book not found' } };
    }
    if (book.owner_id !== req.user.id && req.user.role !== 'librarian') {
      return { status: 403, body: { error: 'Only the book owner or a librarian can decide this request' } };
    }
    if (tx.status !== 'PENDING') {
      return { status: 409, body: { error: `Transaction is already ${tx.status}` } };
    }

    if (decision === 'REJECT') {
      db.prepare(`UPDATE transactions SET status = 'REJECTED' WHERE id = ?`).run(txId);
      db.prepare(`UPDATE books SET status = 'AVAILABLE' WHERE id = ?`).run(book.id);
      writeAudit(req.user.id, 'REQUEST_REJECTED', 'transaction', txId, `Rejected ${tx.type} request for "${book.title}".`);
      const updated = db.prepare('SELECT * FROM transactions WHERE id = ?').get(txId);
      return { status: 200, body: { transaction: updated } };
    }

    // APPROVE
    if (tx.type === 'borrow') {
      const dueDateIso = new Date(Date.now() + dueDays * 86400000).toISOString();
      db.prepare(`UPDATE transactions SET status = 'APPROVED', due_date = ? WHERE id = ?`).run(dueDateIso, txId);
      db.prepare(`UPDATE books SET status = 'ACTIVE_LOAN' WHERE id = ?`).run(book.id);
      writeAudit(req.user.id, 'REQUEST_APPROVED', 'transaction', txId, `Approved borrow for "${book.title}" (due in ${dueDays} days).`);
    } else if (tx.type === 'exchange') {
      if (tx.offered_book_id) {
        const offered = db.prepare('SELECT * FROM books WHERE id = ?').get(tx.offered_book_id);
        if (!offered || offered.status !== 'AVAILABLE') {
          return { status: 409, body: { error: 'The offered book is no longer available for exchange' } };
        }
        db.prepare(`UPDATE books SET status = 'EXCHANGED' WHERE id = ?`).run(offered.id);
      }
      db.prepare(`UPDATE transactions SET status = 'APPROVED' WHERE id = ?`).run(txId);
      db.prepare(`UPDATE books SET status = 'EXCHANGED' WHERE id = ?`).run(book.id);
      writeAudit(req.user.id, 'EXCHANGE_APPROVED', 'transaction', txId, `Approved exchange for "${book.title}".`);
    } else if (tx.type === 'donation_claim') {
      db.prepare(`UPDATE transactions SET status = 'APPROVED' WHERE id = ?`).run(txId);
      db.prepare(`UPDATE books SET status = 'CLAIMED' WHERE id = ?`).run(book.id);
      writeAudit(req.user.id, 'DONATION_CLAIMED', 'transaction', txId, `Approved donation claim for "${book.title}".`);
    }

    const updated = db.prepare('SELECT * FROM transactions WHERE id = ?').get(txId);
    return { status: 200, body: { transaction: updated } };
  });

  const outcome = decideTx();
  return res.status(outcome.status).json(outcome.body);
});

app.patch('/api/transactions/:id/return', requireAuth, (req, res) => {
  const txId = parsePositiveInt(req.params.id);
  const returnedCondition = typeof req.body?.condition === 'string' ? req.body.condition.trim() : '';
  const returnNotes = typeof req.body?.notes === 'string' ? req.body.notes.trim() : '';

  if (!txId) {
    return res.status(400).json({ error: 'Invalid transaction ID' });
  }
  if (returnedCondition && !VALID_CONDITIONS.has(returnedCondition)) {
    return res.status(400).json({ error: 'Invalid returned condition' });
  }

  const returnTx = db.transaction(() => {
    const tx = db.prepare('SELECT * FROM transactions WHERE id = ?').get(txId);
    if (!tx) {
      return { status: 404, body: { error: 'Transaction not found' } };
    }

    const book = db.prepare('SELECT * FROM books WHERE id = ?').get(tx.book_id);
    if (!book) {
      return { status: 404, body: { error: 'Associated book not found' } };
    }
    if (book.owner_id !== req.user.id && req.user.role !== 'librarian') {
      return { status: 403, body: { error: 'Only the book owner or a librarian can mark this book returned' } };
    }
    if (tx.type !== 'borrow' || tx.status !== 'APPROVED') {
      return { status: 409, body: { error: 'Only an approved active borrow can be marked as returned' } };
    }

    const returnedAt = new Date().toISOString();
    const updatedNotes = returnNotes
      ? (tx.notes ? `${tx.notes} | Return: ${returnNotes}` : `Return: ${returnNotes}`)
      : tx.notes;

    db.prepare(`
      UPDATE transactions
      SET status = 'RETURNED', returned_at = ?, notes = ?
      WHERE id = ?
    `).run(returnedAt, updatedNotes || null, txId);

    const nextCondition = returnedCondition || book.condition;
    db.prepare(`
      UPDATE books
      SET status = 'AVAILABLE', condition = ?
      WHERE id = ?
    `).run(nextCondition, book.id);

    writeAudit(
      req.user.id,
      'BOOK_RETURNED',
      'transaction',
      txId,
      `Marked "${book.title}" as returned (condition: ${nextCondition}).`
    );

    const updated = db.prepare('SELECT * FROM transactions WHERE id = ?').get(txId);
    return { status: 200, body: { transaction: updated } };
  });

  const outcome = returnTx();
  return res.status(outcome.status).json(outcome.body);
});

// =======================
// Librarian / Admin Routes
// =======================

app.get('/api/admin/overview', requireAuth, requireRole('librarian'), (req, res) => {
  const totalBooks = db.prepare('SELECT COUNT(*) AS count FROM books').get().count;
  const availableBooks = db.prepare(`SELECT COUNT(*) AS count FROM books WHERE status = 'AVAILABLE'`).get().count;
  const activeLoans = db.prepare(`SELECT COUNT(*) AS count FROM books WHERE status = 'ACTIVE_LOAN'`).get().count;
  const overdueLoans = db.prepare(`
    SELECT COUNT(*) AS count
    FROM transactions
    WHERE type = 'borrow' AND status = 'APPROVED' AND due_date IS NOT NULL AND due_date < ?
  `).get(new Date().toISOString()).count;
  const completedExchanges = db.prepare(`
    SELECT COUNT(*) AS count FROM transactions WHERE type = 'exchange' AND status = 'APPROVED'
  `).get().count;
  const completedDonations = db.prepare(`
    SELECT COUNT(*) AS count FROM transactions WHERE type = 'donation_claim' AND status = 'APPROVED'
  `).get().count;
  const returnedLoans = db.prepare(`
    SELECT COUNT(*) AS count FROM transactions WHERE status = 'RETURNED'
  `).get().count;
  const pendingRequests = db.prepare(`
    SELECT COUNT(*) AS count FROM transactions WHERE status = 'PENDING'
  `).get().count;
  const totalUsers = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;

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

app.get('/api/admin/audit-logs', requireAuth, requireRole('librarian'), (req, res) => {
  const logs = db.prepare(`
    SELECT
      a.id, a.actor_id, a.action, a.target_type, a.target_id, a.details, a.created_at,
      u.name AS actor_name, u.role AS actor_role
    FROM audit_logs a
    LEFT JOIN users u ON u.id = a.actor_id
    ORDER BY a.created_at DESC, a.id DESC
    LIMIT 100
  `).all();

  return res.json({ logs });
});

app.get('/api/admin/export-csv', requireAuth, requireRole('librarian'), (req, res) => {
  const rows = db.prepare(`
    SELECT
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
    ORDER BY t.created_at DESC, t.id DESC
  `).all();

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

  writeAudit(req.user.id, 'CSV_EXPORTED', 'system', null, `Exported ${rows.length} transaction records to CSV.`);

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

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Community Library & Book Exchange running at http://localhost:${PORT}`);
  });
}

module.exports = app;
