/* ============================================================
   RPS NEON ARENA — Node.js + Express + Supabase Auth Backend
   - Uses Supabase Auth (secure bcrypt hashing, JWT sessions)
   - Never exposes SUPABASE_SERVICE_ROLE_KEY to the frontend
   - HttpOnly SameSite cookies + CSRF origin guard + rate limiting
   - Server-side match outcome & achievement calculation
   ============================================================ */

'use strict';

require('dotenv').config();

const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const { createClient } = require('@supabase/supabase-js');

/* -------------------- CONSTANTS -------------------- */
const COOKIE_ACCESS = 'rps_access_token';
const COOKIE_REFRESH = 'rps_refresh_token';
const COOKIE_REMEMBER = 'rps_remember_me';

const ALLOWED_AVATARS = [
  '🎮', '🤖', '⚡', '🔥', '👑', '🐉',
  '🚀', '💎', '🦾', '👾', '🐺', '🌟',
];

const MOVE_BEATS = {
  rock: 'scissors',
  paper: 'rock',
  scissors: 'paper',
};

const ACHIEVEMENTS = [
  { id: 'first_win', title: 'First Blood', icon: '⚡', desc: 'Win your first match', check: (s) => s.wins >= 1 },
  { id: 'streak_3', title: 'Hot Streak', icon: '🔥', desc: 'Reach a 3-win streak', check: (s) => s.best_streak >= 3 },
  { id: 'streak_5', title: 'Unstoppable', icon: '👑', desc: 'Reach a 5-win streak', check: (s) => s.best_streak >= 5 },
  { id: 'matches_10', title: 'Arena Veteran', icon: '🛡️', desc: 'Play 10 matches', check: (s) => s.total_matches >= 10 },
  { id: 'matches_50', title: 'Neon Legend', icon: '💎', desc: 'Play 50 matches', check: (s) => s.total_matches >= 50 },
  { id: 'rock_5', title: 'Rock Smasher', icon: '🪨', desc: 'Win 5 times with Rock', check: (s) => s.rock_wins >= 5 },
  { id: 'paper_5', title: 'Paper Tactician', icon: '📄', desc: 'Win 5 times with Paper', check: (s) => s.paper_wins >= 5 },
  { id: 'scissors_5', title: 'Blade Master', icon: '✂️', desc: 'Win 5 times with Scissors', check: (s) => s.scissors_wins >= 5 },
  { id: 'series_1', title: 'Series Champion', icon: '🏆', desc: 'Win a Best-of series', check: (s) => s.series_won >= 1 },
  { id: 'pvp_1', title: 'Social Duelist', icon: '👥', desc: 'Play a Two Player match', check: (s) => s.pvp_matches >= 1 },
];

const USERNAME_RE = /^[A-Za-z0-9_]{3,24}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* -------------------- VALIDATION HELPERS -------------------- */
function validatePassword(pw) {
  if (typeof pw !== 'string') return 'Password is required.';
  if (pw.length < 8) return 'Password must be at least 8 characters.';
  if (pw.length > 128) return 'Password is too long.';
  if (!/[A-Z]/.test(pw)) return 'Password must include an uppercase letter.';
  if (!/[a-z]/.test(pw)) return 'Password must include a lowercase letter.';
  if (!/[0-9]/.test(pw)) return 'Password must include a number.';
  if (!/[^A-Za-z0-9]/.test(pw)) return 'Password must include a special character.';
  return null;
}

function validateUsername(u) {
  if (typeof u !== 'string') return 'Username is required.';
  const trimmed = u.trim();
  if (!USERNAME_RE.test(trimmed)) {
    return 'Username must be 3–24 characters using letters, numbers, or underscores only.';
  }
  return null;
}

function validateFullName(name) {
  if (typeof name !== 'string') return 'Full name is required.';
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed.length > 60) {
    return 'Full name must be between 2 and 60 characters.';
  }
  return null;
}

function validateEmail(email) {
  if (typeof email !== 'string') return 'Email is required.';
  const trimmed = email.trim().toLowerCase();
  if (trimmed.length > 180 || !EMAIL_RE.test(trimmed)) {
    return 'Please enter a valid email address.';
  }
  return null;
}

function determineOutcome(p1Move, p2Move) {
  if (p1Move === p2Move) return 'draw';
  return MOVE_BEATS[p1Move] === p2Move ? 'p1' : 'p2';
}

function calcWinPercentage(wins, total) {
  if (!total || total <= 0) return 0;
  return Math.round((wins / total) * 1000) / 10;
}

/* -------------------- DEFAULT SUPABASE FACTORY -------------------- */
function buildSupabaseClientsFromEnv() {
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (
    !url || !anonKey || !serviceKey ||
    url.includes('YOUR_PROJECT_REF') ||
    anonKey.includes('YOUR_SUPABASE_') ||
    serviceKey.includes('YOUR_SUPABASE_')
  ) {
    return { configured: false, anon: null, admin: null };
  }

  const clientOpts = { auth: { persistSession: false, autoRefreshToken: false } };
  return {
    configured: true,
    anon: createClient(url, anonKey, clientOpts),
    admin: createClient(url, serviceKey, clientOpts),
  };
}

/* -------------------- APP FACTORY (Injectable for Tests) -------------------- */
function createApp(options = {}) {
  const env = options.env || process.env;
  const isProd = env.NODE_ENV === 'production';
  const appOrigin = (env.APP_ORIGIN || `http://localhost:${env.PORT || 3000}`).replace(/\/+$/, '');
  const allowedOrigins = new Set([
    appOrigin,
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:4173',
    'http://127.0.0.1:4173',
  ]);

  const supabaseBundle = options.supabase || buildSupabaseClientsFromEnv();
  const app = express();

  app.set('trust proxy', 1);

  // Security headers (allow inline SVG data URIs and local scripts)
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  }));

  app.use(express.json({ limit: '16kb' }));
  app.use(cookieParser());

  // Rate limiters
  const authLimiter = options.disableRateLimit
    ? (req, res, next) => next()
    : rateLimit({
        windowMs: 15 * 60 * 1000,
        max: 40,
        standardHeaders: true,
        legacyHeaders: false,
        message: { error: 'Too many authentication attempts. Please try again in a few minutes.' },
      });

  const apiLimiter = options.disableRateLimit
    ? (req, res, next) => next()
    : rateLimit({
        windowMs: 60 * 1000,
        max: 120,
        standardHeaders: true,
        legacyHeaders: false,
        message: { error: 'Too many requests. Please slow down.' },
      });

  // CSRF Origin Check on state-changing API requests
  app.use('/api', (req, res, next) => {
    if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) {
      const origin = req.headers.origin;
      if (origin && !allowedOrigins.has(origin.replace(/\/+$/, ''))) {
        return res.status(403).json({ error: 'Cross-origin request blocked.' });
      }
    }
    return next();
  });

  app.use('/api', apiLimiter);

  /* -------------------- COOKIE HELPERS -------------------- */
  function setSessionCookies(res, session, rememberMe) {
    const base = {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      path: '/',
    };
    const accessAge = 60 * 60 * 1000; // 1 hour
    const refreshAge = rememberMe ? 30 * 24 * 60 * 60 * 1000 : undefined;

    res.cookie(COOKIE_ACCESS, session.access_token, rememberMe ? { ...base, maxAge: accessAge } : base);
    if (session.refresh_token) {
      res.cookie(COOKIE_REFRESH, session.refresh_token, refreshAge ? { ...base, maxAge: refreshAge } : base);
    }
    res.cookie(COOKIE_REMEMBER, rememberMe ? '1' : '0', refreshAge ? { ...base, maxAge: refreshAge } : base);
  }

  function clearSessionCookies(res) {
    const opts = { httpOnly: true, sameSite: 'lax', secure: isProd, path: '/' };
    res.clearCookie(COOKIE_ACCESS, opts);
    res.clearCookie(COOKIE_REFRESH, opts);
    res.clearCookie(COOKIE_REMEMBER, opts);
  }

  /* -------------------- SUPABASE GUARD -------------------- */
  function requireConfigured(req, res, next) {
    if (!supabaseBundle.configured) {
      return res.status(503).json({
        error: 'Supabase is not configured yet. Add SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY to your .env file.',
        code: 'SUPABASE_NOT_CONFIGURED',
      });
    }
    return next();
  }

  /* -------------------- DATA ACCESS HELPERS -------------------- */
  async function loadUserBundle(userId, authUserEmail) {
    const admin = supabaseBundle.admin;

    let { data: profile } = await admin
      .from('profiles')
      .select('id, username, full_name, email, avatar, created_at')
      .eq('id', userId)
      .maybeSingle();

    let { data: stats } = await admin
      .from('player_stats')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    let { data: prefs } = await admin
      .from('player_preferences')
      .select('theme, muted, mode, best_of')
      .eq('user_id', userId)
      .maybeSingle();

    // Ensure rows exist even if user was created outside our register route
    if (!stats) {
      const created = await admin
        .from('player_stats')
        .upsert({ user_id: userId }, { onConflict: 'user_id' })
        .select('*')
        .single();
      stats = created.data;
    }

    if (!prefs) {
      const created = await admin
        .from('player_preferences')
        .upsert({ user_id: userId }, { onConflict: 'user_id' })
        .select('theme, muted, mode, best_of')
        .single();
      prefs = created.data;
    }

    const { data: historyRows } = await admin
      .from('match_history')
      .select('id, mode, p1_move, p2_move, outcome, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(12);

    const { data: achRows } = await admin
      .from('player_achievements')
      .select('achievement_id, unlocked_at')
      .eq('user_id', userId);

    const unlockedMap = new Map((achRows || []).map((r) => [r.achievement_id, r.unlocked_at]));

    return {
      user: {
        id: profile ? profile.id : userId,
        username: profile ? profile.username : 'player',
        fullName: profile ? profile.full_name : 'Player',
        email: profile ? profile.email : (authUserEmail || ''),
        avatar: profile ? profile.avatar : '🎮',
        createdAt: profile ? profile.created_at : null,
      },
      state: {
        preferences: {
          theme: prefs && prefs.theme === 'light' ? 'light' : 'dark',
          muted: Boolean(prefs && prefs.muted),
          mode: prefs && prefs.mode === 'pvp' ? 'pvp' : 'pvc',
          bestOf: prefs && [3, 5, 10].includes(prefs.best_of) ? prefs.best_of : 5,
        },
        scores: {
          p1: stats.score_p1 || 0,
          p2: stats.score_p2 || 0,
          draws: stats.score_draws || 0,
          totalMatches: stats.total_matches || 0,
          currentStreak: stats.current_streak || 0,
        },
        stats: {
          wins: stats.wins || 0,
          losses: stats.losses || 0,
          draws: stats.draws || 0,
          totalMatches: stats.total_matches || 0,
          bestStreak: stats.best_streak || 0,
          winPercentage: calcWinPercentage(stats.wins || 0, stats.total_matches || 0),
          rockWins: stats.rock_wins || 0,
          paperWins: stats.paper_wins || 0,
          scissorsWins: stats.scissors_wins || 0,
          seriesWon: stats.series_won || 0,
          pvpMatches: stats.pvp_matches || 0,
        },
        history: (historyRows || []).map((h) => ({
          id: h.id,
          mode: h.mode,
          p1Move: h.p1_move,
          p2Move: h.p2_move,
          outcome: h.outcome,
          timestamp: new Date(h.created_at).getTime(),
        })),
        achievements: ACHIEVEMENTS.map((a) => ({
          id: a.id,
          title: a.title,
          icon: a.icon,
          desc: a.desc,
          unlocked: unlockedMap.has(a.id),
          unlockedAt: unlockedMap.get(a.id) || null,
        })),
      },
    };
  }

  async function evaluateAndUnlockAchievements(userId, statsRow) {
    const admin = supabaseBundle.admin;
    const { data: existing } = await admin
      .from('player_achievements')
      .select('achievement_id')
      .eq('user_id', userId);

    const have = new Set((existing || []).map((r) => r.achievement_id));
    const newlyUnlocked = [];

    for (const ach of ACHIEVEMENTS) {
      if (!have.has(ach.id) && ach.check(statsRow)) {
        newlyUnlocked.push({ user_id: userId, achievement_id: ach.id });
      }
    }

    if (newlyUnlocked.length > 0) {
      await admin
        .from('player_achievements')
        .upsert(newlyUnlocked, { onConflict: 'user_id,achievement_id' });
    }

    return newlyUnlocked.map((n) => {
      const def = ACHIEVEMENTS.find((a) => a.id === n.achievement_id);
      return { id: def.id, title: def.title, icon: def.icon, desc: def.desc };
    });
  }

  /* -------------------- AUTH MIDDLEWARE -------------------- */
  async function requireAuth(req, res, next) {
    if (!supabaseBundle.configured) {
      return res.status(503).json({
        error: 'Supabase is not configured yet.',
        code: 'SUPABASE_NOT_CONFIGURED',
      });
    }

    const headerAuth = req.headers.authorization;
    let accessToken =
      headerAuth && headerAuth.startsWith('Bearer ')
        ? headerAuth.slice(7).trim()
        : req.cookies[COOKIE_ACCESS];

    const refreshToken = req.cookies[COOKIE_REFRESH];
    const rememberMe = req.cookies[COOKIE_REMEMBER] === '1';

    if (!accessToken && !refreshToken) {
      return res.status(401).json({ error: 'Authentication required. Please log in.' });
    }

    try {
      if (accessToken) {
        const { data, error } = await supabaseBundle.anon.auth.getUser(accessToken);
        if (!error && data && data.user) {
          req.authUser = data.user;
          req.accessToken = accessToken;
          return next();
        }
      }

      // Attempt refresh via HttpOnly refresh cookie if access token expired
      if (refreshToken) {
        const { data, error } = await supabaseBundle.anon.auth.refreshSession({
          refresh_token: refreshToken,
        });
        if (!error && data && data.session && data.user) {
          setSessionCookies(res, data.session, rememberMe);
          req.authUser = data.user;
          req.accessToken = data.session.access_token;
          return next();
        }
      }

      clearSessionCookies(res);
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    } catch (err) {
      return res.status(401).json({ error: 'Invalid session. Please log in again.' });
    }
  }

  /* -------------------- HEALTH & CONFIG STATUS -------------------- */
  app.get('/api/health', (req, res) => {
    res.json({
      ok: true,
      supabaseConfigured: supabaseBundle.configured,
      avatars: ALLOWED_AVATARS,
    });
  });

  /* -------------------- AUTH ROUTES -------------------- */
  app.post('/api/auth/register', authLimiter, requireConfigured, async (req, res) => {
    const fullName = typeof req.body.fullName === 'string' ? req.body.fullName.trim() : '';
    const username = typeof req.body.username === 'string' ? req.body.username.trim() : '';
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = req.body.password;
    const confirmPassword = req.body.confirmPassword;
    const acceptedTerms = req.body.acceptedTerms === true;

    const errName = validateFullName(fullName);
    if (errName) return res.status(400).json({ error: errName });

    const errUser = validateUsername(username);
    if (errUser) return res.status(400).json({ error: errUser });

    const errEmail = validateEmail(email);
    if (errEmail) return res.status(400).json({ error: errEmail });

    const errPw = validatePassword(password);
    if (errPw) return res.status(400).json({ error: errPw });

    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    if (!acceptedTerms) {
      return res.status(400).json({ error: 'You must accept the Terms and Conditions.' });
    }

    try {
      const admin = supabaseBundle.admin;

      // Enforce unique username & email (case-insensitive)
      const { data: existingUsername } = await admin
        .from('profiles')
        .select('id')
        .ilike('username', username)
        .maybeSingle();

      if (existingUsername) {
        return res.status(409).json({ error: 'That username is already taken.' });
      }

      const { data: existingEmail } = await admin
        .from('profiles')
        .select('id')
        .ilike('email', email)
        .maybeSingle();

      if (existingEmail) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }

      // Create Supabase Auth user (passwords hashed securely by Supabase Auth)
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { username, full_name: fullName },
      });

      if (createErr) {
        const msg = (createErr.message || '').toLowerCase();
        if (msg.includes('already') || msg.includes('registered') || msg.includes('exists')) {
          return res.status(409).json({ error: 'An account with this email already exists.' });
        }
        return res.status(400).json({ error: 'Could not create account. Please try again.' });
      }

      const userId = created.user.id;

      // Create profile, stats & preferences rows (rollback Auth user if insert fails)
      const { error: profErr } = await admin.from('profiles').insert({
        id: userId,
        username,
        full_name: fullName,
        email,
        avatar: '🎮',
      });

      if (profErr) {
        await admin.auth.admin.deleteUser(userId);
        return res.status(409).json({ error: 'That username or email is already registered.' });
      }

      await admin.from('player_stats').upsert({ user_id: userId }, { onConflict: 'user_id' });
      await admin.from('player_preferences').upsert({ user_id: userId }, { onConflict: 'user_id' });

      // Automatically sign the new user in with a proper Supabase session
      const { data: signedIn, error: signErr } = await supabaseBundle.anon.auth.signInWithPassword({
        email,
        password,
      });

      if (signErr || !signedIn.session) {
        return res.status(201).json({ message: 'Account created! Please log in.' });
      }

      setSessionCookies(res, signedIn.session, true);
      const bundle = await loadUserBundle(userId, email);
      return res.status(201).json({
        message: 'Account created successfully!',
        ...bundle,
      });
    } catch (err) {
      console.error('Register error:', err);
      return res.status(500).json({ error: 'Server error while creating account.' });
    }
  });

  app.post('/api/auth/login', authLimiter, requireConfigured, async (req, res) => {
    const identifier = typeof req.body.identifier === 'string' ? req.body.identifier.trim() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const rememberMe = Boolean(req.body.rememberMe);

    if (!identifier || !password) {
      return res.status(400).json({ error: 'Please enter your username/email and password.' });
    }

    try {
      let emailToAuth = identifier.toLowerCase();

      // If identifier is a username (no '@'), resolve to email strictly on server
      if (!identifier.includes('@')) {
        const { data: profile } = await supabaseBundle.admin
          .from('profiles')
          .select('email')
          .ilike('username', identifier)
          .maybeSingle();

        if (!profile || !profile.email) {
          return res.status(401).json({ error: 'Invalid credentials.' });
        }
        emailToAuth = profile.email.toLowerCase();
      }

      const { data, error } = await supabaseBundle.anon.auth.signInWithPassword({
        email: emailToAuth,
        password,
      });

      if (error || !data || !data.session || !data.user) {
        return res.status(401).json({ error: 'Invalid credentials.' });
      }

      setSessionCookies(res, data.session, rememberMe);
      const bundle = await loadUserBundle(data.user.id, data.user.email);
      return res.json({
        message: `Welcome back, ${bundle.user.username}!`,
        ...bundle,
      });
    } catch (err) {
      console.error('Login error:', err);
      return res.status(500).json({ error: 'Server error during login.' });
    }
  });

  app.post('/api/auth/logout', async (req, res) => {
    clearSessionCookies(res);
    if (supabaseBundle.configured) {
      const token = req.cookies[COOKIE_ACCESS];
      if (token) {
        try {
          await supabaseBundle.admin.auth.admin.signOut(token);
        } catch (e) {
          // Safe to ignore if already expired
        }
      }
    }
    res.json({ message: 'Logged out successfully.' });
  });

  app.post('/api/auth/forgot-password', authLimiter, requireConfigured, async (req, res) => {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const errEmail = validateEmail(email);
    if (errEmail) return res.status(400).json({ error: errEmail });

    try {
      await supabaseBundle.anon.auth.resetPasswordForEmail(email, {
        redirectTo: `${appOrigin}/?reset=true`,
      });
    } catch (err) {
      // Do not leak whether the email exists
    }
    return res.json({
      message: 'If an account matches that email, a password reset link has been sent.',
    });
  });

  app.get('/api/auth/me', requireAuth, async (req, res) => {
    try {
      const bundle = await loadUserBundle(req.authUser.id, req.authUser.email);
      return res.json(bundle);
    } catch (err) {
      console.error('GET /api/auth/me error:', err);
      return res.status(500).json({ error: 'Could not load user profile.' });
    }
  });

  /* -------------------- ACCOUNT MANAGEMENT ROUTES -------------------- */
  app.get('/api/me/state', requireAuth, async (req, res) => {
    try {
      const bundle = await loadUserBundle(req.authUser.id, req.authUser.email);
      return res.json(bundle);
    } catch (err) {
      return res.status(500).json({ error: 'Could not load account data.' });
    }
  });

  app.patch('/api/me/profile', requireAuth, async (req, res) => {
    const userId = req.authUser.id;
    const updates = {};

    if (req.body.username !== undefined) {
      const errUser = validateUsername(req.body.username);
      if (errUser) return res.status(400).json({ error: errUser });
      const newUsername = req.body.username.trim();

      const { data: clash } = await supabaseBundle.admin
        .from('profiles')
        .select('id')
        .ilike('username', newUsername)
        .neq('id', userId)
        .maybeSingle();

      if (clash) {
        return res.status(409).json({ error: 'That username is already taken.' });
      }
      updates.username = newUsername;
    }

    if (req.body.fullName !== undefined) {
      const errName = validateFullName(req.body.fullName);
      if (errName) return res.status(400).json({ error: errName });
      updates.full_name = req.body.fullName.trim();
    }

    if (req.body.avatar !== undefined) {
      if (!ALLOWED_AVATARS.includes(req.body.avatar)) {
        return res.status(400).json({ error: 'Invalid avatar selection.' });
      }
      updates.avatar = req.body.avatar;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No profile changes provided.' });
    }

    try {
      const { error } = await supabaseBundle.admin
        .from('profiles')
        .update(updates)
        .eq('id', userId);

      if (error) {
        return res.status(409).json({ error: 'Could not update profile (username may be taken).' });
      }

      const bundle = await loadUserBundle(userId, req.authUser.email);
      return res.json({ message: 'Profile updated!', ...bundle });
    } catch (err) {
      return res.status(500).json({ error: 'Server error while updating profile.' });
    }
  });

  app.patch('/api/me/preferences', requireAuth, async (req, res) => {
    const userId = req.authUser.id;
    const updates = {};

    if (req.body.theme !== undefined) {
      if (!['dark', 'light'].includes(req.body.theme)) {
        return res.status(400).json({ error: 'Invalid theme preference.' });
      }
      updates.theme = req.body.theme;
    }
    if (req.body.muted !== undefined) {
      updates.muted = Boolean(req.body.muted);
    }
    if (req.body.mode !== undefined) {
      if (!['pvc', 'pvp'].includes(req.body.mode)) {
        return res.status(400).json({ error: 'Invalid game mode.' });
      }
      updates.mode = req.body.mode;
    }
    if (req.body.bestOf !== undefined) {
      const bo = Number(req.body.bestOf);
      if (![3, 5, 10].includes(bo)) {
        return res.status(400).json({ error: 'Invalid Best-of format.' });
      }
      updates.best_of = bo;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ error: 'No preferences provided.' });
    }

    try {
      await supabaseBundle.admin
        .from('player_preferences')
        .upsert({ user_id: userId, ...updates }, { onConflict: 'user_id' });

      return res.json({ message: 'Preferences saved.', preferences: updates });
    } catch (err) {
      return res.status(500).json({ error: 'Could not save preferences.' });
    }
  });

  app.post('/api/me/password', authLimiter, requireAuth, async (req, res) => {
    const { currentPassword, newPassword, confirmPassword } = req.body;
    if (!currentPassword || typeof currentPassword !== 'string') {
      return res.status(400).json({ error: 'Current password is required.' });
    }

    const errPw = validatePassword(newPassword);
    if (errPw) return res.status(400).json({ error: errPw });

    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'New passwords do not match.' });
    }

    if (newPassword === currentPassword) {
      return res.status(400).json({ error: 'New password must differ from current password.' });
    }

    try {
      // Re-verify current password before allowing password change
      const { error: verifyErr } = await supabaseBundle.anon.auth.signInWithPassword({
        email: req.authUser.email,
        password: currentPassword,
      });

      if (verifyErr) {
        return res.status(401).json({ error: 'Current password is incorrect.' });
      }

      const { error: updErr } = await supabaseBundle.admin.auth.admin.updateUserById(
        req.authUser.id,
        { password: newPassword }
      );

      if (updErr) {
        return res.status(400).json({ error: 'Could not update password.' });
      }

      return res.json({ message: 'Password updated securely!' });
    } catch (err) {
      return res.status(500).json({ error: 'Server error while changing password.' });
    }
  });

  app.delete('/api/me', authLimiter, requireAuth, async (req, res) => {
    const { currentPassword, confirmation } = req.body || {};

    if (confirmation !== 'DELETE') {
      return res.status(400).json({ error: 'Type DELETE to confirm permanent account deletion.' });
    }

    if (!currentPassword || typeof currentPassword !== 'string') {
      return res.status(400).json({ error: 'Current password is required to delete your account.' });
    }

    try {
      const { error: verifyErr } = await supabaseBundle.anon.auth.signInWithPassword({
        email: req.authUser.email,
        password: currentPassword,
      });

      if (verifyErr) {
        return res.status(401).json({ error: 'Current password is incorrect.' });
      }

      const userId = req.authUser.id;
      const { error: delErr } = await supabaseBundle.admin.auth.admin.deleteUser(userId);
      if (delErr) {
        return res.status(500).json({ error: 'Could not delete account. Please try again.' });
      }

      clearSessionCookies(res);
      return res.json({ message: 'Your account and all associated data have been permanently deleted.' });
    } catch (err) {
      return res.status(500).json({ error: 'Server error while deleting account.' });
    }
  });

  /* -------------------- GAME DATA ROUTES (SERVER-VERIFIED) -------------------- */
  app.post('/api/game/matches', requireAuth, async (req, res) => {
    const userId = req.authUser.id;
    const mode = req.body.mode;
    const p1Move = req.body.p1Move;
    const p2Move = req.body.p2Move;

    if (!['pvc', 'pvp'].includes(mode)) {
      return res.status(400).json({ error: 'Invalid game mode.' });
    }
    if (!MOVE_BEATS[p1Move] || !MOVE_BEATS[p2Move]) {
      return res.status(400).json({ error: 'Invalid move selection.' });
    }

    // Outcome ALWAYS computed server-side (never trusting client claims)
    const outcome = determineOutcome(p1Move, p2Move);

    try {
      const admin = supabaseBundle.admin;
      const { data: current } = await admin
        .from('player_stats')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      const stats = current || {
        user_id: userId,
        wins: 0,
        losses: 0,
        draws: 0,
        total_matches: 0,
        current_streak: 0,
        best_streak: 0,
        score_p1: 0,
        score_p2: 0,
        score_draws: 0,
        rock_wins: 0,
        paper_wins: 0,
        scissors_wins: 0,
        series_won: 0,
        pvp_matches: 0,
      };

      const nextStats = {
        user_id: userId,
        wins: stats.wins + (outcome === 'p1' ? 1 : 0),
        losses: stats.losses + (outcome === 'p2' ? 1 : 0),
        draws: stats.draws + (outcome === 'draw' ? 1 : 0),
        total_matches: stats.total_matches + 1,
        current_streak: outcome === 'p1' ? stats.current_streak + 1 : outcome === 'p2' ? 0 : stats.current_streak,
        best_streak: stats.best_streak,
        score_p1: stats.score_p1 + (outcome === 'p1' ? 1 : 0),
        score_p2: stats.score_p2 + (outcome === 'p2' ? 1 : 0),
        score_draws: stats.score_draws + (outcome === 'draw' ? 1 : 0),
        rock_wins: stats.rock_wins + (outcome === 'p1' && p1Move === 'rock' ? 1 : 0),
        paper_wins: stats.paper_wins + (outcome === 'p1' && p1Move === 'paper' ? 1 : 0),
        scissors_wins: stats.scissors_wins + (outcome === 'p1' && p1Move === 'scissors' ? 1 : 0),
        series_won: stats.series_won || 0,
        pvp_matches: stats.pvp_matches + (mode === 'pvp' ? 1 : 0),
      };

      if (nextStats.current_streak > nextStats.best_streak) {
        nextStats.best_streak = nextStats.current_streak;
      }

      await admin.from('player_stats').upsert(nextStats, { onConflict: 'user_id' });
      await admin.from('match_history').insert({
        user_id: userId,
        mode,
        p1_move: p1Move,
        p2_move: p2Move,
        outcome,
      });

      const unlocked = await evaluateAndUnlockAchievements(userId, nextStats);
      const bundle = await loadUserBundle(userId, req.authUser.email);

      return res.json({
        outcome,
        newlyUnlocked: unlocked,
        ...bundle,
      });
    } catch (err) {
      console.error('Match record error:', err);
      return res.status(500).json({ error: 'Could not save match result.' });
    }
  });

  app.post('/api/game/series-win', requireAuth, async (req, res) => {
    const userId = req.authUser.id;
    try {
      const admin = supabaseBundle.admin;
      const { data: current } = await admin
        .from('player_stats')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (!current) {
        return res.status(404).json({ error: 'Player stats not found.' });
      }

      const nextStats = { ...current, series_won: (current.series_won || 0) + 1 };
      await admin
        .from('player_stats')
        .update({ series_won: nextStats.series_won })
        .eq('user_id', userId);

      const unlocked = await evaluateAndUnlockAchievements(userId, nextStats);
      const bundle = await loadUserBundle(userId, req.authUser.email);
      return res.json({ newlyUnlocked: unlocked, ...bundle });
    } catch (err) {
      return res.status(500).json({ error: 'Could not update series achievement.' });
    }
  });

  app.post('/api/game/reset-score', requireAuth, async (req, res) => {
    const userId = req.authUser.id;
    try {
      await supabaseBundle.admin
        .from('player_stats')
        .update({ score_p1: 0, score_p2: 0, score_draws: 0, current_streak: 0 })
        .eq('user_id', userId);

      const bundle = await loadUserBundle(userId, req.authUser.email);
      return res.json({ message: 'Scoreboard reset! Career leaderboard stats preserved.', ...bundle });
    } catch (err) {
      return res.status(500).json({ error: 'Could not reset scoreboard.' });
    }
  });

  app.delete('/api/me/history', requireAuth, async (req, res) => {
    const userId = req.authUser.id;
    try {
      const admin = supabaseBundle.admin;
      await admin.from('match_history').delete().eq('user_id', userId);
      await admin.from('player_achievements').delete().eq('user_id', userId);
      await admin
        .from('player_stats')
        .update({
          wins: 0,
          losses: 0,
          draws: 0,
          total_matches: 0,
          current_streak: 0,
          best_streak: 0,
          score_p1: 0,
          score_p2: 0,
          score_draws: 0,
          rock_wins: 0,
          paper_wins: 0,
          scissors_wins: 0,
          series_won: 0,
          pvp_matches: 0,
        })
        .eq('user_id', userId);

      const bundle = await loadUserBundle(userId, req.authUser.email);
      return res.json({ message: 'All your stats, achievements, and match history cleared.', ...bundle });
    } catch (err) {
      return res.status(500).json({ error: 'Could not clear history.' });
    }
  });

  /* -------------------- GLOBAL LEADERBOARD (PUBLIC SAFE VIEW) -------------------- */
  app.get('/api/leaderboard', requireConfigured, async (req, res) => {
    try {
      const { data, error } = await supabaseBundle.admin
        .from('global_leaderboard')
        .select('rank, username, avatar, wins, total_matches, win_percentage, best_streak')
        .order('rank', { ascending: true })
        .limit(50);

      if (error) {
        return res.status(500).json({ error: 'Could not load leaderboard.' });
      }

      return res.json({
        entries: (data || []).map((row) => ({
          rank: Number(row.rank),
          username: row.username,
          avatar: row.avatar || '🎮',
          wins: Number(row.wins || 0),
          totalMatches: Number(row.total_matches || 0),
          winPercentage: Number(row.win_percentage || 0),
          bestStreak: Number(row.best_streak || 0),
        })),
      });
    } catch (err) {
      return res.status(500).json({ error: 'Server error while loading leaderboard.' });
    }
  });

  /* -------------------- STATIC FRONTEND -------------------- */
  const staticRoot = path.join(__dirname);
  // Block accidental exposure of sensitive server/config files
  app.use((req, res, next) => {
    const reqPath = (req.path || '').toLowerCase();
    if (
      reqPath.startsWith('/.env') ||
      reqPath.startsWith('/supabase') ||
      reqPath.startsWith('/test') ||
      reqPath === '/server.js' ||
      reqPath === '/package.json' ||
      reqPath === '/package-lock.json'
    ) {
      return res.status(404).send('Not found');
    }
    return next();
  });

  app.use(express.static(staticRoot));

  // Fallback for SPA navigation
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'API endpoint not found.' });
    }
    return res.sendFile(path.join(staticRoot, 'index.html'));
  });

  return app;
}

/* -------------------- START SERVER -------------------- */
if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const app = createApp();
  app.listen(port, () => {
    const cfg = buildSupabaseClientsFromEnv().configured;
    console.log(`RPS NEON ARENA server listening on http://localhost:${port}`);
    console.log(
      cfg
        ? 'Supabase Auth & Database: CONNECTED'
        : 'Supabase Auth & Database: NOT CONFIGURED YET (copy .env.example to .env)'
    );
  });
}

module.exports = { createApp, determineOutcome, validatePassword, validateUsername, ALLOWED_AVATARS, ACHIEVEMENTS };
