import { apiFetch, getStoredUser, renderNavbar, syncCurrentUser } from './api.js';
import { showToast } from './effects.js';

await syncCurrentUser();
renderNavbar('add-book');

const currentUser = getStoredUser();
const addBookAlert = document.getElementById('addBookAlert');
const addBookForm = document.getElementById('addBookForm');
const submitBookBtn = document.getElementById('submitBookBtn');

if (!currentUser) {
  addBookAlert.innerHTML = 'Please <a href="/login.html" class="underline font-semibold">sign in</a> to donate or list a book.';
  addBookAlert.className = 'alert alert-info';
  submitBookBtn.disabled = true;
}

addBookForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  addBookAlert.className = 'alert hidden';

  const payload = {
    title: document.getElementById('bookTitle').value.trim(),
    author: document.getElementById('bookAuthor').value.trim(),
    category: document.getElementById('bookCategory').value,
    isbn: document.getElementById('bookIsbn').value.trim(),
    condition: document.getElementById('bookCondition').value,
    listing_type: document.getElementById('bookListingType').value,
    description: document.getElementById('bookDescription').value.trim()
  };

  try {
    submitBookBtn.disabled = true;
    await apiFetch('/api/books', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    addBookAlert.textContent = 'Book published to the community catalog! Redirecting...';
    addBookAlert.className = 'alert alert-success';
    showToast('Book published to the community catalog!');
    setTimeout(() => {
      window.location.href = '/index.html';
    }, 1000);
  } catch (err) {
    addBookAlert.textContent = err.message;
    addBookAlert.className = 'alert alert-error';
    submitBookBtn.disabled = false;
  }
});
