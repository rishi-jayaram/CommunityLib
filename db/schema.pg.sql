CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT CHECK(role IN ('member', 'librarian')) DEFAULT 'member',
  neighborhood TEXT,
  bio TEXT,
  profile_photo_url TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS books (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  isbn TEXT,
  category TEXT NOT NULL,
  condition TEXT CHECK(condition IN ('New', 'Good', 'Fair', 'Worn')) DEFAULT 'Good',
  listing_type TEXT CHECK(listing_type IN ('donate', 'borrow', 'exchange')) NOT NULL,
  status TEXT CHECK(status IN ('AVAILABLE', 'REQUESTED', 'ACTIVE_LOAN', 'EXCHANGED', 'CLAIMED')) DEFAULT 'AVAILABLE',
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS transactions (
  id SERIAL PRIMARY KEY,
  book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  requester_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT CHECK(type IN ('borrow', 'exchange', 'donation_claim')) NOT NULL,
  offered_book_id INTEGER REFERENCES books(id) ON DELETE SET NULL,
  status TEXT CHECK(status IN ('PENDING', 'APPROVED', 'REJECTED', 'RETURNED')) DEFAULT 'PENDING',
  due_date TIMESTAMPTZ,
  returned_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  actor_id INTEGER,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id INTEGER,
  details TEXT,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);
