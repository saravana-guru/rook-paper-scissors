/* ============================================================
   RPS NEON ARENA — Authentication, Dashboard, Account & Leaderboard Client
   Communicates strictly with the Node.js + Express backend (/api/*)
   Never touches Supabase keys directly or stores plain-text passwords
   ============================================================ */

(function () {
  'use strict';

  const AVATARS = [
    '🎮', '🤖', '⚡', '🔥', '👑', '🐉',
    '🚀', '💎', '🦾', '👾', '🐺', '🌟',
  ];

  const state = {
    backendOnline: false,
    supabaseConfigured: false,
    user: null,
    accountState: null,
    selectedAccAvatar: '🎮',
  };

  /* -------------------- DOM REFERENCES -------------------- */
  const el = {
    // Nav
    btnNavLeaderboard: document.getElementById('btn-nav-leaderboard'),
    btnNavAuth: document.getElementById('btn-nav-auth'),
    navAuthIcon: document.getElementById('nav-auth-icon'),
    navAuthLabel: document.getElementById('nav-auth-label'),
    btnNavLogout: document.getElementById('btn-nav-logout'),
    btnWelcomeLogin: document.getElementById('btn-welcome-login'),

    // Auth screen
    setupBanner: document.getElementById('supabase-setup-banner'),
    authHeading: document.getElementById('auth-heading'),
    authSubheading: document.getElementById('auth-subheading'),
    tabLogin: document.getElementById('tab-login'),
    tabRegister: document.getElementById('tab-register'),
    authAlert: document.getElementById('auth-alert'),
    formLogin: document.getElementById('form-login'),
    formRegister: document.getElementById('form-register'),
    formForgot: document.getElementById('form-forgot'),
    btnShowForgot: document.getElementById('btn-show-forgot'),
    btnGoRegister: document.getElementById('btn-go-register'),
    btnGoLogin: document.getElementById('btn-go-login'),
    btnForgotBack: document.getElementById('btn-forgot-back'),
    btnContinueGuest: document.getElementById('btn-continue-guest'),

    // Login inputs
    loginIdentifier: document.getElementById('login-identifier'),
    loginPassword: document.getElementById('login-password'),
    loginRemember: document.getElementById('login-remember'),
    btnLoginSubmit: document.getElementById('btn-login-submit'),

    // Register inputs
    regFullname: document.getElementById('reg-fullname'),
    regUsername: document.getElementById('reg-username'),
    regEmail: document.getElementById('reg-email'),
    regPassword: document.getElementById('reg-password'),
    regConfirm: document.getElementById('reg-confirm'),
    regTerms: document.getElementById('reg-terms'),
    regPwBar: document.getElementById('reg-pw-bar'),
    regPwHint: document.getElementById('reg-pw-hint'),
    btnRegisterSubmit: document.getElementById('btn-register-submit'),
    btnOpenTerms: document.getElementById('btn-open-terms'),

    // Forgot inputs
    forgotEmail: document.getElementById('forgot-email'),
    btnForgotSubmit: document.getElementById('btn-forgot-submit'),

    // Dashboard
    dashAvatarDisplay: document.getElementById('dash-avatar-display'),
    dashWelcome: document.getElementById('dash-welcome'),
    dashMeta: document.getElementById('dash-meta'),
    dashAvatarPicker: document.getElementById('dash-avatar-picker'),
    btnDashPlay: document.getElementById('btn-dash-play'),
    btnDashAccount: document.getElementById('btn-dash-account'),
    btnDashLeaderboard: document.getElementById('btn-dash-leaderboard'),
    btnDashLogout: document.getElementById('btn-dash-logout'),
    dashTotal: document.getElementById('dash-total'),
    dashWins: document.getElementById('dash-wins'),
    dashLosses: document.getElementById('dash-losses'),
    dashDraws: document.getElementById('dash-draws'),
    dashWinPct: document.getElementById('dash-win-pct'),
    dashStreak: document.getElementById('dash-streak'),
    dashAchCount: document.getElementById('dash-ach-count'),
    dashAchievementsGrid: document.getElementById('dash-achievements-grid'),

    // Account Management
    btnAccountBack: document.getElementById('btn-account-back'),
    accountAlert: document.getElementById('account-alert'),
    formProfile: document.getElementById('form-profile'),
    accEmail: document.getElementById('acc-email'),
    accFullname: document.getElementById('acc-fullname'),
    accUsername: document.getElementById('acc-username'),
    accAvatarPicker: document.getElementById('acc-avatar-picker'),
    btnSaveProfile: document.getElementById('btn-save-profile'),
    formPassword: document.getElementById('form-password'),
    pwCurrent: document.getElementById('pw-current'),
    pwNew: document.getElementById('pw-new'),
    pwConfirm: document.getElementById('pw-confirm'),
    accPwBar: document.getElementById('acc-pw-bar'),
    btnSavePassword: document.getElementById('btn-save-password'),
    btnOpenDeleteModal: document.getElementById('btn-open-delete-modal'),

    // Leaderboard
    btnRefreshLb: document.getElementById('btn-refresh-lb'),
    btnLbPlay: document.getElementById('btn-lb-play'),
    lbStatus: document.getElementById('lb-status'),
    lbTbody: document.getElementById('lb-tbody'),

    // Modals
    termsModal: document.getElementById('terms-modal'),
    btnCloseTerms: document.getElementById('btn-close-terms'),
    btnTermsOk: document.getElementById('btn-terms-ok'),
    deleteModal: document.getElementById('delete-modal'),
    btnCloseDelete: document.getElementById('btn-close-delete'),
    btnCancelDelete: document.getElementById('btn-cancel-delete'),
    deleteAlert: document.getElementById('delete-alert'),
    formDeleteAccount: document.getElementById('form-delete-account'),
    delConfirmText: document.getElementById('del-confirm-text'),
    delPassword: document.getElementById('del-password'),
    btnConfirmDelete: document.getElementById('btn-confirm-delete'),
  };

  /* -------------------- HELPERS -------------------- */
  function toast(msg) {
    if (window.RPSArena && typeof window.RPSArena.showToast === 'function') {
      window.RPSArena.showToast(msg);
    }
  }

  function showAlert(node, msg, type = 'error') {
    if (!node) return;
    if (!msg) {
      node.hidden = true;
      node.textContent = '';
      return;
    }
    node.textContent = msg;
    node.className = `form-alert ${type}`;
    node.hidden = false;
  }

  async function api(path, options = {}) {
    const fetchOpts = {
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    };

    const res = await fetch(path, fetchOpts);
    let data = {};
    try {
      data = await res.json();
    } catch (e) {
      data = {};
    }
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.code = data.code || null;
      throw err;
    }
    return data;
  }

  function goScreen(name) {
    if (window.RPSArena && typeof window.RPSArena.switchScreen === 'function') {
      window.RPSArena.switchScreen(name);
    }
  }

  /* -------------------- PASSWORD STRENGTH -------------------- */
  function evaluatePasswordStrength(pw) {
    let score = 0;
    if (pw.length >= 8) score++;
    if (/[A-Z]/.test(pw)) score++;
    if (/[a-z]/.test(pw)) score++;
    if (/[0-9]/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;
    return score; // 0..5
  }

  function updateStrengthBar(input, bar, hint) {
    const pw = input.value;
    const score = evaluatePasswordStrength(pw);
    const pct = (score / 5) * 100;
    bar.style.width = `${pct}%`;
    if (score <= 2) {
      bar.style.background = '#ff2e93';
      if (hint) hint.textContent = 'Weak — add uppercase, lowercase, number, and symbol (8+ chars).';
    } else if (score <= 4) {
      bar.style.background = '#ffbe3b';
      if (hint) hint.textContent = 'Almost strong — make sure all 5 requirements are met.';
    } else {
      bar.style.background = '#22ffa2';
      if (hint) hint.textContent = 'Strong password!';
    }
  }

  /* -------------------- AUTH TAB SWITCHING -------------------- */
  function showAuthView(view) {
    showAlert(el.authAlert, '');
    el.formLogin.hidden = view !== 'login';
    el.formRegister.hidden = view !== 'register';
    el.formForgot.hidden = view !== 'forgot';

    el.tabLogin.classList.toggle('active', view === 'login');
    el.tabLogin.setAttribute('aria-selected', String(view === 'login'));
    el.tabRegister.classList.toggle('active', view === 'register');
    el.tabRegister.setAttribute('aria-selected', String(view === 'register'));

    if (view === 'login') {
      el.authHeading.textContent = 'Welcome Back, Fighter';
      el.authSubheading.textContent = 'Sign in to sync your scores, achievements, and leaderboard rank.';
    } else if (view === 'register') {
      el.authHeading.textContent = 'Create Your Arena Account';
      el.authSubheading.textContent = 'Claim a unique username and save your matches securely.';
    } else {
      el.authHeading.textContent = 'Reset Your Password';
      el.authSubheading.textContent = 'Receive a secure recovery link at your account email.';
    }
  }

  /* -------------------- RENDER USER UI -------------------- */
  function updateNav() {
    if (state.user) {
      el.navAuthIcon.textContent = state.user.avatar || '🎮';
      el.navAuthLabel.textContent = state.user.username;
      el.btnNavAuth.classList.add('signed-in');
      el.btnNavLogout.hidden = false;
      el.btnWelcomeLogin.textContent = `${state.user.avatar || '🎮'} Dashboard`;
    } else {
      el.navAuthIcon.textContent = '🔐';
      el.navAuthLabel.textContent = 'Sign In';
      el.btnNavAuth.classList.remove('signed-in');
      el.btnNavLogout.hidden = true;
      el.btnWelcomeLogin.textContent = '🔐 Login / Account';
    }
  }

  function renderAvatarPicker(container, activeAvatar, onPick) {
    container.innerHTML = '';
    AVATARS.forEach((emoji) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'avatar-opt' + (emoji === activeAvatar ? ' active' : '');
      btn.textContent = emoji;
      btn.setAttribute('aria-label', `Select avatar ${emoji}`);
      btn.setAttribute('aria-pressed', String(emoji === activeAvatar));
      btn.addEventListener('click', () => onPick(emoji));
      container.appendChild(btn);
    });
  }

  function renderDashboard() {
    if (!state.user || !state.accountState) return;
    const u = state.user;
    const s = state.accountState.stats;
    const sc = state.accountState.scores;
    const achs = state.accountState.achievements || [];

    el.dashAvatarDisplay.textContent = u.avatar || '🎮';
    el.dashWelcome.textContent = `Welcome back, ${u.username}!`;
    const memberYear = u.createdAt ? new Date(u.createdAt).getFullYear() : new Date().getFullYear();
    el.dashMeta.textContent = `${u.fullName} • Member since ${memberYear}`;

    el.dashTotal.textContent = s.totalMatches;
    el.dashWins.textContent = s.wins;
    el.dashLosses.textContent = s.losses;
    el.dashDraws.textContent = s.draws;
    el.dashWinPct.textContent = `${s.winPercentage}%`;
    el.dashStreak.textContent = sc.currentStreak;

    renderAvatarPicker(el.dashAvatarPicker, u.avatar, async (emoji) => {
      if (emoji === state.user.avatar) return;
      try {
        const res = await api('/api/me/profile', {
          method: 'PATCH',
          body: JSON.stringify({ avatar: emoji }),
        });
        applySignedInBundle(res);
        toast(`Avatar updated to ${emoji}`);
      } catch (err) {
        toast(err.message);
      }
    });

    const unlockedCount = achs.filter((a) => a.unlocked).length;
    el.dashAchCount.textContent = `${unlockedCount} / ${achs.length} Unlocked`;

    el.dashAchievementsGrid.innerHTML = '';
    achs.forEach((a) => {
      const card = document.createElement('div');
      card.className = 'ach-card' + (a.unlocked ? ' unlocked' : ' locked');

      const icon = document.createElement('span');
      icon.className = 'ach-icon';
      icon.textContent = a.unlocked ? a.icon : '🔒';

      const info = document.createElement('div');
      info.className = 'ach-info';

      const title = document.createElement('strong');
      title.className = 'ach-title';
      title.textContent = a.title;

      const desc = document.createElement('span');
      desc.className = 'ach-desc';
      desc.textContent = a.desc;

      info.append(title, desc);
      card.append(icon, info);
      el.dashAchievementsGrid.appendChild(card);
    });
  }

  function renderAccountForm() {
    if (!state.user) return;
    showAlert(el.accountAlert, '');
    el.accEmail.value = state.user.email || '';
    el.accFullname.value = state.user.fullName || '';
    el.accUsername.value = state.user.username || '';
    state.selectedAccAvatar = state.user.avatar || '🎮';

    renderAvatarPicker(el.accAvatarPicker, state.selectedAccAvatar, (emoji) => {
      state.selectedAccAvatar = emoji;
      el.accAvatarPicker.querySelectorAll('.avatar-opt').forEach((b) => {
        const isActive = b.textContent === emoji;
        b.classList.toggle('active', isActive);
        b.setAttribute('aria-pressed', String(isActive));
      });
    });
  }

  function applySignedInBundle(bundle) {
    if (!bundle || !bundle.user || !bundle.state) return;
    state.user = bundle.user;
    state.accountState = bundle.state;
    updateNav();
    renderDashboard();
    if (window.RPSArena && typeof window.RPSArena.loadAccountState === 'function') {
      window.RPSArena.loadAccountState(bundle.user, bundle.state);
    }
  }

  function clearSessionUI() {
    state.user = null;
    state.accountState = null;
    updateNav();
    if (window.RPSArena && typeof window.RPSArena.clearToGuestState === 'function') {
      window.RPSArena.clearToGuestState();
    }
  }

  /* -------------------- LEADERBOARD -------------------- */
  async function loadLeaderboard() {
    el.lbStatus.hidden = true;
    el.lbTbody.innerHTML = '<tr><td colspan="6" class="lb-empty">Loading rankings...</td></tr>';

    if (!state.backendOnline || !state.supabaseConfigured) {
      el.lbStatus.textContent = 'Connect your Supabase credentials in .env to view live global rankings.';
      el.lbStatus.hidden = false;
      el.lbTbody.innerHTML = '<tr><td colspan="6" class="lb-empty">Global leaderboard requires Supabase backend configuration.</td></tr>';
      return;
    }

    try {
      const data = await api('/api/leaderboard');
      const entries = data.entries || [];
      el.lbTbody.innerHTML = '';

      if (entries.length === 0) {
        el.lbTbody.innerHTML = '<tr><td colspan="6" class="lb-empty">No ranked players yet. Win a match to claim #1!</td></tr>';
        return;
      }

      entries.forEach((row) => {
        const tr = document.createElement('tr');
        const isMe = state.user && row.username.toLowerCase() === state.user.username.toLowerCase();
        if (isMe) tr.className = 'lb-me';

        const rankTd = document.createElement('td');
        rankTd.className = 'lb-rank';
        rankTd.textContent = row.rank === 1 ? '🥇 #1' : row.rank === 2 ? '🥈 #2' : row.rank === 3 ? '🥉 #3' : `#${row.rank}`;

        const playerTd = document.createElement('td');
        playerTd.className = 'lb-player';
        const av = document.createElement('span');
        av.className = 'lb-avatar';
        av.textContent = row.avatar || '🎮';
        const name = document.createElement('span');
        name.textContent = row.username + (isMe ? ' (You)' : '');
        playerTd.append(av, name);

        const winsTd = document.createElement('td');
        winsTd.className = 'lb-num win-accent';
        winsTd.textContent = row.wins;

        const pctTd = document.createElement('td');
        pctTd.className = 'lb-num';
        pctTd.textContent = `${row.winPercentage}%`;

        const matchesTd = document.createElement('td');
        matchesTd.className = 'lb-num';
        matchesTd.textContent = row.totalMatches;

        const streakTd = document.createElement('td');
        streakTd.className = 'lb-num';
        streakTd.textContent = `🔥 ${row.bestStreak}`;

        tr.append(rankTd, playerTd, winsTd, pctTd, matchesTd, streakTd);
        el.lbTbody.appendChild(tr);
      });
    } catch (err) {
      el.lbTbody.innerHTML = `<tr><td colspan="6" class="lb-empty">${err.message}</td></tr>`;
    }
  }

  /* -------------------- AUTH ACTIONS -------------------- */
  async function handleLogin(e) {
    e.preventDefault();
    showAlert(el.authAlert, '');

    const identifier = el.loginIdentifier.value.trim();
    const password = el.loginPassword.value;
    const rememberMe = el.loginRemember.checked;

    if (!identifier || !password) {
      showAlert(el.authAlert, 'Please enter your username/email and password.');
      return;
    }

    el.btnLoginSubmit.disabled = true;
    try {
      const res = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password, rememberMe }),
      });
      el.formLogin.reset();
      applySignedInBundle(res);
      toast(res.message || 'Signed in!');
      goScreen('dashboard');
    } catch (err) {
      showAlert(el.authAlert, err.message);
    } finally {
      el.btnLoginSubmit.disabled = false;
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    showAlert(el.authAlert, '');

    const fullName = el.regFullname.value.trim();
    const username = el.regUsername.value.trim();
    const email = el.regEmail.value.trim().toLowerCase();
    const password = el.regPassword.value;
    const confirmPassword = el.regConfirm.value;
    const acceptedTerms = el.regTerms.checked;

    if (fullName.length < 2) {
      return showAlert(el.authAlert, 'Full name must be at least 2 characters.');
    }
    if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) {
      return showAlert(el.authAlert, 'Username must be 3–24 letters, numbers, or underscores.');
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return showAlert(el.authAlert, 'Please enter a valid email address.');
    }
    if (evaluatePasswordStrength(password) < 5) {
      return showAlert(el.authAlert, 'Password must be 8+ chars with uppercase, lowercase, number, and symbol.');
    }
    if (password !== confirmPassword) {
      return showAlert(el.authAlert, 'Passwords do not match.');
    }
    if (!acceptedTerms) {
      return showAlert(el.authAlert, 'Please accept the Terms and Conditions to continue.');
    }

    el.btnRegisterSubmit.disabled = true;
    try {
      const res = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ fullName, username, email, password, confirmPassword, acceptedTerms }),
      });
      el.formRegister.reset();
      updateStrengthBar(el.regPassword, el.regPwBar, el.regPwHint);
      if (res.user) {
        applySignedInBundle(res);
        toast(`Welcome to RPS NEON ARENA, ${res.user.username}!`);
        goScreen('dashboard');
      } else {
        showAlert(el.authAlert, res.message || 'Account created! Please sign in.', 'success');
        showAuthView('login');
      }
    } catch (err) {
      showAlert(el.authAlert, err.message);
    } finally {
      el.btnRegisterSubmit.disabled = false;
    }
  }

  async function handleForgot(e) {
    e.preventDefault();
    showAlert(el.authAlert, '');
    const email = el.forgotEmail.value.trim().toLowerCase();
    if (!email) {
      return showAlert(el.authAlert, 'Please enter your email address.');
    }
    el.btnForgotSubmit.disabled = true;
    try {
      const res = await api('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      showAlert(el.authAlert, res.message, 'success');
    } catch (err) {
      showAlert(el.authAlert, err.message);
    } finally {
      el.btnForgotSubmit.disabled = false;
    }
  }

  async function handleLogout() {
    try {
      if (state.backendOnline) {
        await api('/api/auth/logout', { method: 'POST' });
      }
    } catch (err) {
      // Clear local session regardless
    }
    clearSessionUI();
    toast('Logged out. Switched to Guest mode.');
    goScreen('welcome');
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    showAlert(el.accountAlert, '');
    const fullName = el.accFullname.value.trim();
    const username = el.accUsername.value.trim();
    const avatar = state.selectedAccAvatar;

    el.btnSaveProfile.disabled = true;
    try {
      const res = await api('/api/me/profile', {
        method: 'PATCH',
        body: JSON.stringify({ fullName, username, avatar }),
      });
      applySignedInBundle(res);
      showAlert(el.accountAlert, res.message || 'Profile updated!', 'success');
      toast('Profile saved!');
    } catch (err) {
      showAlert(el.accountAlert, err.message);
    } finally {
      el.btnSaveProfile.disabled = false;
    }
  }

  async function handleSavePassword(e) {
    e.preventDefault();
    showAlert(el.accountAlert, '');

    const currentPassword = el.pwCurrent.value;
    const newPassword = el.pwNew.value;
    const confirmPassword = el.pwConfirm.value;

    if (!currentPassword) {
      return showAlert(el.accountAlert, 'Please enter your current password.');
    }
    if (evaluatePasswordStrength(newPassword) < 5) {
      return showAlert(el.accountAlert, 'New password must be 8+ chars with uppercase, lowercase, number, and symbol.');
    }
    if (newPassword !== confirmPassword) {
      return showAlert(el.accountAlert, 'New passwords do not match.');
    }

    el.btnSavePassword.disabled = true;
    try {
      const res = await api('/api/me/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      el.formPassword.reset();
      updateStrengthBar(el.pwNew, el.accPwBar);
      showAlert(el.accountAlert, res.message || 'Password updated!', 'success');
      toast('Password changed securely!');
    } catch (err) {
      showAlert(el.accountAlert, err.message);
    } finally {
      el.btnSavePassword.disabled = false;
    }
  }

  async function handleDeleteAccount(e) {
    e.preventDefault();
    showAlert(el.deleteAlert, '');

    const confirmation = el.delConfirmText.value.trim();
    const currentPassword = el.delPassword.value;

    if (confirmation !== 'DELETE') {
      return showAlert(el.deleteAlert, 'Please type DELETE in all caps to confirm.');
    }
    if (!currentPassword) {
      return showAlert(el.deleteAlert, 'Please enter your current password.');
    }

    el.btnConfirmDelete.disabled = true;
    try {
      const res = await api('/api/me', {
        method: 'DELETE',
        body: JSON.stringify({ confirmation, currentPassword }),
      });
      el.deleteModal.hidden = true;
      el.formDeleteAccount.reset();
      clearSessionUI();
      toast(res.message || 'Account permanently deleted.');
      goScreen('welcome');
    } catch (err) {
      showAlert(el.deleteAlert, err.message);
    } finally {
      el.btnConfirmDelete.disabled = false;
    }
  }

  /* -------------------- GAME SYNC HOOKS (called by script.js) -------------------- */
  window.RPSAuthHooks = {
    isSignedIn() {
      return Boolean(state.user);
    },
    getUser() {
      return state.user;
    },
    async onMatchComplete({ mode, p1Move, p2Move }) {
      if (!state.user) return;
      try {
        const res = await api('/api/game/matches', {
          method: 'POST',
          body: JSON.stringify({ mode, p1Move, p2Move }),
        });
        applySignedInBundle(res);
        if (Array.isArray(res.newlyUnlocked) && res.newlyUnlocked.length > 0) {
          const names = res.newlyUnlocked.map((a) => `${a.icon} ${a.title}`).join(', ');
          toast(`Achievement Unlocked: ${names}!`);
        }
      } catch (err) {
        if (err.status === 401) {
          clearSessionUI();
          toast('Session expired. Playing in Guest mode.');
        }
      }
    },
    async onSeriesWin() {
      if (!state.user) return;
      try {
        const res = await api('/api/game/series-win', { method: 'POST' });
        applySignedInBundle(res);
        if (Array.isArray(res.newlyUnlocked) && res.newlyUnlocked.length > 0) {
          const names = res.newlyUnlocked.map((a) => `${a.icon} ${a.title}`).join(', ');
          toast(`Achievement Unlocked: ${names}!`);
        }
      } catch (err) {
        // Non-blocking
      }
    },
    async onPreferencesChange(prefs) {
      if (!state.user) return;
      try {
        await api('/api/me/preferences', {
          method: 'PATCH',
          body: JSON.stringify(prefs),
        });
      } catch (err) {
        // Non-blocking
      }
    },
    async onResetScore() {
      if (!state.user) return false;
      try {
        const res = await api('/api/game/reset-score', { method: 'POST' });
        applySignedInBundle(res);
        toast(res.message || 'Scoreboard reset!');
        return true;
      } catch (err) {
        toast(err.message);
        return false;
      }
    },
    async onClearAll() {
      if (!state.user) return false;
      try {
        const res = await api('/api/me/history', { method: 'DELETE' });
        applySignedInBundle(res);
        toast(res.message || 'Stats and history cleared.');
        return true;
      } catch (err) {
        toast(err.message);
        return false;
      }
    },
  };

  /* -------------------- EVENT BINDINGS -------------------- */
  function bindEvents() {
    // Password show/hide toggles
    document.querySelectorAll('.pw-toggle').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = document.getElementById(btn.dataset.target);
        if (!input) return;
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.textContent = show ? '🙈' : '👁';
      });
    });

    // Live password strength meters
    el.regPassword.addEventListener('input', () => updateStrengthBar(el.regPassword, el.regPwBar, el.regPwHint));
    el.pwNew.addEventListener('input', () => updateStrengthBar(el.pwNew, el.accPwBar));

    // Top Nav
    el.btnNavAuth.addEventListener('click', () => {
      if (state.user) {
        renderDashboard();
        goScreen('dashboard');
      } else {
        showAuthView('login');
        goScreen('auth');
      }
    });
    el.btnWelcomeLogin.addEventListener('click', () => {
      if (state.user) {
        renderDashboard();
        goScreen('dashboard');
      } else {
        showAuthView('login');
        goScreen('auth');
      }
    });
    el.btnNavLogout.addEventListener('click', handleLogout);
    el.btnNavLeaderboard.addEventListener('click', () => {
      goScreen('leaderboard');
      loadLeaderboard();
    });

    // Auth Tabs & links
    el.tabLogin.addEventListener('click', () => showAuthView('login'));
    el.tabRegister.addEventListener('click', () => showAuthView('register'));
    el.btnGoRegister.addEventListener('click', () => showAuthView('register'));
    el.btnGoLogin.addEventListener('click', () => showAuthView('login'));
    el.btnShowForgot.addEventListener('click', () => showAuthView('forgot'));
    el.btnForgotBack.addEventListener('click', () => showAuthView('login'));
    el.btnContinueGuest.addEventListener('click', () => goScreen('game'));

    // Forms
    el.formLogin.addEventListener('submit', handleLogin);
    el.formRegister.addEventListener('submit', handleRegister);
    el.formForgot.addEventListener('submit', handleForgot);
    el.formProfile.addEventListener('submit', handleSaveProfile);
    el.formPassword.addEventListener('submit', handleSavePassword);
    el.formDeleteAccount.addEventListener('submit', handleDeleteAccount);

    // Dashboard buttons
    el.btnDashPlay.addEventListener('click', () => goScreen('game'));
    el.btnDashAccount.addEventListener('click', () => {
      renderAccountForm();
      goScreen('account');
    });
    el.dashAvatarDisplay.addEventListener('click', () => {
      renderAccountForm();
      goScreen('account');
    });
    el.btnDashLeaderboard.addEventListener('click', () => {
      goScreen('leaderboard');
      loadLeaderboard();
    });
    el.btnDashLogout.addEventListener('click', handleLogout);

    // Account buttons
    el.btnAccountBack.addEventListener('click', () => {
      renderDashboard();
      goScreen('dashboard');
    });

    // Leaderboard buttons
    el.btnRefreshLb.addEventListener('click', loadLeaderboard);
    el.btnLbPlay.addEventListener('click', () => goScreen('game'));

    // Terms modal
    el.btnOpenTerms.addEventListener('click', () => { el.termsModal.hidden = false; });
    el.btnCloseTerms.addEventListener('click', () => { el.termsModal.hidden = true; });
    el.btnTermsOk.addEventListener('click', () => { el.termsModal.hidden = true; });
    el.termsModal.addEventListener('click', (e) => {
      if (e.target === el.termsModal) el.termsModal.hidden = true;
    });

    // Delete confirmation modal
    el.btnOpenDeleteModal.addEventListener('click', () => {
      showAlert(el.deleteAlert, '');
      el.formDeleteAccount.reset();
      el.deleteModal.hidden = false;
      el.delConfirmText.focus();
    });
    const closeDelete = () => { el.deleteModal.hidden = true; };
    el.btnCloseDelete.addEventListener('click', closeDelete);
    el.btnCancelDelete.addEventListener('click', closeDelete);
    el.deleteModal.addEventListener('click', (e) => {
      if (e.target === el.deleteModal) closeDelete();
    });
  }

  /* -------------------- INITIAL SESSION CHECK -------------------- */
  async function init() {
    bindEvents();
    updateNav();

    // Check backend health & restore session if cookies exist
    try {
      const health = await api('/api/health');
      state.backendOnline = true;
      state.supabaseConfigured = Boolean(health.supabaseConfigured);
      el.setupBanner.hidden = state.supabaseConfigured;

      if (state.supabaseConfigured) {
        try {
          const me = await api('/api/auth/me');
          applySignedInBundle(me);
        } catch (err) {
          // Not logged in — continue seamlessly as Guest
        }
      }
    } catch (err) {
      // Opened via file:// or static server without Express backend
      state.backendOnline = false;
      state.supabaseConfigured = false;
      el.setupBanner.hidden = false;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
