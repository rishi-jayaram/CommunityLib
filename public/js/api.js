const TOKEN_KEY = 'community_lib_token';
const USER_KEY = 'community_lib_user';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser() {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function setAuthSession(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuthSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function getCategoryIcon(category) {
  const c = (category || '').toLowerCase();
  if (c.includes('science')) return '🔬';
  if (c.includes('exam') || c.includes('competitive')) return '🎯';
  if (c.includes('literature')) return '📖';
  if (c.includes('academic') || c.includes('textbook')) return '🎓';
  return '📚';
}

export function statusPillHtml(status) {
  const label = (status || '').replace('_', ' ');
  return `<span class="pill status-${escapeHtml(status)}">${escapeHtml(label)}</span>`;
}

export function listingLabel(type) {
  if (type === 'donate') return 'Donate (Free)';
  if (type === 'exchange') return 'Exchange';
  return 'Borrow';
}

/**
 * Shared fetch wrapper attaching JWT token and surfacing JSON errors.
 */
export async function apiFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  const token = getToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, { ...options, headers });

  if (res.status === 401 && !options.skipAuthRedirect) {
    clearAuthSession();
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = await res.json();
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  if (!res.ok) {
    const text = await res.text();
    const err = new Error(text || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }

  return res;
}

/**
 * Refresh logged-in user from /api/auth/me if token exists.
 */
export async function syncCurrentUser() {
  const token = getToken();
  if (!token) return null;
  try {
    const data = await apiFetch('/api/auth/me');
    localStorage.setItem(USER_KEY, JSON.stringify(data.user));
    return data.user;
  } catch {
    clearAuthSession();
    return null;
  }
}

/**
 * Render consistent top navigation bar across all pages.
 */
export function renderNavbar(activePage) {
  const mount = document.getElementById('navbar');
  if (!mount) return;

  const user = getStoredUser();
  const isLibrarian = user && user.role === 'librarian';

  mount.innerHTML = `
    <header class="topbar">
      <div class="topbar-inner">
        <a href="/index.html" class="brand">
          <span class="brand-mark" aria-hidden="true">📚</span>
          <span>
            <span class="brand-title">CommunityLib</span>
            <span class="brand-sub">Digital Public Library &amp; Book Exchange</span>
          </span>
        </a>

        <nav class="nav-links" aria-label="Main navigation">
          <a href="/index.html" class="nav-link ${activePage === 'catalog' ? 'active' : ''}">Catalog</a>
          <a href="/add-book.html" class="nav-link ${activePage === 'add-book' ? 'active' : ''}">Donate / List Book</a>
          <a href="/my-books.html" class="nav-link ${activePage === 'my-books' ? 'active' : ''}">My Activity</a>
          ${
            isLibrarian
              ? `<a href="/admin.html" class="nav-link ${activePage === 'admin' ? 'active' : ''}">Librarian Dashboard</a>`
              : ''
          }
        </nav>

        <div class="nav-user">
          <button id="themeToggle" type="button" class="theme-toggle" aria-label="Color theme: Device" title="Color theme: Device">
            <span class="theme-toggle-icon" aria-hidden="true">◐</span>
            <span class="theme-toggle-label">Device</span>
          </button>
          ${
            user
              ? `
                <span class="nav-user-name">${escapeHtml(user.name)}</span>
                <span class="role-badge ${isLibrarian ? 'role-librarian' : 'role-member'}">
                  ${escapeHtml(user.role)}
                </span>
                <button id="logoutBtn" type="button" class="btn btn-nav-outline">Logout</button>
              `
              : `<a href="/login.html" class="btn btn-nav-outline"><span class="nav-auth-full">Sign In / Register</span><span class="nav-auth-compact">Sign In</span></a>`
          }
        </div>
      </div>
    </header>
  `;

  const logoutBtn = document.getElementById('logoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      clearAuthSession();
      window.location.href = '/login.html';
    });
  }

  const themeToggle = document.getElementById('themeToggle');
  const themeModes = ['system', 'dark', 'light'];
  const themeLabels = { system: 'Device', dark: 'Dark', light: 'Light' };
  const themeIcons = { system: '◐', dark: '☾', light: '☀' };

  function applyTheme(preference) {
    const normalized = themeModes.includes(preference) ? preference : 'system';
    const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    const resolved = normalized === 'system' ? (systemDark ? 'dark' : 'light') : normalized;
    document.documentElement.dataset.themePreference = normalized;
    document.documentElement.dataset.theme = resolved;
    const label = themeLabels[normalized];
    themeToggle.querySelector('.theme-toggle-icon').textContent = themeIcons[normalized];
    themeToggle.querySelector('.theme-toggle-label').textContent = label;
    themeToggle.setAttribute('aria-label', `Color theme: ${label}. Activate to change.`);
    themeToggle.title = `Color theme: ${label}`;
  }

  let currentPreference = 'system';
  try {
    currentPreference = localStorage.getItem('communitylib_theme') || 'system';
  } catch {}
  applyTheme(currentPreference);

  themeToggle.addEventListener('click', () => {
    const current = themeModes.includes(currentPreference) ? currentPreference : 'system';
    currentPreference = themeModes[(themeModes.indexOf(current) + 1) % themeModes.length];
    try {
      localStorage.setItem('communitylib_theme', currentPreference);
    } catch {}
    applyTheme(currentPreference);
  });

  const systemTheme = window.matchMedia?.('(prefers-color-scheme: dark)');
  systemTheme?.addEventListener?.('change', () => {
    if (currentPreference === 'system') applyTheme('system');
  });
}
