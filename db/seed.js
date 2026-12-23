require('dotenv').config();
const bcrypt = require('bcryptjs');
const { db, initDb } = require('./database');

/**
 * Idempotently seed realistic community library accounts, books, transactions, and audit logs.
 */
async function seedDatabase() {
  await initDb();

  const existingUsers = await db.get('SELECT COUNT(*) AS count FROM users');
  if (Number(existingUsers.count) > 0) {
    return false;
  }

  await db.transaction(async (tx) => {
    const librarianHash = bcrypt.hashSync('Lib@2026', 10);
    const memberHash = bcrypt.hashSync('Member@2026', 10);

    const insertUserSql = `
      INSERT INTO users (name, email, password_hash, role, neighborhood)
      VALUES (?, ?, ?, ?, ?)
    `;

    const librarianId = (
      await tx.run(insertUserSql, [
        'Meera Rao (Librarian)',
        'librarian@communitylib.local',
        librarianHash,
        'librarian',
        'Jayanagar 4th Block'
      ])
    ).lastInsertRowid;

    const arjunId = (
      await tx.run(insertUserSql, [
        'Arjun Sharma',
        'arjun@communitylib.local',
        memberHash,
        'member',
        'Indiranagar'
      ])
    ).lastInsertRowid;

    const priyaId = (
      await tx.run(insertUserSql, [
        'Priya Nair',
        'priya@communitylib.local',
        memberHash,
        'member',
        'Malleshwaram'
      ])
    ).lastInsertRowid;

    const insertBookSql = `
      INSERT INTO books (title, author, isbn, category, condition, listing_type, status, owner_id, description)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const sampleBooks = [
      {
        title: 'Operating System Concepts (10th Edition)',
        author: 'Abraham Silberschatz, Peter B. Galvin',
        isbn: '978-1119800361',
        category: 'Academic Textbooks',
        condition: 'Good',
        listing_type: 'borrow',
        status: 'AVAILABLE',
        owner_id: arjunId,
        description: 'Clean VTU semester reference copy with light pencil annotations in Chapter 3.'
      },
      {
        title: 'Introduction to Algorithms (CLRS)',
        author: 'Thomas H. Cormen',
        isbn: '978-0262046305',
        category: 'Academic Textbooks',
        condition: 'Fair',
        listing_type: 'borrow',
        status: 'ACTIVE_LOAN',
        owner_id: librarianId,
        description: 'Community library core reference copy for CS and AI students.'
      },
      {
        title: 'Malgudi Days',
        author: 'R. K. Narayan',
        isbn: '978-8185986173',
        category: 'Literature',
        condition: 'Good',
        listing_type: 'exchange',
        status: 'AVAILABLE',
        owner_id: priyaId,
        description: 'Classic Indian English short stories. Happy to exchange for other regional fiction.'
      },
      {
        title: 'Kusumabale (Kannada Edition)',
        author: 'Devanura Mahadeva',
        isbn: '978-8172861230',
        category: 'Regional Literature',
        condition: 'New',
        listing_type: 'borrow',
        status: 'REQUESTED',
        owner_id: librarianId,
        description: 'Sahitya Akademi award-winning Kannada novel available for 14-day community lending.'
      },
      {
        title: 'The Magic of Science: 100 Home Experiments',
        author: 'Dr. Arvind Gupta',
        isbn: '978-8123748912',
        category: "Children's Science",
        condition: 'Good',
        listing_type: 'donate',
        status: 'AVAILABLE',
        owner_id: priyaId,
        description: 'Free to claim for school students or community learning centers.'
      },
      {
        title: 'GATE Computer Science & IT Solved Papers',
        author: 'Made Easy Editorial',
        isbn: '978-9388137454',
        category: 'Competitive Exam Guides',
        condition: 'Fair',
        listing_type: 'donate',
        status: 'AVAILABLE',
        owner_id: arjunId,
        description: '2015-2025 solved question bank. Donating for juniors preparing for GATE.'
      },
      {
        title: 'A Brief History of Time',
        author: 'Stephen Hawking',
        isbn: '978-0553380163',
        category: "Children's Science",
        condition: 'Good',
        listing_type: 'exchange',
        status: 'AVAILABLE',
        owner_id: arjunId,
        description: 'Illustrated edition. Looking to swap for Cosmos or any astronomy book.'
      },
      {
        title: 'Database System Concepts',
        author: 'Henry F. Korth, S. Sudarshan',
        isbn: '978-0078022159',
        category: 'Academic Textbooks',
        condition: 'New',
        listing_type: 'borrow',
        status: 'AVAILABLE',
        owner_id: librarianId,
        description: '7th edition hardcover kept at the Jayanagar community shelf.'
      },
      {
        title: 'Wings of Fire: An Autobiography',
        author: 'A. P. J. Abdul Kalam',
        isbn: '978-8173711466',
        category: 'Literature',
        condition: 'Good',
        listing_type: 'donate',
        status: 'AVAILABLE',
        owner_id: librarianId,
        description: 'Inspiring biography donated by neighborhood readers for young students.'
      },
      {
        title: 'Quantitative Aptitude for Competitive Examinations',
        author: 'R. S. Aggarwal',
        isbn: '978-9352534029',
        category: 'Competitive Exam Guides',
        condition: 'Worn',
        listing_type: 'borrow',
        status: 'AVAILABLE',
        owner_id: priyaId,
        description: 'Cover slightly worn, all pages intact. Great for placement & banking prep.'
      },
      {
        title: 'Clean Code: A Handbook of Agile Software Craftsmanship',
        author: 'Robert C. Martin',
        isbn: '978-0132350884',
        category: 'Academic Textbooks',
        condition: 'Good',
        listing_type: 'exchange',
        status: 'AVAILABLE',
        owner_id: arjunId,
        description: 'Open to exchanging for Designing Data-Intensive Applications or Refactoring.'
      },
      {
        title: 'The Illustrated Encyclopedia of Space & Astronomy',
        author: 'Giles Sparrow',
        isbn: '978-1786750242',
        category: "Children's Science",
        condition: 'New',
        listing_type: 'borrow',
        status: 'AVAILABLE',
        owner_id: librarianId,
        description: 'Large-format visual guide suitable for middle & high school science clubs.'
      }
    ];

    const bookIds = {};
    for (const book of sampleBooks) {
      const res = await tx.run(insertBookSql, [
        book.title,
        book.author,
        book.isbn,
        book.category,
        book.condition,
        book.listing_type,
        book.status,
        book.owner_id,
        book.description
      ]);
      bookIds[book.title] = res.lastInsertRowid;
    }

    const insertTxSql = `
      INSERT INTO transactions (book_id, requester_id, type, offered_book_id, status, due_date, returned_at, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const now = new Date();
    const daysFromNow = (days) => new Date(now.getTime() + days * 86400000).toISOString();

    const pendingTxId = (
      await tx.run(insertTxSql, [
        bookIds['Kusumabale (Kannada Edition)'],
        arjunId,
        'borrow',
        null,
        'PENDING',
        null,
        null,
        'Would love to read this over the weekend for our neighborhood book club.'
      ])
    ).lastInsertRowid;

    const activeTxId = (
      await tx.run(insertTxSql, [
        bookIds['Introduction to Algorithms (CLRS)'],
        priyaId,
        'borrow',
        null,
        'APPROVED',
        daysFromNow(10),
        null,
        'Approved for 14-day semester exam preparation.'
      ])
    ).lastInsertRowid;

    const returnedTxId = (
      await tx.run(insertTxSql, [
        bookIds['Operating System Concepts (10th Edition)'],
        priyaId,
        'borrow',
        null,
        'RETURNED',
        daysFromNow(-4),
        daysFromNow(-5),
        'Returned in Good condition on schedule.'
      ])
    ).lastInsertRowid;

    const insertAuditSql = `
      INSERT INTO audit_logs (actor_id, action, target_type, target_id, details)
      VALUES (?, ?, ?, ?, ?)
    `;

    await tx.run(insertAuditSql, [
      librarianId,
      'SEED_INITIALIZED',
      'system',
      null,
      'Initial demo users and 12 community books seeded.'
    ]);
    await tx.run(insertAuditSql, [
      arjunId,
      'REQUEST_CREATED',
      'transaction',
      pendingTxId,
      'Borrow request created for "Kusumabale (Kannada Edition)".'
    ]);
    await tx.run(insertAuditSql, [
      librarianId,
      'REQUEST_APPROVED',
      'transaction',
      activeTxId,
      'Borrow request approved for "Introduction to Algorithms (CLRS)".'
    ]);
    await tx.run(insertAuditSql, [
      librarianId,
      'BOOK_RETURNED',
      'transaction',
      returnedTxId,
      'Marked "Operating System Concepts (10th Edition)" as returned.'
    ]);
  });

  return true;
}

if (require.main === module) {
  seedDatabase()
    .then((seeded) => {
      console.log(seeded ? 'Database seeded successfully.' : 'Database already contains data; skipped seeding.');
      return db.close();
    })
    .catch((err) => {
      console.error('Seed error:', err);
      process.exit(1);
    });
}

module.exports = { seedDatabase };
