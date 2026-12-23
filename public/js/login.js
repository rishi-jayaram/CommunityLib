import { apiFetch, renderNavbar, setAuthSession, getStoredUser } from './api.js';

renderNavbar('login');

if (getStoredUser()) {
  window.location.href = '/index.html';
}

const tabLogin = document.getElementById('tabLogin');
const tabRegister = document.getElementById('tabRegister');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const authAlert = document.getElementById('authAlert');

function showAlert(message, type = 'error') {
  authAlert.textContent = message;
  authAlert.className = `alert ${type === 'success' ? 'alert-success' : 'alert-error'}`;
}

function clearAlert() {
  authAlert.className = 'alert hidden';
  authAlert.textContent = '';
}

function switchTab(mode) {
  clearAlert();
  if (mode === 'login') {
    tabLogin.classList.add('active');
    tabRegister.classList.remove('active');
    loginForm.classList.remove('hidden');
    registerForm.classList.add('hidden');
  } else {
    tabRegister.classList.add('active');
    tabLogin.classList.remove('active');
    registerForm.classList.remove('hidden');
    loginForm.classList.add('hidden');
  }
}

tabLogin.addEventListener('click', () => switchTab('login'));
tabRegister.addEventListener('click', () => switchTab('register'));

document.querySelectorAll('[data-fill-email]').forEach((btn) => {
  btn.addEventListener('click', () => {
    switchTab('login');
    document.getElementById('loginEmail').value = btn.dataset.fillEmail;
    document.getElementById('loginPassword').value = btn.dataset.fillPass;
  });
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;

  try {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      skipAuthRedirect: true,
      body: JSON.stringify({ email, password })
    });
    setAuthSession(data.token, data.user);
    window.location.href = data.user.role === 'librarian' ? '/admin.html' : '/index.html';
  } catch (err) {
    showAlert(err.message);
  }
});

registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();
  const name = document.getElementById('regName').value.trim();
  const email = document.getElementById('regEmail').value.trim();
  const neighborhood = document.getElementById('regNeighborhood').value.trim();
  const password = document.getElementById('regPassword').value;

  try {
    const data = await apiFetch('/api/auth/register', {
      method: 'POST',
      skipAuthRedirect: true,
      body: JSON.stringify({ name, email, neighborhood, password })
    });
    setAuthSession(data.token, data.user);
    window.location.href = '/index.html';
  } catch (err) {
    showAlert(err.message);
  }
});
