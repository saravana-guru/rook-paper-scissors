/* ============================================================
   RPS NEON ARENA — Game Engine, Audio FX, Storage & UI Control
   Pure Vanilla JavaScript (no external dependencies or backend)
   ============================================================ */

(function () {
  'use strict';

  /* -------------------- CONSTANTS -------------------- */
  const STORAGE_KEY = 'rps_neon_arena_v1';
  const MAX_HISTORY = 12;

  const MOVES = {
    rock: { label: 'Rock', icon: '🪨', beats: 'scissors' },
    paper: { label: 'Paper', icon: '📄', beats: 'rock' },
    scissors: { label: 'Scissors', icon: '✂️', beats: 'paper' },
  };
  const MOVE_LIST = ['rock', 'paper', 'scissors'];

  const SERIES_TARGETS = {
    3: 2,  // Best of 3 -> first to 2 wins
    5: 3,  // Best of 5 -> first to 3 wins
    10: 6, // Best of 10 -> first to 6 wins
  };

  /* -------------------- DEFAULT STATE -------------------- */
  function createDefaultState() {
    return {
      // Preferences
      theme: 'dark',
      muted: false,
      mode: 'pvc', // 'pvc' | 'pvp'
      bestOf: 5,

      // Scoreboard (persistent across refreshes)
      scores: {
        p1: 0,
        p2: 0,
        draws: 0,
        totalMatches: 0,
        currentStreak: 0,
      },

      // Active Series progress (resets when series ends or format/mode changes)
      series: {
        p1: 0,
        p2: 0,
        draws: 0,
        round: 1,
      },

      // Lifetime Statistics (persisted in localStorage)
      stats: {
        wins: 0,
        losses: 0,
        draws: 0,
        bestStreak: 0,
      },

      // Last 12 matches
      history: [],
    };
  }

  let state = loadState();

  // Ephemeral runtime state (not saved)
  let runtime = {
    screen: 'welcome', // 'welcome' | 'game' | 'gameover'
    isAnimating: false,
    pvpTurn: 1,        // 1 or 2 during Two Player mode
    pvpP1Move: null,   // Hidden until Player 2 selects
    activeTimers: [],
    toastTimer: null,
  };

  /* -------------------- DOM REFERENCES -------------------- */
  const el = {
    html: document.documentElement,
    fxCanvas: document.getElementById('fx-canvas'),

    // Top bar
    btnHome: document.getElementById('btn-home'),
    btnHowToPlay: document.getElementById('btn-how-to-play'),
    btnTheme: document.getElementById('btn-theme'),
    themeIcon: document.getElementById('theme-icon'),
    themeLabel: document.getElementById('theme-label'),
    btnSound: document.getElementById('btn-sound'),
    soundIcon: document.getElementById('sound-icon'),
    soundLabel: document.getElementById('sound-label'),

    // Screens
    welcomeScreen: document.getElementById('welcome-screen'),
    gameScreen: document.getElementById('game-screen'),
    gameoverScreen: document.getElementById('gameover-screen'),

    // Welcome elements
    btnStartGame: document.getElementById('btn-start-game'),
    btnWelcomeRules: document.getElementById('btn-welcome-rules'),
    welcomeTotalWins: document.getElementById('welcome-total-wins'),
    welcomeWinRate: document.getElementById('welcome-win-rate'),
    welcomeBestStreak: document.getElementById('welcome-best-streak'),

    // Controls
    modeButtons: document.querySelectorAll('[data-mode]'),
    bestOfButtons: document.querySelectorAll('[data-bestof]'),
    seriesTargetBadge: document.getElementById('series-target-badge'),
    btnResetScore: document.getElementById('btn-reset-score'),

    // Scoreboard
    labelP1: document.getElementById('label-p1'),
    labelP2: document.getElementById('label-p2'),
    scoreP1: document.getElementById('score-p1'),
    scoreP2: document.getElementById('score-p2'),
    scoreDraws: document.getElementById('score-draws'),
    scoreTotal: document.getElementById('score-total'),
    scoreStreak: document.getElementById('score-streak'),
    streakFire: document.getElementById('streak-fire'),
    pipsP1: document.getElementById('pips-p1'),
    pipsP2: document.getElementById('pips-p2'),

    // Arena
    battlefield: document.getElementById('battlefield'),
    duelIconLeft: document.getElementById('duel-icon-left'),
    duelIconRight: document.getElementById('duel-icon-right'),
    clashBurstText: document.getElementById('clash-burst-text'),
    roundIndicator: document.getElementById('round-indicator'),
    turnIndicator: document.getElementById('turn-indicator'),
    fighterLabelP1: document.getElementById('fighter-label-p1'),
    fighterLabelP2: document.getElementById('fighter-label-p2'),
    orbP1: document.getElementById('orb-p1'),
    orbP2: document.getElementById('orb-p2'),
    iconP1: document.getElementById('icon-p1'),
    iconP2: document.getElementById('icon-p2'),
    choiceTextP1: document.getElementById('choice-text-p1'),
    choiceTextP2: document.getElementById('choice-text-p2'),
    countdownOverlay: document.getElementById('countdown-overlay'),
    countdownText: document.getElementById('countdown-text'),
    resultBanner: document.getElementById('result-banner'),
    resultHeadline: document.getElementById('result-headline'),
    resultDetail: document.getElementById('result-detail'),
    choiceButtons: document.querySelectorAll('.choice-btn'),
    pvpNote: document.getElementById('pvp-note'),

    // Stats & History
    btnClearStats: document.getElementById('btn-clear-stats'),
    statWins: document.getElementById('stat-wins'),
    statLosses: document.getElementById('stat-losses'),
    statDraws: document.getElementById('stat-draws'),
    statWinPct: document.getElementById('stat-win-pct'),
    statBestStreak: document.getElementById('stat-best-streak'),
    winrateFill: document.getElementById('winrate-fill'),
    historyCount: document.getElementById('history-count'),
    historyList: document.getElementById('history-list'),

    // Game Over
    gameoverTrophy: document.getElementById('gameover-trophy'),
    gameoverSubtitle: document.getElementById('gameover-subtitle'),
    gameoverTitle: document.getElementById('gameover-title'),
    gameoverSummary: document.getElementById('gameover-summary'),
    finalLabelP1: document.getElementById('final-label-p1'),
    finalLabelP2: document.getElementById('final-label-p2'),
    finalScoreP1: document.getElementById('final-score-p1'),
    finalScoreP2: document.getElementById('final-score-p2'),
    finalDraws: document.getElementById('final-draws'),
    finalFormat: document.getElementById('final-format'),
    finalStreak: document.getElementById('final-streak'),
    btnPlayAgain: document.getElementById('btn-play-again'),
    btnBackMenu: document.getElementById('btn-back-menu'),

    // Modal & Toast
    rulesModal: document.getElementById('rules-modal'),
    btnCloseRules: document.getElementById('btn-close-rules'),
    btnRulesGotIt: document.getElementById('btn-rules-got-it'),
    toast: document.getElementById('toast'),
  };

  /* -------------------- LOCAL STORAGE -------------------- */
  function loadState() {
    const defaults = createDefaultState();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);

      const bestOf = [3, 5, 10].includes(Number(parsed.bestOf)) ? Number(parsed.bestOf) : 5;
      const mode = parsed.mode === 'pvp' ? 'pvp' : 'pvc';
      const theme = parsed.theme === 'light' ? 'light' : 'dark';

      return {
        theme,
        muted: Boolean(parsed.muted),
        mode,
        bestOf,
        scores: {
          p1: safeInt(parsed.scores && parsed.scores.p1),
          p2: safeInt(parsed.scores && parsed.scores.p2),
          draws: safeInt(parsed.scores && parsed.scores.draws),
          totalMatches: safeInt(parsed.scores && parsed.scores.totalMatches),
          currentStreak: safeInt(parsed.scores && parsed.scores.currentStreak),
        },
        series: {
          p1: safeInt(parsed.series && parsed.series.p1),
          p2: safeInt(parsed.series && parsed.series.p2),
          draws: safeInt(parsed.series && parsed.series.draws),
          round: Math.max(1, safeInt(parsed.series && parsed.series.round, 1)),
        },
        stats: {
          wins: safeInt(parsed.stats && parsed.stats.wins),
          losses: safeInt(parsed.stats && parsed.stats.losses),
          draws: safeInt(parsed.stats && parsed.stats.draws),
          bestStreak: safeInt(parsed.stats && parsed.stats.bestStreak),
        },
        history: Array.isArray(parsed.history) ? parsed.history.slice(0, MAX_HISTORY) : [],
      };
    } catch (err) {
      console.warn('Could not load saved game data:', err);
      return defaults;
    }
  }

  function safeInt(val, fallback = 0) {
    const num = Number(val);
    return Number.isFinite(num) && num >= 0 ? Math.floor(num) : fallback;
  }

  function saveState() {
    // When signed in, account data lives on Supabase (do not leak into guest localStorage)
    if (window.RPSAuthHooks && window.RPSAuthHooks.isSignedIn()) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn('Could not save game data to localStorage:', err);
    }
  }

  /* -------------------- SOUND ENGINE (Web Audio API) -------------------- */
  const SoundEngine = (function () {
    let ctx = null;

    function getContext() {
      if (state.muted) return null;
      if (!ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        try {
          ctx = new AudioCtx();
        } catch (e) {
          return null;
        }
      }
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      return ctx;
    }

    function playTone(freq, duration, type = 'sine', gainPeak = 0.12, delay = 0, endFreq = null) {
      const audio = getContext();
      if (!audio) return;

      const now = audio.currentTime + delay;
      const osc = audio.createOscillator();
      const gain = audio.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    return {
      click() {
        playTone(540, 0.07, 'triangle', 0.08, 0, 720);
      },
      lock() {
        playTone(440, 0.09, 'sine', 0.1, 0, 620);
      },
      tick(num) {
        const freq = num === 1 ? 660 : num === 2 ? 520 : 420;
        playTone(freq, 0.12, 'triangle', 0.1);
      },
      go() {
        playTone(660, 0.16, 'sawtooth', 0.08, 0, 990);
        playTone(990, 0.22, 'triangle', 0.11, 0.06);
      },
      clash() {
        playTone(180, 0.22, 'sawtooth', 0.14, 0, 62);
        playTone(760, 0.14, 'square', 0.06, 0, 140);
      },
      win() {
        playTone(523.25, 0.14, 'triangle', 0.13, 0);     // C5
        playTone(659.25, 0.14, 'triangle', 0.13, 0.09);  // E5
        playTone(783.99, 0.18, 'triangle', 0.14, 0.18);  // G5
        playTone(1046.5, 0.34, 'sine', 0.15, 0.28);      // C6
      },
      lose() {
        playTone(392.0, 0.18, 'sawtooth', 0.09, 0, 311);
        playTone(293.66, 0.22, 'sawtooth', 0.09, 0.16, 220);
        playTone(196.0, 0.38, 'triangle', 0.11, 0.32, 130);
      },
      draw() {
        playTone(440, 0.14, 'sine', 0.1, 0);
        playTone(440, 0.2, 'sine', 0.1, 0.16);
      },
      champion() {
        const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5];
        notes.forEach((n, i) => {
          playTone(n, i === notes.length - 1 ? 0.5 : 0.14, 'triangle', 0.13, i * 0.1);
        });
      },
    };
  })();

  /* -------------------- PARTICLE FX CANVAS -------------------- */
  const Particles = (function () {
    const canvas = el.fxCanvas;
    const ctx = canvas.getContext('2d');
    let list = [];
    let rafId = null;

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    }

    function spawn(x, y, colors, count = 44) {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const speed = 2.6 + Math.random() * 6.8;
        list.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.4,
          size: 3 + Math.random() * 4.5,
          life: 1,
          decay: 0.015 + Math.random() * 0.016,
          color: colors[i % colors.length],
        });
      }
      if (!rafId) loop();
    }

    function loop() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      list = list.filter((p) => p.life > 0);
      for (const p of list) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.12; // subtle gravity
        p.life -= p.decay;

        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (list.length > 0) {
        rafId = requestAnimationFrame(loop);
      } else {
        rafId = null;
      }
    }

    window.addEventListener('resize', resize);
    resize();

    return {
      burstCenter(colors, count = 52) {
        spawn(window.innerWidth * 0.5, window.innerHeight * 0.36, colors, count);
      },
      burstAtElement(node, colors, count = 48) {
        if (!node) {
          spawn(window.innerWidth * 0.5, window.innerHeight * 0.36, colors, count);
          return;
        }
        const rect = node.getBoundingClientRect();
        spawn(rect.left + rect.width * 0.5, rect.top + rect.height * 0.5, colors, count);
      },
      confetti() {
        const colors = ['#00e5ff', '#a855f7', '#ff2e93', '#22ffa2', '#ffbe3b'];
        spawn(window.innerWidth * 0.25, window.innerHeight * 0.35, colors, 45);
        spawn(window.innerWidth * 0.75, window.innerHeight * 0.35, colors, 45);
      },
    };
  })();

  /* -------------------- FAIR AI & RULES -------------------- */
  /**
   * Generates a uniformly random choice for the computer opponent.
   * Uses Web Crypto API when available for unbiased fairness and never
   * accesses or receives the player's selected move.
   */
  function pickComputerMove() {
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      const limit = Math.floor(0xffffffff / 3) * 3; // rejection sampling avoids modulo bias
      let randomVal;
      do {
        window.crypto.getRandomValues(buf);
        randomVal = buf[0];
      } while (randomVal >= limit);
      return MOVE_LIST[randomVal % 3];
    }
    return MOVE_LIST[Math.floor(Math.random() * MOVE_LIST.length)];
  }

  /**
   * Evaluates a round between player 1 and player 2/computer.
   * Returns 'p1' | 'p2' | 'draw'
   */
  function determineWinner(move1, move2) {
    if (move1 === move2) return 'draw';
    return MOVES[move1].beats === move2 ? 'p1' : 'p2';
  }

  function getWinPhrase(winnerMove, loserMove) {
    if (winnerMove === 'rock' && loserMove === 'scissors') return 'Rock crushes Scissors';
    if (winnerMove === 'scissors' && loserMove === 'paper') return 'Scissors cuts Paper';
    if (winnerMove === 'paper' && loserMove === 'rock') return 'Paper wraps Rock';
    return 'Matching moves!';
  }

  /* -------------------- TIMER HELPERS -------------------- */
  function clearTimers() {
    runtime.activeTimers.forEach((id) => clearTimeout(id));
    runtime.activeTimers = [];
  }

  function schedule(fn, ms) {
    const id = setTimeout(() => {
      runtime.activeTimers = runtime.activeTimers.filter((t) => t !== id);
      fn();
    }, ms);
    runtime.activeTimers.push(id);
    return id;
  }

  function showToast(message) {
    clearTimeout(runtime.toastTimer);
    el.toast.textContent = message;
    el.toast.hidden = false;
    runtime.toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 2400);
  }

  /* -------------------- SCREEN NAVIGATION -------------------- */
  function switchScreen(target) {
    clearTimers();
    runtime.isAnimating = false;
    runtime.pvpTurn = 1;
    runtime.pvpP1Move = null;
    runtime.screen = target;

    const map = {
      welcome: el.welcomeScreen,
      game: el.gameScreen,
      gameover: el.gameoverScreen,
      auth: document.getElementById('auth-screen'),
      dashboard: document.getElementById('dashboard-screen'),
      account: document.getElementById('account-screen'),
      leaderboard: document.getElementById('leaderboard-screen'),
    };

    Object.entries(map).forEach(([key, node]) => {
      if (node) node.classList.toggle('screen-active', key === target);
    });

    if (target === 'game') {
      resetBattlefieldVisuals();
      updateAllUI();
    } else if (target === 'welcome') {
      updateWelcomeStats();
    }
  }

  /* -------------------- UI RENDERING -------------------- */
  function applyTheme() {
    el.html.setAttribute('data-theme', state.theme);
    const isLight = state.theme === 'light';
    el.themeIcon.textContent = isLight ? '☀️' : '🌙';
    el.themeLabel.textContent = isLight ? 'Light' : 'Dark';
  }

  function applySoundUI() {
    el.soundIcon.textContent = state.muted ? '🔇' : '🔊';
    el.soundLabel.textContent = state.muted ? 'Muted' : 'SFX On';
    el.btnSound.setAttribute('aria-pressed', String(state.muted));
  }

  function updateSelectorsUI() {
    el.modeButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === state.mode);
    });
    el.bestOfButtons.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.bestof) === state.bestOf);
    });

    const targetWins = SERIES_TARGETS[state.bestOf] || 3;
    el.seriesTargetBadge.textContent = `First to ${targetWins}`;
  }

  function updateLabelsForMode() {
    const isPvP = state.mode === 'pvp';
    const user = window.RPSAuthHooks && window.RPSAuthHooks.getUser ? window.RPSAuthHooks.getUser() : null;
    const p1Name = isPvP ? 'Player 1' : (user ? user.username : 'Player');
    el.labelP1.textContent = p1Name;
    el.labelP2.textContent = isPvP ? 'Player 2' : 'Computer';
    el.fighterLabelP1.textContent = p1Name.toUpperCase();
    el.fighterLabelP2.textContent = isPvP ? 'PLAYER 2' : 'COMPUTER';
    el.pvpNote.hidden = !isPvP;
  }

  function renderSeriesPips(container, filled, total) {
    container.innerHTML = '';
    for (let i = 0; i < total; i++) {
      const pip = document.createElement('span');
      pip.className = 'pip' + (i < filled ? ' filled' : '');
      container.appendChild(pip);
    }
  }

  function bumpValue(node) {
    node.classList.remove('score-bump');
    void node.offsetWidth; // trigger reflow to restart animation
    node.classList.add('score-bump');
  }

  function updateScoreboard(bumpKey = null) {
    el.scoreP1.textContent = state.scores.p1;
    el.scoreP2.textContent = state.scores.p2;
    el.scoreDraws.textContent = state.scores.draws;
    el.scoreTotal.textContent = state.scores.totalMatches;
    el.scoreStreak.textContent = state.scores.currentStreak;
    el.streakFire.classList.toggle('lit', state.scores.currentStreak >= 2);

    const target = SERIES_TARGETS[state.bestOf] || 3;
    renderSeriesPips(el.pipsP1, state.series.p1, target);
    renderSeriesPips(el.pipsP2, state.series.p2, target);

    el.roundIndicator.textContent = `ROUND ${state.series.round}`;

    if (bumpKey === 'p1') bumpValue(el.scoreP1);
    if (bumpKey === 'p2') bumpValue(el.scoreP2);
    if (bumpKey === 'draw') bumpValue(el.scoreDraws);
    if (bumpKey) bumpValue(el.scoreTotal);
  }

  function calculateWinPercentage() {
    const total = state.stats.wins + state.stats.losses + state.stats.draws;
    if (total === 0) return 0;
    return Math.round((state.stats.wins / total) * 1000) / 10;
  }

  function updateWelcomeStats() {
    const pct = calculateWinPercentage();
    el.welcomeTotalWins.textContent = state.stats.wins;
    el.welcomeWinRate.textContent = `${pct}%`;
    el.welcomeBestStreak.textContent = state.stats.bestStreak;
  }

  function updateStatsAndHistory() {
    const pct = calculateWinPercentage();
    el.statWins.textContent = state.stats.wins;
    el.statLosses.textContent = state.stats.losses;
    el.statDraws.textContent = state.stats.draws;
    el.statWinPct.textContent = `${pct}%`;
    el.statBestStreak.textContent = state.stats.bestStreak;
    el.winrateFill.style.width = `${Math.min(100, pct)}%`;

    updateWelcomeStats();

    // Render history list (last 12 matches, newest first)
    const items = state.history.slice(0, MAX_HISTORY);
    el.historyCount.textContent = items.length;
    el.historyList.innerHTML = '';

    if (items.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'history-empty';
      empty.textContent = 'No matches played yet. Step into the arena!';
      el.historyList.appendChild(empty);
      return;
    }

    items.forEach((match) => {
      const li = document.createElement('li');
      const outcomeClass =
        match.outcome === 'p1' ? 'hist-win' : match.outcome === 'p2' ? 'hist-loss' : 'hist-draw';
      li.className = `history-item ${outcomeClass}`;

      const badgeText =
        match.mode === 'pvp'
          ? match.outcome === 'p1'
            ? 'P1 WIN'
            : match.outcome === 'p2'
              ? 'P2 WIN'
              : 'DRAW'
          : match.outcome === 'p1'
            ? 'WIN'
            : match.outcome === 'p2'
              ? 'LOSS'
              : 'DRAW';

      const m1 = MOVES[match.p1Move];
      const m2 = MOVES[match.p2Move];
      const p1Tag = match.mode === 'pvp' ? 'P1' : 'You';
      const p2Tag = match.mode === 'pvp' ? 'P2' : 'AI';

      const badge = document.createElement('span');
      badge.className = 'hist-badge';
      badge.textContent = badgeText;

      const moves = document.createElement('span');
      moves.className = 'hist-moves';
      moves.textContent = `${m1.icon} ${p1Tag} vs ${m2.icon} ${p2Tag}`;

      const meta = document.createElement('span');
      meta.className = 'hist-meta';
      meta.textContent = `${match.mode === 'pvp' ? '2P' : 'AI'} · #${match.id}`;

      li.append(badge, moves, meta);
      el.historyList.appendChild(li);
    });
  }

  function resetBattlefieldVisuals() {
    el.battlefield.className = 'battlefield';
    el.orbP1.className = 'move-orb';
    el.orbP2.className = 'move-orb';
    el.iconP1.textContent = '❓';
    el.iconP2.textContent = state.mode === 'pvp' ? '❓' : '🤖';
    el.choiceTextP1.textContent = state.mode === 'pvp' ? 'Player 1 turn' : 'Waiting...';
    el.choiceTextP2.textContent = state.mode === 'pvp' ? 'Waiting...' : 'Ready';

    el.countdownOverlay.hidden = true;
    el.resultBanner.className = 'result-banner';
    el.resultHeadline.textContent = 'CHOOSE YOUR WEAPON';
    el.resultDetail.textContent =
      state.mode === 'pvp'
        ? 'Player 1 picks first. Your move stays hidden from Player 2!'
        : 'Select Rock, Paper, or Scissors to launch the countdown.';

    el.turnIndicator.textContent = state.mode === 'pvp' ? 'Player 1 Turn' : 'Pick your move';
    el.turnIndicator.classList.remove('p2-turn');

    setChoiceButtonsDisabled(false);
    el.choiceButtons.forEach((b) => b.classList.remove('selected'));
  }

  function setChoiceButtonsDisabled(disabled) {
    el.choiceButtons.forEach((btn) => {
      btn.disabled = disabled;
    });
  }

  function animateOrbIcon(iconEl, symbol) {
    iconEl.textContent = symbol;
    iconEl.classList.remove('pop');
    void iconEl.offsetWidth;
    iconEl.classList.add('pop');
  }

  function updateAllUI() {
    applyTheme();
    applySoundUI();
    updateSelectorsUI();
    updateLabelsForMode();
    updateScoreboard();
    updateStatsAndHistory();
  }

  /* -------------------- GAMEPLAY FLOW -------------------- */
  function handleMoveSelect(move) {
    if (runtime.screen !== 'game' || runtime.isAnimating) return;
    if (!MOVES[move]) return;

    // Two Player turn-taking flow
    if (state.mode === 'pvp') {
      if (runtime.pvpTurn === 1) {
        runtime.pvpP1Move = move;
        runtime.pvpTurn = 2;
        SoundEngine.lock();

        // Hide Player 1's move so Player 2 can't peek + pulse left energy beam
        el.battlefield.className = 'battlefield p1-waiting';
        el.orbP1.className = 'move-orb locked';
        animateOrbIcon(el.iconP1, '🔒');
        el.choiceTextP1.textContent = 'Move Locked';

        el.orbP2.className = 'move-orb';
        el.iconP2.textContent = '❓';
        el.choiceTextP2.textContent = 'Your turn!';

        el.turnIndicator.textContent = 'Player 2 Turn';
        el.turnIndicator.classList.add('p2-turn');

        el.resultBanner.className = 'result-banner';
        el.resultHeadline.textContent = 'PLAYER 2 — YOUR TURN';
        el.resultDetail.textContent = 'Player 1 locked in. Choose your weapon to begin countdown!';
        return;
      }

      // Player 2 has selected; launch countdown & reveal both moves
      const p1Move = runtime.pvpP1Move;
      const p2Move = move;
      runtime.pvpTurn = 1;
      runtime.pvpP1Move = null;
      startRoundCountdown(p1Move, p2Move);
      return;
    }

    // Player vs Computer: AI independently picks its move with zero access to player's pick
    const computerMove = pickComputerMove();
    startRoundCountdown(move, computerMove);
  }

  function getDuelMeta(p1Move, p2Move) {
    const outcome = determineWinner(p1Move, p2Move);
    if (outcome === 'draw') {
      return { styleClass: 'duel-draw', winnerClass: '', callout: 'CLASH!' };
    }
    const winMove = outcome === 'p1' ? p1Move : p2Move;
    const winnerClass = outcome === 'p1' ? 'duel-winner-p1' : 'duel-winner-p2';
    if (winMove === 'rock') return { styleClass: 'duel-smash', winnerClass, callout: 'SMASH!' };
    if (winMove === 'scissors') return { styleClass: 'duel-snip', winnerClass, callout: 'SNIP!' };
    return { styleClass: 'duel-wrap', winnerClass, callout: 'WRAP!' };
  }

  function startRoundCountdown(p1Move, p2Move) {
    runtime.isAnimating = true;
    setChoiceButtonsDisabled(true);

    // Highlight player's pick in PvC mode (not in PvP so screen stays fair)
    el.choiceButtons.forEach((btn) => {
      btn.classList.toggle('selected', state.mode === 'pvc' && btn.dataset.move === p1Move);
    });

    // Phase 1: Charging energy beams & counter-rotating rings between both players
    el.battlefield.className = 'battlefield state-charging charge-3';

    // Shake fists during countdown (keep actual choices concealed until duel!)
    el.orbP1.className = 'move-orb shaking';
    el.orbP2.className = 'move-orb shaking';
    el.iconP1.textContent = '✊';
    el.iconP2.textContent = '✊';
    el.choiceTextP1.textContent = state.mode === 'pvp' ? 'Locked' : 'Charging...';
    el.choiceTextP2.textContent = state.mode === 'pvp' ? 'Locked' : 'Thinking...';

    el.resultBanner.className = 'result-banner';
    el.resultHeadline.textContent = 'GET READY...';
    el.resultDetail.textContent = 'Both choices locked in — charging the center arena!';

    el.countdownOverlay.hidden = false;

    const steps = [
      { text: '3', cls: 'charge-3', isGo: false, sound: () => SoundEngine.tick(3), delay: 0 },
      { text: '2', cls: 'charge-2', isGo: false, sound: () => SoundEngine.tick(2), delay: 440 },
      { text: '1', cls: 'charge-1', isGo: false, sound: () => SoundEngine.tick(1), delay: 880 },
      { text: 'GO!', cls: 'charge-go', isGo: true, sound: () => SoundEngine.go(), delay: 1320 },
    ];

    steps.forEach((step) => {
      schedule(() => {
        el.battlefield.className = `battlefield state-charging ${step.cls}`;
        el.countdownText.textContent = step.text;
        el.countdownText.classList.toggle('go', step.isGo);
        el.countdownText.classList.remove('pulse-in');
        void el.countdownText.offsetWidth;
        el.countdownText.classList.add('pulse-in');
        step.sound();
      }, step.delay);
    });

    // Phase 2: Center MOVE DUEL animation (actual choices fly into the middle & battle!)
    const duel = getDuelMeta(p1Move, p2Move);
    schedule(() => {
      el.countdownOverlay.hidden = true;
      el.duelIconLeft.textContent = MOVES[p1Move].icon;
      el.duelIconRight.textContent = MOVES[p2Move].icon;
      el.clashBurstText.textContent = duel.callout;

      el.battlefield.className = 'battlefield';
      void el.battlefield.offsetWidth; // reset CSS animation cleanly between rounds
      el.battlefield.className = `battlefield state-duel ${duel.styleClass} ${duel.winnerClass}`;
      el.orbP1.className = 'move-orb clashing';
      el.orbP2.className = 'move-orb clashing';
      el.resultHeadline.textContent = duel.callout;
      el.resultDetail.textContent = `${MOVES[p1Move].label} vs ${MOVES[p2Move].label}!`;
    }, 1680);

    // Impact hit right as the two choice icons collide in the middle
    schedule(() => {
      el.battlefield.classList.add('state-clash', 'impact-shake');
      SoundEngine.clash();
      Particles.burstAtElement(el.battlefield, ['#00e5ff', '#a855f7', '#ff2e93', '#ffffff'], 54);
    }, 2120);

    // Phase 3: Reveal moves & winner after the duel completes
    schedule(() => {
      el.battlefield.className = 'battlefield';
      el.orbP1.classList.remove('clashing');
      el.orbP2.classList.remove('clashing');
      resolveRound(p1Move, p2Move);
    }, 2760);
  }

  function resolveRound(p1Move, p2Move) {
    const outcome = determineWinner(p1Move, p2Move);
    const isPvP = state.mode === 'pvp';

    // Stop shake & reveal selected moves
    el.orbP1.classList.remove('shaking');
    el.orbP2.classList.remove('shaking');
    animateOrbIcon(el.iconP1, MOVES[p1Move].icon);
    animateOrbIcon(el.iconP2, MOVES[p2Move].icon);
    el.choiceTextP1.textContent = MOVES[p1Move].label;
    el.choiceTextP2.textContent = MOVES[p2Move].label;

    // Update scoreboard, series & stats
    state.scores.totalMatches += 1;

    if (outcome === 'p1') {
      state.scores.p1 += 1;
      state.series.p1 += 1;
      state.scores.currentStreak += 1;
      state.stats.wins += 1;
      if (state.scores.currentStreak > state.stats.bestStreak) {
        state.stats.bestStreak = state.scores.currentStreak;
      }

      el.orbP1.classList.add('winner');
      el.orbP2.classList.add('loser');
      el.resultBanner.className = 'result-banner res-win';
      el.resultHeadline.textContent = isPvP ? 'PLAYER 1 WINS!' : 'VICTORY!';
      el.resultDetail.textContent = `${getWinPhrase(p1Move, p2Move)}!`;
      SoundEngine.win();
      Particles.burstCenter(['#00e5ff', '#22ffa2', '#a855f7'], 48);
    } else if (outcome === 'p2') {
      state.scores.p2 += 1;
      state.series.p2 += 1;
      state.scores.currentStreak = 0;
      state.stats.losses += 1;

      el.orbP1.classList.add('loser');
      el.orbP2.classList.add('winner');
      el.resultBanner.className = 'result-banner res-loss';
      el.resultHeadline.textContent = isPvP ? 'PLAYER 2 WINS!' : 'DEFEAT!';
      el.resultDetail.textContent = `${getWinPhrase(p2Move, p1Move)}!`;
      SoundEngine.lose();
      Particles.burstCenter(['#ff2e93', '#a855f7'], 34);
    } else {
      state.scores.draws += 1;
      state.series.draws += 1;
      state.stats.draws += 1;

      el.orbP1.classList.add('draw');
      el.orbP2.classList.add('draw');
      el.resultBanner.className = 'result-banner res-draw';
      el.resultHeadline.textContent = "IT'S A DRAW!";
      el.resultDetail.textContent = `Both picked ${MOVES[p1Move].label}. Rematch this round!`;
      SoundEngine.draw();
    }

    // Record in match history (newest first, capped at 12)
    state.history.unshift({
      id: state.scores.totalMatches,
      mode: state.mode,
      p1Move,
      p2Move,
      outcome,
      timestamp: Date.now(),
    });
    if (state.history.length > MAX_HISTORY) {
      state.history = state.history.slice(0, MAX_HISTORY);
    }

    state.series.round += 1;
    saveState();

    // Sync match strictly server-side if authenticated (server recomputes outcome & achievements)
    if (window.RPSAuthHooks && window.RPSAuthHooks.isSignedIn()) {
      window.RPSAuthHooks.onMatchComplete({ mode: state.mode, p1Move, p2Move });
    }

    updateScoreboard(outcome);
    updateStatsAndHistory();

    // Check if the Best-of series is complete
    const targetWins = SERIES_TARGETS[state.bestOf] || 3;
    if (state.series.p1 >= targetWins || state.series.p2 >= targetWins) {
      schedule(() => {
        showGameOver(state.series.p1 >= targetWins ? 'p1' : 'p2');
      }, 1350);
    } else {
      // Unlock buttons for next round
      schedule(() => {
        runtime.isAnimating = false;
        setChoiceButtonsDisabled(false);
        el.turnIndicator.textContent = isPvP ? 'Player 1 Turn' : 'Next Round — Pick!';
        el.turnIndicator.classList.remove('p2-turn');
        el.choiceButtons.forEach((b) => b.classList.remove('selected'));
      }, 420);
    }
  }

  function showGameOver(winner) {
    const isPvP = state.mode === 'pvp';
    const winnerName =
      winner === 'p1' ? (isPvP ? 'PLAYER 1' : 'YOU') : isPvP ? 'PLAYER 2' : 'COMPUTER';

    el.finalLabelP1.textContent = isPvP ? 'Player 1' : 'Player';
    el.finalLabelP2.textContent = isPvP ? 'Player 2' : 'Computer';
    el.finalScoreP1.textContent = state.series.p1;
    el.finalScoreP2.textContent = state.series.p2;
    el.finalDraws.textContent = state.series.draws;
    el.finalFormat.textContent = `Best of ${state.bestOf}`;
    el.finalStreak.textContent = state.scores.currentStreak;

    if (winner === 'p1') {
      el.gameoverTrophy.textContent = '🏆';
      el.gameoverSubtitle.textContent = isPvP ? 'MATCH COMPLETE' : 'CHAMPION OF THE ARENA';
      el.gameoverTitle.textContent = isPvP ? 'PLAYER 1 WINS!' : 'VICTORY!';
      el.gameoverSummary.textContent = isPvP
        ? `Player 1 dominated the Best of ${state.bestOf} series!`
        : `You conquered the AI in a Best of ${state.bestOf} series!`;
      SoundEngine.champion();
      Particles.confetti();
      if (window.RPSAuthHooks && window.RPSAuthHooks.isSignedIn()) {
        window.RPSAuthHooks.onSeriesWin();
      }
    } else {
      el.gameoverTrophy.textContent = isPvP ? '🏆' : '🤖';
      el.gameoverSubtitle.textContent = 'SERIES COMPLETE';
      el.gameoverTitle.textContent = isPvP ? 'PLAYER 2 WINS!' : 'AI VICTORY';
      el.gameoverSummary.textContent = `${winnerName} claimed the Best of ${state.bestOf} crown. Ready for a rematch?`;
      if (isPvP) {
        SoundEngine.champion();
        Particles.confetti();
      } else {
        SoundEngine.lose();
      }
    }

    switchScreen('gameover');
  }

  function resetCurrentSeries() {
    state.series = {
      p1: 0,
      p2: 0,
      draws: 0,
      round: 1,
    };
    runtime.pvpTurn = 1;
    runtime.pvpP1Move = null;
  }

  function handlePlayAgain() {
    SoundEngine.click();
    resetCurrentSeries();
    saveState();
    switchScreen('game');
  }

  function handleResetScore() {
    SoundEngine.click();
    clearTimers();
    runtime.isAnimating = false;
    resetCurrentSeries();
    if (window.RPSAuthHooks && window.RPSAuthHooks.isSignedIn()) {
      window.RPSAuthHooks.onResetScore();
      resetBattlefieldVisuals();
      updateScoreboard();
      return;
    }
    state.scores = {
      p1: 0,
      p2: 0,
      draws: 0,
      totalMatches: 0,
      currentStreak: 0,
    };
    saveState();
    resetBattlefieldVisuals();
    updateScoreboard();
    showToast('Scoreboard reset! Career stats preserved.');
  }

  function handleClearAllStats() {
    SoundEngine.click();
    clearTimers();
    runtime.isAnimating = false;
    if (window.RPSAuthHooks && window.RPSAuthHooks.isSignedIn()) {
      window.RPSAuthHooks.onClearAll();
      resetCurrentSeries();
      resetBattlefieldVisuals();
      return;
    }
    const { theme, muted, mode, bestOf } = state;
    state = createDefaultState();
    state.theme = theme;
    state.muted = muted;
    state.mode = mode;
    state.bestOf = bestOf;
    saveState();
    resetBattlefieldVisuals();
    updateAllUI();
    showToast('All stats, scores, and history cleared.');
  }

  /* -------------------- MODAL CONTROL -------------------- */
  function openRulesModal() {
    SoundEngine.click();
    el.rulesModal.hidden = false;
    el.btnCloseRules.focus();
  }

  function closeRulesModal() {
    el.rulesModal.hidden = true;
  }

  /* -------------------- EVENT LISTENERS -------------------- */
  function bindEvents() {
    // Navigation
    el.btnStartGame.addEventListener('click', () => {
      SoundEngine.click();
      const targetWins = SERIES_TARGETS[state.bestOf] || 3;
      if (state.series.p1 >= targetWins || state.series.p2 >= targetWins) {
        resetCurrentSeries();
        saveState();
      }
      switchScreen('game');
    });

    el.btnHome.addEventListener('click', () => {
      SoundEngine.click();
      switchScreen('welcome');
    });

    el.btnBackMenu.addEventListener('click', () => {
      SoundEngine.click();
      resetCurrentSeries();
      saveState();
      switchScreen('welcome');
    });

    el.btnPlayAgain.addEventListener('click', handlePlayAgain);

    // Rules modal
    el.btnHowToPlay.addEventListener('click', openRulesModal);
    el.btnWelcomeRules.addEventListener('click', openRulesModal);
    el.btnCloseRules.addEventListener('click', closeRulesModal);
    el.btnRulesGotIt.addEventListener('click', () => {
      SoundEngine.click();
      closeRulesModal();
    });
    el.rulesModal.addEventListener('click', (e) => {
      if (e.target === el.rulesModal) closeRulesModal();
    });

    // Theme Toggle
    el.btnTheme.addEventListener('click', () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      saveState();
      applyTheme();
      SoundEngine.click();
      if (window.RPSAuthHooks && window.RPSAuthHooks.isSignedIn()) {
        window.RPSAuthHooks.onPreferencesChange({ theme: state.theme });
      }
    });

    // Sound Toggle
    el.btnSound.addEventListener('click', () => {
      state.muted = !state.muted;
      saveState();
      applySoundUI();
      if (!state.muted) SoundEngine.click();
      showToast(state.muted ? 'Sound effects muted' : 'Sound effects enabled');
      if (window.RPSAuthHooks && window.RPSAuthHooks.isSignedIn()) {
        window.RPSAuthHooks.onPreferencesChange({ muted: state.muted });
      }
    });

    // Mode Selection (synced across Welcome & Arena)
    el.modeButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextMode = btn.dataset.mode;
        if (nextMode === state.mode) return;
        SoundEngine.click();
        clearTimers();
        runtime.isAnimating = false;
        state.mode = nextMode;
        resetCurrentSeries();
        saveState();
        updateSelectorsUI();
        updateLabelsForMode();
        if (runtime.screen === 'game') {
          resetBattlefieldVisuals();
          updateScoreboard();
        }
        if (window.RPSAuthHooks && window.RPSAuthHooks.isSignedIn()) {
          window.RPSAuthHooks.onPreferencesChange({ mode: state.mode });
        }
        showToast(nextMode === 'pvp' ? 'Two Player Mode activated' : 'Player vs Computer Mode activated');
      });
    });

    // Best Of Selection (synced across Welcome & Arena)
    el.bestOfButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextBestOf = Number(btn.dataset.bestof);
        if (![3, 5, 10].includes(nextBestOf) || nextBestOf === state.bestOf) return;
        SoundEngine.click();
        clearTimers();
        runtime.isAnimating = false;
        state.bestOf = nextBestOf;
        resetCurrentSeries();
        saveState();
        updateSelectorsUI();
        if (runtime.screen === 'game') {
          resetBattlefieldVisuals();
          updateScoreboard();
        }
        if (window.RPSAuthHooks && window.RPSAuthHooks.isSignedIn()) {
          window.RPSAuthHooks.onPreferencesChange({ bestOf: state.bestOf });
        }
        showToast(`Series updated: Best of ${nextBestOf} (First to ${SERIES_TARGETS[nextBestOf]})`);
      });
    });

    // Reset & Clear
    el.btnResetScore.addEventListener('click', handleResetScore);
    el.btnClearStats.addEventListener('click', handleClearAllStats);

    // Move Choice Buttons
    el.choiceButtons.forEach((btn) => {
      btn.addEventListener('click', () => handleMoveSelect(btn.dataset.move));
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !el.rulesModal.hidden) {
        closeRulesModal();
        return;
      }
      if (!el.rulesModal.hidden) return;
      if (runtime.screen !== 'game' || runtime.isAnimating) return;

      const key = e.key.toLowerCase();
      if (key === 'r' || key === '1') handleMoveSelect('rock');
      else if (key === 'p' || key === '2') handleMoveSelect('paper');
      else if (key === 's' || key === '3') handleMoveSelect('scissors');
    });
  }

  /* -------------------- PUBLIC BRIDGE FOR AUTH CLIENT -------------------- */
  window.RPSArena = {
    switchScreen,
    showToast,
    loadAccountState(user, accountState) {
      if (!accountState) return;
      if (accountState.preferences) {
        state.theme = accountState.preferences.theme === 'light' ? 'light' : 'dark';
        state.muted = Boolean(accountState.preferences.muted);
        state.mode = accountState.preferences.mode === 'pvp' ? 'pvp' : 'pvc';
        state.bestOf = [3, 5, 10].includes(Number(accountState.preferences.bestOf))
          ? Number(accountState.preferences.bestOf)
          : 5;
      }
      if (accountState.scores) {
        state.scores = {
          p1: safeInt(accountState.scores.p1),
          p2: safeInt(accountState.scores.p2),
          draws: safeInt(accountState.scores.draws),
          totalMatches: safeInt(accountState.scores.totalMatches),
          currentStreak: safeInt(accountState.scores.currentStreak),
        };
      }
      if (accountState.stats) {
        state.stats = {
          wins: safeInt(accountState.stats.wins),
          losses: safeInt(accountState.stats.losses),
          draws: safeInt(accountState.stats.draws),
          bestStreak: safeInt(accountState.stats.bestStreak),
        };
      }
      state.history = Array.isArray(accountState.history)
        ? accountState.history.slice(0, MAX_HISTORY)
        : [];
      updateAllUI();
    },
    clearToGuestState() {
      clearTimers();
      runtime.isAnimating = false;
      state = loadState();
      resetCurrentSeries();
      resetBattlefieldVisuals();
      updateAllUI();
    },
  };

  /* -------------------- INITIALIZATION -------------------- */
  function init() {
    updateAllUI();
    bindEvents();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
