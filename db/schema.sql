PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT CHECK(role IN ('member', 'librarian')) DEFAULT 'member',
  neighborhood TEXT,
  bio TEXT,
  profile_photo_url TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS books (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  author TEXT NOT NULL,
  isbn TEXT,
  category TEXT NOT NULL,
  condition TEXT CHECK(condition IN ('New', 'Good', 'Fair', 'Worn')) DEFAULT 'Good',
  listing_type TEXT CHECK(listing_type IN ('donate', 'borrow', 'exchange')) NOT NULL,
  status TEXT CHECK(status IN ('AVAILABLE', 'REQUESTED', 'ACTIVE_LOAN', 'EXCHANGED', 'CLAIMED')) DEFAULT 'AVAILABLE',
  owner_id INTEGER NOT NULL,
  description TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id INTEGER NOT NULL,
  requester_id INTEGER NOT NULL,
  type TEXT CHECK(type IN ('borrow', 'exchange', 'donation_claim')) NOT NULL,
  offered_book_id INTEGER,
  status TEXT CHECK(status IN ('PENDING', 'APPROVED', 'REJECTED', 'RETURNED')) DEFAULT 'PENDING',
  due_date DATETIME,
  returned_at DATETIME,
  notes TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
  FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (offered_book_id) REFERENCES books(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id INTEGER,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id INTEGER,
  details TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
