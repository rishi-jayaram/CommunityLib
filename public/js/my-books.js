import {
  apiFetch,
  escapeHtml,
  formatDate,
  getStoredUser,
  listingLabel,
  renderNavbar,
  statusPillHtml,
  syncCurrentUser
} from './api.js';
import { showToast } from './effects.js';

await syncCurrentUser();
renderNavbar('my-books');

const currentUser = getStoredUser();
const activityAlert = document.getElementById('activityAlert');
const panelIncoming = document.getElementById('panelIncoming');
const panelOutgoing = document.getElementById('panelOutgoing');
const panelMyBooks = document.getElementById('panelMyBooks');
const tabButtons = document.querySelectorAll('.tab-btn');

const returnModal = document.getElementById('returnModal');
const returnBookLabel = document.getElementById('returnBookLabel');
const returnCondition = document.getElementById('returnCondition');
const returnNotes = document.getElementById('returnNotes');
const returnForm = document.getElementById('returnForm');

let activeReturnTxId = null;

function showAlert(msg, type = 'success') {
  if (type === 'success') {
    showToast(msg, 'success');
    return;
  }
  activityAlert.textContent = msg;
  activityAlert.className = `alert ${type === 'error' ? 'alert-error' : 'alert-info'}`;
}

function renderIncoming(items) {
  if (!items.length) {
    panelIncoming.innerHTML = '<p class="text-sm text-slate-500 py-6 text-center">No incoming requests for your books yet.</p>';
    return;
  }

  panelIncoming.innerHTML = `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Book</th>
            <th>Requester</th>
            <th>Type</th>
            <th>Status</th>
            <th>Due / Notes</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${items
            .map((tx) => {
              let actions = '<span class="text-xs text-slate-400">Completed</span>';
              if (tx.status === 'PENDING') {
                actions = `
                  <div class="flex flex-wrap gap-1.5">
                    <button type="button" class="btn btn-success text-xs py-1 px-2.5 decide-btn" data-id="${tx.id}" data-decision="APPROVE">Approve</button>
                    <button type="button" class="btn btn-danger text-xs py-1 px-2.5 decide-btn" data-id="${tx.id}" data-decision="REJECT">Reject</button>
                  </div>
                `;
              } else if (tx.status === 'APPROVED' && tx.type === 'borrow') {
                actions = `
                  <button
                    type="button"
                    class="btn btn-primary text-xs py-1 px-2.5 return-btn"
                    data-id="${tx.id}"
                    data-title="${escapeHtml(tx.book_title)}"
                    data-condition="${escapeHtml(tx.book_condition || 'Good')}"
                  >
                    Mark Returned
                  </button>
                `;
              }

              return `
                <tr>
                  <td>
                    <div class="font-semibold text-slate-900">${escapeHtml(tx.book_title)}</div>
                    <div class="text-xs text-slate-500">${escapeHtml(tx.book_author)}</div>
                    ${
                      tx.offered_book_title
                        ? `<div class="text-xs text-indigo-700 mt-1">Offered in swap: <strong>${escapeHtml(tx.offered_book_title)}</strong></div>`
                        : ''
                    }
                  </td>
                  <td>
                    <div>${escapeHtml(tx.requester_name)}</div>
                    <div class="text-xs text-slate-500">${escapeHtml(tx.requester_neighborhood || 'Community')}</div>
                  </td>
                  <td><span class="text-xs font-semibold uppercase">${escapeHtml(tx.type.replace('_', ' '))}</span></td>
                  <td>${statusPillHtml(tx.status)}</td>
                  <td class="text-xs text-slate-600">
                    ${tx.due_date ? `<div><strong>Due:</strong> ${escapeHtml(formatDate(tx.due_date))}</div>` : ''}
                    ${tx.notes ? `<div>${escapeHtml(tx.notes)}</div>` : ''}
                  </td>
                  <td>${actions}</td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  panelIncoming.querySelectorAll('.decide-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const decision = btn.dataset.decision;
      try {
        await apiFetch(`/api/transactions/${id}/decision`, {
          method: 'PATCH',
          body: JSON.stringify({ decision, due_days: 14 })
        });
        showAlert(`Request ${decision === 'APPROVE' ? 'approved' : 'rejected'} successfully.`);
        await loadAll();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });
  });

  panelIncoming.querySelectorAll('.return-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeReturnTxId = btn.dataset.id;
      returnBookLabel.textContent = `Book: ${btn.dataset.title}`;
      returnCondition.value = btn.dataset.condition || 'Good';
      returnNotes.value = '';
      returnModal.classList.remove('hidden');
    });
  });
}

function renderOutgoing(items) {
  if (!items.length) {
    panelOutgoing.innerHTML = '<p class="text-sm text-slate-500 py-6 text-center">You have not requested any books yet.</p>';
    return;
  }

  panelOutgoing.innerHTML = `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Book</th>
            <th>Owner</th>
            <th>Type</th>
            <th>Status</th>
            <th>Due / Returned</th>
          </tr>
        </thead>
        <tbody>
          ${items
            .map((tx) => {
              const isOverdue =
                tx.status === 'APPROVED' &&
                tx.type === 'borrow' &&
                tx.due_date &&
                new Date(tx.due_date) < new Date();
              return `
                <tr>
                  <td>
                    <div class="font-semibold text-slate-900">${escapeHtml(tx.book_title)}</div>
                    <div class="text-xs text-slate-500">${escapeHtml(tx.book_author)}</div>
                    ${
                      tx.offered_book_title
                        ? `<div class="text-xs text-indigo-700 mt-1">Your offer: <strong>${escapeHtml(tx.offered_book_title)}</strong></div>`
                        : ''
                    }
                  </td>
                  <td>
                    <div>${escapeHtml(tx.owner_name)}</div>
                    <div class="text-xs text-slate-500">${escapeHtml(tx.owner_neighborhood || 'Community')}</div>
                  </td>
                  <td><span class="text-xs font-semibold uppercase">${escapeHtml(tx.type.replace('_', ' '))}</span></td>
                  <td>
                    ${statusPillHtml(tx.status)}
                    ${isOverdue ? '<span class="pill status-REJECTED ml-1">OVERDUE</span>' : ''}
                  </td>
                  <td class="text-xs text-slate-600">
                    ${tx.due_date ? `<div><strong>Due:</strong> ${escapeHtml(formatDate(tx.due_date))}</div>` : ''}
                    ${tx.returned_at ? `<div><strong>Returned:</strong> ${escapeHtml(formatDate(tx.returned_at))}</div>` : ''}
                    ${tx.notes ? `<div>${escapeHtml(tx.notes)}</div>` : ''}
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderMyBooks(books) {
  if (!books.length) {
    panelMyBooks.innerHTML = '<p class="text-sm text-slate-500 py-6 text-center">You have not listed any books yet.</p>';
    return;
  }

  panelMyBooks.innerHTML = `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Title &amp; Author</th>
            <th>Category</th>
            <th>Listing Type</th>
            <th>Condition</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${books
            .map(
              (b) => `
              <tr>
                <td>
                  <div class="font-semibold text-slate-900">${escapeHtml(b.title)}</div>
                  <div class="text-xs text-slate-500">${escapeHtml(b.author)}</div>
                </td>
                <td class="text-xs">${escapeHtml(b.category)}</td>
                <td class="text-xs font-semibold">${escapeHtml(listingLabel(b.listing_type))}</td>
                <td class="text-xs">${escapeHtml(b.condition)}</td>
                <td>${statusPillHtml(b.status)}</td>
                <td>
                  ${
                    b.status === 'AVAILABLE'
                      ? `<button type="button" class="btn btn-danger text-xs py-1 px-2.5 delete-book-btn" data-id="${b.id}" data-title="${escapeHtml(b.title)}">Delete</button>`
                      : '<span class="text-xs text-slate-400">Locked</span>'
                  }
                </td>
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  panelMyBooks.querySelectorAll('.delete-book-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      const title = btn.dataset.title;
      try {
        await apiFetch(`/api/books/${id}`, { method: 'DELETE' });
        showAlert(`Deleted "${title}".`);
        await loadAll();
      } catch (err) {
        showAlert(err.message, 'error');
      }
    });
  });
}

async function loadAll() {
  if (!currentUser) {
    activityAlert.innerHTML = 'Please <a href="/login.html" class="underline font-semibold">sign in</a> to view your requests and listed books.';
    activityAlert.className = 'alert alert-info';
    return;
  }

  try {
    const [txData, booksData] = await Promise.all([
      apiFetch('/api/transactions/my'),
      apiFetch(`/api/books?mine=true&owner_id=${encodeURIComponent(currentUser.id)}`)
    ]);
    renderIncoming(txData.incoming || []);
    renderOutgoing(txData.outgoing || []);
    renderMyBooks(booksData.books || []);
  } catch (err) {
    showAlert(err.message, 'error');
  }
}

tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    tabButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.tab;
    panelIncoming.classList.toggle('hidden', tab !== 'incoming');
    panelOutgoing.classList.toggle('hidden', tab !== 'outgoing');
    panelMyBooks.classList.toggle('hidden', tab !== 'mybooks');
  });
});

function closeReturnModal() {
  activeReturnTxId = null;
  returnModal.classList.add('hidden');
}

document.getElementById('closeReturnModalBtn').addEventListener('click', closeReturnModal);
document.getElementById('cancelReturnBtn').addEventListener('click', closeReturnModal);

returnForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!activeReturnTxId) return;
  try {
    await apiFetch(`/api/transactions/${activeReturnTxId}/return`, {
      method: 'PATCH',
      body: JSON.stringify({
        condition: returnCondition.value,
        notes: returnNotes.value.trim()
      })
    });
    closeReturnModal();
    showAlert('Book marked as returned and made AVAILABLE in catalog.');
    await loadAll();
  } catch (err) {
    showAlert(err.message, 'error');
  }
});

loadAll();
