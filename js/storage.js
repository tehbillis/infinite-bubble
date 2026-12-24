'use strict';
// Players and their progress, saved in the browser (localStorage). No login:
// like Memory Snap 2, anyone on the device can create a player and pick a sign.

// `from`: the campaign level a player must reach before it opens. They come
// one at a time, each with its own introduction (js/lessons.js); `lesson` is
// that introduction's id. Once met, a powerup stays open, even if `from` has
// since moved later (as it did when new things were spaced further apart).
const POWERUPS = {
  comet: { id: 'comet', name: 'Comet', icon: '☄️', from: 17, lesson: 'comet', desc: 'Blazes through every orb in its path. It bounces off one wall, and burns out at the next.' },
  bomb: { id: 'bomb', name: 'Moon Bomb', icon: '💣', from: 8, lesson: 'bomb', desc: 'Bursts every orb around where it lands, tombstones too.' },
  prism: { id: 'prism', name: 'Prism Orb', icon: '🌈', from: 31, lesson: 'prism', desc: 'Matches any colour it touches.' },
  crystal: { id: 'crystal', name: 'Crystal Ball', icon: '🔮', from: 47, lesson: 'ball', desc: 'Foresee the full path and landing spot for 5 casts.' },
};

const POWERUP_IDS = Object.keys(POWERUPS);

// The rest of the game that opens as a player goes: the campaign level to
// reach. Each key is also its lesson's id: once met, it stays open.
const OPENS = {
  meter: 21, // the Cosmic Meter (after two powerups, so it has something to load)
  festivals: 24, // Wheel of the Year festivals and their themes; open sooner while one runs
}; // The Star Forge (and with it the Weekly Sky) is open from the start: its lesson after level 15 shows the way there.

const Store = {
  data: null,

  load() {
    try { this.data = JSON.parse(localStorage.getItem(CONFIG.STORAGE_KEY)); } catch { this.data = null; }
    if (!this.data || !Array.isArray(this.data.players)) this.data = { version: 1, players: [], lastPlayer: null };
    // Skip anything damaged rather than fail to start (a bad entry used to throw here).
    this.data.players = this.data.players.filter(p => p && typeof p === 'object' && typeof p.name === 'string');
    for (const p of this.data.players) this.migrate(p);
    return this.data;
  },

  save() {
    try { localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(this.data)); } catch { /* private mode: play on */ }
  },

  newPlayer(name, sign) {
    return this.migrate({ id: this.newId(), name, sign, created: Date.now() });
  },
  newId() { return `p${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`; },

  // Fill in any fields missing from older saves.
  migrate(p) {
    p.theme ??= 'zodiac';
    p.unlocked ??= 1; // highest playable campaign level
    p.levels ??= {}; // { [n]: { stars, score } }
    p.stardust ??= CONFIG.START_GIFT.stardust;
    p.powerups ??= { ...CONFIG.START_GIFT.powerups };
    p.lives ??= CONFIG.MAX_LIVES;
    p.lifeTs ??= Date.now();
    p.daily ??= { last: null, streak: 0 };
    p.stats ??= { popped: 0, dropped: 0, wins: 0, losses: 0, bestCombo: 0, spirits: 0 };
    p.forge ??= {}; // best score per "difficulty|code"
    p.settings ??= { sound: true, music: true, haptics: true };
    // Volumes, 0 (off) to 1. Saves from before the sliders had only on and off.
    p.settings.soundVol ??= p.settings.sound === false ? 0 : 0.7;
    p.settings.musicVol ??= p.settings.music === false ? 0 : 0.7;
    p.tips ??= {};
    p.winStreak ??= 0;
    p.quests ??= null;
    // Astral Chest: stars counted from here. An older save keeps the stars it has
    // towards its next chest, without a pile of chests at once.
    p.chestBase ??= Math.floor(this.totalStars(p) / CONFIG.STAR_CHEST) * CONFIG.STAR_CHEST;
    p.chestsOpened ??= 0;
    p.firstWinDay ??= null;
    p.festivals ??= {}; // per festival and year, e.g. 'yule-2026': { tokens, reached, greeted }
    p.themesOwned ??= []; // festival themes kept for good
    p.settings.festiveFx ??= true;
    p.settings.hints ??= true;
    this.retireHints(p);
    // Grimoire records (js/grimoire.js). p.sigils stays null until the first check.
    p.stats.goldens ??= 0;
    p.stats.bestDrop ??= 0;
    p.stats.bestStreak ??= p.winStreak;
    p.stats.bestDaily ??= p.daily.streak;
    p.stats.moonTasks ??= 0;
    p.stats.moons ??= 0;
    p.stats.lastMoon ??= null;
    p.stats.nightmare ??= 0;
    p.sigils ??= null;
    p.sigilsOwed ??= []; // tiers whose stardust is still to claim (Grimoire.owe)
    return p;
  },

  addPlayer(name, sign) {
    const p = this.newPlayer(name, sign);
    this.data.players.push(p);
    this.save();
    return p;
  },

  findPlayer(name) {
    const lower = name.trim().toLowerCase();
    return this.data.players.find(p => p.name.toLowerCase() === lower);
  },

  deletePlayer(p) {
    this.data.players = this.data.players.filter(x => x !== p);
    this.save();
  },

  // ---- Lives: one regenerates every 5 minutes, up to the cap. ----
  refreshLives(p, now = Date.now()) {
    if (p.lives >= CONFIG.MAX_LIVES) { p.lifeTs = now; return; }
    const gained = Math.floor((now - p.lifeTs) / CONFIG.LIFE_REGEN_MS);
    if (gained > 0) {
      p.lives = Math.min(CONFIG.MAX_LIVES, p.lives + gained);
      p.lifeTs = p.lives >= CONFIG.MAX_LIVES ? now : p.lifeTs + gained * CONFIG.LIFE_REGEN_MS;
      this.save();
    }
  },

  msToNextLife(p, now = Date.now()) {
    this.refreshLives(p, now);
    return p.lives >= CONFIG.MAX_LIVES ? 0 : CONFIG.LIFE_REGEN_MS - (now - p.lifeTs);
  },

  loseLife(p) {
    this.refreshLives(p);
    if (p.lives >= CONFIG.MAX_LIVES) p.lifeTs = Date.now(); // the regen clock starts now
    p.lives = Math.max(0, p.lives - 1);
    this.save();
  },

  refillLives(p) {
    p.lives = CONFIG.MAX_LIVES;
    p.lifeTs = Date.now();
    this.save();
  },

  // ---- Stardust & powerups (earned, never bought with money). ----
  // why: where it came from or what it bought, e.g. 'win:campaign' or
  // 'powerup:comet', passed on to onDust (js/tuning.js counts them).
  onDust: null,
  spend(p, amount, why = 'other') {
    if (p.stardust < amount) return false;
    p.stardust -= amount;
    this.save();
    this.onDust?.(p, 'spend', amount, why);
    return true;
  },

  earn(p, amount, why = 'other') {
    p.stardust += amount;
    this.save();
    this.onDust?.(p, 'earn', amount, why);
  },

  // What a player can use yet (see POWERUPS' `from` and OPENS).
  openPowerups(p) { return POWERUP_IDS.filter(id => (p?.unlocked || 1) >= POWERUPS[id].from || !!p?.tips?.[POWERUPS[id].lesson]); },
  // Festivals also open while one is running, so a player who arrives
  // mid-festival meets it at once instead of missing it.
  opens(p, what) { return (p?.unlocked || 1) >= OPENS[what] || !!p?.tips?.[what] || (what === 'festivals' && !!Seasons.current()); },

  // A reward's powerups, made fit for this player: one they can't use yet
  // becomes one they can, or stardust before any is open. Changes `r` itself,
  // so it shows what was given.
  fitReward(p, r, rng = Math.random) {
    if (!r.powerups) return r;
    const open = this.openPowerups(p), out = {};
    for (const [id, n] of Object.entries(r.powerups)) {
      if (!n) continue;
      if (open.includes(id)) out[id] = (out[id] || 0) + n;
      else if (open.length) for (let i = 0; i < n; i++) { const k = open[Math.floor(rng() * open.length)]; out[k] = (out[k] || 0) + 1; }
      else r.stardust = (r.stardust || 0) + 20 * n;
    }
    r.powerups = out;
    return r;
  },

  givePowerup(p, id, n = 1) {
    p.powerups[id] = (p.powerups[id] || 0) + n;
    this.save();
  },

  usePowerup(p, id) {
    if (!p.powerups[id]) return false;
    p.powerups[id]--;
    this.save();
    return true;
  },

  totalStars(p) {
    return Object.values(p.levels).reduce((s, l) => s + (l.stars || 0), 0);
  },

  // Record a campaign win; returns info about what changed.
  recordWin(p, n, stars, score) {
    const prev = p.levels[n];
    const first = !prev;
    p.levels[n] = { stars: Math.max(stars, prev?.stars || 0), score: Math.max(score, prev?.score || 0) };
    if (n >= p.unlocked) p.unlocked = n + 1;
    this.retireHints(p);
    p.stats.wins++;
    p.winStreak++;
    this.save();
    return { first, improved: !prev || stars > prev.stars, newBest: !prev || score > prev.score };
  },

  // Past the first 30 levels the aiming hints turn themselves off, once,
  // quietly. A player who turns them back on keeps them.
  retireHints(p) {
    if (p.hintsRetired || p.unlocked <= CONFIG.HINTS_UNTIL) return;
    p.hintsRetired = true;
    p.settings.hints = false;
  },

  // ---- Lucky Streak: tier 0-3 from consecutive wins. ----
  streakTier(p) { return Math.min(3, p.winStreak); },

  // ---- Astral Chest ----
  chest(p) {
    const have = this.totalStars(p) - p.chestBase;
    return { have, goal: CONFIG.STAR_CHEST, ready: have >= CONFIG.STAR_CHEST };
  },

  // Open a full chest. Returns which chest this is (1, 2, 3…), or 0 if none is full.
  openChest(p) {
    if (!this.chest(p).ready) return 0;
    p.chestBase += CONFIG.STAR_CHEST;
    p.chestsOpened++;
    this.save();
    return p.chestsOpened;
  },

  // ---- Wheel of the Year festivals (fest: a Seasons.current() result) ----
  festival(p, fest) {
    const f = (p.festivals[fest.key] ??= { tokens: 0, reached: 0, greeted: false });
    f.gifts ??= 0;
    // If the track is retuned, progress follows the collectibles banked (a
    // step or gift now further away is earned again when reached).
    const end = FESTIVAL_TRACK[FESTIVAL_TRACK.length - 1].at;
    f.reached = Math.min(f.reached, FESTIVAL_TRACK.filter(m => f.tokens >= m.at).length);
    f.gifts = Math.min(f.gifts, Math.max(0, Math.floor((f.tokens - end) / FESTIVAL_RULES.GIFT_EVERY)));
    return f;
  },

  // Blessed wins left: BLESS_PER_DAY more each day of the festival, saved up
  // to BLESS_CAP, so a missed day is not lost.
  blessings(p, fest, today = U.todayKey()) {
    const f = this.festival(p, fest);
    const { BLESS_PER_DAY, BLESS_CAP } = FESTIVAL_RULES;
    if (!f.blessDay) f.bless = BLESS_PER_DAY;
    else {
      const days = U.daysBetween(f.blessDay, today);
      if (days > 0) f.bless = Math.min(BLESS_CAP, f.bless + days * BLESS_PER_DAY);
    }
    if (f.blessDay !== today) { f.blessDay = today; this.save(); }
    return f.bless;
  },

  useBlessing(p, fest, today = U.todayKey()) {
    if (this.blessings(p, fest, today) <= 0) return false;
    this.festival(p, fest).bless--;
    this.save();
    return true;
  },

  // Bank collectibles from a won level. Returns what they reached: track steps
  // ({ at, reward }; the last keeps the festival's theme for good), then gifts
  // past the end ({ gift: n, reward }).
  addTokens(p, fest, n) {
    const f = this.festival(p, fest);
    f.tokens += n;
    const reached = [];
    while (f.reached < FESTIVAL_TRACK.length && f.tokens >= FESTIVAL_TRACK[f.reached].at) reached.push(FESTIVAL_TRACK[f.reached++]);
    const end = FESTIVAL_TRACK[FESTIVAL_TRACK.length - 1].at;
    while (f.tokens >= end + (f.gifts + 1) * FESTIVAL_RULES.GIFT_EVERY) {
      f.gifts++;
      reached.push({ gift: f.gifts, reward: Seasons.gift(f.gifts) });
    }
    if (reached.some(m => m.reward.theme) && !p.themesOwned.includes(fest.id)) p.themesOwned.push(fest.id);
    this.save();
    return reached;
  },

  // Where the player is on the festival track: the next goal (a step, or the
  // next gift), and how far along from the last one.
  festivalProgress(p, fest) {
    const f = this.festival(p, fest);
    const end = FESTIVAL_TRACK[FESTIVAL_TRACK.length - 1].at;
    const step = FESTIVAL_TRACK[f.reached];
    const from = f.reached ? FESTIVAL_TRACK[f.reached - 1].at : 0;
    if (step) return { tokens: f.tokens, from, goal: step.at, step, reward: step.reward };
    const gFrom = end + f.gifts * FESTIVAL_RULES.GIFT_EVERY;
    return { tokens: f.tokens, from: gFrom, goal: gFrom + FESTIVAL_RULES.GIFT_EVERY, gift: f.gifts + 1, reward: Seasons.gift(f.gifts + 1) };
  },

  // Base themes always; a festival theme once kept, or while its festival runs.
  themeAvailable(p, theme, fest) {
    return !theme.festival || p.themesOwned.includes(theme.id) || fest?.id === theme.festival;
  },

  // A win under a full moon: counts each full moon once (Moonstruck).
  noteFullMoon(p, now = Seasons.now()) {
    if (!Seasons.esbat(now)) return false;
    const id = Seasons.lunation(now);
    if (p.stats.lastMoon === id) return false;
    p.stats.lastMoon = id;
    p.stats.moons++;
    this.save();
    return true;
  },

  // ---- First win of the day ----
  firstWinAvailable(p) { return p.firstWinDay !== U.todayKey(); },

  claimFirstWin(p) {
    if (!this.firstWinAvailable(p)) return false;
    p.firstWinDay = U.todayKey();
    this.save();
    return true;
  },

  recordLoss(p) {
    p.stats.losses++;
    p.winStreak = 0;
    this.save();
  },

  // ---- Daily Moon Tasks ----
  quests(p) {
    const today = U.todayKey();
    if (!p.quests || p.quests.day !== today) {
      const rng = U.rng(U.hash(`${p.id}|quests|${today}`));
      const picks = U.shuffle(rng, QUESTS.filter(q => !q.open || q.open(p))).slice(0, 3);
      p.quests = {
        day: today, bonusClaimed: false,
        list: picks.map(q => {
          const tier = Math.floor(rng() * 3);
          return { id: q.id, tier, goal: q.goals[tier], progress: 0, claimed: false };
        }),
      };
      this.save();
    }
    return p.quests;
  },

  // Feed level stats into today's tasks. Returns the tasks that just completed.
  questProgress(p, stats) {
    const qs = this.quests(p);
    const done = [];
    for (const q of qs.list) {
      const def = QUESTS.find(d => d.id === q.id);
      if (!def || q.progress >= q.goal) continue;
      const v = stats[def.stat] || 0;
      q.progress = Math.min(q.goal, def.max ? Math.max(q.progress, v) : q.progress + v);
      if (q.progress >= q.goal) done.push(q);
    }
    this.save();
    return done;
  },

  // ---- Daily fortune ----
  dailyAvailable(p) { return p.daily.last !== U.todayKey(); },

  // pick: which of the day's three cards was drawn (0-2), so the window can
  // lay the same spread out again for the rest of the day.
  claimDaily(p, pick = null) {
    const today = U.todayKey();
    const gap = p.daily.last ? U.daysBetween(p.daily.last, today) : 99;
    p.daily.streak = gap === 1 ? p.daily.streak + 1 : 1;
    p.daily.last = today;
    p.daily.pick = pick;
    this.save();
    return p.daily.streak;
  },
};
