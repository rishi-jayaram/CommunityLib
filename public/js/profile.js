import { apiFetch, getToken, renderNavbar, setAuthSession, syncCurrentUser } from './api.js';
import { showToast } from './effects.js';

if (!getToken()) window.location.replace('/login.html');

const user = await syncCurrentUser();
if (!user) window.location.replace('/login.html');
else {
  renderNavbar('profile');

  const profileForm = document.getElementById('profileForm');
  const passwordForm = document.getElementById('passwordForm');
  const avatar = document.getElementById('profileAvatar');
  const bioInput = document.getElementById('profileBio');

  function setAlert(element, message, type = 'success') {
    element.textContent = message;
    element.className = `alert alert-${type}`;
  }

  function paintAvatar(url, name) {
    avatar.replaceChildren();
    if (url) {
      const image = document.createElement('img');
      image.src = url;
      image.alt = `${name || 'Your'} profile photo`;
      image.referrerPolicy = 'no-referrer';
      image.addEventListener('error', () => {
        avatar.textContent = (name || 'CL').trim().charAt(0).toUpperCase() || 'CL';
      }, { once: true });
      avatar.appendChild(image);
    } else {
      avatar.textContent = (name || 'CL').trim().charAt(0).toUpperCase() || 'CL';
    }
  }

  function fillProfile(profile) {
    document.getElementById('profileName').value = profile.name || '';
    document.getElementById('profileEmail').value = profile.email || '';
    document.getElementById('profileNeighborhood').value = profile.neighborhood || '';
    bioInput.value = profile.bio || '';
    document.getElementById('profilePhotoUrl').value = profile.profile_photo_url || '';
    document.getElementById('profileDisplayName').textContent = profile.name || 'Your profile';
    document.getElementById('profileDisplayEmail').textContent = profile.email || '';
    document.getElementById('bioCount').textContent = `${bioInput.value.length} / 500`;
    paintAvatar(profile.profile_photo_url, profile.name);
  }

  fillProfile(user);
  bioInput.addEventListener('input', () => {
    document.getElementById('bioCount').textContent = `${bioInput.value.length} / 500`;
  });
  document.getElementById('profilePhotoUrl').addEventListener('input', (event) => {
    paintAvatar(event.target.value.trim(), document.getElementById('profileName').value);
  });
  document.getElementById('profileName').addEventListener('input', (event) => {
    document.getElementById('profileDisplayName').textContent = event.target.value || 'Your profile';
    if (!document.getElementById('profilePhotoUrl').value.trim()) paintAvatar('', event.target.value);
  });

  profileForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = document.getElementById('saveProfileBtn');
    button.disabled = true;
    button.textContent = 'Saving…';
    try {
      const data = await apiFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name: document.getElementById('profileName').value,
          email: document.getElementById('profileEmail').value,
          neighborhood: document.getElementById('profileNeighborhood').value,
          bio: bioInput.value,
          profile_photo_url: document.getElementById('profilePhotoUrl').value
        })
      });
      const token = getToken();
      setAuthSession(token, data.user);
      fillProfile(data.user);
      setAlert(document.getElementById('profileAlert'), 'Your profile has been saved.');
      showToast('Profile updated');
    } catch (error) {
      setAlert(document.getElementById('profileAlert'), error.message, 'error');
    } finally {
      button.disabled = false;
      button.textContent = 'Save profile';
    }
  });

  passwordForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const current = document.getElementById('currentPassword').value;
    const next = document.getElementById('newPassword').value;
    const confirm = document.getElementById('confirmPassword').value;
    const alert = document.getElementById('passwordAlert');
    if (next !== confirm) {
      setAlert(alert, 'The new passwords do not match.', 'error');
      return;
    }
    const button = document.getElementById('savePasswordBtn');
    button.disabled = true;
    button.textContent = 'Updating…';
    try {
      const data = await apiFetch('/api/auth/password', {
        method: 'PUT',
        body: JSON.stringify({ current_password: current, new_password: next })
      });
      passwordForm.reset();
      setAlert(alert, data.message);
      showToast('Password updated');
    } catch (error) {
      setAlert(alert, error.message, 'error');
    } finally {
      button.disabled = false;
      button.textContent = 'Update password';
    }
  });
}
