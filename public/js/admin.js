import {
  apiFetch,
  escapeHtml,
  getStoredUser,
  getToken,
  renderNavbar,
  syncCurrentUser
} from './api.js';
import { showToast } from './effects.js';

await syncCurrentUser();
renderNavbar('admin');

const currentUser = getStoredUser();
const adminAlert = document.getElementById('adminAlert');
const adminContent = document.getElementById('adminContent');
const kpiGrid = document.getElementById('kpiGrid');
const auditTableBody = document.getElementById('auditTableBody');
const exportCsvBtn = document.getElementById('exportCsvBtn');
const refreshAdminBtn = document.getElementById('refreshAdminBtn');

function showError(msg) {
  adminAlert.textContent = msg;
  adminAlert.className = 'alert alert-error';
}

function renderKpis(o) {
  const cards = [
    { label: 'Total Books', value: o.totalBooks, sub: `${o.availableBooks} available` },
    { label: 'Active Loans', value: o.activeLoans, sub: `${o.pendingRequests} pending requests` },
    { label: 'Overdue Loans', value: o.overdueLoans, sub: 'Past due date' },
    {
      label: 'Donations & Exchanges',
      value: o.completedDonations + o.completedExchanges,
      sub: `${o.completedDonations} donations • ${o.completedExchanges} swaps`
    },
    { label: 'Returned & Users', value: o.totalUsers, sub: `${o.returnedLoans} completed returns` }
  ];

  kpiGrid.innerHTML = cards
    .map(
      (c) => `
      <div class="card kpi-card p-4">
        <div class="text-xs font-semibold uppercase tracking-wide text-slate-500">${escapeHtml(c.label)}</div>
        <div class="text-3xl font-bold text-slate-900 mt-1">${escapeHtml(c.value)}</div>
        <div class="text-xs text-slate-500 mt-1">${escapeHtml(c.sub)}</div>
      </div>
    `
    )
    .join('');
}

function renderAuditLogs(logs) {
  if (!logs.length) {
    auditTableBody.innerHTML =
      '<tr><td colspan="5" class="text-center text-slate-500 py-6">No audit logs recorded yet.</td></tr>';
    return;
  }

  auditTableBody.innerHTML = logs
    .map(
      (log) => `
      <tr>
        <td class="text-xs text-slate-500 whitespace-nowrap">${escapeHtml(new Date(log.created_at).toLocaleString())}</td>
        <td class="text-xs">
          <div class="font-semibold text-slate-800">${escapeHtml(log.actor_name || 'System')}</div>
          ${log.actor_role ? `<span class="text-slate-500">${escapeHtml(log.actor_role)}</span>` : ''}
        </td>
        <td><span class="pill status-EXCHANGED">${escapeHtml(log.action)}</span></td>
        <td class="text-xs text-slate-600">${escapeHtml(log.target_type || '—')}${log.target_id ? ` #${log.target_id}` : ''}</td>
        <td class="text-xs text-slate-700">${escapeHtml(log.details || '')}</td>
      </tr>
    `
    )
    .join('');
}

async function loadDashboard() {
  if (!currentUser) {
    adminAlert.innerHTML = 'Please <a href="/login.html" class="underline font-semibold">sign in as a Librarian</a> to view this dashboard.';
    adminAlert.className = 'alert alert-info';
    exportCsvBtn.disabled = true;
    return;
  }

  if (currentUser.role !== 'librarian') {
    showError('403 Forbidden: This dashboard is restricted to Librarian accounts.');
    exportCsvBtn.disabled = true;
    return;
  }

  try {
    const [overviewData, auditData] = await Promise.all([
      apiFetch('/api/admin/overview'),
      apiFetch('/api/admin/audit-logs')
    ]);
    renderKpis(overviewData.overview);
    renderAuditLogs(auditData.logs || []);
    adminContent.classList.remove('hidden');
  } catch (err) {
    showError(err.message);
  }
}

exportCsvBtn.addEventListener('click', async () => {
  try {
    const token = getToken();
    const res = await fetch('/api/admin/export-csv', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      throw new Error(`CSV export failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'transactions.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Transactions CSV downloaded.');
    await loadDashboard();
  } catch (err) {
    showError(err.message);
  }
});

refreshAdminBtn.addEventListener('click', loadDashboard);

loadDashboard();
