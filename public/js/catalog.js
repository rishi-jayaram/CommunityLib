import {
  apiFetch,
  escapeHtml,
  getCategoryIcon,
  getStoredUser,
  listingLabel,
  renderNavbar,
  statusPillHtml,
  syncCurrentUser
} from './api.js';
import { showSkeletons, showToast } from './effects.js';

await syncCurrentUser();
renderNavbar('catalog');

let currentUser = getStoredUser();
let activeType = '';
let selectedBook = null;
let allBooks = [];

const searchInput = document.getElementById('searchInput');
const categoryFilter = document.getElementById('categoryFilter');
const availableOnlyToggle = document.getElementById('availableOnlyToggle');
const typeButtons = document.querySelectorAll('#typeFilterGroup .filter-pill');
const booksGrid = document.getElementById('booksGrid');
const emptyState = document.getElementById('emptyState');
const catalogAlert = document.getElementById('catalogAlert');

const requestModal = document.getElementById('requestModal');
const modalTitle = document.getElementById('modalTitle');
const modalBookMeta = document.getElementById('modalBookMeta');
const modalAlert = document.getElementById('modalAlert');
const requestForm = document.getElementById('requestForm');
const exchangeBookField = document.getElementById('exchangeBookField');
const offeredBookSelect = document.getElementById('offeredBookSelect');
const noExchangeBooksHint = document.getElementById('noExchangeBooksHint');
const requestNotes = document.getElementById('requestNotes');
const submitRequestBtn = document.getElementById('submitRequestBtn');

function showCatalogAlert(msg, type = 'success') {
  showToast(msg, type);
}

function actionLabelForType(listingType) {
  if (listingType === 'donate') return 'Claim Donation';
  if (listingType === 'exchange') return 'Offer Exchange';
  return 'Request Borrow';
}

function renderBooks(books) {
  if (!books.length) {
    booksGrid.innerHTML = '';
    emptyState.classList.remove('hidden');
    return;
  }

  emptyState.classList.add('hidden');
  booksGrid.innerHTML = books
    .map((book) => {
      const isOwner = currentUser && Number(currentUser.id) === Number(book.owner_id);
      const isAvailable = book.status === 'AVAILABLE';

      let actionHtml = '';
      if (isOwner) {
        actionHtml = `<span class="text-xs font-semibold text-slate-500">Your Listing</span>`;
      } else if (!isAvailable) {
        actionHtml = `<button type="button" class="btn btn-secondary text-xs" disabled>Unavailable</button>`;
      } else if (!currentUser) {
        actionHtml = `<a href="/login.html" class="btn btn-secondary text-xs">Sign in to ${escapeHtml(actionLabelForType(book.listing_type))}</a>`;
      } else {
        actionHtml = `<button type="button" class="btn btn-primary text-xs request-btn" data-book-id="${book.id}">${escapeHtml(actionLabelForType(book.listing_type))}</button>`;
      }

      return `
        <article class="card flex flex-col justify-between overflow-hidden">
          <div>
            <div class="book-cover type-${escapeHtml(book.listing_type)}">
              <div class="flex items-center gap-2">
                <span class="category-mark" aria-hidden="true">${getCategoryIcon(book.category)}</span>
                <span class="text-xs font-medium text-slate-100">${escapeHtml(book.category)}</span>
              </div>
              <span class="type-badge">${escapeHtml(listingLabel(book.listing_type))}</span>
            </div>

            <div class="p-4 space-y-2">
              <div class="flex items-start justify-between gap-2">
                <h3 class="font-bold text-slate-900 text-base leading-snug">${escapeHtml(book.title)}</h3>
                ${statusPillHtml(book.status)}
              </div>
              <p class="text-sm text-slate-600">by ${escapeHtml(book.author)}</p>
              ${
                book.description
                  ? `<p class="text-xs text-slate-500 line-clamp-2">${escapeHtml(book.description)}</p>`
                  : ''
              }
              <div class="pt-2 text-xs text-slate-600 space-y-1">
                <div><strong>Condition:</strong> ${escapeHtml(book.condition)}</div>
                <div><strong>Owner:</strong> ${escapeHtml(book.owner_name)}</div>
                <div><strong>Location:</strong> ${escapeHtml(book.owner_neighborhood || 'Community')}</div>
                ${book.isbn ? `<div><strong>ISBN:</strong> ${escapeHtml(book.isbn)}</div>` : ''}
              </div>
            </div>
          </div>

          <div class="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
            <span class="text-xs text-slate-500">#${book.id}</span>
            ${actionHtml}
          </div>
        </article>
      `;
    })
    .join('');

  document.querySelectorAll('.request-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.dataset.bookId);
      const book = allBooks.find((b) => Number(b.id) === id);
      if (book) openRequestModal(book);
    });
  });
}

async function loadBooks() {
  if (!booksGrid.querySelector('.card')) {
    showSkeletons(booksGrid, 6);
  }
  const params = new URLSearchParams();
  const q = searchInput.value.trim();
  const category = categoryFilter.value;
  if (q) params.set('q', q);
  if (activeType) params.set('type', activeType);
  if (category) params.set('category', category);
  if (availableOnlyToggle.checked) params.set('status', 'AVAILABLE');

  try {
    const query = params.toString();
    const data = await apiFetch(`/api/books${query ? `?${query}` : ''}`);
    allBooks = data.books || [];
    renderBooks(allBooks);
  } catch (err) {
    booksGrid.innerHTML = '';
    showCatalogAlert(err.message, 'error');
  }
}

async function openRequestModal(book) {
  selectedBook = book;
  modalAlert.className = 'alert hidden';
  requestNotes.value = '';
  modalTitle.textContent = actionLabelForType(book.listing_type);
  modalBookMeta.textContent = `${book.title} — ${book.author} (${book.owner_neighborhood || 'Community'})`;
  submitRequestBtn.disabled = false;

  if (book.listing_type === 'exchange') {
    exchangeBookField.classList.remove('hidden');
    offeredBookSelect.innerHTML = '<option value="">Loading your available books...</option>';
    try {
      const mine = await apiFetch(
        `/api/books?mine=true&owner_id=${encodeURIComponent(currentUser.id)}&status=AVAILABLE`
      );
      const myBooks = (mine.books || []).filter((b) => Number(b.id) !== Number(book.id));
      if (!myBooks.length) {
        offeredBookSelect.innerHTML = '<option value="">No available books to offer</option>';
        noExchangeBooksHint.classList.remove('hidden');
        submitRequestBtn.disabled = true;
      } else {
        noExchangeBooksHint.classList.add('hidden');
        offeredBookSelect.innerHTML = myBooks
          .map(
            (b) =>
              `<option value="${b.id}">${escapeHtml(b.title)} (${escapeHtml(b.condition)})</option>`
          )
          .join('');
      }
    } catch (err) {
      modalAlert.textContent = err.message;
      modalAlert.className = 'alert alert-error';
    }
  } else {
    exchangeBookField.classList.add('hidden');
    noExchangeBooksHint.classList.add('hidden');
  }

  requestModal.classList.remove('hidden');
}

function closeModal() {
  selectedBook = null;
  requestModal.classList.add('hidden');
}

document.getElementById('closeModalBtn').addEventListener('click', closeModal);
document.getElementById('cancelModalBtn').addEventListener('click', closeModal);

requestForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!selectedBook) return;
  modalAlert.className = 'alert hidden';

  const type =
    selectedBook.listing_type === 'donate'
      ? 'donation_claim'
      : selectedBook.listing_type === 'exchange'
        ? 'exchange'
        : 'borrow';

  const payload = {
    book_id: selectedBook.id,
    type,
    notes: requestNotes.value.trim()
  };

  if (type === 'exchange') {
    const offeredId = Number(offeredBookSelect.value);
    if (!offeredId) {
      modalAlert.textContent = 'Please select one of your available books to offer in exchange.';
      modalAlert.className = 'alert alert-error';
      return;
    }
    payload.offered_book_id = offeredId;
  }

  try {
    await apiFetch('/api/transactions', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    const bookTitle = selectedBook.title;
    closeModal();
    showCatalogAlert(`Request submitted for "${bookTitle}". Track it in My Activity.`);
    await loadBooks();
  } catch (err) {
    modalAlert.textContent = err.message;
    modalAlert.className = 'alert alert-error';
  }
});

let searchTimer = null;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadBooks, 200);
});
categoryFilter.addEventListener('change', loadBooks);
availableOnlyToggle.addEventListener('change', loadBooks);

typeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    typeButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeType = btn.dataset.type;
    loadBooks();
  });
});

document.getElementById('clearFiltersBtn')?.addEventListener('click', () => {
  searchInput.value = '';
  categoryFilter.value = '';
  availableOnlyToggle.checked = false;
  activeType = '';
  typeButtons.forEach((b) => b.classList.toggle('active', b.dataset.type === ''));
  loadBooks();
});

loadBooks();
