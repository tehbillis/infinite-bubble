'use strict';
// Screens, menus and the flow between them. Boots the game at the bottom.

const { $, el } = U;
const ELEMENT_COLORS = { Fire: '#ff7a59', Earth: '#4fc487', Air: '#5fb4ff', Water: '#9a7bff' };
const findSign = id => SIGNS.find(s => s.id === id) || SIGNS[0];

const App = {
  player: null,
  game: null,
  screen: null,
  pendingSign: 'aries',
  current: null, // what is being played: { mode: 'campaign', n } or { mode: 'forge', opts }
  forge: { difficulty: 'mystic', layout: 'any', objective: 'any', code: Levels.randomCode() },
  // The Star Race screen: which tab and board, an invite link waiting for a
  // player, and a group to join right after joining the race.
  race: { tab: 'groups', by: 'stars', invite: null, joinAfter: null, triedAt: 0, moving: null },
};

// ---------- The back button ----------
// Android's back button (and a browser's) steps back through the page's
// history; with none, it closes the installed game. So while there is
// somewhere to go back to (a window open, or any screen but home and the
// player picker), one extra entry is kept, marked { back: 1 }. The back button
// takes it and goBack does what that window or screen does to go back; at
// home, back leaves. Screens and windows change many times in one tap (a
// window closes, a screen opens), so the entry is set right once things settle.
const Back = {
  leaving: 0, // our own history.back() calls, whose popstate is not a press
  queued: false,
  later() {
    if (this.queued) return;
    this.queued = true;
    setTimeout(() => { this.queued = false; this.sync(); }, 0);
  },
  sync() {
    const root = !modalOpen() && (App.screen === 'homeScreen' || App.screen === 'playersScreen');
    const kept = history.state?.back === 1;
    if (!root && !kept) history.pushState({ back: 1 }, '');
    else if (root && kept && !this.leaving) { this.leaving++; history.back(); }
  },
};
window.addEventListener('popstate', () => {
  if (Back.leaving) Back.leaving--; else goBack();
  Back.later();
});

// A window closes if it may (one that must be answered stays, as with
// Escape); in a level, the game pauses (and back again resumes); any other
// screen goes where its own back button goes.
function goBack() {
  if (modalOpen()) { ModalState.dismiss?.(); return; }
  if (App.screen === 'gameScreen') pauseGame();
  else if (App.screen === 'newPlayerScreen') { Sound.click(); goToPlayers(); }
  else if (App.screen !== 'homeScreen' && App.screen !== 'playersScreen') { Sound.click(); goHome(); }
}

// ---------- Generic helpers ----------
function avatarEl(signId, cls = '') {
  const sign = findSign(signId);
  const node = el('span', { class: `avatar ${cls}`.trim(), 'aria-hidden': 'true', text: signGlyph(sign) });
  node.style.setProperty('--avatar-bg', ELEMENT_COLORS[sign.element]);
  return node;
}

function showScreen(id) {
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id;
  ModalState.stack.length = 0; // a new screen: no dialog waits to come back
  if (id !== App.screen && id !== 'gameScreen') Tuning.use(App.player, `screen:${id.replace(/Screen$/, '').toLowerCase()}`);
  App.screen = id;
  Back.later();
  // Screens scroll inside themselves; the page never should. Undo any scroll
  // the browser left behind (keyboard, reload restoring a position).
  if (document.scrollingElement?.scrollTop) document.scrollingElement.scrollTop = 0;
  if (id !== 'gameScreen' && App.game) App.game.stop();
  if (id !== 'gameScreen') $('introCard').hidden = true;
  Updates.refreshBanner();
}

let toastTimer;
// onTap: the toast opens something more when tapped, and stays a little longer.
function toast(msg, onTap) {
  const t = $('toast');
  Icons.setText(t, msg);
  t.classList.toggle('tappable', !!onTap);
  t.onclick = onTap ? () => { t.hidden = true; clearTimeout(toastTimer); Sound.click(); onTap(); } : null;
  t.hidden = false;
  t.style.animation = 'none';
  void t.offsetWidth;
  t.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, onTap ? 4200 : 2600);
}

// Dialog behaviour: Escape closes a dismissable modal, and focus returns to
// whatever opened it, so keyboard and screen-reader players keep their place.
// stack: dialogs waiting under the one on top (see `over`).
const ModalState = { opener: null, dismiss: null, stack: [] };

// kicker: a line above the title. cls: a class for this one dialog's frame.
// An action that is primary and `later` looks like the rest (but has the
// focus) until ripen() lights it: the win screen's way on, once its rewards are in.
// over: open on top of the dialog that is up, which comes back, as it was,
// when this one closes (a sigil's page from the win screen).
function openModal({ title, body, actions = [], dismissable = true, onClose, kicker, cls, over }) {
  if (over && modalOpen()) { ModalState.stack.push(modalSnapshot()); replayModalIn(); } else ModalState.stack.length = 0;
  const active = document.activeElement;
  if (!$('modal').contains(active)) ModalState.opener = active && active !== document.body ? active : null;
  $('modal').firstElementChild.className = `modal${cls ? ` ${cls}` : ''}`;
  Icons.setText($('modalKicker'), kicker || '');
  $('modalKicker').hidden = !kicker;
  Icons.setText($('modalTitle'), title);
  const b = $('modalBody');
  b.replaceChildren();
  if (typeof body === 'string') b.append(el('p', { text: body }));
  else if (body) b.append(body);
  $('modalActions').replaceChildren(...actions.map(a => el('button', {
    type: 'button', class: `btn ${a.primary && !a.later ? 'btn-primary' : 'btn-ghost'}${a.primary && a.later ? ' btn-later' : ''}${a.small ? ' btn-quiet' : ''}${a.cant ? ' btn-cant' : ''}`, disabled: a.disabled || a.cant,
    onclick: () => { Sound.click(); if (!a.keepOpen) closeModal(); a.onClick?.(); },
  }, a.label)));
  const m = $('modal');
  m.hidden = false;
  $('modalScroll').scrollTop = 0;
  ModalState.dismiss = dismissable ? () => { closeModal(); onClose?.(); } : null;
  m.onclick = e => { if (e.target === m) ModalState.dismiss?.(); };
  const first = $('modalActions').querySelector('.btn-primary, .btn-later') || $('modalActions').querySelector('button');
  first?.focus({ preventScroll: true });
  Back.later();
}

// A `later` action, lit up now: it turns to foil with a pop and a few glows.
function ripen(btn) {
  if (!btn?.classList.contains('btn-later')) return;
  btn.classList.remove('btn-later', 'btn-ghost');
  btn.classList.add('btn-primary', 'btn-ripe');
}

// Everything a dialog is made of, kept as it is (its buttons keep their actions).
function modalSnapshot() {
  return {
    cls: $('modal').firstElementChild.className,
    kicker: [...$('modalKicker').childNodes], kickerHidden: $('modalKicker').hidden,
    title: [...$('modalTitle').childNodes], body: [...$('modalBody').childNodes], actions: [...$('modalActions').childNodes],
    dismiss: ModalState.dismiss, scroll: $('modalScroll').scrollTop, focus: document.activeElement,
  };
}
function replayModalIn() {
  const box = $('modal').firstElementChild;
  box.style.animation = 'none';
  void box.offsetWidth;
  box.style.animation = '';
}

function closeModal() {
  const m = $('modal');
  if (m.hidden) return;
  Back.later();
  const under = ModalState.stack.pop();
  if (under) {
    $('modal').firstElementChild.className = under.cls;
    $('modalKicker').replaceChildren(...under.kicker);
    $('modalKicker').hidden = under.kickerHidden;
    $('modalTitle').replaceChildren(...under.title);
    $('modalBody').replaceChildren(...under.body);
    $('modalActions').replaceChildren(...under.actions);
    ModalState.dismiss = under.dismiss;
    replayModalIn();
    $('modalScroll').scrollTop = under.scroll;
    if (under.focus?.isConnected) under.focus.focus({ preventScroll: true });
    return;
  }
  m.hidden = true;
  ModalState.dismiss = null;
  const back = ModalState.opener;
  // After the button's action: it may open another modal (which keeps this
  // opener) or change screen. In a level, focus stays off the controls so
  // Space keeps swapping orbs.
  setTimeout(() => {
    if (modalOpen()) return;
    ModalState.opener = null;
    if (App.screen === 'gameScreen' || !back?.isConnected || back.closest('[hidden]')) return;
    back.focus({ preventScroll: true });
  }, 0);
}
function modalOpen() { return !$('modal').hidden; }

function bump(id) {
  const n = $(id);
  n.classList.remove('bump');
  void n.offsetWidth;
  n.classList.add('bump');
}

// Little icons fly from `from` into a counter (the stardust pill), which bumps
// as they land, near its left end (where its icon is) or, with `centre`, into
// its middle. Positions are read now, so the source may re-render at once.
function flyRewards(from, toId, icon = '✨', count = 7, centre = false) {
  const to = $(toId);
  if (!from?.isConnected || !to || to.closest('[hidden]') || U.reducedMotion() || !from.animate) return;
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2, x1 = b.left + (centre ? b.width / 2 : 20), y1 = b.top + b.height / 2;
  for (let i = 0; i < count; i++) {
    const s = el('span', { class: 'fly', 'aria-hidden': 'true', text: icon });
    document.body.append(s);
    const mx = x0 + (Math.random() - 0.5) * 120, my = y0 - 30 - Math.random() * 70;
    s.animate([
      { transform: `translate(${x0}px, ${y0}px) scale(0.4)`, opacity: 0 },
      { transform: `translate(${mx}px, ${my}px) scale(1.25)`, opacity: 1, offset: 0.35 },
      { transform: `translate(${x1}px, ${y1}px) scale(0.6)`, opacity: 0.9 },
    ], { duration: 650 + i * 45, delay: i * 35, easing: 'cubic-bezier(.45, 0, .65, 1)', fill: 'backwards' }).onfinish = () => {
      s.remove();
      if (i === count - 1) { bump(toId); Sound.coin(); }
    };
  }
}

// The calibration bot (Levels.generate) can take a noticeable moment on a
// phone, so previews draw the board at once from the cheap generator and run
// the bot after input settles. One pending job at a time: newer requests win.
const Calibration = (() => {
  let timer = null;
  return {
    later(params, done, delay = 150) {
      clearTimeout(timer);
      timer = setTimeout(() => { timer = null; done(Levels.generate(params)); }, delay);
    },
    cancel() { clearTimeout(timer); timer = null; },
  };
})();

// The level's goal in words. Short form for previews and the Forge.
function goalText(level, theme, short = false) {
  if (level.objective !== 'rescue') return short ? 'Clear the sky' : 'Clear every orb from the sky';
  return `Free ${short ? '' : 'all '}${level.spirits} ${theme.spirit.name} ${famMark(theme)}`;
}

// A theme's familiar in a line of text (drawn by js/familiars.js).
const famMark = theme => Icons.mark(theme.spirit.icon);

function livesRow(p) {
  return el('p', { class: 'lives-row' }, heartsRow(p));
}

// Play the current level again (campaign, Star Forge or practice).
function replayCurrent() {
  const cur = App.current;
  if (cur.mode === 'practice') { if (cur.sky) startLessonSky(cur.sky, cur.then); else startPractice(cur.step, { replay: cur.replay }); }
  else if (cur.mode === 'campaign') startCampaign(cur.n); else startForge(cur.opts);
}

// Leaving a level after casting costs a life, like losing it.
// A record of this attempt, for balancing levels (js/tuning.js).
function notePlay(result, ended = null) {
  if (!App.attempt || !App.game?.level) return;
  Tuning.recordAttempt(App.player, Tuning.attemptRecord(App.attempt, App.current, App.game.level, result, ended));
}
// Leaving a level after casting: recorded as a quit.
function noteQuit(g) {
  notePlay({ won: false, score: g.score, ...g.statsSnapshot() }, 'quit');
  App.attempt = null;
  Tuning.send();
}

function forfeitLevel(p) {
  Store.loseLife(p);
  Store.recordLoss(p);
}

function rewardChips(r) {
  const out = [];
  if (r.stardust) out.push(el('span', { class: 'reward-chip', text: `✨ +${r.stardust}` }));
  if (r.firstWin) out.push(el('span', { class: 'reward-chip bonus', text: `🌅 First win today +${r.firstWin} ✨` }));
  for (const b of r.bonuses || []) out.push(el('span', { class: 'reward-chip bonus', text: `${b.icon} ${b.label} +${b.stardust} ✨` }));
  if (r.theme) out.push(el('span', { class: 'reward-chip bonus', text: `🎨 ${THEMES[r.theme].name} theme, yours to keep` }));
  for (const [id, n] of Object.entries(r.powerups || {})) if (n) out.push(el('span', { class: 'reward-chip power-chip', text: `${POWERUPS[id].icon} ${POWERUPS[id].name} ×${n}` }));
  if (r.lives) out.push(el('span', { class: 'reward-chip', text: `💜 +${r.lives} ${r.lives === 1 ? 'life' : 'lives'}` }));
  out.forEach((c, i) => { c.style.animationDelay = `${0.3 + i * 0.15}s`; });
  return el('div', {}, out);
}

// why: where the reward came from, for the tuning counts (see Store.earn).
function grant(p, r, why) {
  Store.fitReward(p, r);
  if (r.stardust) Store.earn(p, r.stardust, why);
  if (r.firstWin) Store.earn(p, r.firstWin, 'first_win');
  for (const b of r.bonuses || []) Store.earn(p, b.stardust, 'sky_bonus');
  for (const [id, n] of Object.entries(r.powerups || {})) if (n) Store.givePowerup(p, id, n);
  if (r.lives) { Store.refreshLives(p); p.lives = Math.min(CONFIG.MAX_LIVES, p.lives + r.lives); Store.save(); }
}

// Open a full Astral Chest and pay it out, there and then: the rewards are
// the player's as the chest starts to open, so leaving partway through its
// opening loses nothing. Returns the reward, or null when no chest is full
// (Store.openChest pays each full chest once, so none opens twice).
function openStarChest(p) {
  const nth = Store.openChest(p);
  if (!nth) return null;
  const reward = starChestReward(nth);
  grant(p, reward, 'star_chest');
  return reward;
}

// A chest's lid flying open (AstralChest.open's onLid).
function chestSound(big) {
  Sound.powerup();
  Sound.coin(2);
  Haptics.buzz(big ? [30, 50, 30, 50, 90] : [20, 40, 60]);
}

// The rewards rise out of an opened chest: each chip starts small at the
// chest's mouth and comes up to its place, one after another. Their places
// are laid out already, hidden (.loot-wait). fast: they are just there.
function lootRise(art, loot, fast = false) {
  const chips = [...loot.querySelectorAll('.reward-chip')];
  for (const c of chips) c.style.animation = 'none'; // measured where they end, not mid-entrance
  loot.classList.remove('loot-wait');
  if (fast || U.reducedMotion()) return;
  const m = AstralChest.mouth(art);
  const from = chips.map(c => { const r = c.getBoundingClientRect(); return [m.x - (r.left + r.width / 2), m.y - (r.top + r.height / 2)]; });
  chips.forEach((c, i) => {
    c.style.animation = '';
    c.style.setProperty('--rx', `${from[i][0]}px`);
    c.style.setProperty('--ry', `${from[i][1]}px`);
    c.classList.add('ac-rise');
    c.style.animationDelay = `${i * 0.12}s`;
    settle(c);
  });
}

const STREAK_TEXT = ['Win a level to start a streak', 'Next level: Cosmic Meter ¼ full', 'Next level: Cosmic Meter ½ full', 'Next level: Cosmic Charge almost ready'];
// Before the Cosmic Meter opens a streak has nothing to charge, but it counts
// all the same (and charges the meter once it opens): these just count wins
// in a row, and hint that it will be worth something.
const STREAK_TEXT_SOON = ['Win a level to start a streak', 'One win in a row. Keep it going!', 'Two in a row! One more lights them all', `Its luck wakes at level ${OPENS.meter}`];

// Three flames, lit up to the Lucky Streak tier; all three lit, they shed embers.
function flamesEl(tier) {
  return el('span', { class: tier >= 3 ? 'flames full' : 'flames', 'aria-hidden': 'true' }, [1, 2, 3].map(i => el('i', { class: i <= tier ? 'lit' : '' }, Icons.node('streak'))));
}

// The festival running now, once festivals have opened for this player.
const festNow = (p = App.player, now) => (Store.opens(p, 'festivals') ? Seasons.current(now) : null);

function applyPlayerSettings() {
  const p = App.player;
  const fest = festNow(p);
  // A festival theme being tried goes back when its festival is over.
  if (!Store.themeAvailable(p, getTheme(p.theme), fest)) { p.theme = THEMES[p.themeBefore] && !THEMES[p.themeBefore].festival ? p.themeBefore : 'zodiac'; Store.save(); }
  Sky.setFestive(p.settings.festiveFx && fest ? fest.overlay : null);
  const theme = getTheme(p.theme);
  applyThemeCss(theme);
  Sky.setTheme(theme);
  App.game?.setTheme(theme);
  Sound.setVolume('sound', p.settings.soundVol);
  Sound.setVolume('music', p.settings.musicVol);
  Haptics.enabled = p.settings.haptics;
}

// ---------- Players ----------
function renderPlayers() {
  const grid = $('playerGrid');
  grid.replaceChildren();
  for (const p of Store.data.players) {
    grid.append(el('div', { class: 'player-tile' }, [
      el('button', { type: 'button', class: 'player-pick', 'aria-label': `Play as ${p.name}`, onclick: () => selectPlayer(p) }, [
        avatarEl(p.sign),
        el('span', { class: 'player-name', text: p.name }),
        el('span', { class: 'player-meta', text: `Level ${p.unlocked} · ★ ${Store.totalStars(p)}` }),
      ]),
      el('button', { type: 'button', class: 'player-delete', 'aria-label': `Remove ${p.name}`, text: '×', onclick: () => confirmDelete(p) }),
    ]));
  }
  grid.append(el('button', { type: 'button', class: 'player-new', onclick: openNewPlayer }, [
    el('span', { class: 'player-new-plus', text: '+' }),
    el('span', { class: 'player-name', text: 'New player' }),
  ]));
  // Played before on another phone or browser: bring that player here (js/transfer.js).
  grid.append(el('button', { type: 'button', class: 'player-new player-import', onclick: () => { Sound.click(); importPlayer(); } }, [
    el('span', { class: 'player-new-plus', text: '📲' }),
    el('span', { class: 'player-name', text: 'Import a player' }),
    el('span', { class: 'player-meta', text: 'from another device' }),
  ]));
}

function confirmDelete(p) {
  openModal({
    title: `Remove ${p.name}?`,
    body: 'Their stars, stardust and powerups will vanish into the void.',
    actions: [{ label: 'Keep' }, { label: 'Remove', primary: true, onClick: () => { if (Race.joined(p) && Race.available()) Race.leave(p).catch(() => {}); Tuning.forget(p); Store.deletePlayer(p); renderPlayers(); } }],
  });
}

function goToPlayers() {
  closeModal();
  App.player = null;
  applyThemeCss(getTheme('zodiac'));
  Sky.setTheme(getTheme('zodiac'));
  Sky.setFestive(Seasons.current()?.overlay);
  renderPlayers();
  showScreen('playersScreen');
}

function renderSignPicker() {
  const picker = $('signPicker');
  picker.replaceChildren(...SIGNS.map(sign => {
    const selected = sign.id === App.pendingSign;
    return el('button', {
      type: 'button', role: 'radio', class: 'sign-option', 'aria-checked': String(selected), 'aria-label': sign.name,
      tabindex: selected ? '0' : '-1',
      onclick: () => { App.pendingSign = sign.id; Sound.click(); renderSignPicker(); picker.querySelector('[aria-checked="true"]').focus(); },
    }, [avatarEl(sign.id), sign.name]);
  }));
  const s = findSign(App.pendingSign);
  $('signDetail').textContent = `${s.name} · ${s.dates} · ${s.element} sign, ${s.trait} and bright`;
}

function openNewPlayer() {
  $('playerName').value = '';
  $('formError').textContent = '';
  App.pendingSign = SIGNS[Math.floor(Math.random() * 12)].id;
  renderSignPicker();
  showScreen('newPlayerScreen');
  $('playerName').focus();
}

$('newPlayerForm').addEventListener('submit', e => {
  e.preventDefault();
  Sound.unlock();
  const name = $('playerName').value.trim().replace(/\s+/g, ' ');
  if (!name) $('formError').textContent = 'Please type your name.';
  else if (Store.findPlayer(name)) $('formError').textContent = 'That name is taken. Try another!';
  else {
    const p = Store.addPlayer(name, App.pendingSign);
    selectPlayer(p);
    setTimeout(() => welcomeModal(p), 400);
    return;
  }
  $('playerName').focus();
});
$('cancelNewPlayer').addEventListener('click', goToPlayers);
$('importInstead').addEventListener('click', () => { Sound.click(); importPlayer(); });

function welcomeModal(p) {
  const sign = findSign(p.sign);
  const fest = festNow(p);
  // Arriving mid-festival: its greeting comes next, then the first level.
  const play = () => (fest && !Store.festival(p, fest).greeted ? greetFestival(fest, () => startCampaign(p.unlocked)) : startCampaign(p.unlocked));
  openModal({
    title: `Welcome, ${p.name}`,
    body: el('div', {}, [
      el('p', { text: `The ${sign.name} stars have been expecting you. Here's a little something to begin your journey:` }),
      rewardChips({ stardust: CONFIG.START_GIFT.stardust, powerups: CONFIG.START_GIFT.powerups }),
    ]),
    actions: [{ label: 'Let’s play! ✦', primary: true, onClick: play }],
  });
  Sound.powerup();
}

function selectPlayer(p) {
  Sound.unlock();
  App.player = p;
  Store.data.lastPlayer = p.id;
  Store.save();
  Tuning.use(p, 'session');
  Tuning.use(p, `site:${Race.site() || 'other'}`);
  Tuning.snapshot(p);
  Lessons.migrate(p);
  applyPlayerSettings();
  goHome();
  maybeInvite();
}

// ---------- Home ----------
function goHome() {
  closeModal();
  renderHome();
  showScreen('homeScreen');
}

function renderHome() {
  const p = App.player;
  const sign = findSign(p.sign);
  $('homeAvatar').replaceWith(Object.assign(avatarEl(p.sign), { id: 'homeAvatar' }));
  $('homeName').textContent = p.name;
  updateResources();
  const h = Horoscope.forDay(sign);
  const now = Seasons.now();
  const date = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const fest = festNow(p, now);
  const sky = Seasons.skyBonuses(p.sign, now);
  $('horoscope').replaceChildren(...[
    el('div', { class: 'horo-head' }, [avatarEl(p.sign), el('div', {}, [el('p', { class: 'horo-title', text: `${sign.name} · Today's reading` }), el('p', { class: 'horo-date', text: `${date} · ☉ ${findSign(Seasons.sunSign(now)).name} season` })])]),
    fest ? el('p', { class: 'horo-fest', text: `${fest.icon} ${U.pick(U.rng(U.hash(fest.key + U.todayKey(now))), fest.readings)}` }) : null,
    el('p', { class: 'horo-text', text: h.text }),
    sky.length ? el('p', { class: 'horo-sky', text: `${sky.map(b => `${b.icon} ${b.note}`).join(' · ')}: wins pay +50% stardust` }) : null,
    el('div', { class: 'horo-facts' }, [el('span', { text: `🌙 ${h.mood}` }), el('span', { text: `🔮 ${h.lucky}` }), el('span', { text: `🎲 lucky ${h.number}` })]),
  ].filter(Boolean));
  const lp = Levels.campaign(p.unlocked);
  renderPlayButton(lp, Store.firstWinAvailable(p));
  // Levels past the pre-baked table calibrate on the device: do it now, idle, so Play is instant.
  if (Levels.generate(lp, { calibrate: false }).estimated) Calibration.later(lp, () => {}, 400);
  renderShelf(p);
  renderFestivalBanner();
  renderProgressRow();
  renderRaceCard();
  renderQuests();
  const sigils = noteSigils();
  renderGrimoireStrip();
  if (sigils.length && sigils[0].first) whenHomeFree(p, () => grimoireAwakens(sigils), 1500);
  else if (sigils.length) sigilToast(sigils);
  const lesson = Lessons.dueHome(p);
  // While a festival runs, its greeting is how festivals are first met.
  if (fest && !Store.festival(p, fest).greeted && (!lesson || lesson.id === 'festivals')) {
    whenHomeFree(p, () => { if (!Store.festival(p, fest).greeted) greetFestival(fest); }, 700);
  } else if (lesson) whenHomeFree(p, () => homeLesson(lesson), 900);
  Sky.setConstellation(sign.id);
}

// Play is a gilded arched window onto the chapter's constellation: each
// level of the chapter one of its stars (Art.levelStars), the ones won lit,
// the next one pulsing, the Full Moon waiting at the edge of the glass. The
// sign sits in the keystone, "Play" and the level on a foil plate across the
// sill, and until the day's first win a wax seal on its corner. Tapped, the
// line to the next star draws in, the star flares and the window falls
// towards it (PLAY_START), then the level opens.
const PLAY_START = 900;
const PLAY_ARCH = (() => {
  const { circ, rng } = Art;
  const beads = Array.from({ length: 15 }, (_, i) => {
    const t = Math.PI * (1 - (i + 0.5) / 15);
    return circ(100 + 86.5 * Math.cos(t), 42 - 35 * Math.sin(t), 0.75);
  }).join('');
  const rnd = rng(72);
  const dust = Array.from({ length: 26 }, () => circ(22 + rnd() * 156, 16 + rnd() * 66, 0.35 + rnd() * 0.5)).join('');
  return { beads, dust, OUT: 'M10 88V42A90 38 0 0 1 190 42V88Z', GLASS: 'M17 88V42A83 32 0 0 1 183 42V88Z', HAIR: 'M13.5 88V42A86.5 35 0 0 1 186.5 42V88' };
})();

function playWindow(lp) {
  const { s4, circ, rg, rgo, sky, r2 } = Art;
  const { beads, dust, OUT, GLASS, HAIR } = PLAY_ARCH;
  const MOON = [170, 47];
  // The constellation in the glass, x 42-158, y 14-62: a star for each level.
  const { stars, lines, levels } = Art.levelStars(lp.sign.id);
  const lv = new Map(levels.map((s, i) => [s, i + 1]));
  const won = lp.pos - 1;
  const pts = stars.map((s, i) => {
    const n = lv.get(i) || 0;
    return { x: r2(42 + s.x * 116), y: r2(14 + s.y * 48), n, won: n && n <= won, cur: n === lp.pos };
  });
  const segs = lines.map(([a, b]) => ({ a: pts[a], b: pts[b], won: pts[a].won && pts[b].won, next: (pts[a].won && pts[b].cur) || (pts[b].won && pts[a].cur) }));
  const cur = lp.boss ? { x: MOON[0], y: MOON[1] } : pts.find(p => p.cur);
  const lineEls = segs.map(s => `<path class="${s.won ? 'cl won' : s.next ? 'cl nx' : 'cl'}" d="M${s.a.x} ${s.a.y}L${s.b.x} ${s.b.y}"/>`).join('');
  const draw = segs.filter(s => s.next).map(s => {
    const [from, to] = s.a.won ? [s.a, s.b] : [s.b, s.a];
    return `<path class="draw" pathLength="1" d="M${from.x} ${from.y}L${to.x} ${to.y}"/>`;
  }).join('');
  const starEls = pts.map((p, i) => {
    const at = `transform-origin:${p.x}px ${p.y}px`;
    if (p.cur) return `<g class="cur" style="${at}"><circle class="halo" cx="${p.x}" cy="${p.y}" r="9" fill="url(#pbPtGlow@)"/><circle class="ring" cx="${p.x}" cy="${p.y}" r="5"/><path class="lt" d="${s4(p.x, p.y, 4)}"/></g>`;
    if (p.won) return `<g class="won" style="${at};--d:${-i * 0.7}s"><circle cx="${p.x}" cy="${p.y}" r="6" fill="url(#pbPtSoft@)"/><path class="lt" d="${s4(p.x, p.y, 3)}"/></g>`;
    return `<circle class="${p.n ? 'todo' : 'minor'}" cx="${p.x}" cy="${p.y}" r="${p.n ? 1.25 : 0.9}"/>`;
  }).join('');
  const [mx, my] = MOON;
  const moon = lp.boss
    ? `<g class="cur moon" style="transform-origin:${mx}px ${my}px"><circle class="halo" cx="${mx}" cy="${my}" r="15" fill="url(#pbPtGlow@)"/><circle class="ring" cx="${mx}" cy="${my}" r="9"/><circle class="lt" cx="${mx}" cy="${my}" r="7"/><path class="crater" d="${circ(mx - 2.4, my - 1.6, 1.5)}${circ(mx + 2.2, my + 2, 2)}${circ(mx + 2.4, my - 3.2, 0.9)}"/></g>`
    : `<circle class="moon-off" cx="${mx}" cy="${my}" r="5.5"/>`;
  const light = 'var(--pbLight)';
  return '<svg class="pb-art" viewBox="0 0 200 96" aria-hidden="true">'
    + `<defs>${sky('pbPtSky', 10, 88)}${rg('pbPtGlow', cur.x, cur.y, 9, light)}${rgo('pbPtSoft', light, 0.5)}${rg('pbPtFlood', cur.x, cur.y, 150, light, 1, [0.35, 0.85])}${rg('pbPtSill', 100, 90, 70, 'var(--pbFoil)', 0.22)}`
    + `<clipPath id="pbPtClip@"><path d="${GLASS}"/></clipPath></defs>`
    + '<path class="sh" d="M8 93H192V96H8Z" opacity=".5"/>'
    + `<g clip-path="url(#pbPtClip@)"><g class="glass" style="transform-origin:${cur.x}px ${cur.y}px">`
    + '<rect x="10" y="4" width="180" height="88" fill="url(#pbPtSky@)"/>'
    + '<rect x="10" y="4" width="180" height="88" fill="url(#pbPtSill@)"/>'
    + `<path class="dust" d="${dust}"/>`
    + '<path class="shoot" pathLength="100" d="M28 20L70 36"/>'
    + lineEls + draw + moon + starEls
    + '<rect class="flash" x="10" y="4" width="180" height="88"/>'
    + '<rect class="flood" x="10" y="4" width="180" height="88" fill="url(#pbPtFlood@)"/>'
    + '</g></g>'
    + `<path class="m" fill-rule="evenodd" d="${OUT}${GLASS}"/>`
    + `<path class="k" style="stroke-width:.45" d="${HAIR}"/>`
    + `<path class="j" d="${beads}"/>`
    + '<path class="m" d="M91 0.6H109L106 15H94Z"/><path class="lnd" style="stroke:var(--pbLine);stroke-width:.4" d="M93.4 2.6H106.6L104.4 13.1H95.6Z"/>'
    + `<text class="glyph" x="100" y="8.2" font-size="8" fill="var(--pbLine)">${signGlyph(lp.sign)}</text>`
    + `<path class="lt" d="${s4(13.5, 80, 1.6)}${s4(186.5, 80, 1.6)}${s4(13.5, 50, 1.2)}${s4(186.5, 50, 1.2)}"/>`
    + '<path class="m" d="M3 86.4H197L195.4 91.6H4.6Z"/><path class="hl" d="M5 87.4H195"/>'
    + '</svg>';
}

function renderPlayButton(lp, seal) {
  const b = $('playButton');
  b.classList.remove('starting', 'is-down');
  b.classList.toggle('boss', lp.boss);
  b.setAttribute('aria-label', `Play level ${lp.n}, ${lp.title.replace(' · ', ' ')}${seal ? `. First win today: plus ${CONFIG.FIRST_WIN_BONUS} stardust` : ''}`);
  const stage = el('span', { class: 'pb-stage' });
  stage.innerHTML = Art.uniq(playWindow(lp)
    + `<span class="pb-at pb-plate" style="--y:88%"><span class="pb-label">Play</span><span class="pb-sub"></span></span>`
    + (seal ? Art.seal(CONFIG.FIRST_WIN_BONUS) : ''));
  stage.querySelector('.pb-sub').textContent = `Level ${lp.n} · ${lp.title}`;
  b.replaceChildren(stage);
}

// ---------- Lessons (js/lessons.js) ----------
// A lesson's picture: the game's own orbs at work, in the player's theme.
function lessonDemo(lesson) {
  return Lessons.demo(lesson.id, { theme: getTheme(App.player.theme), token: (Seasons.current() || Seasons.next())?.token });
}

// Something new, in a window of its own: a ribbon saying what kind of thing
// it is, its picture in a gilded frame, and any powerups that come with it,
// which fly down to the power bar when the player is ready. onOk runs after
// the button; onClose after Escape or a tap outside.
function lessonWindow(lesson, { label = lesson.ok || 'Lovely ✦', onOk, onClose = onOk, more = [] } = {}) {
  const gift = lesson.gift ? el('span', { class: 'reward-chip lesson-gift', text: Lessons.giftText(lesson) }) : null;
  Sound.powerup();
  openModal({
    kicker: `✦ ${Lessons.kicker(lesson)} ✦`,
    cls: 'lesson-modal',
    title: lesson.title,
    body: el('div', { class: 'lesson' }, [
      el('div', { class: 'lesson-stage' }, lessonDemo(lesson)),
      el('p', { class: 'lesson-text', text: lesson.text }),
      gift,
    ]),
    actions: [...more, {
      label, primary: true, keepOpen: true,
      onClick: () => {
        if (gift) flyRewards(gift, `power-${lesson.power}`, POWERUPS[lesson.power].icon, 4, true);
        closeModal();
        onOk?.();
      },
    }],
    onClose,
  });
}

// Something new has opened (festivals, the Star Forge): a little welcome.
function homeLesson(lesson) {
  const p = App.player;
  if (p.tips[lesson.id]) return;
  Lessons.learn(p, lesson);
  Tuning.use(p, `lesson:${lesson.id}`);
  const forge = lesson.id === 'forge';
  // The Forge's can wait: it has shown the way there, so it won't ask again.
  const more = forge ? [{ label: 'Another time', small: true, onClick: renderHome }] : [];
  lessonWindow(lesson, { label: forge ? 'Show me ✦' : 'Lovely ✦', onOk: forge ? openForge : renderHome, onClose: renderHome, more });
}

// ---------- Wheel of the Year ----------
const fmtDay = d => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

// What a festival track step pays, in words (no theme once it is kept).
function trackRewardText(r, fest, owned = false) {
  const out = [];
  if (r.stardust) out.push(`✨ ${r.stardust}`);
  for (const [id, n] of Object.entries(r.powerups || {})) out.push(`${POWERUPS[id].icon}${n > 1 ? `×${n}` : ''}`);
  if (r.lives) out.push(`💜 ${r.lives}`);
  if (r.theme && !owned) out.push(`🎨 ${THEMES[fest.id].name}`);
  return out.join('  ');
}

const FEST_LAST = () => FESTIVAL_TRACK[FESTIVAL_TRACK.length - 1].at;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// How far from one goal on the track to the next, as a bar width.
const festPct = pr => `${Math.min(100, Math.max(0, ((pr.tokens - pr.from) / (pr.goal - pr.from)) * 100))}%`;

// Home: the festival running now (its track), or the next one coming.
function renderFestivalBanner() {
  const p = App.player, b = $('festivalBanner');
  const fest = festNow(p);
  b.hidden = !Store.opens(p, 'festivals');
  if (b.hidden) return;
  if (!fest) {
    const nx = Seasons.next();
    b.className = 'festival-banner quiet';
    b.replaceChildren(
      arcanaEl(nx),
      el('span', { class: 'fb-main' }, [el('b', { text: `${nx.name} is coming` }), el('span', { text: `The Wheel turns in ${nx.daysUntil} ${nx.daysUntil === 1 ? 'day' : 'days'}` })]),
    );
    b.onclick = () => { Sound.click(); festivalModal(nx); };
    return;
  }
  const pr = Store.festivalProgress(p, fest);
  const owned = p.themesOwned.includes(fest.id);
  const bless = Store.blessings(p, fest);
  const urgent = fest.daysLeft <= 3 && !owned;
  b.className = 'festival-banner';
  b.replaceChildren(
    arcanaEl(fest),
    el('span', { class: 'fb-main' }, [
      el('b', { text: `${fest.name} festival` }),
      el('span', { text: pr.step ? `${pr.tokens}/${pr.goal} ${fest.token.glyph} · next: ${trackRewardText(pr.reward, fest, owned)}` : `${THEMES[fest.id].name} kept · 🎁 ${pr.tokens}/${pr.goal} ${fest.token.glyph}` }),
      el('span', { class: 'quest-bar' }, el('span', { class: 'quest-fill', style: { width: festPct(pr) } })),
      bless ? el('span', { class: 'fb-bless', text: `✦ ${plural(bless, 'blessed win', 'blessed wins')}: ${fest.token.glyph} count double` }) : null,
    ]),
    el('span', { class: `fb-days${urgent ? ' urgent' : ''}`, text: fest.daysLeft === 1 ? 'Last day!' : `${fest.daysLeft}d left` }),
  );
  b.onclick = () => { Sound.click(); festivalModal(fest); };
}

// Try (or wear) a festival theme; remember the everyday one to go back to.
function useTheme(id) {
  const p = App.player;
  Tuning.use(p, `theme:${id}`);
  if (!getTheme(p.theme).festival) p.themeBefore = p.theme;
  p.theme = id;
  Store.save();
  applyPlayerSettings();
  Sound.chime(2);
}

// A swatch of a theme's sky and orbs (Themes screen and festival cards),
// in that theme's own colours.
function themeSwatch(t) {
  return el('div', { class: 'theme-swatch palette', style: { ...themeVars(t), background: `linear-gradient(180deg, ${t.sky[0]}, ${t.sky[1]} 60%, ${t.sky[2]})` } },
    t.orbs.slice(0, 6).map(o => el('i', { style: { '--fill': o.fill } }, el('b', { plain: o.glyph }))));
}

// A sabbat's trump card, printed in its festival theme's colours whatever
// theme is in use. `big` adds the card's name, for the festival's own screen.
function arcanaEl(fest, big = false) {
  const { n, name } = fest.arcana;
  return el('span', { class: `arcana palette${big ? ' big' : ''}`, style: themeVars(THEMES[fest.id]), role: big ? 'img' : null, 'aria-label': big ? `${fest.name}: ${n}, ${name}` : null, 'aria-hidden': big ? null : 'true' }, [
    el('span', { class: 'arcana-n', text: n }),
    el('span', { class: 'arcana-icon', text: fest.icon }),
    el('span', { class: 'arcana-name', text: name }),
  ]);
}

// Details of a festival: its lore, the track, and its theme. `fest` may be
// one still to come (from Seasons.next()).
function festivalModal(fest) {
  const p = App.player;
  const theme = THEMES[fest.id];
  const live = Seasons.current()?.key === fest.key;
  const owned = p.themesOwned.includes(fest.id);
  const f = live ? Store.festival(p, fest) : null;
  const body = [arcanaEl(fest, true), el('p', { class: 'arcana-meaning', text: fest.arcana.meaning }), el('p', { text: fest.lore })];
  if (live) {
    const { BLESS_PER_DAY, BLESS_CAP, GREAT_VALUE, GIFT_EVERY } = FESTIVAL_RULES;
    const bless = Store.blessings(p, fest);
    body.push(el('p', { class: 'muted', style: { marginTop: '8px' }, text: `${fest.quest} Look for ${fest.token.glyph} on orbs: pop or drop them, and win the level to keep them.` }));
    body.push(el('div', { class: 'fest-rules' }, [
      el('p', {}, [el('b', { text: '✦ Blessed wins. ' }), `Your first ${BLESS_PER_DAY} wins each day count double, and a missed day saves them, up to ${BLESS_CAP}. `, el('b', { class: 'fest-now', text: bless ? `${bless} waiting now.` : 'More tomorrow.' })]),
      el('p', {}, [el('b', { text: `🌟 Great ${fest.token.name}. ` }), `Some skies hide one worth ${GREAT_VALUE}. A Full Moon always does.`]),
    ]));
    body.push(el('div', { class: 'fest-track' }, FESTIVAL_TRACK.map((m, i) => el('div', { class: `fest-step${i < f.reached ? ' done' : ''}${i === f.reached ? ' next' : ''}` }, [
      el('span', { class: 'fest-at', text: `${m.at} ${fest.token.glyph}` }),
      el('span', { class: 'fest-reward', text: trackRewardText(m.reward, fest, owned) }),
      el('span', { class: 'fest-check', text: i < f.reached ? '✓' : i === f.reached ? `${f.tokens}/${m.at}` : '' }),
    ]))));
    body.push(el('p', { class: 'muted', text: f.reached < FESTIVAL_TRACK.length ? `Then a 🎁 gift for every ${GIFT_EVERY} more.` : `🎁 A gift for every ${GIFT_EVERY} more: ${f.tokens}/${Store.festivalProgress(p, fest).goal} ${fest.token.glyph}` }));
  } else {
    body.push(el('p', { class: 'muted', style: { marginTop: '8px' }, text: `The festival runs ${fmtDay(fest.start)} to ${fmtDay(new Date(fest.end - 1))}, with ${fest.name} itself on ${fmtDay(fest.date)}. While it runs, gather ${fest.token.name} ${fest.token.glyph} for rewards and keep its theme.` }));
  }
  body.push(el('div', { class: 'fest-theme' }, [
    themeSwatch(theme),
    el('p', {}, [el('b', { text: theme.name }), el('span', { class: 'muted', text: owned ? ' · yours to keep' : live ? ` · try it now; ${FEST_LAST()} ${fest.token.glyph} keeps it` : ' · a festival theme' })]),
  ]));
  if (live) body.push(el('p', { class: 'muted', text: `${fest.daysLeft} ${fest.daysLeft === 1 ? 'day' : 'days'} left · ${fest.name} is ${fmtDay(fest.date)}` }));
  const canUse = (live || owned) && p.theme !== fest.id;
  openModal({
    title: live ? `Blessed ${fest.name}` : `${fest.name} is coming`,
    body: el('div', {}, body),
    actions: [{ label: 'Close' }, canUse ? { label: `Use ${theme.name} ✦`, primary: true, onClick: () => { useTheme(fest.id); renderHome(); } } : null].filter(Boolean),
  });
}

// The first visit during a festival: a greeting and the theme to try.
// `then`: what comes after, however the window is closed (else home stays).
function greetFestival(fest, then) {
  const p = App.player;
  Store.festival(p, fest).greeted = true;
  // It introduces festivals too, so their lesson needn't come as well.
  if (!p.tips.festivals) { Lessons.learn(p, Lessons.get('festivals')); Tuning.use(p, 'lesson:festivals'); }
  Store.save();
  const theme = THEMES[fest.id];
  openModal({
    title: `Blessed ${fest.name}!`,
    body: el('div', {}, [
      arcanaEl(fest, true),
      el('p', { class: 'arcana-meaning', text: fest.arcana.meaning }),
      el('p', { text: fest.lore }),
      el('p', { class: 'muted', style: { marginTop: '8px' }, text: `For ${fest.daysLeft} days, ${fest.token.name} ${fest.token.glyph} appear on orbs. Collect them for rewards all the way, and ${FEST_LAST()} to keep the ${theme.name} theme. Your first ${FESTIVAL_RULES.BLESS_PER_DAY} wins each day are blessed: they count double.` }),
      el('div', { class: 'fest-theme' }, [themeSwatch(theme)]),
    ]),
    actions: [{ label: 'Later', onClick: then }, p.theme !== fest.id ? { label: `Try ${theme.name} ✦`, primary: true, onClick: () => { useTheme(fest.id); (then || renderHome)(); } } : null].filter(Boolean),
    onClose: then,
  });
  Sound.praise();
}

// Win screen: bank the collectibles, fill the bar towards the next goal, and
// pay any track rewards and gifts reached.
function festivalWinRow(p, fest, gained, blessed) {
  const ownedBefore = p.themesOwned.includes(fest.id);
  const before = Store.festivalProgress(p, fest);
  const reached = Store.addTokens(p, fest, gained);
  const after = Store.festivalProgress(p, fest);
  const pay = { stardust: 0, powerups: {}, lives: 0 };
  for (const m of reached) {
    pay.stardust += m.reward.stardust || 0;
    pay.lives += m.reward.lives || 0;
    for (const [id, n] of Object.entries(m.reward.powerups || {})) pay.powerups[id] = (pay.powerups[id] || 0) + n;
    if (m.reward.theme && !ownedBefore) pay.theme = fest.id;
  }
  if (reached.length) grant(p, pay, 'festival');
  const fill = el('div', { class: 'quest-fill', style: { width: festPct(before) } });
  const count = el('span', { class: 'chest-count', text: `${before.tokens}/${before.goal}` });
  const bless = Store.blessings(p, fest);
  const row = el('div', { class: 'chest-row fest-row' }, [
    el('span', { class: 'chest-icon', 'aria-hidden': 'true', text: fest.icon }),
    el('div', { class: 'chest-main' }, [
      el('p', { class: 'chest-title' }, [`${fest.name}: +${gained} ${fest.token.name}`, blessed ? el('span', { class: 'fest-x2', text: ' ✦ ×2' }) : null]),
      el('div', { class: 'quest-bar' }, fill),
      blessed ? el('p', { class: 'fest-bless-left', text: bless ? `✦ ${plural(bless, 'blessed win', 'blessed wins')} left` : '✦ More blessed wins tomorrow' }) : null,
    ]),
    count,
    reached.length ? el('div', { class: 'fest-paid zoomable zoom-wait' }, [
      el('p', { class: 'chest-title', text: pay.theme ? `✦ ${THEMES[fest.id].name} is yours to keep!` : reached.some(m => m.at) ? '✦ Festival reward!' : '🎁 Festival gift!' }),
      rewardChips(pay),
    ]) : null,
  ]);
  // In its turn on the win screen (see playWin): the bar fills to the goal it
  // was on and what that goal pays zooms in; past one, the bar starts on the next.
  const paid = row.querySelector('.fest-paid');
  const restart = () => {
    fill.style.transition = 'none';
    fill.style.width = '0%';
    void fill.offsetWidth;
    fill.style.transition = '';
    fill.style.width = festPct(after);
  };
  // The next row doesn't wait out the usual gap: it comes in as the bar ends.
  row.play = fast => {
    count.textContent = `${after.tokens}/${after.goal}`;
    if (!reached.length) { fill.style.width = festPct(after); return WIN_PACE.bar - WIN_PACE.gap; }
    Sound.chime(4);
    if (fast) { paid.classList.remove('zoom-wait'); restart(); return 0; }
    fill.style.width = '100%';
    setTimeout(() => paid.classList.remove('zoom-wait'), WIN_PACE.bar);
    setTimeout(restart, WIN_PACE.bar + 300);
    return WIN_PACE.bar * 2 + 300 + WIN_PACE.zoom - WIN_PACE.gap;
  };
  return row;
}

// ---------- The Curio Shelf: the home menu ----------
// Six things on two shelves (js/menu.js), drawn in the theme in use: the
// globe shows the constellation of the chapter being played, and the spread
// is the theme in use between two others. While a fortune waits, the Eye is
// open and the wall behind it glows.
function renderShelf(p) {
  MenuArt.setTheme(getTheme(p.theme), Object.values(THEMES), Levels.campaign(p.unlocked).sign.id);
  for (const b of $('homeMenu').children) b.querySelector('.sh-obj').innerHTML = MenuArt.SHELF[b.dataset.k]();
  shelfFortune(Store.dailyAvailable(p));
}
function shelfFortune(waiting) {
  const b = $('fortuneButton');
  b.classList.toggle('waiting', waiting);
  if (waiting) b.setAttribute('aria-label', 'Daily Fortune: a card is waiting'); else b.removeAttribute('aria-label');
}
// A tap: the thing's own moment (.tap: the globe's ring spins, the cork
// flies, the Eye opens wide, the hearts rise…), and its screen opens a beat
// later, once the moment has begun. At once with reduced motion.
const SHELF_BEAT = 260;
let shelfGoing = false;
function shelfButton(id, open) {
  $(id).addEventListener('click', e => {
    const b = e.currentTarget;
    if (U.reducedMotion()) { open(); return; }
    if (shelfGoing) return;
    shelfGoing = true;
    replayClass(b, 'tap');
    setTimeout(() => b.classList.remove('tap'), 950);
    setTimeout(() => { shelfGoing = false; if (App.screen === 'homeScreen') open(); }, SHELF_BEAT);
  });
}

// ---------- Grimoire: the Sealed Charter ----------
// The Grimoire is a charter on vellum, and each sigil's tier the seal hung
// from it on silk cords, as on old royal charters: a lead bulla (round and
// plain), a silver seal (scalloped), a gold bulla (rayed: the Golden Bull)
// and the Stone, an eight-pointed red star. Shape, metal and glyph tell the
// tiers apart. A claim is a seal pressed: a brass matrix comes down on the
// red wax. The metals' gradients are in index.html (#sealM1…#sealM4).
const sealGlyph = ch => `${ch}︎`;
// A seal: the sigil's glyph struck in the middle, the tier's at its foot.
// tier 0: the empty place for one. cords: hung on its silk cords (64 x 78).
function sealSvg(glyph, tier, { cords = true, cls = '' } = {}) {
  const { pol, r2 } = Art, cx = 32, cy = cords ? 42 : 32, R = 27;
  const ring = (f, n) => Array.from({ length: n }, (_, i) => { const a = i * (360 / n); return `${i ? 'L' : 'M'}${pol(cx, cy, f(a * Math.PI / 180), a).map(r2).join(' ')}`; }).join('') + 'Z';
  const shape = [
    null,
    ring(t => R * (1 + 0.025 * Math.sin(5 * t) + 0.018 * Math.cos(3 * t + 1)), 60),
    ring(t => R * (0.93 + 0.07 * Math.abs(Math.cos(7 * t))), 112),
    Array.from({ length: 48 }, (_, i) => `${i ? 'L' : 'M'}${pol(cx, cy, i % 2 ? R * 0.86 : R * 1.02, i * 7.5).map(r2).join(' ')}`).join('') + 'Z',
    Array.from({ length: 16 }, (_, i) => `${i ? 'L' : 'M'}${pol(cx, cy, i % 2 ? R * 0.74 : R * 1.04, i * 22.5).map(r2).join(' ')}`).join('') + 'Z',
  ][tier];
  const cordsHtml = cords ? '<path class="cd" d="M24 -6C25 4 27 10 29 18M40 -6C39 4 37 10 35 18"/><path class="cdt" d="M24 -6C25 4 27 10 29 18M40 -6C39 4 37 10 35 18"/>' : '';
  const gl = escHtml(sealGlyph(glyph));
  let face;
  if (!tier) face = `<circle class="e0" cx="${cx}" cy="${cy}" r="${R - 2}"/><text class="g0" x="${cx}" y="${cy + 1}">${gl}</text>`;
  else {
    const inner = tier === 4
      ? `<path class="ft" d="${Array.from({ length: 8 }, (_, i) => `M${cx} ${cy}L${pol(cx, cy, R * 1.04, i * 45).map(r2).join(' ')}`).join('')}"/><circle class="ed" cx="${cx}" cy="${cy}" r="13.5"/>`
      : `<circle class="rg" cx="${cx}" cy="${cy}" r="${R - 7}"/><circle class="rgl" cx="${cx}" cy="${cy + 0.8}" r="${R - 7}"/>`
        + (tier === 1 ? `<circle class="pt" cx="${cx - 12}" cy="${cy - 11}" r="1"/><circle class="pt" cx="${cx + 13}" cy="${cy + 8}" r="0.9"/><circle class="pt" cx="${cx + 9}" cy="${cy - 14}" r="0.7"/>` : '');
    face = `<path class="sh" d="${shape}" transform="translate(1.2 2.4)"/><path class="ed" d="${shape}"/>${inner}`
      + (tier === 4 ? '' : `<path class="hl" d="M${cx - 18} ${cy - 6}A19 19 0 0 1 ${cx - 6} ${cy - 18}"/>`)
      + `<text class="g" x="${cx}" y="${cy + 0.5}">${gl}</text><text class="m" x="${cx}" y="${cy + (tier === 4 ? 21.5 : 23.4)}">${escHtml(sealGlyph(SIGIL_TIERS[tier - 1].glyph))}</text>`;
  }
  return `<svg class="ch-seal t${tier} ${cls}" viewBox="${cords ? '0 -6 64 78' : '0 0 64 64'}" aria-hidden="true"><circle class="glow" cx="${cx}" cy="${cy}" r="34" fill="url(#sealGlow)"/><g class="bd">${cordsHtml}${face}</g></svg>`;
}
// A sigil's seal as an element (size: its width; hung on cords, it's a little taller).
const sigilEl = (glyph, tier, size = '56px', cords = false) => el('span', { class: `ch-sigil${cords ? ' corded' : ''}`, style: { '--size': size }, 'aria-hidden': 'true', html: sealSvg(glyph, tier, { cords }) });
// The ink rule: a bar written in ink on the vellum, k from 0 to 1.
const inkRule = k => `<span class="ch-ink" style="--k:${Math.round(U.clamp(k, 0, 1) * 100)}%"><i></i></span>`;
// Sparks bursting from the middle of their box (with .just or .tap on a parent).
function sealSparks(n = 10, r = 46, cls = '') {
  return `<span class="ch-sparks ${cls}" aria-hidden="true">${Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 360 + (i % 2 ? 14 : -8), d = r * (i % 3 === 0 ? 1 : i % 3 === 1 ? 0.72 : 0.86);
    const [x, y] = Art.pol(0, 0, d, a);
    return `<i style="--x:${x}px;--y:${y}px;--d:${(i % 4) * 0.05}s;--s:${i % 3 === 0 ? 10 : 7}px"></i>`;
  }).join('')}</span>`;
}
// The brass matrix that presses a seal.
const SEAL_MATRIX = '<svg class="ch-mx" viewBox="0 0 50 66" aria-hidden="true"><path class="hd" d="M19 2h12q3 0 3 3v22q0 3 3 5l2 2H11l2-2q3-2 3-5V5q0-3 3-3Z"/><path class="br" d="M8 34h34l2 6v14H6V40Z"/><path class="br" d="M5 54h40v6H5Z"/></svg>';
const SEAL_PRESS = 460;

const tierName = t => SIGIL_TIERS[t - 1].short || SIGIL_TIERS[t - 1].name;

// The highest new tier of each sigil, for showing.
const topTiers = list => [...new Map(list.map(x => [x.sigil.id, x])).values()];

// How far a sigil is from its last tier to its next (0-1), as every bar of it shows.
function sigilK(pr) {
  if (pr.goal === null) return 1;
  return U.clamp((pr.value - pr.from) / (pr.goal - pr.from), 0, 1);
}

// Inscribe sigil tiers newly reached and pay their stardust. Returns them.
// A new tier's stardust waits to be claimed on its sigil's page (claimSigil).
// The Grimoire's awakening, for a save from before it, pays what was already
// earned at once: its own window shows it.
function noteSigils() {
  const p = App.player;
  const list = Grimoire.check(p);
  if (list.some(x => x.first)) grant(p, { stardust: Grimoire.reward(list) }, 'grimoire');
  else if (list.length) Grimoire.owe(p, list);
  return list;
}

// Tapped: the inscribed sigils' pages, over whatever window is up.
// Every tier just reached is marked on the pages ("id:tier").
// onChange: after a claim on them.
const openSigils = (list, onChange) => {
  const top = topTiers(list);
  sigilModal(top[0].sigil, top.map(x => x.sigil), { over: true, fresh: new Set(list.map(x => `${x.sigil.id}:${x.tier}`)), onChange });
};

function sigilToast(list) {
  const top = topTiers(list);
  toast(top.length === 1 ? `📖 ${top[0].sigil.glyph} ${top[0].sigil.name}: ${tierName(top[0].tier)}! Tap to claim ${Grimoire.reward(list)} ✨` : `📖 ${top.length} sigils inscribed! Tap to claim ${Grimoire.reward(list)} ✨`, () => openSigils(list, renderHomeIfShown));
  Sound.praise();
}

// A tier's stardust, claimed on its sigil's page. It is paid at once; the
// press (the matrix coming down on the wax) is only to see.
function claimSigil(s, tier, onClaim) {
  const p = App.player, dust = Grimoire.claim(p, s.id, tier);
  if (!dust) return 0;
  grant(p, { stardust: dust }, 'grimoire');
  Sound.powerup();
  onClaim?.();
  return dust;
}
const renderHomeIfShown = () => { if (App.screen === 'homeScreen') renderGrimoireStrip(); };

// Run fn on the home screen once no other window is open (a festival greeting
// comes first).
function whenHomeFree(p, fn, delay = 800, tries = 20) {
  setTimeout(() => {
    if (App.player !== p || App.screen !== 'homeScreen') return;
    if (modalOpen()) { if (tries > 0) whenHomeFree(p, fn, 1000, tries - 1); return; }
    fn();
  }, delay);
}

// Win screen: sigils inscribed by this level, a line of the ledger: the
// newest seal falls in on its cords, and a line for each sigil is stamped in
// under the title. Its stardust waits (see .claim) until it is claimed on the
// sigils' pages.
function sigilWinRow(list) {
  if (!list.length) return null;
  const top = topTiers(list), last = top[top.length - 1];
  const end = el('span', { class: 'ch-end' });
  const show = () => {
    const n = Grimoire.owed(App.player, list);
    row.classList.toggle('claim', n > 0);
    end.className = `ch-end ${n ? 'claim-pill' : 'chest-count'}`;
    Icons.setText(end, n ? `Claim ${n} ✨` : 'Claimed ✓');
  };
  const row = el('button', {
    type: 'button', class: 'chest-row tap-row sigil-row ch ch-row',
    onclick: () => { Sound.click(); openSigils(list, show); },
  }, [
    el('span', { class: 'vc-md', html: sealSvg(last.sigil.glyph, last.tier) }),
    el('span', { class: 'chest-main' }, el('span', { class: 'chest-title', text: top.length === 1 ? 'Sigil inscribed!' : `${top.length} sigils inscribed!` })),
    el('span', { class: 'ch-lines', html: top.map((x, i) => `<span class="ch-rl" style="--i:${i}">${sealSvg(x.sigil.glyph, x.tier, { cords: false })}<span><b>${escHtml(x.sigil.name)}</b>: ${escHtml(tierName(x.tier))}</span></span>`).join('') }),
    end,
  ]);
  row.shown = () => {
    Sound.praise();
    if (U.reducedMotion()) return;
    replayClass(row, 'arrive');
    setTimeout(() => row.classList.remove('arrive'), 2600);
  };
  show();
  return row;
}

// The first visit: sigils already earned before there was a Grimoire.
function grimoireAwakens(list) {
  const top = topTiers(list);
  openModal({
    title: 'The Grimoire awakens',
    body: el('div', {}, [
      el('p', { class: 'fest-icon', 'aria-hidden': 'true', text: '📖' }),
      el('p', { text: `A charter of sigils, written by what you do. Each is sealed as you go: in lead, then silver, then gold, and at last with the Philosopher’s Stone. Your deeds are already on it:` }),
      el('div', { class: 'sigil-awaken ch' }, top.map(x => sigilEl(x.sigil.glyph, x.tier, '48px', true))),
      el('p', { class: 'muted', text: `${list.length} ${list.length === 1 ? 'sigil' : 'sigils'} inscribed` }),
      rewardChips({ stardust: Grimoire.reward(list) }),
    ]),
    actions: [{ label: 'Later' }, { label: 'Open it ✦', primary: true, onClick: openGrimoire }],
  });
  Sound.praise();
}

// Home: a little scroll unrolled between two lacquer rollers above the
// shelf, its seal hanging at the left: the sigil nearest its next tier, with
// the count, the name, how far, and the ink rule; while stardust waits, the
// seal of the sigil that earned it glows and the line is a foil pill to
// claim it; with every sigil the Stone, the Work is done.
function renderGrimoireStrip() {
  const p = App.player;
  const c = Grimoire.count(p), near = Grimoire.nearest(p);
  const owing = topTiers(Grimoire.owing(p)), strip = $('grimoireStrip');
  let seal, name, line, label, state;
  if (owing.length) {
    const top = owing[owing.length - 1], dust = Grimoire.owed(p);
    state = 'claim';
    seal = sealSvg(top.sigil.glyph, top.tier);
    name = owing.length === 1 ? `${top.sigil.name}: ${tierName(top.tier)}` : `${owing.length} sigils inscribed`;
    line = `<span class="ch-pill">${Icons.html(`Claim ${dust} ✨`)}</span>`;
    label = `Grimoire: ${owing.length === 1 ? `${top.sigil.name}: ${tierName(top.tier)} inscribed!` : `${owing.length} sigils inscribed!`} Claim ${dust} stardust`;
  } else if (near) {
    state = 'near';
    const pr = near.pr, l = `${U.fmtNum(pr.value)}/${U.fmtNum(pr.goal)} to ${tierName(pr.tier + 1)}`;
    seal = sealSvg(near.s.glyph, pr.tier);
    name = near.s.name;
    line = `<span class="ch-ln">${escHtml(l)}</span>${inkRule(near.k)}`;
    label = `Grimoire: ${near.s.name}, ${l}; ${c.earned} of ${c.total} inscribed`;
  } else {
    state = 'done';
    seal = sealSvg('✶', 4);
    name = 'The Great Work is done';
    line = '<span class="ch-ln">Every seal is the Stone</span>';
    label = 'Grimoire: every sigil is the Stone. The Great Work is done.';
  }
  strip.className = `grimoire-strip ch ch-home s-${state}`;
  strip.setAttribute('aria-label', label);
  strip.innerHTML = `<span class="ch-scroll" aria-hidden="true"><span class="ch-roll l"></span><span class="ch-roll r"></span><span class="ch-sheet">${seal}${sealSparks(8, 34, 'go')}`
    + `<span class="ch-txt"><span class="ch-k">Grimoire <b>${c.earned}/${c.total}</b></span><span class="ch-nm">${escHtml(name)}</span>${line}</span></span></span>`;
}

function openGrimoire() {
  Tuning.use(App.player, 'grimoire');
  noteSigils();
  renderGrimoire(true);
  showScreen('grimoireScreen');
}

// The Grimoire screen: three charters, one for each group, with the seals
// hung across them (rows of four, or three for five, so none sits alone).
function renderGrimoire(intro = false) {
  const p = App.player;
  const c = Grimoire.count(p);
  $('grimoireCount').textContent = `${c.earned}/${c.total}`;
  let i = 0;
  const cell = s => {
    const pr = Grimoire.progress(p, s), owed = Grimoire.owed(p, s.id);
    const b = el('button', {
      type: 'button', class: `ch-cell t${pr.tier}${owed ? ' owes' : ''}${pr.goal === null ? ' top' : ''}`, style: { '--i': i++ % 7 },
      'aria-label': `${s.name}: ${pr.tier ? tierName(pr.tier) : 'not yet inscribed'}${owed ? `, ${owed} stardust to claim` : ''}`,
      onclick: () => { Sound.click(); sigilModal(s, [s], { onChange: () => renderGrimoire() }); },
      html: `${sealSvg(s.glyph, pr.tier)}<span class="nm">${escHtml(s.name)}</span>${inkRule(sigilK(pr))}${owed ? `<span class="ch-tagd">${Icons.html(`${owed} ✨`)}</span>` : ''}`,
    });
    return b;
  };
  const box = $('grimoire');
  box.className = `grimoire ch${intro && !U.reducedMotion() ? ' intro' : ''}`;
  box.replaceChildren(
    el('p', { class: 'ch-intro', text: 'Each sigil is sealed in lead, then silver, then gold, and at last with the Philosopher’s Stone.' }),
    el('div', { class: 'ch-legend', html: SIGIL_TIERS.map((t, n) => `<span>${sealSvg(t.glyph, n + 1, { cords: false })}${escHtml(tierName(n + 1))}</span>`).join('') }),
    ...SIGIL_GROUPS.map(g => {
      const list = SIGILS.filter(s => s.group === g.id);
      return el('section', { class: 'ch-doc' }, [
        el('h3', { text: g.name }),
        el('p', { class: 'sub', text: g.sub }),
        el('div', { class: 'ch-grid', style: { '--c': list.length === 5 || list.length === 3 ? 3 : 4 } }, list.map(cell)),
      ]);
    }),
  );
  if (intro) setTimeout(() => box.classList.remove('intro'), 1600);
}

// A sigil's page, its own charter: its seal swinging at the top, where it is
// in the Work, its lore, and the four tiers. A tier reached has its seal and
// a tick, or a disc of red wax to claim its stardust; the next shows how far
// along it is, in ink; the rest are faint. fresh: tiers just reached
// ("id:tier"), marked New. just: a tier claimed this moment, pressed.
function sigilDetail(s, fresh = new Set(), just = null) {
  const pr = Grimoire.progress(App.player, s);
  const jt = just && just.startsWith(`${s.id}:`) ? Number(just.split(':')[1]) : 0;
  const rows = SIGIL_TIERS.map((t, i) => {
    const n = i + 1, state = i < pr.tier ? 'done' : i === pr.tier ? 'next' : 'locked';
    const isNew = state === 'done' && fresh.has(`${s.id}:${n}`), owes = state === 'done' && Grimoire.owes(App.player, s.id, n);
    const end = owes
      ? `<button type="button" class="ch-wax st-claim" data-tier="${n}"><small>Claim</small><span>${Icons.html(`${t.reward} ✨`)}</span></button>${SEAL_MATRIX}`
      : `<span class="st">${state === 'done' ? '✓' : state === 'next' ? `${U.fmtNum(pr.value)}/${U.fmtNum(s.goals[i])}` : Icons.svg('lock')}</span>${jt === n ? SEAL_MATRIX : ''}`;
    return `<div class="ch-t ${state}${isNew ? ' fresh' : ''}${jt === n ? ' just' : ''}" data-n="${n}">${sealSvg(t.glyph, state === 'done' ? n : 0, { cords: false })}`
      + `<span><b>${escHtml(tierName(n))}${isNew ? '<span class="ch-new">New!</span>' : ''}</b><span class="tx">${escHtml(s.text(s.goals[i]))}</span>${state === 'next' ? inkRule(sigilK(pr)) : ''}</span>${end}</div>`;
  }).join('');
  return el('div', {
    class: `ch-p${jt ? ' just' : ''}`,
    html: `<div class="ch-big${jt ? ' burst' : ''}">${sealSvg(s.glyph, pr.tier)}${jt ? `${sealSparks(12, 64)}<span class="ch-plus" aria-hidden="true">${Icons.html(`+${SIGIL_TIERS[jt - 1].reward} ✨`)}</span>` : ''}</div>`
      + `<p class="ch-stage">${escHtml(pr.tier ? `${SIGIL_TIERS[pr.tier - 1].name} · ${SIGIL_TIERS[pr.tier - 1].stage}` : 'Not yet inscribed')}</p>`
      + `<p class="ch-lore">${escHtml(s.lore)}</p><div class="ch-ts">${rows}</div>`
      + (s.best ? `<p class="ch-lore ch-best">Your best: ${U.fmtNum(pr.value)}</p>` : ''),
  });
}

// One sigil's page, or several to swipe through (left and right, the arrows,
// or the arrow keys), with dots for where you are. With several, the ribbon
// counts them ("Sigil 1 of 2"), the page nudges sideways as it opens and the
// next arrow pulses until it is used, so the rest aren't missed.
function sigilModal(s, list = [s], { over = false, fresh, onChange } = {}) {
  let i = Math.max(0, list.indexOf(s)), just = null;
  const many = list.length > 1;
  const page = el('div', { class: 'sigil-page' });
  const dots = many ? el('div', { class: 'sigil-dots', 'aria-hidden': 'true' }, list.map(() => el('span'))) : null;
  const go = d => {
    const k = U.clamp(i + d, 0, list.length - 1);
    if (k === i) return;
    i = k;
    carousel.classList.remove('hint');
    Sound.click();
    show(d);
  };
  const nav = (d, label) => el('button', { type: 'button', class: `sigil-nav ${d < 0 ? 'prev' : 'next'}`, 'aria-label': label, onclick: () => go(d) }, d < 0 ? '‹' : '›');
  const prev = many ? nav(-1, 'Previous sigil') : null, next = many ? nav(1, 'Next sigil') : null;
  const show = d => {
    Icons.setText($('modalTitle'), list[i].name);
    if (many) Icons.setText($('modalKicker'), `Sigil ${i + 1} of ${list.length}`);
    page.replaceChildren(sigilDetail(list[i], fresh, just));
    $('modal').firstElementChild.classList.toggle('has-claim', !!page.querySelector('.ch-wax'));
    page.classList.remove('from-left', 'from-right');
    if (d) { void page.offsetWidth; page.classList.add(d > 0 ? 'from-right' : 'from-left'); }
    if (!many) return;
    [...dots.children].forEach((dot, k) => dot.classList.toggle('on', k === i));
    prev.disabled = i === 0;
    next.disabled = i === list.length - 1;
  };
  // A claim: paid at once; the matrix comes down on the wax, then the page
  // shows the tier's seal pressed, its sparks and the stardust rising.
  page.addEventListener('click', e => {
    const b = e.target.closest('.ch-wax');
    if (!b || b.disabled) return;
    const sig = list[i], tier = Number(b.dataset.tier);
    if (!claimSigil(sig, tier, onChange)) return;
    b.disabled = true;
    b.classList.remove('st-claim');
    const press = () => { if (list[i] !== sig || !page.isConnected) return; just = `${sig.id}:${tier}`; show(0); just = null; };
    if (U.reducedMotion()) { press(); return; }
    b.closest('.ch-t').classList.add('claiming');
    setTimeout(press, SEAL_PRESS);
  });
  // A swipe: mostly sideways, and far enough to mean it.
  let start = null;
  const swipe = many ? {
    onpointerdown: e => { start = { x: e.clientX, y: e.clientY }; },
    onpointerup: e => {
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      start = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.3) go(dx < 0 ? 1 : -1);
    },
    onpointercancel: () => { start = null; },
  } : {};
  const carousel = el('div', { class: `sigil-carousel${many ? ' many hint' : ''}`, ...swipe }, [prev, page, next]);
  openModal({
    title: list[i].name,
    kicker: many ? `Sigil ${i + 1} of ${list.length}` : undefined,
    body: el('div', {}, [carousel, dots]),
    actions: [{ label: 'Close', primary: true }],
    cls: 'ch ch-modal',
    over,
  });
  show(0);
}

// Home: the Lucky Streak ladder and the Astral Chest, side by side.
function renderProgressRow() {
  const p = App.player;
  $('progressRow').replaceChildren(homeStreakCard(p), homeChestCard(p));
}

// The Lucky Streak card is its candelabrum (js/streak.js), a candle lit for
// each win in a row, and at three or more a wax seal with the count. Home
// remembers what it last showed each player, so coming back to it after a
// win lights the new candles one by one, and after a loss snuffs them out.
const streakShown = new Map(); // player id → { tier, n }
function homeStreakCard(p) {
  const tier = Store.streakTier(p), n = p.winStreak;
  const text = Store.opens(p, 'meter') ? STREAK_TEXT : STREAK_TEXT_SOON;
  const was = streakShown.get(p.id);
  streakShown.set(p.id, { tier, n });
  const moving = was && !U.reducedMotion() && (tier !== was.tier || n < was.n);
  const from = moving ? was.tier : tier;
  const art = LuckyStreak.node(from);
  const sub = el('p', { class: 'prog-sub', text: text[from] });
  const stage = el('div', { class: 'ls-stage' }, [art, el('p', { class: 'prog-title', text: 'Lucky Streak' }), sub]);
  const card = el('div', { class: `prog-card streak${tier ? ' hot' : ''}` }, stage);
  const seal = (count, how) => {
    let c = stage.querySelector('.ls-count');
    if (count == null) { c?.remove(); return; }
    if (!c) { c = el('span', { class: 'ls-count', 'aria-hidden': 'true' }); stage.append(c); }
    c.textContent = `×${count}`;
    c.classList.remove('stamp', 'gone');
    if (how) { void c.offsetWidth; c.classList.add(how); }
  };
  const words = el('span', { class: 'sr-only', text: tier ? `${n} ${n === 1 ? 'win' : 'wins'} in a row` : 'No streak yet' });
  stage.append(words);
  // Still three or more, one more win: the seal is stamped again with its new count.
  if (from >= 3) seal(moving ? was.n : n, was && !moving && n > was.n && !U.reducedMotion() ? 'stamp' : null);
  if (!moving) return card;
  const swap = t => { sub.classList.add('swap'); setTimeout(() => { sub.textContent = t; sub.classList.remove('swap'); }, 220); };
  // Each new candle catches in turn, from the first unlit one; the third stamps the seal on.
  const light = (lit, at) => {
    for (let i = lit + 1; i <= tier; i++) {
      setTimeout(() => {
        if (!card.isConnected) return;
        LuckyStreak.ignite(art, i);
        swap(text[i]);
        if (i >= 3) setTimeout(() => seal(n, 'stamp'), 250);
      }, at + (i - lit - 1) * 1250);
    }
  };
  if (n < was.n) {
    // A loss (and maybe wins since): every candle gutters out and the seal
    // falls away; then any wins since light theirs again.
    setTimeout(() => {
      LuckyStreak.snuff(art);
      if (from >= 3) seal(was.n, 'gone');
      setTimeout(() => { seal(null); if (!tier) swap(text[0]); }, 1150);
      light(0, 2200);
    }, 500);
  } else light(from, 500);
  return card;
}

// A full chest on the home screen (left full on the win screen, say) opens by
// itself in its card once no window is in front of it, and pays out as it
// starts to open. It waits HOME_CHEST_WAIT first, longer than home takes to
// open a window of its own (a festival greeting, a lesson, the Grimoire's
// awakening), so none of them covers it as it opens. Home is drawn again
// often (a window closing, a Moon Task claimed), so a chest waiting or
// opening keeps its card through that until its rewards have had their
// moment (HOME_CHEST_HOLD); then the card shows the next chest filling. It
// can't open twice: openStarChest pays only a full chest, and only the
// card's own chest (homeChest) is opened.
let homeChest = null; // { p, card, title, art, meter, opened, until }
const HOME_CHEST_WAIT = 1600, HOME_CHEST_HOLD = 4000;

function homeChestCard(p) {
  const chest = Store.chest(p);
  const s = homeChest;
  if (s?.p === p && (s.opened ? performance.now() < s.until : chest.ready)) {
    if (!s.opened) whenHomeFree(p, () => openHomeChest(s), HOME_CHEST_WAIT);
    return s.card;
  }
  homeChest = null;
  const art = AstralChest.node(chest.ready ? 'ready' : '', { card: true });
  const meter = el('div', { class: 'chest-meter' }, [
    el('div', { class: 'quest-bar' }, el('div', { class: 'quest-fill', style: { width: `${(Math.min(chest.have, chest.goal) / chest.goal) * 100}%` } })),
    el('span', { class: 'prog-sub', text: `${Math.min(chest.have, chest.goal)}/${chest.goal} ★` }),
  ]);
  const title = el('p', { class: 'prog-title', text: 'Astral Chest' });
  const card = el('div', { class: `prog-card chest${chest.ready ? ' ready' : ''}` }, [
    title,
    el('div', { class: 'chest-home' }, [el('span', { class: 'chest-stage' }, art), meter]),
  ]);
  if (chest.ready) {
    const fresh = homeChest = { p, card, title, art, meter, opened: false, until: Infinity };
    whenHomeFree(p, () => openHomeChest(fresh), HOME_CHEST_WAIT);
  }
  return card;
}

// A chest's rewards in short, for the home card: icons and numbers, and the
// same in words for a screen reader.
function lootChips(r) {
  const words = [], chips = [];
  const add = (text, said) => { chips.push(el('span', { class: 'reward-chip mini', 'aria-hidden': 'true', text })); words.push(said); };
  if (r.stardust) add(`✨${r.stardust}`, `${r.stardust} stardust`);
  for (const [id, n] of Object.entries(r.powerups || {})) if (n) add(`${POWERUPS[id].icon}×${n}`, `${POWERUPS[id].name} ×${n}`);
  if (r.lives) add(`💜${r.lives}`, `${r.lives} ${r.lives === 1 ? 'life' : 'lives'}`);
  return [...chips, el('span', { class: 'sr-only', plain: `${r.big ? 'Grand Astral Chest' : 'Astral Chest'} opened: ${words.join(', ')}` })];
}

function openHomeChest(s) {
  if (s !== homeChest || s.opened || !s.card.isConnected) return;
  const reward = openStarChest(s.p);
  if (!reward) { homeChest = null; renderProgressRow(); return; }
  s.opened = true;
  const loot = el('div', { class: 'chest-loot loot-wait', role: 'status' }, lootChips(reward));
  s.meter.replaceWith(loot);
  s.card.classList.add('opened');
  AstralChest.open(s.art, { onLid: () => chestSound(reward.big) }).then(() => {
    // A grand chest's name plate says so once it is open (not over its lock as it wakes).
    if (reward.big) {
      s.card.classList.add('grand');
      s.title.textContent = 'Grand Astral Chest';
    }
    lootRise(s.art, loot);
    updateResources();
    if (!modalOpen()) {
      flyRewards(s.art, 'dustPill', '✨', 8);
      if (reward.lives) flyRewards(s.art, 'livesPill', '💜', 4);
    }
    s.until = performance.now() + HOME_CHEST_HOLD;
    setTimeout(() => {
      if (homeChest !== s) return;
      homeChest = null;
      if (App.screen === 'homeScreen' && App.player === s.p) renderProgressRow();
    }, HOME_CHEST_HOLD);
  });
}

// The Moon Tasks, each with its bar and a button to claim it once done.
// onClaim(button) runs after a claim.
// ---------- Moon Tasks: three tarot cards on a velvet cloth ----------
// Each task is a card whose picture is a moon waxing as the task fills, its
// count where a card's number goes and its icon on the name plate. A full
// moon opens its eye. Claimed, the card turns over to the Eye of Fate back,
// whose eye closes until tomorrow. With all three claimed, the cards gather
// into one that turns up as The Moon and gives the Moon blessing, there in
// the panel (see maybeQuestBonus).
const questsSub = p => Store.quests(p).list.every(q => q.claimed) ? 'All done! New tasks tomorrow.' : 'Finish all three for a bonus gift';
const questState = q => (q.claimed ? 'claimed' : q.progress >= q.goal ? 'ready' : 'going');

// A task's card: its face (the moon, its count and icon unless small) and its back.
function moonCard(q, small = false) {
  const def = QUESTS.find(d => d.id === q.id);
  const k = q.claimed ? 1 : Math.min(1, q.progress / q.goal);
  const marks = small ? '' : `<span class="mc-num">${Math.floor(Math.min(q.progress, q.goal))}/${q.goal}</span><span class="mc-plate">${Icons.html(def.icon)}</span>`;
  return el('div', { class: 'mc-card', 'aria-hidden': 'true' }, el('div', {
    class: 'mc-turn',
    html: Art.uniq(`<div class="mc-front">${TarotArt.moonFace(k)}${marks}</div><div class="mc-back">${TarotArt.back()}</div>`),
  }));
}

// The three tasks on their cloth: on home (titled on a plate in its top
// edge) or in the Moon Tasks window (inWindow). onClaim: after each claim.
function questPanel(p, { inWindow = false, onClaim } = {}) {
  const qs = Store.quests(p);
  const sub = el('p', { class: 'mc-sub', text: questsSub(p) });
  const cols = qs.list.map(q => {
    const def = QUESTS.find(d => d.id === q.id);
    const reward = QUEST_REWARDS[q.tier];
    const end = el('div', { class: 'mc-end' });
    const col = el('div', { class: `mc-col ${questState(q)}` }, [
      moonCard(q),
      el('p', { class: 'mc-words', text: def.text(q.goal) }),
      el('span', { class: 'sr-only', text: q.claimed ? 'claimed' : `${Math.min(q.progress, q.goal)} of ${q.goal}` }),
      end,
    ]);
    const show = () => end.replaceChildren(q.claimed ? el('span', { class: 'mc-done', text: '✦ Claimed' })
      : q.progress >= q.goal ? el('button', { type: 'button', class: 'claim-pill mc-claim', onclick: e => claim(e.currentTarget) }, `Claim ${reward} ✨`)
      : '');
    const claim = btn => {
      if (q.claimed) return;
      q.claimed = true;
      grant(p, { stardust: reward }, 'moon_task');
      Tuning.use(p, 'moon_task');
      Sound.powerup();
      flyRewards(btn, 'dustPill');
      toast(`✨ +${reward} stardust`);
      col.classList.replace('ready', 'claimed');
      if (!U.reducedMotion()) { col.classList.add('claiming'); setTimeout(() => col.classList.remove('claiming'), 150); }
      show();
      sub.textContent = questsSub(p);
      onClaim?.();
      maybeQuestBonus(box);
    };
    show();
    return col;
  });
  const box = el('div', { class: `mc-cloth${inWindow ? ' in-window' : ''}` }, [
    inWindow ? null : el('h3', { class: 'mc-title', text: '🌙 Moon Tasks' }),
    el('div', { class: 'mc-cols' }, cols),
    sub,
  ]);
  return box;
}

function renderQuests() {
  $('quests').replaceChildren(questPanel(App.player, { onClaim: updateResources }));
}

// The Moon Tasks in a window, over the win screen when a level finished one.
// onChange: after each claim (the win screen's row keeps count).
function moonTasksModal({ over = false, onChange } = {}) {
  openModal({ title: '🌙 Moon Tasks', body: questPanel(App.player, { inWindow: true, onClaim: onChange }), actions: [{ label: 'Close', primary: true }], over });
}

// Win screen: Moon Tasks this level finished. While any of their stardust is
// unclaimed the row waits (see .claim) and says how much; then it says so.
// Its medallion is the task's card, small: its moon full, then turned over.
function moonWinRow(p, done) {
  if (!done.length) return null;
  const text = done.map(q => QUESTS.find(d => d.id === q.id)?.text(q.goal)).filter(Boolean).join(' · ');
  const owed = () => Store.quests(p).list.filter(q => !q.claimed && done.some(d => d.id === q.id)).reduce((sum, q) => sum + QUEST_REWARDS[q.tier], 0);
  const end = el('span');
  const mini = el('span', { class: 'mc-mini' }, moonCard({ ...done[0], claimed: false, progress: done[0].goal }, true));
  const show = () => {
    const n = owed();
    row.classList.toggle('claim', n > 0);
    mini.className = `mc-mini ${n ? 'ready' : 'claimed'}`;
    end.className = n ? 'claim-pill' : 'chest-count';
    Icons.setText(end, n ? `Claim ${n} ✨` : 'Claimed ✓');
  };
  const row = el('button', { type: 'button', class: 'chest-row tap-row moon-row', onclick: () => { Sound.click(); moonTasksModal({ over: true, onChange: show }); } }, [
    mini,
    el('span', { class: 'chest-main' }, [
      el('span', { class: 'chest-title', text: done.length === 1 ? 'Moon Task' : `${done.length} Moon Tasks` }),
      el('span', { class: 'sigil-row-sub', text }),
    ]),
    end,
  ]);
  show();
  return row;
}

// All three claimed: the Moon blessing, once a day. In the panel the last
// claim was made in (home, or the Moon Tasks window), the cards gather and
// The Moon turns up with the gift; anywhere else, a window of its own.
function maybeQuestBonus(panel) {
  const p = App.player;
  const qs = Store.quests(p);
  if (qs.bonusClaimed || !qs.list.every(q => q.claimed)) return;
  qs.bonusClaimed = true;
  p.stats.moonTasks++;
  const id = U.pick(Math.random, POWERUP_IDS);
  const reward = { stardust: 25, powerups: { [id]: 1 } };
  grant(p, reward, 'moon_tasks_bonus');
  const gift = () => el('div', { class: 'mc-gift' }, [el('p', { text: 'You finished every Moon Task today. The moon smiles on you:' }), rewardChips(reward)]);
  if (!panel?.isConnected) {
    openModal({ over: modalOpen(), title: 'Moon blessing!', body: el('div', {}, [moonOfTarot(), gift()]), actions: [{ label: 'Wonderful ✦', primary: true }] });
    return;
  }
  const inWindow = panel.closest('#modal');
  const fast = U.reducedMotion();
  const mid = panel.querySelectorAll('.mc-col')[1];
  const steps = [
    [fast ? 0 : 1100, () => panel.classList.add('blessed')],
    [fast ? 0 : 750, () => {
      mid.querySelector('.mc-front').innerHTML = Art.uniq(TarotArt.face('The Moon')) + '<span class="mc-num">XVIII</span><span class="mc-name">The Moon</span>';
      mid.classList.add('up');
      Sound.chime(4);
      if (inWindow) {
        $('modalTitle').textContent = 'Moon blessing!';
        const close = $('modalActions').querySelector('.btn-primary');
        if (close) Icons.setText(close, 'Wonderful ✦');
      }
    }],
    [fast ? 0 : 700, () => panel.querySelector('.mc-sub').replaceWith(gift())],
  ];
  let t = 0;
  for (const [wait, step] of steps) { t += wait; if (fast) step(); else setTimeout(() => { if (panel.isConnected) step(); }, t); }
}

// The Moon, turned up: the blessing's card when it has a window of its own.
function moonOfTarot() {
  return el('div', { class: 'mc-cloth mc-solo' }, el('div', { class: 'mc-cols' }, el('div', { class: 'mc-col up' }, el('div', { class: 'mc-card' }, el('div', {
    class: 'mc-turn', html: `<div class="mc-front">${Art.uniq(TarotArt.face('The Moon'))}<span class="mc-num">XVIII</span><span class="mc-name">The Moon</span></div>`,
  })))));
}

function updateResources() {
  const p = App.player;
  if (!p) return;
  const ms = Store.msToNextLife(p);
  $('livesCount').textContent = p.lives;
  $('livesTimer').textContent = p.lives >= CONFIG.MAX_LIVES ? 'Full' : U.fmtClock(ms);
  $('dustCount').textContent = U.fmtNum(p.stardust);
}
setInterval(() => { if (App.player && App.screen === 'homeScreen') updateResources(); }, 1000);

$('switchPlayer').addEventListener('click', goToPlayers);
// Play's window plays its way in (PLAY_START), then the level opens; at once
// with reduced motion, or with no lives (the window that says so comes first).
$('playButton').addEventListener('click', () => {
  Sound.unlock();
  const b = $('playButton'), p = App.player;
  if (b.classList.contains('starting')) return;
  Store.refreshLives(p);
  if (U.reducedMotion() || p.lives <= 0) { startCampaign(p.unlocked); return; }
  b.classList.add('starting');
  setTimeout(() => { if (App.player === p && App.screen === 'homeScreen') startCampaign(p.unlocked); b.classList.remove('starting'); }, PLAY_START);
});
shelfButton('mapButton', openMap);
shelfButton('forgeButton', openForge);
shelfButton('shopButton', openShop);
$('dustPill').addEventListener('click', openShop);
shelfButton('themesButton', openThemes);
$('grimoireStrip').addEventListener('click', () => {
  Sound.click();
  const owing = Grimoire.owing(App.player);
  if (owing.length) openSigils(owing, renderGrimoireStrip); else openGrimoire();
});
shelfButton('settingsButton', openSettings);
shelfButton('fortuneButton', openFortune);
$('livesPill').addEventListener('click', livesModal);
for (const b of document.querySelectorAll('.back')) b.addEventListener('click', () => { Sound.click(); goHome(); });
$('raceCard').addEventListener('click', openRace);

function livesModal() {
  const p = App.player;
  Store.refreshLives(p);
  const full = p.lives >= CONFIG.MAX_LIVES;
  const timer = el('p', { class: 'muted' });
  const tick = () => { timer.textContent = p.lives >= CONFIG.MAX_LIVES ? 'Your lives are full!' : `Next life in ${U.fmtClock(Store.msToNextLife(p))}`; };
  tick();
  // Tick only while this modal's own text is on screen (another modal may replace it).
  const iv = setInterval(() => { if (timer.isConnected) tick(); else clearInterval(iv); }, 1000);
  openModal({
    title: 'Lives',
    body: el('div', {}, [
      livesRow(p),
      el('p', { text: `A new life arrives every ${CONFIG.LIFE_REGEN_MS / 60000} minutes, up to ${CONFIG.MAX_LIVES}. You only lose one when a level gets the better of you.` }),
      timer,
    ]),
    actions: [
      { label: 'Close' },
      full ? null : { ...priceAction(p, CONFIG.PRICES.lives, `Refill · ${CONFIG.PRICES.lives} ✨`), primary: true, onClick: () => { Store.spend(p, CONFIG.PRICES.lives, 'lives'); Store.refillLives(p); Sound.powerup(); updateResources(); bump('livesPill'); toast('Lives refilled! 💜'); } },
    ].filter(Boolean),
  });
}

function outOfLives(retry) {
  const p = App.player;
  Tuning.use(p, 'out_of_lives');
  // One card face down, its eye shut; it opens as the countdown runs (--f),
  // the time on a plate across it. When the life comes back it opens wide
  // and turns over to a heart.
  const time = el('span', { class: 'lose-time', role: 'timer' });
  const card = loseCard('solo', TarotArt.lifeFace(), 'VI', [el('span', { class: 'fo-name', text: '+1 life' }), el('span', { class: 'lose-sub', text: 'A life has returned!' })],
    el('div', { class: 'lose-offer' }, [el('b', { text: 'Next life in' }), time]));
  const spread = el('div', { class: 'lose-spread wake' }, [el('div', { class: 'fo-cloth', 'aria-hidden': 'true', html: Art.uniq(TarotArt.cloth) }), card]);
  const hearts = heartsRow(p);
  let ending = false;
  // Its turn over, the hearts filling, then the level starts (or home).
  const arrive = (n, then) => {
    ending = true;
    $('modalActions').querySelectorAll('button').forEach(b => { b.disabled = true; });
    spread.style.setProperty('--f', 1);
    spread.classList.add('woke');
    const fast = U.reducedMotion();
    setTimeout(() => card.classList.add('turned'), fast ? 0 : 500);
    hearts.querySelectorAll('.heart-slot').forEach((h, i) => { if (i < n) setTimeout(() => fillHeart(h), fast ? 0 : 1000 + i * 70); });
    setTimeout(() => { if (card.isConnected) { closeModal(); then(); } }, fast ? 300 : 1500 + n * 70);
  };
  const tick = () => {
    if (ending) return;
    Store.refreshLives(p);
    if (p.lives > 0) { Sound.powerup(); arrive(p.lives, () => retry?.()); return; }
    const ms = Store.msToNextLife(p);
    time.textContent = U.fmtClock(ms);
    spread.style.setProperty('--f', U.clamp(1 - ms / CONFIG.LIFE_REGEN_MS, 0, 1).toFixed(4));
  };
  // Only while this modal is showing: a stale tick must never close another
  // modal or restart a level the player has already started.
  const iv = setInterval(() => { if (time.isConnected) tick(); else clearInterval(iv); }, 1000);
  tick();
  openModal({
    title: 'Out of lives',
    body: el('div', { class: 'lose lose-lives' }, [
      el('p', { class: 'lose-lead', text: 'The spirits need a moment to recharge.' }),
      el('div', { class: 'fortune' }, spread),
      hearts,
      el('p', { class: 'muted', style: { marginTop: '8px' }, text: 'Tip: draw your Daily Fortune for free goodies while you wait.' }),
    ]),
    actions: [
      { label: 'Wait', onClick: goHome },
      {
        ...(p.stardust < CONFIG.PRICES.lives ? priceAction(p, CONFIG.PRICES.lives, 'Refill') : { label: ['Refill', el('small', { class: 'btn-sub', text: `${CONFIG.PRICES.lives} ✨` })] }), primary: true, keepOpen: true,
        onClick: () => {
          Store.spend(p, CONFIG.PRICES.lives, 'lives');
          Store.refillLives(p);
          Sound.powerup();
          card.querySelector('.fo-face .fo-name').textContent = `+${CONFIG.MAX_LIVES} lives`;
          card.querySelector('.fo-face .lose-sub').textContent = 'All lives back';
          arrive(CONFIG.MAX_LIVES, () => retry?.());
        },
      },
    ],
  });
}

// The lives as hearts: full ones in the seal colour, empty ones dim.
function heartsRow(p) {
  return el('span', { class: 'hearts-row', role: 'img', 'aria-label': `${p.lives} of ${CONFIG.MAX_LIVES} lives` },
    Array.from({ length: CONFIG.MAX_LIVES }, (_, i) => el('i', { class: `heart-slot${i < p.lives ? ' on' : ''}`, html: Icons.svg(i < p.lives ? 'heart' : 'heart off') })));
}
function fillHeart(h) {
  if (h.classList.contains('on')) return;
  h.classList.add('on', 'pop');
  h.innerHTML = Icons.svg('heart');
}

// ---------- Starting levels ----------
function startCampaign(n) {
  const p = App.player;
  // A new player practises first: level 1 comes once the practice sky is clear.
  if (n === 1 && p.unlocked === 1 && (p.practice || 0) < PRACTICE_SKIES) return startPractice();
  Store.refreshLives(p);
  if (p.lives <= 0) return outOfLives(() => startCampaign(n));
  const level = Levels.generate(Levels.campaign(n));
  // Something new with a lesson sky of its own (skill shots, familiars) is played there first.
  const sky = Lessons.skyDue(p, n, level);
  if (sky) return startLessonSky(sky.id, n);
  App.current = { mode: 'campaign', n };
  startLevel(level);
}

function startForge(opts = App.forge) {
  const p = App.player;
  Store.refreshLives(p);
  if (p.lives <= 0) return outOfLives(() => startForge(opts));
  App.current = { mode: 'forge', opts: { ...opts } };
  startLevel(Levels.generate(Levels.forge(opts)));
}

// The tutorial: before level 1, a new player tries each basic on a tiny sky
// of its own (Levels.practice; App.current.mode 'practice'). Each sky's
// lessons come up over it, then play starts at once: no level card, no lives,
// nothing counted or kept. Clearing one goes on to the next, then level 1;
// running out of casts starts it again. Any lesson window, or the pause menu,
// can skip the rest: lessons not met yet come on their levels instead. How to
// Play can run it again (replay: it ends back home).
const PRACTICE_SKIES = Levels.TUTORIAL.length;
const practiceLessons = (step, fest) => [['aim'], ['swap'], ['drop', 'golden', ...(fest ? ['tokens'] : [])], ['combo'], ['stars']][step - 1];

function startPractice(step = (App.player.practice || 0) + 1, { replay = false } = {}) {
  const p = App.player, fest = step === 3 ? festNow(p) : null;
  Tuning.use(p, `play:practice${step}`);
  playPracticeSky({ mode: 'practice', step, replay }, Levels.practice(step, { great: fest ? FESTIVAL_RULES.GREAT_VALUE : 0 }), practiceLessons(step, fest), {
    title: `Tutorial ${step}/${PRACTICE_SKIES}`, fest, skip: replay ? null : { label: 'Skip tutorial', run: skipTutorial },
  });
}

// A lesson sky (Levels.lessonSky): a lesson played on a little sky of its own
// just before campaign level n, which follows. It counts as met once the sky
// is won or skipped: quit partway, and it comes again before level n.
function startLessonSky(id, n) {
  Tuning.use(App.player, `play:lesson_${id}`);
  playPracticeSky({ mode: 'practice', sky: id, then: n }, Levels.lessonSky(id), [id], {
    title: `Lesson · ${Lessons.get(id).title}`, learnNow: false, skip: { label: 'Skip lesson', run: skipLessonSky },
  });
}

// A practice sky (the tutorial's, or a lesson's): its lessons come up over
// it, then play starts at once, with no level card.
function playPracticeSky(current, level, lessonIds, { title, fest = null, skip = null, learnNow = true }) {
  Calibration.cancel();
  closeModal();
  const p = App.player, g = App.game;
  App.current = current;
  App.attempt = null;
  App.reported = null;
  App.fest = fest; // for the HUD's count only: practice keeps nothing
  lastHud = {};
  showScreen('gameScreen');
  $('hudTitle').textContent = title;
  g.start(level, { holdIntro: true, hints: true, powerups: [], meter: false, ...(fest ? { token: fest.token, tokenCount: 0 } : {}) });
  Sky.setConstellation(null);
  powerSeen = {}; // a new level: the hand is dealt as it is, nothing to animate
  renderPowerbar();
  renderSidePanels(level);
  clearTimeout(introTimer);
  $('introCard').hidden = true;
  let open = true;
  g.introWait = true;
  g.onIntroSkip = () => { if (open) { open = false; closeModal(); } };
  const lessons = lessonIds.map(id => Lessons.get(id));
  const show = i => {
    const lesson = lessons[i], last = i === lessons.length - 1;
    if (learnNow) Lessons.learn(p, lesson);
    Tuning.use(p, `lesson:${lesson.id}`);
    lessonWindow(lesson, {
      label: last ? 'Let’s try it out! ✦' : 'Next ✦',
      more: skip ? [{ label: skip.label, small: true, onClick: () => { open = false; skip.run(); } }] : [],
      onOk: () => { if (!open) return; if (!last) { show(i + 1); return; } open = false; g.dismissIntro(); },
    });
  };
  show(0);
}

function practiceEnd(result) {
  const p = App.player, { step, replay, sky, then } = App.current;
  if (sky) {
    if (!result.won) { startLessonSky(sky, then); return; }
    Lessons.learn(p, Lessons.get(sky));
    startCampaign(then);
    return;
  }
  if (!result.won) { startPractice(step, { replay }); return; }
  if (!replay) { p.practice = Math.max(p.practice || 0, step); Store.save(); }
  if (step < PRACTICE_SKIES) { startPractice(step + 1, { replay }); return; }
  Tuning.use(p, 'tutorial:done');
  openModal({
    kicker: '✦ Tutorial complete ✦',
    title: 'You’re ready!',
    body: el('div', {}, [
      el('p', { class: 'tutorial-stars', 'aria-label': `${result.stars} stars, ${result.score} points` }, [el('b', { text: '★'.repeat(result.stars) }), ` ${U.fmtNum(result.score)}`]),
      el('p', { text: 'Those are the basics. Everything else you’ll meet as you go, one new thing at a time.' }),
      el('p', { class: 'muted', text: 'How to Play has it all again whenever you want it.' }),
    ]),
    actions: replay
      ? [{ label: '🏠 Home', primary: true, onClick: goHome }]
      : [{ label: 'Level 1 ▶', primary: true, onClick: () => startCampaign(1) }],
    dismissable: false,
  });
}

// Past a lesson sky, straight to its level: the lesson counts as met.
function skipLessonSky() {
  const p = App.player, { sky, then } = App.current;
  Lessons.learn(p, Lessons.get(sky));
  Tuning.use(p, `lesson_skip:${sky}`);
  closeModal();
  App.game.stop();
  startCampaign(then);
}

// Straight to level 1; lessons not met yet come on their own levels.
function skipTutorial() {
  const p = App.player;
  p.practice = PRACTICE_SKIES;
  Store.save();
  Tuning.use(p, 'tutorial:skip');
  closeModal();
  App.game.stop();
  startCampaign(1);
}

function startLevel(level) {
  Calibration.cancel();
  closeModal();
  const p = App.player;
  showScreen('gameScreen');
  $('hudTitle').textContent = App.current.mode === 'campaign' ? `${App.current.n} · ${level.title}` : `Forge · ${level.title}`;
  const meterStart = Store.opens(p, 'meter') ? CONFIG.STREAK_METER[Store.streakTier(p)] : 0;
  App.reported = null;
  // This attempt, for its level record (js/race.js): a replay is a campaign level already beaten.
  App.attempt = { key: Tuning.attemptKey(), replay: App.current.mode === 'campaign' && !!p.levels[App.current.n]?.stars };
  Tuning.use(p, `play:${App.current.mode === 'forge' && Race.isSky(App.current.opts) ? 'weekly_sky' : App.current.mode}`);
  lastHud = {}; // the HUD diffs against the previous update: not the last level's
  // During a festival a few orbs carry its collectible: more in longer levels,
  // sometimes a great one (always on a Full Moon), double on a blessed win.
  App.fest = festNow(p);
  const boss = App.current.mode === 'campaign' && App.current.n % 10 === 0;
  const fest = App.fest ? {
    token: App.fest.token,
    tokenCount: Seasons.tokenCount(level.shots, boss),
    tokenGreat: boss || Math.random() < FESTIVAL_RULES.GREAT_CHANCE,
    tokenMult: Store.blessings(p, App.fest) > 0 ? 2 : 1,
  } : {};
  App.game.start(level, { meterStart, holdIntro: true, hints: p.settings.hints, powerups: Store.openPowerups(p), meter: Store.opens(p, 'meter'), ...fest });
  Sky.setConstellation(App.current.mode === 'campaign' ? level.sign.id : null);
  powerSeen = {}; // a new level: the hand is dealt as it is, nothing to animate
  renderPowerbar();
  renderSidePanels(level);
  showIntro(level);
}

// Wide screens: decorate the space beside the game column.
function renderSidePanels(level) {
  const p = App.player;
  const theme = getTheme(p.theme);
  const sign = App.current.mode === 'campaign' ? level.sign : findSign(p.sign);
  const h = Horoscope.forDay(findSign(p.sign));
  $('sideLeft').replaceChildren(
    el('p', { class: 'side-kicker', text: App.current.mode === 'campaign' ? `Chapter of ${sign.name}` : App.current.mode === 'practice' ? 'Practice' : 'Star Forge' }),
    constellationSvg(sign.id, 'side-art'),
    el('h3', { class: 'side-title', text: level.title }),
    el('p', { class: 'side-text', text: goalText(level, theme) }),
    el('p', { class: 'side-text muted', text: [level.layout === 'reveal' ? 'Tall sky: more hides above' : 'Still sky', level.descendEvery ? `veil descends every ${level.descendEvery} casts` : null].filter(Boolean).join(' · ') }),
    el('p', { class: 'side-text muted', text: 'Tip: Space swaps orbs · Esc pauses' }),
  );
  const qs = Store.quests(p);
  $('sideRight').replaceChildren(
    el('p', { class: 'side-kicker', text: 'Tonight’s reading' }),
    el('p', { class: 'side-text', text: h.text }),
    el('p', { class: 'side-kicker', style: { marginTop: '18px' }, text: '🌙 Moon Tasks' }),
    ...qs.list.map(q => {
      const def = QUESTS.find(d => d.id === q.id);
      return el('div', { class: 'side-quest' }, [
        el('span', { text: `${def.icon} ${def.text(q.goal)}` }),
        el('div', { class: 'quest-bar' }, el('div', { class: 'quest-fill', style: { width: `${(q.progress / q.goal) * 100}%` } })),
      ]);
    }),
    el('p', { class: 'side-text muted', style: { marginTop: '14px' }, text: `💜 ${p.lives}/${CONFIG.MAX_LIVES} lives · ✨ ${U.fmtNum(p.stardust)} stardust` }),
  );
}

// A level starts with anything new it brings, in a window of its own, then
// the level card. The intro waits for both: its clock (a tall sky's pan) only
// starts once the lesson is read.
let introTimer;
function showIntro(level) {
  const p = App.player;
  const g = App.game;
  clearTimeout(introTimer);
  $('introCard').hidden = true;
  const lessons = Lessons.dueAll(p, App.current.mode === 'campaign' ? App.current.n : 0, level);
  if (!lessons.length) { showLevelCard(level); return; }
  let open = true;
  g.introWait = true;
  g.onIntroSkip = () => { if (open) { open = false; closeModal(); } }; // play started without it
  // One window after another, then the level card.
  const show = i => {
    const lesson = lessons[i], last = i === lessons.length - 1;
    Lessons.learn(p, lesson);
    Tuning.use(p, `lesson:${lesson.id}`);
    if (lesson.gift) renderPowerbar();
    const next = () => {
      if (!open) return;
      if (App.screen !== 'gameScreen' || g.phase !== 'intro' || g.level !== level) { open = false; return; }
      if (!last) { show(i + 1); return; }
      open = false;
      g.introWait = false;
      showLevelCard(level);
    };
    lessonWindow(lesson, { label: last ? undefined : 'Next ✦', onOk: next });
  };
  show(0);
}

// ---------- The level card: the level's arcana ----------
// A tarot card dealt face down (the Eye of Fate) that turns over: its numeral
// at the top, a painting of the chapter's constellation with this level's
// star pulsing and the line to it drawing in, the level on a foil plate (wax
// for a Full Moon), the goal as one big icon and number, the two- and
// three-star scores as wax seals stamped on, and what else is in this sky as
// badges. Its back is a card of its own, solid, so nothing of the face shows
// through as it turns: the card turns to its edge, the face takes the back's
// place, and it turns on (see .lca in css/style.css).

// What a special orb is called on a badge: its icon, one, many.
const OBSTACLE_WORDS = {
  crystal: ['shell', 'crystal shell', 'crystal shells'], lock: ['wreath', 'thorned orb', 'thorned orbs'], veil: ['veil', 'veiled orb', 'veiled orbs'],
  shift: ['shift', 'shifting orb', 'shifting orbs'], timer: ['hourglass', 'hourglass', 'hourglasses'], hex: ['hex', 'hex', 'hexes'],
  cauldron: ['cauldron', 'cauldron', 'cauldrons'], mirror: ['lunar', 'mirror', 'mirrors'], shade: ['shade', 'nightshade', 'nightshades'],
  wander: ['orbit', 'wandering orb', 'wandering orbs'], eclipse: ['eclipse', 'eclipse', 'eclipses'],
};

// The chapter's nine level stars in a box: those won lit, this level's
// pulsing with the line to it drawing in, the rest waiting; the Full Moon at
// moon [x, y, r]. Markup for an <svg> ('@' ids still to be made unique).
function cardSky(signId, { pos = 0, boss = false, won = boss ? 9 : pos - 1 }, box, moon, star = 4) {
  const { r2, s4, circ } = Art;
  const { stars: st, lines, levels } = Art.levelStars(signId);
  const lv = new Map(levels.map((s, i) => [s, i + 1]));
  const pts = st.map((s, i) => {
    const n = lv.get(i) || 0;
    return { x: r2(box.x + s.x * box.w), y: r2(box.y + s.y * box.h), n, won: n && n <= won, cur: !boss && n === pos };
  });
  const segs = lines.map(([a, b]) => ({ a: pts[a], b: pts[b], won: pts[a].won && pts[b].won, next: (pts[a].won && pts[b].cur) || (pts[b].won && pts[a].cur) }));
  const cur = boss ? { x: moon[0], y: moon[1] } : pts.find(q => q.cur) || pts[0];
  const ln = segs.map(q => `<path class="k-ln${q.won ? ' won' : q.next ? ' nx' : ''}" d="M${q.a.x} ${q.a.y}L${q.b.x} ${q.b.y}"/>`).join('');
  const draw = segs.filter(q => q.next).map(q => { const [f, t] = q.a.won ? [q.a, q.b] : [q.b, q.a]; return `<path class="k-draw" pathLength="1" d="M${f.x} ${f.y}L${t.x} ${t.y}"/>`; }).join('');
  const dots = pts.map((q, i) => {
    const at = `transform-origin:${q.x}px ${q.y}px`;
    if (q.cur) return `<g class="k-cur" style="${at}"><circle class="halo" cx="${q.x}" cy="${q.y}" r="${r2(star * 2.4)}" fill="url(#kGlow@)"/><circle class="ring" cx="${q.x}" cy="${q.y}" r="${r2(star * 1.3)}"/><path class="core" d="${s4(q.x, q.y, star)}"/></g>`;
    if (q.won) return `<g class="k-won" style="${at};--d:${-i * 0.7}s"><circle cx="${q.x}" cy="${q.y}" r="${r2(star * 1.5)}" fill="url(#kSoft@)"/><path class="core" d="${s4(q.x, q.y, star * 0.75)}"/></g>`;
    return `<circle class="${q.n ? 'k-todo' : 'k-minor'}" cx="${q.x}" cy="${q.y}" r="${r2(q.n ? star * 0.32 : star * 0.24)}"/>`;
  }).join('');
  const [mx, my, mr = star * 1.5] = moon;
  const mn = boss
    ? `<g class="k-moon cur" style="transform-origin:${mx}px ${my}px"><circle class="halo" cx="${mx}" cy="${my}" r="${r2(mr * 2.2)}" fill="url(#kGlow@)"/><circle class="ring" cx="${mx}" cy="${my}" r="${r2(mr * 1.3)}"/><circle class="disc" cx="${mx}" cy="${my}" r="${mr}"/><path class="crater" d="${circ(mx - mr * 0.34, my - mr * 0.22, mr * 0.21)}${circ(mx + mr * 0.31, my + mr * 0.28, mr * 0.28)}${circ(mx + mr * 0.34, my - mr * 0.45, mr * 0.13)}"/></g>`
    : `<circle class="k-moon" cx="${mx}" cy="${my}" r="${r2(mr * 0.8)}"/>`;
  const light = 'var(--k-light)';
  const defs = Art.rg('kGlow', cur.x, cur.y, r2(boss ? mr * 2.2 : star * 2.4), light) + Art.rgo('kSoft', light, 0.5);
  const rnd = Art.rng(7 + pos * 13 + (boss ? 5 : 0));
  const dust = Array.from({ length: 34 }, () => circ(r2(6 + rnd() * 188), r2(4 + rnd() * 82), r2(0.25 + rnd() * 0.6))).join('');
  return `<defs>${defs}</defs><path class="k-dust" d="${dust}"/>${boss ? '<path class="lca-hill" d="M0 90V74Q40 62 100 70T200 66V90Z"/>' : ''}${ln}${draw}${mn}${dots}`;
}

// What else is in this sky, as badges: its special orbs (new ones marked),
// a tall sky, the festival's tokens and a blessed win, the Lucky Streak.
function levelExtras(level, n, p, game = null) {
  const out = [];
  for (const [id, count] of Object.entries(level.obstacles || {})) {
    const [icon, one, many] = OBSTACLE_WORDS[id] || ['star', id, id];
    const from = OBSTACLES.find(o => o.id === id)?.from || 0;
    out.push({ tone: 'orb', icon, text: `${count} ${count === 1 ? one : many}`, fresh: n >= from && n < from + 10 });
  }
  if (level.layout === 'reveal') out.push({ tone: 'sky', icon: 'tower', text: 'Tall sky' });
  if (game && App.fest && game.tokensTotal) {
    const t = App.fest.token;
    out.push({ tone: 'fest', text: `${t.glyph} ${game.tokenOrbs} ${game.tokenOrbs === 1 ? t.one : t.name}`, long: `${plural(game.tokenOrbs, t.one, t.name)} hide in this sky` });
    if (game.tokenGreat) out.push({ tone: 'fest', icon: 'great', text: `One is great: worth ${FESTIVAL_RULES.GREAT_VALUE}` });
    if (game.tokenMult > 1) out.push({ tone: 'bless', icon: 'spark', text: 'Blessed win ×2', long: `A blessed win: ${t.name} count double (your first ${FESTIVAL_RULES.BLESS_PER_DAY} wins each day are blessed)` });
  }
  const tier = game && Store.opens(p, 'meter') ? Store.streakTier(p) : 0;
  if (tier) out.push({ tone: 'streak', flames: tier, text: `Lucky Streak ×${p.winStreak}`, long: `Lucky Streak ×${p.winStreak}: ${['', 'Cosmic Meter ¼ full', 'Cosmic Meter ½ full', 'Cosmic Charge almost ready'][tier]}` });
  return out;
}

// The card. opts: n (a campaign level's number; 0 for the Star Forge and
// practice), label (the plate's first line), best ({ score, stars }), preview
// (the Star Map's: the board in the painting, Back and Play), estimated (its
// casts and scores still being measured), extras, onGo, onBack.
function levelCard(level, { n = 0, label, best = null, preview = false, extras = [], onGo, onBack, canvas = null }) {
  const p = App.player;
  const theme = getTheme(p.theme);
  const sign = level.sign || findSign(p.sign);
  const boss = !!level.boss;
  const fmt = v => (level.estimated ? '…' : U.fmtNum(v));
  const pic = el('div', { class: `lca-pic${preview ? ' board' : ''}` });
  if (preview && canvas) pic.append(canvas);
  else pic.innerHTML = Art.uniq(`<svg viewBox="0 0 200 90" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${cardSky(sign.id, { pos: n ? level.pos : 0, boss, won: n ? undefined : 9 }, { x: 34, y: 14, w: 132, h: 62 }, boss ? [148, 30, 15] : [176, 24])}</svg>`);
  const rescue = level.objective === 'rescue';
  const goal = el('div', { class: 'lca-goal' }, [
    el('span', { class: 'lca-gi', html: Icons.svg(rescue ? theme.spirit.icon : 'broom') }, rescue ? el('i', { text: String(level.spirits) }) : null),
    el('span', { class: 'lca-gt' }, [
      el('b', { text: rescue ? `Free ${level.spirits} ${theme.spirit.name}` : 'Clear the sky' }),
      el('span', {}, [el('strong', { text: level.estimated ? '…' : String(level.shots) }), ' casts']),
    ]),
  ]);
  const [, s2, s3] = level.starScores;
  const won = best?.stars || 0;
  const seal = (k, score, off) => el('span', { class: `lca-seal${off ? ' off' : ''}`, style: { '--turn': `${k === 2 ? -8 : 7}deg` } }, [
    el('span', { class: `k-wax${off ? ' off' : ''}`, html: Art.uniq(Art.waxStars(k, (n || 7) % 97)) }),
    el('b', { text: fmt(score) }),
  ]);
  const middle = preview && best
    ? el('span', { class: 'lca-best' }, [el('small', { text: 'Best' }), el('b', { text: U.fmtNum(best.score) }), el('i', {}, ['★'.repeat(won), el('em', { text: '★'.repeat(3 - won) })])])
    : best ? el('span', { class: 'lca-best' }, [el('small', { text: 'Your best' }), el('b', { text: U.fmtNum(best.score) })])
    : el('span', { class: 'lca-or', text: 'to aim for' });
  const seals = el('div', { class: 'lca-seals' }, [seal(2, s2, preview && won < 2), middle, seal(3, s3, preview && won < 3)]);
  const badges = extras.length ? el('ul', { class: 'lca-x' }, extras.map((x, i) => el('li', { class: `t-${x.tone}`, style: { '--i': i }, title: x.long || null }, [
    x.flames ? flamesEl(x.flames) : x.icon ? el('span', { html: Icons.svg(x.icon) }) : null,
    el('span', { text: x.text }, x.fresh ? [' ', el('em', { text: 'new' })] : null),
  ]))) : null;
  const facts = preview ? el('p', { class: 'lca-facts', text: [level.descendEvery ? 'The sky descends' : null, `${level.palette.length} colours`].filter(Boolean).join(' · ') }) : null;
  const go = el('button', { type: 'button', class: 'btn btn-primary lca-go', onclick: () => onGo?.() }, preview ? 'Play ✦' : 'Begin ✦');
  const btns = el('div', { class: 'lca-btns' }, preview ? [el('button', { type: 'button', class: 'btn btn-ghost', onclick: () => onBack?.() }, 'Back'), go] : [go]);
  const face = el('div', { class: 'lca-face' }, [
    el('span', { class: 'lca-num', text: n ? roman(n) : '✦' }),
    el('div', { class: 'lca-frame' }, [pic, el('span', { class: 'lca-key', html: Art.glyph(sign.id) })]),
    el('div', { class: 'lca-plate' }, [el('b', { text: label || (n ? `Level ${n}` : 'Star Forge') }), el('span', { text: level.title })]),
    goal, seals, badges, facts, btns,
  ]);
  const back = el('div', { class: 'lca-back', 'aria-hidden': 'true', html: Art.uniq(TarotArt.back().replace('<svg ', '<svg preserveAspectRatio="xMidYMid slice" ')) });
  return el('div', { class: `lca${boss ? ' moon' : ''}${preview ? ' preview' : ''}` }, el('div', { class: 'lca-card' }, el('div', { class: 'lca-turn' }, [face, back])));
}

// The level card before play. It stays up until the player is ready: Begin
// turns it back over and away up into the HUD; a tap on the board starts at once.
function showLevelCard(level) {
  const p = App.player;
  const host = $('introCard');
  const cur = App.current;
  const n = cur.mode === 'campaign' ? cur.n : 0;
  const score = n ? p.levels[n]?.score : cur.mode === 'forge' ? p.forge[`${cur.opts.difficulty}|${cur.opts.code}`] : 0;
  const label = n ? `Level ${n}` : cur.mode === 'forge' ? (Race.isSky(cur.opts) ? 'Weekly Sky' : 'Star Forge') : 'Practice';
  let gone = false;
  const go = () => {
    if (gone) return;
    gone = true;
    Sound.click();
    if (U.reducedMotion()) { App.game.dismissIntro(); return; }
    card.classList.add('go');
    introTimer = setTimeout(() => App.game.dismissIntro(), 720);
  };
  const card = levelCard(level, { n, label, best: score ? { score, stars: p.levels[n]?.stars || 0 } : null, extras: levelExtras(level, n, p, App.game), onGo: go });
  if (!U.reducedMotion()) card.classList.add('in');
  host.replaceChildren(card);
  host.classList.remove('out');
  host.hidden = false;
  clearTimeout(introTimer);
  App.game.onIntroSkip = () => {
    clearTimeout(introTimer);
    gone = true;
    if (card.classList.contains('go')) { host.hidden = true; return; }
    host.classList.add('out');
    introTimer = setTimeout(() => { host.hidden = true; }, 400);
  };
  card.querySelector('.lca-go').focus({ preventScroll: true });
}

// The power bar: a hand of tarot cards held up from the foot of the screen,
// gently fanned, their lower halves out of sight. Each card carries its
// powerup in a foil roundel, its short name on a ribbon and its count as the
// card's index in the corner. Loaded, the card is drawn up and its emblem
// flies into the launcher (back again when it's put back); a cast turns the
// index over to one less, the last one turns the card face down (its back
// has a + for brewing); a brew turns it face up. A free one (a Cosmic Charge,
// a cauldron's brew) sends a cyan gleam across its card. While orbs fly the
// hand lowers. The cards are kept between renders, so each change animates.
const POWER_SHORT = { comet: 'Comet', bomb: 'Bomb', prism: 'Prism', crystal: 'Ball' };
const powerSvg = id => { const e = POWERUPS[id].icon; return Icons.svg(Icons.EMOJI[e] || Icons.EMOJI[e.replace('\uFE0F', '')] || 'star'); };
let powerSeen = {};
function renderPowerbar() {
  const p = App.player, g = App.game;
  const bar = $('powerbar');
  const open = Store.openPowerups(p);
  bar.hidden = !open.length;
  let hand = bar.querySelector('.ph-hand');
  if (!hand || hand.dataset.open !== open.join()) {
    hand = el('div', { class: 'ph-hand', style: { '--n': open.length } });
    hand.dataset.open = open.join();
    hand.append(...open.map((id, i) => el('button', {
      type: 'button', id: `power-${id}`, class: 'power', style: { '--i': i }, onclick: () => onPowerTap(id),
      html: `<span class="ph-c"><span class="ph-ix"><b class="ph-n"></b></span><span class="ph-r"></span><span class="ph-ic power-chip" aria-hidden="true">${powerSvg(id)}</span><span class="ph-name">${POWER_SHORT[id] || POWERUPS[id].name}</span>`
        + `<span class="ph-back" aria-hidden="true"><b>+</b><i>${POWER_SHORT[id] || POWERUPS[id].name}</i></span><i class="ph-free"></i></span>`,
    })));
    bar.replaceChildren(hand);
    powerSeen = {};
  }
  const flying = g && (g.phase === 'fly' || g.phase === 'settle');
  hand.classList.toggle('wait', !!flying);
  const still = U.reducedMotion();
  for (const id of open) {
    const b = $(`power-${id}`), pu = POWERUPS[id];
    const count = p.powerups[id] || 0;
    const on = !!g && ((g.loaded === id && !g.loadedFree) || (!!g.banked && g.banked.id === id && !g.banked.free));
    const free = !!g && ((g.loaded === id && g.loadedFree) || (!!g.banked && g.banked.id === id && g.banked.free));
    const was = powerSeen[id];
    powerSeen[id] = { count, on, free };
    b.classList.toggle('on', on);
    b.classList.toggle('free', free);
    b.setAttribute('aria-label', `${pu.name}: ${count ? `${count} left` : 'none left, tap to brew one'}${on ? ', loaded: tap to put it back' : ''}${free ? ', a free one is loaded' : ''}`);
    if (!was || still) { powerCount(b, count); continue; }
    // What changed since the last render, and how it shows.
    if (on && !was.on) powerFly(b, true);
    else if (!on && was.on && count === was.count) powerFly(b, false);
    if (id === 'crystal' && count < was.count) powerFly(b, true, true);
    if (free && !was.free) powerPlay(b.querySelector('.ph-c'), 'ph-gleam', 700);
    if (count < was.count) powerUse(b, count);
    else if (count > was.count) powerTurn(b, () => powerCount(b, count)).then(() => powerSparks(b));
    else powerCount(b, count);
  }
}

function powerCount(b, n) {
  b.querySelector('.ph-n').textContent = n || '';
  b.classList.toggle('empty', !n);
}
function powerPlay(node, cls, ms) {
  node.classList.remove(cls);
  void node.offsetWidth;
  node.classList.add(cls);
  setTimeout(() => node.classList.remove(cls), ms);
}
// Turning a card over: it narrows to an edge, changes face, and opens out.
async function powerTurn(b, set) {
  const c = b.querySelector('.ph-c');
  await c.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0.04)' }], { duration: 170, easing: 'ease-in' }).finished.catch(() => {});
  set();
  await c.animate([{ transform: 'scaleX(0.04)' }, { transform: 'scaleX(1.06)', offset: 0.7 }, { transform: 'scaleX(1)' }], { duration: 260, easing: 'ease-out' }).finished.catch(() => {});
}
// One used: the index turns over to one less; the last turns the card face down.
async function powerUse(b, n) {
  if (!n) { await new Promise(r => setTimeout(r, 200)); powerTurn(b, () => powerCount(b, 0)); return; }
  const ix = b.querySelector('.ph-n');
  await ix.animate([{ transform: 'rotateX(0)' }, { transform: 'rotateX(90deg)' }], { duration: 150, easing: 'ease-in' }).finished.catch(() => {});
  powerCount(b, n);
  ix.animate([{ transform: 'rotateX(-90deg)', color: '#fff' }, { transform: 'rotateX(0)' }], { duration: 260, easing: 'ease-out' });
}
// The launcher, on the screen.
function launcherAt() {
  const g = App.game, r = g.canvas.getBoundingClientRect();
  return { x: r.left + g.shooterX * g.scale, y: r.top + g.shooterY * g.scale, d: GRID.R * 2.2 * g.scale };
}
// The card's emblem flies into the launcher along an arc (or back from it);
// the Crystal Ball's fades as it arrives (its foresight is the launcher's).
function powerFly(b, out, fade = false) {
  const ic = b.querySelector('.ph-ic'), r = ic.getBoundingClientRect(), L = launcherAt();
  const a = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  const [from, to] = out ? [a, L] : [L, a];
  const w = out ? r.width : L.d, s = out ? L.d / r.width : r.width / L.d;
  const f = el('div', { class: 'ph-lift power-chip', 'aria-hidden': 'true', html: powerSvg(b.id.slice(6)) });
  f.style.cssText = `left:${from.x - w / 2}px;top:${from.y - w / 2}px;width:${w}px;height:${w}px`;
  document.body.append(f);
  const dx = to.x - from.x, dy = to.y - from.y, arc = out ? 50 : 36;
  f.animate([0, 0.25, 0.5, 0.75, 1].map(t => ({
    transform: `translate(${dx * t}px, ${dy * t - arc * 4 * t * (1 - t)}px) scale(${1 + ((fade ? 1.6 : s) - 1) * t})`,
    opacity: fade ? 1 - t * t : 1, offset: t,
  })), { duration: out ? 540 : 460, easing: 'cubic-bezier(.4, 0, .4, 1)', fill: 'forwards' }).finished.catch(() => {}).then(() => f.remove());
}
// A ring of foil sparks over the card's index (a brew).
function powerSparks(b) {
  const r = b.querySelector('.ph-ix').getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + Math.random() * 0.5, d = 16 * (0.7 + Math.random() * 0.5);
    const s = el('i', { class: 'ph-spark', 'aria-hidden': 'true' });
    s.style.cssText = `left:${x}px;top:${y}px`;
    document.body.append(s);
    s.animate([
      { transform: 'translate(-50%, -50%) scale(0.3)', opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d}px)) scale(1) rotate(90deg)`, opacity: 0 },
    ], { duration: 520 * (0.8 + Math.random() * 0.4), easing: 'cubic-bezier(.15, .7, .3, 1)' }).finished.catch(() => {}).then(() => s.remove());
  }
}

function onPowerTap(id) {
  const p = App.player, g = App.game;
  Sound.unlock();
  if (g.phase === 'over' || g.phase === 'frenzy' || g.phase === 'fly' || g.phase === 'settle') {
    if (g.phase === 'fly' || g.phase === 'settle') { powerNo(id); toast('Wait for the orbs to settle…'); }
    return;
  }
  if (g.loaded === id && !g.loadedFree) { g.unloadPowerup(); renderPowerbar(); return; }
  if (g.banked && g.banked.id === id && !g.banked.free && !g.loaded) { g.unbankPowerup(); renderPowerbar(); return; }
  if (!(p.powerups[id] > 0)) {
    const price = CONFIG.PRICES[id];
    g.paused = true;
    openModal({
      title: `${POWERUPS[id].icon} ${POWERUPS[id].name}`,
      body: el('div', {}, [el('p', { text: POWERUPS[id].desc }), el('p', { class: 'muted', text: `You have ${U.fmtNum(p.stardust)} ✨` })]),
      actions: [
        { label: 'Not now', onClick: () => { g.paused = false; } },
        { ...priceAction(p, price, `Brew · ${price} ✨`), primary: true, onClick: () => { g.paused = false; Store.spend(p, price, `level_powerup:${id}`); Store.givePowerup(p, id); onPowerTap(id); } },
      ],
      onClose: () => { g.paused = false; },
    });
    return;
  }
  if (g.loadPowerup(id)) {
    if (id === 'crystal') Store.usePowerup(p, 'crystal');
    renderPowerbar();
  } else {
    powerNo(id);
    toast(g.loaded && g.banked ? 'Both slots are full: cast one first!' : 'Wait for the orbs to settle…');
  }
}
// Not now: the card shakes its head.
function powerNo(id) {
  const c = $(`power-${id}`)?.querySelector('.ph-c');
  if (c && !U.reducedMotion()) powerPlay(c, 'ph-no', 360);
}

// The HUD score counts up to the real score rather than jumping to it.
const ScoreTicker = {
  shown: 0, target: 0, raf: 0,
  set(v, instant = false) {
    if (v > this.target + 50 && !instant) bump('hudScore');
    this.target = v;
    if (instant || U.reducedMotion()) { this.shown = v; this.render(); return; }
    if (!this.raf) this.raf = requestAnimationFrame(() => this.step());
  },
  step() {
    this.raf = 0;
    const d = this.target - this.shown;
    this.shown = Math.abs(d) < 2 ? this.target : this.shown + d * 0.18 + Math.sign(d);
    this.render();
    if (this.shown !== this.target) this.raf = requestAnimationFrame(() => this.step());
  },
  render() { $('hudScore').textContent = U.fmtNum(this.shown); },
};

// HUD updates from the game.
let lastHud = {};
function updateHud(s) {
  const p = App.player;
  const theme = getTheme(p.theme);
  const fresh = lastHud.score === undefined; // the first update of a level
  ScoreTicker.set(s.score, fresh);
  const [, s2, s3] = s.starScores;
  $('scoreFill').style.width = `${Math.min(100, (s.score / s3) * 100)}%`;
  const st2 = document.querySelector('.score-star.s2'), st3 = document.querySelector('.score-star.s3');
  st2.style.left = `${(s2 / s3) * 100}%`;
  st3.style.left = '97%';
  // Crossing a star line mid-level is its own little moment.
  for (const [star, line, n] of [[st2, s2, 2], [st3, s3, 3]]) {
    const lit = s.score >= line;
    if (lit && !fresh && !star.classList.contains('lit')) {
      star.classList.remove('earned');
      void star.offsetWidth;
      star.classList.add('earned');
      Sound.starEarned(n);
      Haptics.buzz(15);
      $('announcer').textContent = `${n} stars reached`;
    }
    star.classList.toggle('lit', lit);
  }
  const goal = $('hudGoal');
  let text = s.objective === 'rescue' ? `${famMark(theme)} ${s.spiritsLeft} to free` : `${s.orbsLeft} orbs left`;
  if (s.descendIn > 0 && s.descendIn <= 2) text = `Veil in ${s.descendIn}!`;
  Icons.setText(goal, text);
  goal.classList.toggle('warn', (s.descendIn > 0 && s.descendIn <= 2) || s.shots <= 3);
  const tk = $('hudTokens');
  tk.hidden = !s.tokensTotal;
  if (s.tokensTotal) {
    Icons.setText(tk, `${App.fest.token.glyph} ${s.tokens}/${s.tokensTotal}`);
    tk.classList.toggle('blessed', App.game.tokenMult > 1);
    if (!fresh && s.tokens > (lastHud.tokens || 0)) bump('hudTokens');
  }
  if (lastHud.loaded !== s.loaded || lastHud.loadedFree !== s.loadedFree || lastHud.banked !== s.banked || lastHud.phase !== s.phase) renderPowerbar();
  if (lastHud.spiritsLeft !== undefined && s.spiritsLeft < lastHud.spiritsLeft) $('announcer').textContent = `${s.spiritsLeft} left to free`;
  lastHud = s;
}

// ---------- End of level ----------
function onLevelEnd(result) {
  if (App.current.mode === 'practice') { practiceEnd(result); return; }
  const p = App.player;
  // A level can end more than once (lose, keep going, end again): count deltas.
  const prev = App.reported || {};
  const d = k => Math.max(0, (result[k] || 0) - (prev[k] || 0));
  p.stats.popped += d('popped');
  p.stats.dropped += d('dropped');
  p.stats.spirits += d('freed');
  p.stats.bestCombo = Math.max(p.stats.bestCombo, result.bestCombo || 0);
  p.stats.bestChain = Math.max(p.stats.bestChain || 0, result.bestChain || 0);
  p.stats.goldens += d('goldens');
  p.stats.bestDrop = Math.max(p.stats.bestDrop, result.maxDrop || 0);
  App.reported = result;
  Race.count(p, { freed: d('freed') });
  notePlay(result);
  App.questStats = {
    orbs: d('popped') + d('dropped'), freed: d('freed'), golden: d('goldens'), powerups: d('powerupsUsed'),
    combo: result.bestCombo || 0, bigDrop: result.maxDrop || 0, wins: result.won ? 1 : 0, stars: result.won ? result.stars : 0,
  };
  Store.save();
  const done = Store.questProgress(p, App.questStats);
  if (result.won) {
    winModal(result, done);
  } else {
    loseModal(result);
    if (done.length) setTimeout(() => { toast('🌙 Moon Task complete! Tap to see it.', () => moonTasksModal({ over: true })); Sound.chime(4); }, 600);
    const sigils = noteSigils();
    if (sigils.length) setTimeout(() => sigilToast(sigils), done.length ? 2400 : 900);
  }
  Store.save();
  Tuning.snapshot(p);
  Race.sync(p); // in the background; the race never holds up the game
  Tuning.send();
}

function winModal(result, done = []) {
  const p = App.player;
  const theme = getTheme(p.theme);
  const cur = App.current;
  const reward = { stardust: result.stardust || 0, powerups: {} };
  let headline = 'Victory!';
  let newBest = false, chestBefore = 0;
  if (Store.claimFirstWin(p)) reward.firstWin = CONFIG.FIRST_WIN_BONUS;
  let skyBest = false;
  if (cur.mode === 'campaign') {
    const before = p.levels[cur.n];
    chestBefore = Store.chest(p).have;
    Race.count(p, { wins: 1, stars: result.stars - (before?.stars || 0) }); // only stars this level never had
    const info = Store.recordWin(p, cur.n, result.stars, result.score);
    noteMapWin(p, cur.n);
    newBest = !info.first && info.newBest;
    if (info.first) {
      reward.stardust += 10 + result.stars * 5;
      if (cur.n % 10 === 0) {
        headline = 'Full Moon conquered!';
        App.constellationWin = Levels.campaign(cur.n).sign;
        reward.stardust += 40;
        for (let i = 0; i < 2; i++) { const id = U.pick(Math.random, POWERUP_IDS); reward.powerups[id] = (reward.powerups[id] || 0) + 1; }
      } else if (cur.n % 5 === 0) {
        const id = U.pick(Math.random, ['bomb', 'prism', 'crystal']);
        reward.powerups[id] = 1;
      }
    } else {
      reward.stardust += Math.max(3, (result.stars - (before?.stars || 0)) * 5);
    }
  } else {
    p.stats.wins++;
    p.winStreak++;
    if (cur.opts.difficulty === 'nightmare') p.stats.nightmare++;
    reward.stardust += 5 + result.stars * 4;
    const key = `${cur.opts.difficulty}|${cur.opts.code}`;
    p.forge[key] = Math.max(p.forge[key] || 0, result.score);
    const sky = Race.isSky(cur.opts);
    skyBest = sky && result.score > Race.ensure(p).sky;
    Race.count(p, { wins: 1, sky: sky ? result.score : 0 });
    Store.save();
  }
  // The sky's own bonuses: a full moon, the player's sign in season.
  const base = reward.stardust;
  reward.bonuses = Seasons.skyBonuses(p.sign).map(b => ({ ...b, stardust: Math.max(5, Math.round(base * 0.5)) }));
  grant(p, reward, `win:${cur.mode === 'forge' && Race.isSky(cur.opts) ? 'weekly_sky' : cur.mode}`);
  // Festival collectibles are kept on a win.
  const blessed = App.fest && result.tokens && App.game.tokenMult > 1 && Store.useBlessing(p, App.fest);
  const festRow = App.fest && result.tokens ? festivalWinRow(p, App.fest, result.tokens, blessed) : null;
  Store.noteFullMoon(p);
  const sigilRow = sigilWinRow(noteSigils());

  // The chart: the level's own constellation (the player's sign in the Star Forge).
  const sign = cur.mode === 'campaign' ? Levels.campaign(cur.n).sign : findSign(p.sign);
  const where = cur.mode === 'campaign' ? `level ${cur.n}` : Race.isSky(cur.opts) ? 'Weekly Sky' : 'Star Forge';
  const chart = el('div', { class: 'vc-chart' }, [el('p', { class: 'vc-sign' }, [sign.name, el('span', { text: ` · ${where}` })])]);
  chart.insertAdjacentHTML('beforeend', Art.uniq(winSky(sign.id)));
  const sky = chart.querySelector('.c-sky');
  let complete = null;
  if (App.constellationWin) {
    complete = el('p', { class: 'vc-best v-wait', text: `✦ ${App.constellationWin.name} constellation complete! ✦` });
    App.constellationWin = null;
  }
  // The score on a gold plate across the chart's foot, where the freed familiars perch.
  const score = el('span', { class: 'v-n', text: '0' });
  const nFam = Math.min(result.freed || 0, 6);
  const fams = Array.from({ length: nFam }, (_, k) => el('span', { class: 'vc-fam v-wait', style: { '--sx': `${(k - nFam / 2 + 0.5) * -14}px`, '--d': `${-k * 0.45}s` }, html: Icons.svg(theme.spirit.icon) }));
  const plate = el('div', { class: 'vc-plate' }, [score, nFam ? el('span', { class: 'vc-perch', 'aria-hidden': 'true' }, fams) : null]);
  const best = newBest ? el('p', { class: 'vc-best v-wait', text: '✦ New best! ✦' }) : null;
  // The stats are pictures that move while their numbers count (see playWin's cards).
  const reveal = node => { node.turn = () => { node.classList.remove('v-wait'); return 0; }; return node; };
  const stats = el('div', { class: 'vc-stats' }, [
    winStat('popped', result.popped, theme),
    winStat('dropped', result.dropped, theme),
    result.freed ? winStat('freed', result.freed, theme) : null,
  ]);
  const feats = [result.bestCombo >= 2 ? `best combo ×${result.bestCombo}` : null, result.skillShots ? `🎯 ${result.skillShots} skill ${result.skillShots === 1 ? 'shot' : 'shots'}` : null].filter(Boolean);
  const featLine = feats.length ? reveal(el('p', { class: 'vc-feats v-wait', text: feats.join(' · ') })) : null;
  // Every reward is a line in one ledger, waiting as a faint blank until it is written in.
  const chest = cur.mode === 'campaign' ? winChestRow(p, chestBefore) : null;
  const ahead = cur.mode === 'campaign' && cur.n + 1 >= p.unlocked ? teaser(cur.n + 1) : null; // not on replays
  const streak = p.winStreak >= 1 && Store.opens(p, 'meter') ? winStreakRow(p) : null;
  const actions = cur.mode === 'campaign'
    ? [
      { label: 'Replay', onClick: replayCurrent },
      { label: `Level ${cur.n + 1} ▶`, primary: true, later: true, onClick: () => startCampaign(cur.n + 1) },
      { label: '🏠 Home', small: true, onClick: goHome },
    ]
    : Race.isSky(cur.opts) && Race.available() ? [
      { label: 'Replay', onClick: () => startForge(cur.opts) },
      { label: '🏁 Star Race', primary: true, later: true, onClick: () => { goHome(); openRace(); } },
      { label: '🏠 Home', small: true, onClick: goHome },
    ] : [
      { label: 'Replay', onClick: () => startForge(cur.opts) },
      { label: 'New sky ✦', primary: true, later: true, onClick: () => { App.forge.code = Levels.randomCode(); startForge(App.forge); } },
      { label: '🔮 Star Forge', small: true, onClick: openForge },
      { label: '🏠 Home', small: true, onClick: goHome },
    ];
  const moonRow = moonWinRow(p, done);
  if (moonRow) moonRow.shown = () => Sound.chime(4);
  // Rows with a bar to fill come first, then the ones to tap and claim.
  const rows = [...ledgerRows(reward, cur), streak, festRow, chest, sigilRow, moonRow].filter(Boolean);
  const notes = [
    ahead ? el('p', { class: 'vc-tease', text: ahead }) : null,
    skyBest ? el('p', { class: 'vc-tease', text: '🌌 Your best Weekly Sky this week!' }) : null,
  ].filter(Boolean);
  const box = el('div', { class: 'victory' }, [
    chart, plate, complete, best, stats, featLine,
    el('div', { class: 'vc-ledger' }, [el('p', { class: 'vc-lt', text: 'Rewards' }), ...rows]),
    ...notes,
  ]);
  openModal({ title: headline, body: box, actions, dismissable: false });
  const onward = $('modalActions').querySelector('.btn-later'); // lit once the rewards are all in
  // The stars light in turn, each with a line of light drawn to it, and the score counts up.
  const light = (i, fast) => {
    const pk = sky.querySelector(`.c-pick[data-n="${i}"]`);
    if (!pk || pk.classList.contains('on')) return;
    pk.classList.add('on');
    lightWinStar(sky, i, fast);
    Sound.star(i);
    Haptics.buzz(20);
    if (i === 2) setTimeout(() => chart.classList.add('all'), fast ? 0 : 400);
  };
  const starTimers = Array.from({ length: result.stars }, (_, i) => setTimeout(() => light(i, false), 350 + i * 380));
  const landed = result.stars ? 350 + (result.stars - 1) * 380 + 550 : 0;
  const famTimers = fams.map((f, k) => setTimeout(() => f.classList.remove('v-wait'), Math.max(900, landed) + 200 + k * 300));
  let t0 = performance.now();
  const allNow = () => {
    starTimers.forEach(clearTimeout);
    famTimers.forEach(clearTimeout);
    for (let i = 0; i < result.stars; i++) light(i, true);
    fams.forEach(f => f.classList.remove('v-wait'));
    box.querySelectorAll('.v-pic.live').forEach(n => n.classList.remove('live'));
    t0 = -Infinity;
  };
  const count = now => {
    const k = Math.min(1, (now - t0) / 900);
    score.textContent = U.fmtNum(result.score * U.easeOutCubic(k));
    if (k < 1 && score.isConnected) requestAnimationFrame(count);
    else score.textContent = U.fmtNum(result.score); // done, or covered by a window: show the total
  };
  requestAnimationFrame(count);
  // Once everything is in, the way on lights up and the screen scrolls down to it.
  const onwardNow = () => {
    ripen(onward);
    const sc = $('modalScroll');
    sc.scrollTo({ top: sc.scrollHeight, behavior: U.reducedMotion() ? 'auto' : 'smooth' });
  };
  // Then, once the stars have landed and the score is in: what the win
  // finished, the stats one by one, the ledger line by line.
  const cards = [complete, best].filter(Boolean).map(reveal);
  playWin(box, Math.max(900, landed) + 150, [...cards, ...stats.children, featLine].filter(Boolean), [...rows, ...notes], allNow, onwardNow);
  Sky.excitement = 2;
}

// ---------- The win screen's chart and ledger ----------
// The level's constellation, its three stars the ends and the middle of its
// longest line, read left to right; the legs are the lines that join them.
const winPlans = new Map();
function winPlan(signId) {
  if (winPlans.has(signId)) return winPlans.get(signId);
  const c = CONSTELLATIONS[signId];
  const adj = c.stars.map(() => []);
  c.lines.forEach(([a, b]) => { adj[a].push(b); adj[b].push(a); });
  let best = [];
  const walk = (path, seen) => {
    if (path.length > best.length) best = path.slice();
    for (const n of adj[path[path.length - 1]]) if (!seen.has(n)) { seen.add(n); path.push(n); walk(path, seen); path.pop(); seen.delete(n); }
  };
  c.stars.forEach((_, i) => walk([i], new Set([i])));
  if (c.stars[best[0]][0] > c.stars[best[best.length - 1]][0]) best.reverse();
  const m = Math.floor((best.length - 1) / 2);
  const plan = { stars: c.stars, lines: c.lines, picks: [best[0], best[m], best[best.length - 1]], legs: [best.slice(0, m + 1), best.slice(m)] };
  winPlans.set(signId, plan);
  return plan;
}

// The chart in a W x H box: faint lines and stars, the legs of light (drawn
// in by their dash offset) and the three star sockets that light.
function winSky(signId, { W = 220, H = 100, pad = 13, star = 8 } = {}) {
  const { r2, s4, s5 } = Art;
  const p = winPlan(signId);
  const xs = p.stars.map(s => s[0]), ys = p.stars.map(s => s[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.min((W - pad * 2) / (x1 - x0 || 1), (H - pad * 2) / (y1 - y0 || 1));
  const ox = (W - (x1 - x0) * k) / 2, oy = (H - (y1 - y0) * k) / 2;
  const at = i => [r2(ox + (p.stars[i][0] - x0) * k), r2(oy + (p.stars[i][1] - y0) * k)];
  const line = (a, b, cls, extra = '') => { const [ax, ay] = at(a), [bx, by] = at(b); return `<line class="${cls}" x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}"${extra}/>`; };
  const faint = p.lines.map(([a, b]) => line(a, b, 'c-line')).join('');
  const legs = p.legs.map((leg, L) => leg.slice(1).map((b, j) => line(leg[j], b, 'c-leg', ` data-leg="${L}" pathLength="1" style="--i:${j};--n:${leg.length - 1}"`)).join('')).join('');
  const dots = p.stars.map((_, i) => (p.picks.includes(i) ? '' : `<circle class="c-dot" cx="${at(i)[0]}" cy="${at(i)[1]}" r="${i % 3 ? 1.1 : 1.5}" style="--d:${-i * 0.7}s"/>`)).join('');
  const picks = p.picks.map((i, n) => {
    const [x, y] = at(i);
    const sparks = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([dx, dy], j) => `<path class="c-spark" style="--dx:${dx * star * 1.6}px;--dy:${dy * star * 1.6}px;--sd:${j * 40}ms" d="${s4(0, 0, star * 0.3)}"/>`).join('');
    return `<g class="c-pick" data-n="${n}" transform="translate(${x} ${y})"><circle class="c-glow" r="${star * 2.2}" fill="url(#cGlow@)"/>`
      + `<circle class="c-socket" r="${r2(star * 0.75)}"/><circle class="c-dim" r="${r2(star * 0.24)}"/><path class="c-star" d="${s5(0, 0, star, star * 0.42)}"/>${sparks}</g>`;
  }).join('');
  return `<svg class="c-sky" viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs><radialGradient id="cGlow@"><stop offset="0" stop-color="var(--c-light, #fff)" stop-opacity=".9"/><stop offset=".35" stop-color="var(--foil)" stop-opacity=".45"/><stop offset="1" stop-color="var(--foil)" stop-opacity="0"/></radialGradient></defs>`
    + `<g class="c-lines">${faint}</g><g class="c-legs">${legs}</g>${dots}${picks}</svg>`;
}

// Star n lights: the leg into it draws first (after the first), then the star lights where it arrives.
function lightWinStar(svg, n, fast) {
  const pk = svg.querySelector(`.c-pick[data-n="${n}"]`);
  if (!pk || pk.classList.contains('lit')) return;
  const legs = svg.querySelectorAll(`.c-leg[data-leg="${n - 1}"]`);
  legs.forEach(l => l.classList.add('on'));
  const lit = () => { pk.classList.add('lit'); setTimeout(() => pk.classList.add('settled'), 1000); };
  if (fast || U.reducedMotion() || !legs.length) lit();
  else setTimeout(lit, 330);
}

// The pictures for the stats: an orb bursting, an orb falling, a familiar
// freed from its orb. .live while its number counts: the picture moves.
function winPic(kind, theme) {
  const { r2, pol, s4 } = Art;
  const orb = fill => `<i class="v-orb" style="--fill:${fill}"></i>`;
  if (kind === 'popped') {
    const shards = Array.from({ length: 8 }, (_, i) => {
      const a = i * 45 + 20, [x, y] = pol(0, 0, 1, a);
      return `<path class="sd" style="--x:${r2(x * 15)}px;--y:${r2(y * 15)}px;--r:${a}deg" d="M-2.2 1.4L0 -2.6L2.2 1.4Z"/>`;
    }).join('');
    const sparks = [[-13, -9, 3], [12, -12, 2.4], [14, 8, 2.8], [-11, 12, 2.2]].map(([x, y, r]) => `<path class="sp" d="${s4(x, y, r)}"/>`).join('');
    return `<span class="v-pic v-pop" aria-hidden="true">${orb(theme.orbs[0].fill)}<svg viewBox="-20 -20 40 40"><g style="fill:${theme.orbs[0].fill}">${shards}</g>${sparks}</svg></span>`;
  }
  if (kind === 'dropped') return `<span class="v-pic v-drop" aria-hidden="true"><svg viewBox="-20 -20 40 40"><path class="tr" d="M-5 -19V-9M0 -20V-7M5 -19V-9"/><path class="th" d="M0 -20V-14"/></svg>${orb(theme.orbs[3].fill)}</span>`;
  return `<span class="v-pic v-free" aria-hidden="true"><svg viewBox="-20 -20 40 40"><path class="gl" d="M-12 6A12 12 0 0 0 -2.5 17.6L-1 13L-4 10L-1.5 6Z"/><path class="gl" d="M12 6A12 12 0 0 1 2.5 17.6L1 13L4 10L1.5 6Z"/></svg>${Icons.svg(theme.spirit.icon)}</span>`;
}

// A stat: its picture, its number (counting up in its turn) and its name.
function winStat(kind, value, theme) {
  const n = el('b', { text: '0' });
  const node = el('div', { class: 'vc-stat v-wait', html: winPic(kind, theme) });
  node.append(n, el('span', { text: kind }));
  const pic = node.firstElementChild;
  node.turn = hurry => {
    node.classList.remove('v-wait');
    if (hurry()) { countUp(n, value, 0); return 0; }
    const ms = Math.min(1300, 350 + 120 * Math.log2(value + 1));
    pic.classList.add('live');
    setTimeout(() => pic.classList.remove('live'), ms + 300);
    countUp(n, value, ms);
    return ms;
  };
  return node;
}

// A wax seal, stamped: an uneven disc of the seal colour with a rim, an icon pressed into it.
function waxSeal(icon) {
  const { r2, pol } = Art;
  const pts = Array.from({ length: 22 }, (_, i) => pol(24, 24, 21.6 + Math.sin(i * 2.7) * 1.1 + (i % 3 === 0 ? 0.9 : 0), (i * 360) / 22));
  const mid = (a, b) => `${r2((a[0] + b[0]) / 2)} ${r2((a[1] + b[1]) / 2)}`;
  const d = pts.map((q0, i) => {
    const q = pts[(i + 1) % pts.length], q2 = pts[(i + 2) % pts.length];
    return `${i ? '' : `M${mid(q0, q)}`}Q${q[0]} ${q[1]} ${mid(q, q2)}`;
  }).join('') + 'Z';
  return `<svg class="v-seal" viewBox="0 0 48 48" aria-hidden="true"><path class="v-seal-shadow" d="${d}" transform="translate(.6 1.8)"/><path class="sw" d="${d}"/><circle class="sr" cx="24" cy="24" r="15.6"/><circle class="si" cx="24" cy="24" r="13.6"/>`
    + `<g class="se"><g transform="translate(13 13) scale(.9167)">${Art.uniq(Icons.SET[icon])}</g></g><path class="sh" d="M12.6 15.4A14 14 0 0 1 21 10.4"/></svg>`;
}

// A line of the ledger: a medallion (markup), a title (text with its emoji
// drawn), a line under it, and its amount (a node) at the end.
function ledgerRow(medal, title, sub, end, cls = '') {
  return el('div', { class: `chest-row ledger-row${cls ? ` ${cls}` : ''}` }, [
    el('span', { class: 'vc-md', html: medal }),
    el('div', { class: 'chest-main' }, [el('p', { class: 'chest-title', text: title }), sub ? el('p', { class: 'ledger-sub', text: sub }) : null]),
    end,
  ]);
}
const ledgerMedal = text => `<span class="v-medal">${Icons.html(text)}</span>`;
// An amount that counts up in its row's turn: '+28 ✨', '×2'.
function ledgerAmount(row, value, { pre = '+', dust = true } = {}) {
  const n = el('span', { class: 'v-n', plain: '0' });
  const end = el('span', { class: 'vc-amt' }, [pre, n, dust ? el('span', { text: ' ✨' }) : null]);
  row.append(end);
  row.play = fast => { countUp(n, value, fast ? 0 : 320); return fast ? 0 : 320; };
  return row;
}

// The win's own rewards as ledger lines: stardust, the day's first win, the
// sky's bonuses, a theme, a level's gift of powerups.
function ledgerRows(r, cur) {
  const out = [];
  if (r.stardust) out.push(ledgerAmount(ledgerRow(ledgerMedal('✨'), 'Stardust', null), r.stardust));
  if (r.firstWin) {
    const row = ledgerAmount(ledgerRow(waxSeal('sunrise'), 'First win today', null, null, 'is-first'), r.firstWin);
    row.shown = () => setTimeout(() => row.classList.add('settled'), 700); // stamped once (see settle)
    out.push(row);
  }
  for (const b of r.bonuses || []) out.push(ledgerAmount(ledgerRow(ledgerMedal(b.icon), b.label, null), b.stardust));
  if (r.theme) out.push(ledgerRow(ledgerMedal('🎨'), `${THEMES[r.theme].name} theme`, 'Yours to keep', null));
  const gift = cur.mode === 'campaign' ? (cur.n % 10 === 0 ? 'The Full Moon’s gift' : `A gift for level ${cur.n}`) : null;
  for (const [id, n] of Object.entries(r.powerups || {})) {
    if (!n) continue;
    const medal = `<span class="v-medal"><span class="power-chip v-pw">${Icons.html(POWERUPS[id].icon)}</span></span>`;
    out.push(ledgerAmount(ledgerRow(medal, POWERUPS[id].name, gift), n, { pre: '×', dust: false }));
  }
  return out;
}

// The Lucky Streak's line: its candelabrum, small, lighting the candle this win lit.
function winStreakRow(p) {
  const tier = Store.streakTier(p), was = Math.min(3, p.winStreak - 1);
  const art = LuckyStreak.node(was);
  const row = ledgerRow(`<span class="v-medal">${Icons.svg('streak')}</span>`, `Lucky Streak ×${p.winStreak}`, STREAK_TEXT[tier], el('span', { class: 'ls-mini' }, art), 'streak-row');
  row.play = fast => {
    if (tier > was) { if (fast) LuckyStreak.set(art, tier); else LuckyStreak.ignite(art, tier); }
    return fast ? 0 : 500;
  };
  return row;
}

// A window opened over another takes its nodes off the page, and putting them
// back starts their CSS animations again. An entrance that has played is
// marked settled (with its own rule in css/style.css), so it stays as it ended.
function settle(node) {
  node?.addEventListener('animationend', e => { if (e.target === node) node.classList.add('settled'); });
}

// Count a number up from 0 in a node's text over ms (0: at once); pre goes before it.
function countUp(node, to, ms, pre = '') {
  if (!ms) { node.textContent = pre + U.fmtNum(to); return; }
  const t0 = performance.now();
  const tick = now => {
    const k = Math.min(1, (now - t0) / ms);
    node.textContent = pre + U.fmtNum(to * U.easeOutCubic(k));
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// The win screen plays out in turn, so each part gets its moment: after the
// stars and the score (start, ms), the stats are turned over one by one and
// count up; then each reward zooms in from a point in the middle of its place,
// one at a time, a bar on it (row.play) filling before the next comes, and a
// row's sound (row.shown) as it appears, scrolled into view if it comes in
// below the fold. A tap on the window away from its buttons shows the rest at
// once (a row still playing finishes there and then: row.hurry), as it does
// for a player who asks for less motion. Under another window (a reward
// opened partway), it waits; closed, it stops.
// bar: a reward bar's fill (.chest-row .quest-fill); wake: a full Astral
// Chest's moment, waiting, before it opens.
const WIN_PACE = { turn: 450, flip: 560, zoom: 330, gap: 180, bar: 900, wake: 450 };
// onHurry: a tap asked for it all now (the stars and score too). onDone:
// everything is in (at once, after such a tap).
function playWin(box, start, cards, rewards, onHurry, onDone) {
  let fast = U.reducedMotion(), timer = 0, i = 0, statsDone = 0;
  const hurry = () => fast;
  for (const node of rewards) node.classList.add('zoomable', 'zoom-wait');
  if (fast) onHurry?.();
  const steps = [() => start];
  for (const card of cards) {
    steps.push(() => { statsDone = Math.max(statsDone, performance.now() + card.turn(hurry)); return WIN_PACE.turn; });
  }
  steps.push(() => Math.max(0, statsDone - performance.now()) + 120);
  for (const node of rewards) {
    steps.push(() => { node.classList.remove('zoom-wait'); if (!fast) bringUp(node); node.shown?.(); return WIN_PACE.zoom; });
    steps.push(() => (node.play ? node.play(fast) : 0) + WIN_PACE.gap);
  }
  steps.push(() => { onDone?.(); return 0; });
  // On a small screen, a reward coming in below the fold is scrolled up into
  // view (its box is still a point in the middle of its place: its own height
  // gives where it will end).
  const bringUp = node => {
    const sc = $('modalScroll'), r = node.getBoundingClientRect();
    const over = (r.top + r.bottom) / 2 + node.offsetHeight / 2 + 16 - sc.getBoundingClientRect().bottom;
    if (over > 0) sc.scrollBy({ top: over, behavior: 'smooth' });
  };
  const gone = () => !box.isConnected && !ModalState.stack.some(s => s.body.includes(box));
  const next = () => {
    while (i < steps.length) {
      if (gone()) return;
      if (!box.isConnected) { timer = setTimeout(next, 300); return; }
      const wait = steps[i++]();
      if (wait && !fast) { timer = setTimeout(next, wait); return; }
    }
  };
  box.addEventListener('click', e => {
    if (fast || e.target.closest('button')) return;
    fast = true;
    onHurry?.();
    for (const node of rewards) node.hurry?.();
    clearTimeout(timer);
    next();
  });
  next();
}

// A line on the win screen about what is coming, to pull towards the next level.
function teaser(next) {
  const soon = OBSTACLES.find(o => o.from >= next && o.from < next + 5);
  if (soon) return soon.from === next ? '✨ Something new appears in the next level…' : `✨ Something new appears at level ${soon.from}…`;
  const away = Math.ceil(next / 10) * 10 - (next - 1); // levels until the boss, counting it
  if (away === 1) return '🌕 Next up: the Full Moon!';
  if (away <= 3) return `🌕 The Full Moon rises in ${away} levels`;
  if (next % 5 === 0) return '🎁 A gift waits at the next level';
  return null;
}

// The Astral Chest bar on the win screen: it fills with the stars just won,
// and a full chest opens by itself, there and then: it grows as it comes to
// the middle of its row, opens, and its rewards rise out of it. They are paid
// as it starts to open, so leaving early loses nothing; a player who leaves
// before its turn finds it opening on the home screen instead.
function winChestRow(p, before) {
  const chest = Store.chest(p);
  const pct = n => `${(Math.min(n, chest.goal) / chest.goal) * 100}%`;
  const fill = el('div', { class: 'quest-fill', style: { width: pct(before) } });
  const count = el('span', { class: 'chest-count', text: `${Math.min(before, chest.goal)}/${chest.goal} ★` });
  const art = AstralChest.node();
  const stage = el('span', { class: 'chest-stage' }, art);
  const row = el('div', { class: 'chest-row astral-row' }, [
    stage,
    el('div', { class: 'chest-main' }, [el('p', { class: 'chest-title', text: 'Astral Chest' }), el('div', { class: 'quest-bar' }, fill)]),
    count,
  ]);
  if (chest.have === before && !chest.ready) return row;
  const timers = [];
  let started = false, opened = false;
  // In its turn on the win screen (see playWin): the bar fills, and a full
  // chest wakes (WIN_PACE.wake) and opens.
  row.play = fast => {
    started = true;
    fill.style.width = pct(chest.have);
    count.textContent = `${Math.min(chest.have, chest.goal)}/${chest.goal} ★`;
    if (!chest.ready) return WIN_PACE.bar;
    if (fast) { open(true); return 0; }
    timers.push(setTimeout(wake, WIN_PACE.bar), setTimeout(() => open(false), WIN_PACE.bar + WIN_PACE.wake));
    return WIN_PACE.bar + WIN_PACE.wake + AstralChest.at(art, '--ac-rise-at', 1200) + WIN_PACE.zoom;
  };
  // A tap for everything now, in its turn: the chest is open at once, its rewards out.
  row.hurry = () => {
    if (!started || !chest.ready) return;
    timers.forEach(clearTimeout);
    if (opened) AstralChest.finish(art); else open(true);
  };
  const wake = () => {
    row.classList.add('ready');
    AstralChest.set(art, 'ready');
    Sound.chime(4);
  };
  const open = fast => {
    if (opened) return;
    opened = true;
    const reward = openStarChest(p);
    if (!reward) { row.classList.remove('ready'); AstralChest.set(art, ''); return; } // opened already, elsewhere
    const loot = rewardChips(reward);
    const title = el('p', { class: 'chest-title', text: reward.big ? 'Grand Astral Chest opened!' : 'Astral Chest opened!' });
    const prize = el('div', { class: 'chest-prize loot-wait' }, [title, loot]);
    const from = stage.getBoundingClientRect();
    row.classList.remove('ready');
    row.classList.add('opened');
    row.replaceChildren(stage, prize);
    if (!fast) { glide(stage, from); bringIntoView(row); }
    AstralChest.open(art, { fast, onLid: () => chestSound(reward.big) }).then(() => {
      prize.classList.remove('loot-wait');
      settle(title);
      lootRise(art, loot, fast);
    });
  };
  return row;
}

// Slide a node from where it was (a box read before the page changed) to
// where it is now, growing or shrinking on the way.
function glide(node, from, ms = 420) {
  const to = node.getBoundingClientRect();
  if (!to.width || !from.width || !node.animate || U.reducedMotion()) return;
  node.animate([
    { transformOrigin: '0 0', transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})` },
    { transformOrigin: '0 0', transform: 'none' },
  ], { duration: ms, easing: 'cubic-bezier(.2, .9, .3, 1.1)' });
}

// Scroll the win screen so all of a node that has grown shows.
function bringIntoView(node) {
  const sc = $('modalScroll');
  const over = node.getBoundingClientRect().bottom + 16 - sc.getBoundingClientRect().bottom;
  if (over > 0) sc.scrollBy({ top: over, behavior: 'smooth' });
}

function loseModal(result) {
  const p = App.player;
  App.game.paused = false;
  const price = CONFIG.PRICES.moves * (result.continues + 1);
  const why = result.reason === 'danger' ? 'The darkness reached your launcher!' : 'You ran out of casts…';
  const theme = getTheme(p.theme);
  const left = App.game.level.objective === 'rescue'
    ? `Only ${result.spiritsLeft} ${result.spiritsLeft === 1 ? 'familiar' : theme.spirit.name} left to free ${famMark(theme)}`
    : `Only ${result.orbsLeft} ${result.orbsLeft === 1 ? 'orb' : 'orbs'} left!`;
  const extra = result.reason === 'danger' ? 'Banish the lowest rows and get 3 more casts' : `Get ${CONFIG.EXTRA_SHOTS} more casts`;
  // How far they got, as a bar, once it is far enough to be worth seeing.
  const done = App.game.level.objective === 'rescue'
    ? 1 - result.spiritsLeft / Math.max(1, result.spiritsTotal)
    : 1 - result.orbsLeft / Math.max(1, result.orbsTotal);
  const pct = Math.round(U.clamp(done, 0, 1) * 100);
  // A reading on the Daily Fortune's cloth: face up, the sky as the level
  // left it (who or what is left, how many on its plate); face down, the
  // offer, the Eye of Fate watching. Keep going turns the offer over to its
  // casts; Give up shuts the eye.
  const danger = result.reason === 'danger';
  const n = App.game.level.objective === 'rescue' ? result.spiritsLeft : result.orbsLeft;
  const casts = danger ? 3 : CONFIG.EXTRA_SHOTS;
  const fills = theme.orbs.map(o => o.fill);
  const things = Array.from({ length: Math.min(n, 3) }, (_, i) => (App.game.level.objective === 'rescue' ? { spirit: theme.spirit } : { fill: fills[(i * 3 + 1) % fills.length] }));
  const unit = App.game.level.objective === 'rescue' ? (n === 1 ? 'familiar' : theme.spirit.name) : (n === 1 ? 'orb' : 'orbs');
  const sky = loseCard('c0 turned', TarotArt.leftFace(things, danger), App.current.mode === 'campaign' ? roman(App.current.n) : '', [
    el('span', { class: 'fo-name', text: `${n} ${unit}` }), el('span', { class: 'lose-sub', text: App.game.level.objective === 'rescue' ? 'left to free' : 'left' })]);
  const offer = loseCard('c1', TarotArt.castsFace(casts, fills), 'XXI', [
    el('span', { class: 'fo-name', text: `+${casts} casts` }), el('span', { class: 'lose-sub', text: `${price} ✨ paid` })],
  el('div', { class: 'lose-offer' }, [el('b', { text: danger ? 'Banish rows' : 'Keep going' }), el('span', { text: `+${casts} casts` }), el('span', { class: 'nw', text: `${price} ✨` })]));
  const streak = p.winStreak >= 1 && Store.opens(p, 'meter') ? loseStreak(p) : null;
  const body = el('div', { class: 'lose' }, [
    el('p', { class: 'lose-why', text: why }),
    el('div', { class: 'fortune' }, el('div', { class: 'lose-spread' }, [el('div', { class: 'fo-cloth', 'aria-hidden': 'true', html: Art.uniq(TarotArt.cloth) }), sky, offer])),
    pct >= 40 ? goldBar(pct) : null,
    el('p', { class: 'lose-left', text: left }),
    streak,
    App.fest && result.tokens ? el('p', { class: 'lose-fest', text: `${App.fest.token.glyph} Win to keep the ${result.tokens} ${result.tokens === 1 ? App.fest.token.one : App.fest.token.name} you found` }) : null,
    el('p', { class: 'lose-offer-line' }, [el('span', { text: `${extra} for ` }), el('span', { class: 'nw', text: `${price} ✨?` }), ' ', el('span', { class: 'nw', text: `You have ${U.fmtNum(p.stardust)} ✨.` })]),
    result.continues ? el('p', { class: 'lose-more', text: `Each Keep going in a level costs ${CONFIG.PRICES.moves} ✨ more than the last.` }) : null,
  ]);
  // A choice plays its move, then happens (at once with less motion).
  const play = (ms, move, then) => {
    $('modalActions').querySelectorAll('button').forEach(b => { b.disabled = true; });
    if (U.reducedMotion()) { closeModal(); then(); return; }
    move();
    setTimeout(() => { closeModal(); then(); }, ms);
  };
  openModal({
    title: 'So close!',
    body,
    dismissable: false,
    actions: [
      { label: 'Give up', keepOpen: true, onClick: () => play(900, () => { offer.classList.add('shut'); sky.querySelector('.fo-face svg').classList.add('lose-fade'); if (streak) snuffStreak(streak); }, failLevel) },
      {
        ...(p.stardust < price ? priceAction(p, price, 'Keep going') : { label: ['Keep going', el('small', { class: 'btn-sub', text: `${price} ✨` })] }), primary: true, keepOpen: true,
        onClick: () => { Store.spend(p, price, 'continue'); Sound.powerup(); play(1100, () => offer.classList.add('turned'), () => App.game.continueGame(result.reason)); },
      },
    ],
  });
  requestAnimationFrame(() => requestAnimationFrame(() => body.querySelector('.gold-bar')?.classList.remove('at0')));
}

// A card of the So close and Out of lives readings: the Eye of Fate on its
// back (with what is written over it), a painted face, its number and plate.
function loseCard(cls, face, num, plate, over = null) {
  const back = el('div', { class: 'fo-back', html: Art.uniq(TarotArt.back()) });
  if (over) back.append(over);
  return el('div', { class: `lose-card ${cls}` }, el('div', { class: 'fo-lift' }, el('div', { class: 'fo-turn' }, [
    back, el('div', { class: 'fo-face', html: Art.uniq(face) }, [el('span', { class: 'fo-num', text: num }), el('span', { class: 'fo-plate' }, plate)]),
  ])));
}
const roman = n => [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
  .reduce((out, [v, r]) => { while (n >= v) { out += r; n -= v; } return out; }, '');

// A gold meter (the Astral Chest's): a black track, a foil fill and a star at
// its end, its words beside it. Drawn empty (.at0), it fills once shown.
function goldBar(pct) {
  return el('div', { class: 'gold-bar at0', role: 'img', 'aria-label': `${pct}% done`, style: { '--p': `${pct}%` } }, [
    el('div', { class: 'gold-track' }, [el('i', { class: 'gold-fill' }), el('i', { class: 'gold-cap' })]),
    el('span', { class: 'gold-t', text: `${pct}% done` }),
  ]);
}

// The Lucky Streak at stake: its candelabrum, as on home, and what giving up costs.
function loseStreak(p) {
  const tier = Store.streakTier(p);
  return el('div', { class: 'prog-card streak hot lose-streak' }, el('div', { class: 'ls-stage' }, [
    LuckyStreak.node(tier),
    el('p', { class: 'prog-title', text: 'Lucky Streak' }),
    el('p', { class: 'prog-sub', text: 'Give up and it ends' }),
    p.winStreak >= 3 ? el('span', { class: 'ls-count', 'aria-hidden': 'true', text: `×${p.winStreak}` }) : null,
    el('span', { class: 'sr-only', text: `Give up and your ×${p.winStreak} Lucky Streak ends` }),
  ]));
}
function snuffStreak(card) {
  card.querySelectorAll('.lucky-streak').forEach(w => LuckyStreak.snuff(w));
  card.querySelector('.ls-count')?.classList.add('gone');
}

function failLevel() {
  const p = App.player;
  forfeitLevel(p);
  const cur = App.current;
  openModal({
    title: 'The stars will wait',
    body: el('div', {}, [
      livesRow(p),
      el('p', { text: p.lives ? `You have ${p.lives} ${p.lives === 1 ? 'life' : 'lives'} left. Try again?` : 'You’re out of lives for now.' }),
    ]),
    dismissable: false,
    actions: [
      { label: cur.mode === 'campaign' ? 'Star Map' : 'Home', onClick: cur.mode === 'campaign' ? openMap : goHome },
      { label: 'Try again', primary: true, onClick: replayCurrent },
    ],
  });
}

// ---------- Pause ----------
function pauseGame() {
  const g = App.game;
  if (!g.active || g.phase === 'over' || g.phase === 'frenzy' || modalOpen()) return;
  g.paused = true;
  const p = App.player;
  const costs = g.usedShot && App.current.mode !== 'practice';
  const settings = settingsList();
  openModal({
    title: 'Paused',
    body: el('div', {}, [settings, costs ? el('p', { class: 'muted', style: { marginTop: '12px' }, text: 'Leaving or restarting now will cost a life.' }) : null]),
    actions: [
      { label: 'Quit', onClick: () => { if (costs) { noteQuit(g); forfeitLevel(p); } g.stop(); if (App.current.mode === 'campaign') openMap(); else goHome(); } },
      { label: 'Restart', onClick: () => { if (costs) { noteQuit(g); forfeitLevel(p); } replayCurrent(); } },
      App.current.mode === 'practice' && App.current.sky ? { label: 'Skip lesson', onClick: skipLessonSky } : null,
      App.current.mode === 'practice' && !App.current.sky && !App.current.replay ? { label: 'Skip tutorial', onClick: skipTutorial } : null,
      { label: 'Resume', primary: true, onClick: () => { g.paused = false; } },
    ].filter(Boolean),
    onClose: () => { g.paused = false; },
  });
}
$('pauseButton').addEventListener('click', () => { Sound.click(); pauseGame(); });
document.addEventListener('visibilitychange', () => {
  Sound.setHidden(document.hidden);
  if (document.hidden && App.screen === 'gameScreen') pauseGame();
});
// Some mobile browsers skip visibilitychange when the tab is backgrounded or frozen.
window.addEventListener('pagehide', () => Sound.setHidden(true));
window.addEventListener('pageshow', () => { if (!document.hidden) Sound.setHidden(false); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && modalOpen()) { ModalState.dismiss?.(); return; } // closing the pause menu resumes
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && modalOpen()) $('modalBody').querySelector(`.sigil-nav.${e.key === 'ArrowLeft' ? 'prev' : 'next'}`)?.click();
  if (e.key === 'Escape' && App.screen === 'gameScreen') pauseGame();
  if ((e.key === ' ' || e.key === 'Tab') && App.screen === 'gameScreen' && !modalOpen()) {
    e.preventDefault();
    if (App.game.phase === 'intro') App.game.dismissIntro(); else App.game.swap();
  }
});

// ---------- Settings ----------
function settingsList() {
  const p = App.player;
  const row = (label, key, apply) => el('label', { class: 'toggle' }, [
    el('span', { text: label }),
    el('input', { type: 'checkbox', checked: p.settings[key], onchange: e => { p.settings[key] = e.target.checked; Store.save(); apply(e.target.checked); } }),
  ]);
  // A volume slider (0 is off). It changes the sound as it moves, and a
  // little chime plays at the new effects volume once it's let go.
  const volume = (label, kind) => {
    const key = `${kind}Vol`, shown = el('span', { class: 'volume-value' });
    const show = v => { shown.textContent = v > 0 ? `${Math.round(v * 100)}%` : 'Off'; };
    show(p.settings[key]);
    return el('div', { class: 'toggle volume' }, [
      el('span', { text: label }),
      el('input', {
        type: 'range', min: 0, max: 100, step: 5, value: Math.round(p.settings[key] * 100), 'aria-label': `${label.replace(/^\S+\s/, '')} volume`,
        oninput: e => { const v = e.target.value / 100; p.settings[key] = v; p.settings[kind] = v > 0; show(v); Sound.unlock(); Sound.setVolume(kind, v); },
        onchange: () => { Store.save(); if (kind === 'sound') Sound.coin(); },
      }),
      shown,
    ]);
  };
  return el('div', { class: 'settings-list' }, [
    volume('🔊 Sounds', 'sound'),
    volume('🎵 Music', 'music'),
    row('📳 Vibration', 'haptics', v => { Haptics.enabled = v; }),
    row('👆 Aiming hints', 'hints', v => { if (App.game) { App.game.hints = v; App.game.hint = null; App.game.idleT = 0; } }),
    Store.opens(p, 'festivals') ? row('❄️ Festival effects', 'festiveFx', v => Sky.setFestive(v ? festNow(p)?.overlay : null)) : null,
  ]);
}

function openSettings() {
  const p = App.player;
  const s = p.stats;
  Tuning.use(p, 'settings');
  openModal({
    title: 'Settings',
    body: el('div', {}, [
      settingsList(),
      el('div', { class: 'settings-list', style: { marginTop: '8px' } }, [
        el('label', { class: 'toggle' }, [
          el('span', { text: '📊 Share anonymous play data' }),
          el('input', { type: 'checkbox', checked: Tuning.enabled(), onchange: e => Tuning.setEnabled(e.target.checked) }),
        ]),
      ]),
      el('p', { class: 'panel-hint', text: 'Helps balance and fix the game: how levels go, stardust earned and spent, what gets used, and errors. No names, except a Star Race name while you race. For everyone on this phone.' }),
      el('div', { class: 'button-row transfer-buttons' }, [
        el('button', { type: 'button', class: 'btn btn-small btn-ghost', onclick: () => { Sound.click(); exportPlayer(p); } }, '📲 Export'),
        el('button', { type: 'button', class: 'btn btn-small btn-ghost', onclick: () => { Sound.click(); importPlayer(); } }, 'Import'),
      ]),
      el('p', { class: 'panel-hint', text: `Take ${p.name} to another phone or browser, or bring a player here from one.` }),
      el('div', { class: 'result-lines', style: { marginTop: '16px' } }, [
        el('div', { class: 'result-line' }, ['Levels won', el('b', { text: U.fmtNum(s.wins) })]),
        el('div', { class: 'result-line' }, ['Orbs popped', el('b', { text: U.fmtNum(s.popped + s.dropped) })]),
        el('div', { class: 'result-line' }, ['Familiars freed', el('b', { text: U.fmtNum(s.spirits) })]),
        el('div', { class: 'result-line' }, ['Best combo', el('b', { text: `×${Math.min(s.bestCombo, Scoring.COMBO_MAX)}` })]),
        s.bestChain ? el('div', { class: 'result-line' }, ['Longest combo', el('b', { text: plural(s.bestChain, 'pop', 'pops') })]) : null,
      ]),
    ]),
    actions: [
      { label: 'How to play', onClick: howToPlay },
      Install.available() ? { label: '📲 Install app', onClick: Install.prompt } : null,
      { label: 'Done', primary: true },
    ].filter(Boolean),
  });
}

// ---------- Moving a player (js/transfer.js) ----------
// Export, from Settings: the player as a code to copy or a file to save.
// A racer's place goes with it as a race pass (Race.pass): the device that
// imports it races on as them, and this one stops. Without the race server,
// the place stays here; a server from before race passes can't make one,
// so there the racer leaves first and joins again on the new device.
function exportPlayer(p) {
  Tuning.use(p, 'export');
  if (Race.joined(p)) exportWithPass(p);
  else showExport(p);
}

async function exportWithPass(p) {
  if (!Race.api()) { raceExportWarning(p); return; }
  openModal({ title: '🏁 Packing your race place…', body: 'One moment.', dismissable: false });
  let race;
  try {
    const { pass, days } = await Race.pass(p);
    race = { pass, days };
  } catch (e) {
    if (e.code === 'no_route') { raceExportWarning(p); return; }
    // A server that no longer knows them has forgotten them here too
    // (Race.call): there's no place to take. Otherwise it stays here for now.
    race = Race.joined(p) ? { missed: true } : null;
  }
  showExport(p, race);
}

// What leaving the race costs, as far as this phone knows: the groups this
// player made (deleted for everyone in them), and a Together reward waiting.
function raceLeaveCosts(p) {
  const groups = Race.cached(p, 'groups');
  const mine = (groups || []).filter(g => g.owner).map(g => `“${g.name}”`);
  const one = mine.length === 1;
  let made = null; // known to have made none: nothing to say
  if (!groups) made = 'Groups you made are deleted for everyone in them, with their boards, Together goals and invites.';
  else if (mine.length) made = `${mine.join(', ')} ${one ? 'is' : 'are'} deleted for everyone in ${one ? 'it, with its board, Together goal and invite' : 'them, with their boards, Together goals and invites'}.`;
  return [
    'You come off every board, with this week’s stars and scores.',
    'You leave your groups, and your familiars stop counting towards their Together goals.',
    made,
    groups && Race.chestReady(p, groups) ? 'A Together reward is waiting for you: claim it on the race screen first, or it’s lost.' : null,
  ].filter(Boolean);
}

function raceExportWarning(p) {
  // A copy of the game with no race server (Race.api() is '') can't take
  // the place off the boards: it can only leave it behind.
  if (!Race.api()) {
    openModal({
      title: '🏁 A race place stays behind',
      body: el('div', { class: 'transfer' }, [
        el('p', { text: `${p.name} has a Star Race place, but this copy of the game can’t reach the race to take it off the boards. The export leaves it behind.` }),
        el('p', { class: 'panel-hint', text: 'To take it off, leave the race where you joined it. Once imported, join the race again on the new device or browser.' }),
      ]),
      actions: [{ label: 'Not now' }, { label: 'Export without it', primary: true, onClick: () => showExport(p) }],
    });
    return;
  }
  openModal({
    title: '🏁 Leave the Star Race first',
    body: el('div', { class: 'transfer' }, [
      el('p', { text: `${p.name} is in the Star Race. The race can’t send a race place along with an export yet, so leave the race here before you export.` }),
      el('ul', { class: 'race-join-list' }, raceLeaveCosts(p).map(t => el('li', { text: t }))),
      el('p', { text: 'Your game itself comes with you: levels, stars, stardust and powerups. Once it’s imported, join the race again on the new device or browser.' }),
    ]),
    actions: [{ label: 'Not now' }, { label: 'Leave the race and export', primary: true, onClick: () => confirmLeaveForExport(p) }],
  });
}

function confirmLeaveForExport(p) {
  openModal({
    title: 'Leave the Star Race now?',
    body: 'This can’t be undone. You come off the boards and out of your groups, and groups you made are deleted. Then your export is ready.',
    actions: [{ label: 'Stay' }, { label: 'Leave and export', primary: true, onClick: () => leaveThenExport(p) }],
  });
}

// Export only once the race has let them go: if it can't be reached, they
// are still on its boards, and nothing is exported.
async function leaveThenExport(p) {
  openModal({ title: 'Leaving the Star Race…', body: 'One moment.', dismissable: false });
  try {
    await Race.leave(p);
  } catch (e) {
    // A server that no longer knows them has forgotten them here too
    // (Race.call): they are off the boards already, so the export goes on.
    if (Race.joined(p)) {
      openModal({
        title: 'Still in the Star Race',
        body: e.code === 'offline' ? `${RACE_ERRORS.offline} You’re still in it, so nothing was exported. Try again when you’re online.` : `${raceError(e)} Nothing was exported.`,
        actions: [{ label: 'Not now' }, { label: 'Try again', primary: true, onClick: () => leaveThenExport(p) }],
      });
      return;
    }
  }
  if (App.screen === 'homeScreen') renderRaceCard();
  toast('You left the Star Race.');
  showExport(p);
}

// race: { pass, days } to take their race place along, { missed: true } if
// the race couldn't give a pass just now, or nothing.
async function showExport(p, race = null) {
  const pass = race?.pass || '';
  let code;
  try { code = await Transfer.code(p, undefined, pass); } catch { closeModal(); toast('Something went wrong. Try again in a moment.'); return; }
  const box = el('textarea', { class: 'text-input transfer-code', readonly: true, rows: 4, spellcheck: 'false', 'aria-label': `${p.name}’s code`, onfocus: e => e.target.select() });
  box.value = code;
  openModal({
    title: `📲 Export ${p.name}`,
    body: el('div', { class: 'transfer' }, [
      el('p', { text: 'Copy this code, or save it as a file. Then, on the other phone or browser, choose Import a player.' }),
      box,
      el('div', { class: 'button-row' }, [
        el('button', { type: 'button', class: 'btn btn-small btn-primary transfer-copy', onclick: () => copyCode(box) }, 'Copy code'),
        el('button', { type: 'button', class: 'btn btn-small btn-ghost transfer-save', onclick: () => saveExportFile(p, pass) }, 'Save as a file'),
      ]),
      pass ? el('p', { class: 'transfer-race', text: `🏁 Your Star Race place goes with it. Once it’s imported, you race there, with your groups and this week’s stars, and this device stops racing.` }) : null,
      pass ? el('p', { class: 'panel-hint', text: `Import it within ${plural(race.days, 'day', 'days')}. Exporting again makes a new code, and only the newest one takes the place.` }) : null,
      race?.missed ? el('p', { class: 'transfer-warn', text: `🏁 ${RACE_ERRORS.offline} Your race place stays here: export again once you’re online to take it along.` }) : null,
      el('p', { class: 'panel-hint', text: `It’s a copy: ${p.name} stays here too.` }),
    ]),
    actions: [{ label: 'Done' }],
  });
}

async function copyCode(box) {
  Sound.click();
  try {
    await navigator.clipboard.writeText(box.value);
    toast('Copied! Paste it on the other device.');
  } catch {
    // No clipboard here (or it said no): select the code to copy by hand.
    box.focus();
    box.setSelectionRange(0, box.value.length);
    toast('The code is selected: copy it from there.');
  }
}

// A download from a Blob: the installed Android app saves it to Downloads.
function saveExportFile(p, pass = '') {
  Sound.click();
  const { name, text } = Transfer.file(p, undefined, pass);
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = el('a', { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000); // the download may read it after the click returns
  toast(`Saved ${name}`);
}

// Import: from where players are picked or made, and from Settings. A code
// pasted (or typed), or the file chosen; then a look at the player first.
function importPlayer() {
  const box = el('textarea', { class: 'text-input transfer-code', rows: 4, spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', placeholder: 'IBP1.d.…', 'aria-label': 'Player code' });
  const error = el('p', { class: 'form-error', role: 'alert' });
  const go = async text => {
    error.textContent = '';
    let got;
    try { got = await Transfer.read(text); } catch (e) { error.textContent = e instanceof TransferError ? e.message : 'Something went wrong. Try again in a moment.'; return; }
    previewImport(got);
  };
  const file = el('input', {
    type: 'file', accept: '.json,application/json,.txt,text/plain', hidden: true,
    onchange: async () => {
      const f = file.files[0];
      file.value = '';
      if (!f) return;
      if (f.size > TRANSFER.MAX_TEXT) { error.textContent = TRANSFER.ERRORS.not_ours; return; }
      go(await f.text());
    },
  });
  // The browser may ask before it lets the game read the clipboard: a no means a long press instead.
  const paste = async () => {
    Sound.click();
    try { box.value = await navigator.clipboard.readText(); } catch { error.textContent = 'Long-press the box and choose Paste.'; return; }
    go(box.value);
  };
  openModal({
    title: '📲 Import a player',
    body: el('div', { class: 'transfer' }, [
      el('p', { text: 'Paste the code from Export on the other phone or browser, or choose the file you saved there.' }),
      box,
      el('div', { class: 'button-row' }, [
        navigator.clipboard?.readText ? el('button', { type: 'button', class: 'btn btn-small btn-ghost transfer-paste', onclick: paste }, 'Paste') : null,
        el('button', { type: 'button', class: 'btn btn-small btn-ghost transfer-file', onclick: () => { Sound.click(); file.click(); } }, 'Choose a file'),
      ]),
      file,
      error,
    ]),
    actions: [{ label: 'Cancel' }, { label: 'Import ✦', primary: true, keepOpen: true, onClick: () => go(box.value) }],
  });
}

// got: Transfer.read's answer. Nothing is on this device until it's confirmed.
function previewImport({ player: p, saved }) {
  const here = Transfer.clash(p);
  const twin = !here && Store.findPlayer(p.name); // another player who shares the name
  const line = (label, value) => el('div', { class: 'result-line' }, [label, el('b', { text: value })]);
  openModal({
    title: `Import ${p.name}?`,
    body: el('div', { class: 'transfer' }, [
      el('div', { class: 'transfer-who' }, [avatarEl(p.sign), el('div', {}, [el('b', { plain: p.name }), el('span', { class: 'transfer-sign', text: findSign(p.sign).name })])]),
      el('div', { class: 'result-lines' }, [
        line('Star Map', `Level ${p.unlocked}`),
        line('Stars', `★ ${U.fmtNum(Store.totalStars(p))}`),
        line('Stardust', `✨ ${U.fmtNum(p.stardust)}`),
      ]),
      saved ? el('p', { class: 'panel-hint', text: `Saved ${saved.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}.` }) : null,
      twin ? el('p', { class: 'panel-hint', text: `There’s already a ${twin.name} here, at level ${twin.unlocked}. This one comes in beside them.` }) : null,
      Race.moving(p) && Race.api() && !Race.joined(here) ? el('p', { class: 'transfer-race', text: '🏁 Their Star Race place comes too, with their groups.' }) : null,
    ]),
    actions: [{ label: 'Cancel' }, { label: 'Import ✦', primary: true, onClick: () => (here ? importClash(p, here) : finishImport(Transfer.add(p))) }],
  });
}

// The same player is here already: from this device before, or an earlier export.
function importClash(p, here) {
  const line = (label, x) => el('div', { class: 'result-line' }, [label, el('b', { text: `Level ${x.unlocked} · ★ ${U.fmtNum(Store.totalStars(x))}` })]);
  const ahead = here.unlocked > p.unlocked || Store.totalStars(here) > Store.totalStars(p);
  openModal({
    title: `${here.name} is already here`,
    body: el('div', { class: 'transfer' }, [
      el('p', { text: `This device has ${here.name} too. Replace them with the import, or keep both?` }),
      el('div', { class: 'result-lines' }, [line('Here now', here), line('Importing', p)]),
      el('p', { class: 'transfer-warn', text: ahead ? 'Replacing overwrites the progress here, and the one here is further along!' : 'Replacing overwrites the progress here, for good.' }),
      Race.joined(here) ? el('p', { class: 'panel-hint', text: 'Their Star Race place here stays with them.' }) : null,
    ]),
    // The safer choice is the one to hand when the one here has gone further.
    actions: [
      { label: 'Cancel', small: true },
      { label: 'Keep both', primary: ahead, onClick: () => finishImport(Transfer.add(p, 'both')) },
      { label: 'Replace', primary: !ahead, onClick: () => finishImport(Transfer.add(p, 'replace')) },
    ],
  });
}

// A race pass in the import is claimed before the welcome, so it can say how that went.
async function finishImport(p) {
  Tuning.use(p, 'import');
  let moved = null;
  if (Race.moving(p) && Race.api()) {
    openModal({ title: '🏁 Bringing your race place…', body: 'One moment.', dismissable: false });
    moved = await Race.claim(p);
  }
  selectPlayer(p);
  const race = !Race.api() ? null
    : moved === 'moved' ? 'You’re in the Star Race here now, with your groups and this week’s stars. Your other device has stopped racing.'
    : moved === 'later' ? `${RACE_ERRORS.offline} Your race place comes across once it can be.`
    : moved ? `${raceMoveError(moved)} Join the Star Race again whenever you like, from its card on the home screen.`
    : Race.joined(p) ? 'You’re still in the Star Race here.'
    : 'Join the Star Race again whenever you like, from its card on the home screen.';
  openModal({
    title: `Welcome back, ${p.name}`,
    body: el('div', {}, [
      el('p', { text: `Your stars made it across: level ${p.unlocked}, ★ ${U.fmtNum(Store.totalStars(p))} and ✨ ${U.fmtNum(p.stardust)}.` }),
      race ? el('p', { class: 'panel-hint', style: { marginTop: '10px' }, text: race }) : null,
    ]),
    actions: [{ label: 'Let’s play! ✦', primary: true }],
  });
  Sound.powerup();
}

// ---------- Update-ready message ----------
// Every release bumps the cache name in sw.js together with TUNING.VERSION (a
// test checks), so a live sw.js naming a later release than the one running
// means a new version is up. (The server's stamps on index.html are no use:
// the deploy uploads only the files that changed, and index.html rarely
// does.) The check runs when the game comes back to the foreground, at most
// once a minute, and the message only ever shows on menu screens, never
// mid-level.
const Updates = (() => {
  let ready = false;
  let lastCheck = 0;
  const number = v => { const m = /^v(\d+)$/.exec(v || ''); return m ? Number(m[1]) : null; };
  const live = async () => {
    const res = await fetch('sw.js', { cache: 'no-store' });
    if (!res.ok) return null;
    const m = /CACHE = 'infinite-bubble-([^']+)'/.exec(await res.text());
    return m ? m[1] : null;
  };
  async function check() {
    if (ready || location.protocol === 'file:' || !navigator.onLine) return;
    if (Date.now() - lastCheck < 60_000) return;
    lastCheck = Date.now();
    try {
      const v = await live(), n = number(v), mine = number(TUNING.VERSION);
      if (v && (n !== null && mine !== null ? n > mine : v !== TUNING.VERSION)) { ready = true; refreshBanner(); }
    } catch { /* offline or blocked: try again later */ }
  }
  function refreshBanner() {
    const b = $('updateBanner');
    if (b) b.hidden = !ready || App.screen === 'gameScreen';
  }
  return { check, refreshBanner };
})();
$('updateBanner').addEventListener('click', () => location.reload());
document.addEventListener('visibilitychange', () => { if (!document.hidden) Updates.check(); });
window.addEventListener('online', () => Updates.check());
window.addEventListener('load', () => Updates.check());
setInterval(() => { if (!document.hidden) Updates.check(); }, 30 * 60_000);

// ---------- Install as an app (PWA) ----------
const Install = (() => {
  let deferred = null;
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; });
  window.addEventListener('appinstalled', () => { deferred = null; toast('Installed! Find Infinite Bubble on your home screen ✦'); });
  return {
    available: () => !standalone() && (!!deferred || ios()),
    async prompt() {
      if (deferred) {
        deferred.prompt();
        await deferred.userChoice.catch(() => null);
        deferred = null;
        return;
      }
      openModal({
        title: 'Install on iPhone or iPad',
        body: el('div', { class: 'settings-list' }, [
          el('p', { text: '1. In Safari, tap the Share button (the square with an arrow).' }),
          el('p', { text: '2. Scroll down and tap “Add to Home Screen”.' }),
          el('p', { text: '3. Tap “Add”. Infinite Bubble now opens full screen, like an app.' }),
        ]),
        actions: [{ label: 'Got it', primary: true }],
      });
    },
  };
})();

// How to Play: everything the player has met so far, each with its picture
// (only those on screen move). The rest stays a surprise.
function howToPlay() {
  const p = App.player;
  Tuning.use(p, 'how_to_play');
  const known = Lessons.known(p);
  const sections = Lessons.groups.map(gr => {
    const list = known.filter(l => l.group === gr.id);
    if (!list.length) return null;
    return el('section', { class: 'howto-group' }, [
      el('h4', { text: gr.title }),
      ...list.map(l => el('div', { class: 'howto-item' }, [lessonDemo(l), el('div', {}, [el('b', { text: l.title }), el('p', { text: l.text })])])),
    ]);
  });
  const more = Lessons.list.some(l => !p.tips[l.id]);
  // What everything scores, with what the player hasn't met yet left out.
  const powers = Store.openPowerups(p).filter(id => id === 'comet' || id === 'bomb').map(id => POWERUPS[id].name);
  const rules = [
    ['Popped orb', `${Scoring.POP}`],
    ['Dropped orb', `${Scoring.drop(1)}, or ${Scoring.drop(5)} each when 5 or more fall at once`],
    ['Combo', `×2 up to ×${Scoring.COMBO_MAX} on all a cast scores: a step up for each cast in a row that pops or drops something. A miss slips a step; two in a row end it.`],
    p.tips.skill ? ['Skill shot', `The cast scores ×${Scoring.SKILL}, +${Scoring.SKILL_BONUS} for each gap threaded`] : null,
    powers.length ? [powers.join(', '), `Every orb counts as dropped, at ×${Scoring.POWER_MIN} or your combo if that’s more`] : null,
    p.tips.rescue ? ['Familiar freed', `${Scoring.SPIRIT}`] : null,
    ['Each cast to spare', `${Scoring.CAST_LEFT} when you win (not casts bought to keep going)`],
  ].filter(Boolean);
  const inGame = App.screen === 'gameScreen';
  openModal({
    title: 'How to play',
    body: el('div', { class: 'howto' }, [
      known.length ? null : el('p', { text: '✦ Drag (or move your mouse) to aim, release (or click) to cast. Three or more orbs of a kind pop!' }),
      ...sections,
      el('section', { class: 'howto-group' }, [
        el('h4', { text: 'Scoring' }),
        el('dl', { class: 'howto-rules' }, rules.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })])),
      ]),
      el('section', { class: 'howto-group' }, [
        el('h4', { text: 'Lives' }),
        el('p', { text: `Lose a level and you lose a life. Lives come back one every ${CONFIG.LIFE_REGEN_MS / 60000} minutes, and the Daily Fortune has goodies too.` }),
      ]),
      more ? el('p', { class: 'howto-more', text: '✦ More to discover as you play…' }) : null,
    ]),
    actions: [
      inGame ? null : { label: 'Play the tutorial', onClick: () => startPractice(1, { replay: true }) },
      { label: 'Got it', primary: true },
    ].filter(Boolean),
  });
}

// ---------- Map ----------
const NODE_GAP = 92;

// A long map has hundreds of twinkling stars: only chapters on screen (or
// about to be) animate. The map hiding counts as leaving the screen.
let chapterWatch = null;
function watchChapters(map) {
  chapterWatch?.disconnect();
  const chapters = map.querySelectorAll('.chapter');
  if (typeof IntersectionObserver !== 'function') { chapters.forEach(c => c.classList.add('in-view')); return; }
  chapterWatch = new IntersectionObserver(entries => {
    for (const e of entries) e.target.classList.toggle('in-view', e.isIntersecting);
  }, { rootMargin: '200px 0px' });
  chapters.forEach(c => chapterWatch.observe(c));
}

// The Star Map in gilded glass. Won levels are gold orbs with their stars on
// a black ribbon; the level to play is a red lacquer orb in a turning foil
// ring; locked levels are smoked glass that warms the nearer it is (--warm).
// Each chapter is headed by a brass plaque (its sign on a lacquer medal, gold
// once the chapter is done, and a meter of its 30 stars), and its
// constellation lights from the bottom up as its levels are won, glowing once
// the Full Moon is. The map is drawn from a model, { unlocked, stars(n) }, so
// it can be drawn as it was before a win and then play that win out.
const MAP_ART = (() => {
  const { s4, s5, pol } = Art;
  const ring = `<svg class="ring" viewBox="-46 -46 92 92" aria-hidden="true"><g><circle r="40"/>${[0, 45, 90, 135, 180, 225, 270, 315].map(a => { const [x, y] = pol(0, 0, 40, a); return `<path d="${s4(x, y, a % 90 ? 3 : 4.6)}"/>`; }).join('')}</g></svg>`;
  const craters = '<svg class="craters" viewBox="0 0 78 78" aria-hidden="true"><path class="mare" d="M17 31c3-9 14-12 21-7s4 13-3 15-20 3-18-8z"/><path class="mare" d="M40 47c6-5 17-3 18 5s-6 11-14 9-9-10-4-14z"/><circle class="cr" cx="27" cy="52" r="5"/><circle class="cr" cx="51" cy="25" r="3.8"/><circle class="cr" cx="58" cy="43" r="2.4"/><circle class="cr" cx="34" cy="21" r="2"/><circle class="cr" cx="45" cy="61" r="2.2"/></svg>';
  const stars = n => `<svg class="stars" viewBox="0 0 38 13" aria-hidden="true">${[0, 1, 2].map(k => `<path class="st${k < n ? ' on' : ''}" style="--k:${k}" d="${s5(6.5 + k * 12.5, 6.9, 5.6)}"/>`).join('')}</svg>`;
  const star = s5(6, 6.4, 5.6);
  // The light a lit star and a finished figure glow with, defined once for the whole map.
  const defs = '<svg class="map-defs" width="0" height="0" aria-hidden="true"><defs>'
    + '<radialGradient id="mapGlow"><stop offset="0" style="stop-color:var(--foil);stop-opacity:.9"/><stop offset=".35" style="stop-color:var(--foil);stop-opacity:.35"/><stop offset="1" style="stop-color:var(--foil);stop-opacity:0"/></radialGradient>'
    + '<radialGradient id="mapHalo"><stop offset="0" style="stop-color:var(--foil);stop-opacity:.28"/><stop offset=".6" style="stop-color:var(--foil);stop-opacity:.1"/><stop offset="1" style="stop-color:var(--foil);stop-opacity:0"/></radialGradient>'
    + '</defs></svg>';
  return { ring, craters, stars, star, defs };
})();
const MAP_PATH_H = NODE_GAP * 10 + 20;
const mapPos = n => ((n - 1) % 10) + 1;
const mapXY = n => [50 + Math.sin(n * 0.9) * 28, (10 - mapPos(n)) * NODE_GAP + 50];
const mapState = (m, n) => (n === m.unlocked ? 'current' : n > m.unlocked ? 'locked' : m.stars(n) ? 'done' : 'locked');
// A locked level's warmth: 1 for the next one, then 0.55, 0.25, and cold.
const mapWarm = (m, n) => [0, 1, 0.55, 0.25][n - m.unlocked] || 0;
// A figure lights from the bottom up as the player climbs: its stars ranked
// lowest first, the star ranked r of S lights with the chapter's level
// floor(r * 9 / S) + 1. The first nine levels light it; the Full Moon completes it.
const mapRanks = new Map();
function mapRank(signId) {
  if (!mapRanks.has(signId)) {
    const c = CONSTELLATIONS[signId];
    const order = c.stars.map((_, i) => i).sort((a, b) => c.stars[b][1] - c.stars[a][1] || c.stars[a][0] - c.stars[b][0]);
    mapRanks.set(signId, c.stars.map((_, i) => order.indexOf(i)));
  }
  return mapRanks.get(signId);
}
function mapChapter(m, ch) {
  const info = Levels.campaign(ch * 10 + 1);
  const levels = Array.from({ length: 10 }, (_, i) => ch * 10 + i + 1);
  const won = levels.filter(n => mapState(m, n) === 'done').length;
  const stars = levels.reduce((a, n) => a + m.stars(n), 0);
  const c = CONSTELLATIONS[info.sign.id], rank = mapRank(info.sign.id);
  const lit = i => Math.floor((rank[i] * 9) / c.stars.length) + 1 <= won;
  return { ch, sign: info.sign, title: info.cycle > 1 ? `${info.sign.name} ${U.roman(info.cycle)}` : info.sign.name, stars, won, complete: won === 10, c, lit };
}

function mapNodeHtml(m, n, now = false) {
  const state = mapState(m, n), boss = mapPos(n) === 10, st = m.stars(n);
  const gift = !st && n % 5 === 0;
  const [x, y] = mapXY(n);
  const label = `Level ${n}${state === 'locked' ? ' (locked)' : state === 'done' ? `, ${st} stars` : ''}`;
  return `<button type="button" class="node ${state}${boss ? ' boss' : ''}${gift ? ' has-gift' : ''}${now ? ' now' : ''}" data-n="${n}" style="left:${Art.r2(x)}%;top:${y}px;--warm:${state === 'locked' ? mapWarm(m, n) : 0}" aria-label="${label}">`
    + (boss ? MAP_ART.craters : '')
    + (state === 'current' ? MAP_ART.ring : '')
    + (boss ? '' : `<span class="num">${n}</span>`)
    + '<span class="fx"></span>'
    + (state === 'done' ? MAP_ART.stars(st) : '')
    + (gift ? `<span class="gift">${Icons.svg('gift')}</span>` : '')
    + '</button>';
}

function mapChapterHtml(m, ch, W) {
  const info = mapChapter(m, ch), { c, lit } = info;
  const first = ch * 10 + 1;
  const curve = (a, b) => {
    const [x1, y1] = mapXY(a), [x2, y2] = mapXY(b);
    const X1 = Art.r2((x1 / 100) * W), X2 = Art.r2((x2 / 100) * W), mid = (y1 + y2) / 2;
    return `M${X1} ${y1}C${X1} ${mid} ${X2} ${mid} ${X2} ${y2}`;
  };
  const segs = Array.from({ length: 9 }, (_, i) => first + i).map(n => {
    const d = curve(n, n + 1);
    return `<g class="seg${n + 1 <= m.unlocked ? ' lit' : ''}" data-seg="${n}"><path class="t0" d="${d}"/><path class="t1" d="${d}" pathLength="1"/><path class="t2" d="${d}" pathLength="1"/></g>`;
  }).join('');
  const P = ([x, y]) => [Art.r2(x * 100), Art.r2(y * 100)];
  const lines = c.lines.map(([a, b]) => {
    const [x1, y1] = P(c.stars[a]), [x2, y2] = P(c.stars[b]), at = `x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"`;
    return `<g class="cs-line${lit(a) && lit(b) ? ' lit' : ''}" data-line="${a}-${b}"><line class="l0" ${at}/><line class="l2" ${at}/><line class="l1" ${at} pathLength="1"/></g>`;
  }).join('');
  const stars = c.stars.map((s, i) => {
    const [x, y] = P(s), big = i % 3 === 0;
    return `<g class="cs-star${lit(i) ? ' lit' : ''}" data-star="${i}" style="--i:${i}"><circle class="dot" cx="${x}" cy="${y}" r="${big ? 1.9 : 1.4}"/><circle class="gl" cx="${x}" cy="${y}" r="${big ? 9 : 7}" fill="url(#mapGlow)"/><path class="sp" d="${Art.s4(x, y, big ? 4.2 : 3.2, big ? 0.9 : 0.7)}"/><circle class="core" cx="${x}" cy="${y}" r="${big ? 0.9 : 0.7}"/></g>`;
  }).join('');
  const head = '<div class="plq">'
    + `<span class="medal">${Art.glyph(info.sign.id)}</span>`
    + `<p class="plq-name">${info.title}</p>`
    + `<p class="plq-sub">${info.sign.dates} · ${info.sign.element}</p>`
    + `<p class="plq-meter"><span class="bar"><i></i></span><b><svg viewBox="0 0 12 12" aria-hidden="true"><path d="${MAP_ART.star}"/></svg><span data-count>${info.stars}/30</span></b></p>`
    + `<span class="plq-no">${U.roman(ch + 1)}</span></div>`;
  return `<div class="chapter${info.complete ? ' complete' : ''}" data-ch="${ch}">`
    + `<div class="chapter-head" style="--plq-fill:${Art.r2(info.stars / 30)}" role="img" aria-label="${info.title}, ${info.stars} of 30 stars">${head}</div>`
    + `<div class="chapter-path" style="height:${MAP_PATH_H}px">`
    + `<svg class="chapter-art" viewBox="-5 -5 110 110" aria-hidden="true"><circle class="halo" cx="50" cy="50" r="62" fill="url(#mapHalo)"/><g>${lines}</g><g>${stars}</g></svg>`
    + `<svg class="map-line" width="${W}" height="${MAP_PATH_H}" viewBox="0 0 ${W} ${MAP_PATH_H}" aria-hidden="true">${segs}</svg>`
    + Array.from({ length: 10 }, (_, i) => mapNodeHtml(m, first + i)).join('')
    + '</div></div>';
}

// The level just won for the first time, if the map hasn't shown it yet: the
// next time it opens it plays that win out (mapPlayWin).
function noteMapWin(p, n) {
  App.mapWin = p.unlocked === n + 1 ? { p, n } : null;
}

function openMap() {
  closeModal();
  const p = App.player;
  const map = $('map');
  const win = App.mapWin?.p === p && p.unlocked === App.mapWin.n + 1 && !U.reducedMotion() ? App.mapWin : null;
  App.mapWin = null;
  // Before the win, the map shows it as the level to play, with no stars.
  const model = win
    ? { unlocked: win.n, stars: n => (n === win.n ? 0 : p.levels[n]?.stars || 0) }
    : { unlocked: p.unlocked, stars: n => p.levels[n]?.stars || 0 };
  $('mapStars').textContent = `★ ${Store.totalStars(p)}`;
  showScreen('mapScreen');
  const W = Math.round(map.clientWidth) || 340;
  const chapters = Math.ceil(Math.max(p.unlocked + 12, 20) / 10);
  map.innerHTML = MAP_ART.defs + Array.from({ length: chapters }, (_, ch) => mapChapterHtml(model, ch, W)).join('');
  map.querySelector(`.node[data-n="${model.unlocked}"]`)?.append(avatarEl(p.sign, 'node-you'));
  watchChapters(map);
  // The level to play a little below the middle, so its constellation shows
  // above it. (Scroll the map only: scrollIntoView would scroll the page
  // too, and that offset carried into the next level.)
  const box = $('mapScreen'), current = map.querySelector('.node.current');
  if (current) {
    const r = current.getBoundingClientRect(), b = box.getBoundingClientRect();
    box.scrollTop += r.top + r.height / 2 - (b.top + box.clientHeight * 0.6);
  }
  if (win) mapPlayWin(map, p, win.n);
}

// Level n is won, on the map: it turns to gold and takes its stars, its
// star in the constellation lights and the plaque counts it, the path draws
// on to the next level (or the finished figure glows), and the next level
// wakes, the player's badge moving to it.
function mapPlayWin(map, p, n) {
  const after = { unlocked: p.unlocked, stars: n2 => p.levels[n2]?.stars || 0 };
  const ch = Math.floor((n - 1) / 10);
  const swap = (k, now) => {
    const old = map.querySelector(`.node[data-n="${k}"]`);
    if (!old) return null;
    const t = el('div', { html: mapNodeHtml(after, k, now) }), nu = t.firstElementChild;
    old.replaceWith(nu);
    return nu;
  };
  const steps = [
    [500, () => {
      const badge = map.querySelector('.node-you');
      const won = swap(n, true);
      if (badge && won) won.append(badge);
      Sound.click();
    }],
    [900, () => {
      const chEl = map.querySelector(`.chapter[data-ch="${ch}"]`), info = mapChapter(after, ch);
      if (!chEl) return;
      info.c.stars.forEach((_, i) => { const g = chEl.querySelector(`[data-star="${i}"]`); if (info.lit(i) && !g.classList.contains('lit')) g.classList.add('lit', 'now'); });
      info.c.lines.forEach(([a, b]) => { const g = chEl.querySelector(`[data-line="${a}-${b}"]`); if (info.lit(a) && info.lit(b) && !g.classList.contains('lit')) g.classList.add('lit', 'now'); });
      const head = chEl.querySelector('.chapter-head');
      head.style.setProperty('--plq-fill', Art.r2(info.stars / 30));
      head.classList.add('now');
      head.setAttribute('aria-label', `${info.title}, ${info.stars} of 30 stars`);
      head.querySelector('[data-count]').textContent = `${info.stars}/30`;
    }],
    [400, () => {
      map.querySelector(`.seg[data-seg="${n}"]`)?.classList.add('lit', 'now');
      if (mapChapter(after, ch).complete) map.querySelector(`.chapter[data-ch="${ch}"]`)?.classList.add('complete', 'now');
    }],
    [mapPos(n) === 10 ? 1000 : 600, () => {
      const badge = map.querySelector('.node-you'), from = badge?.getBoundingClientRect();
      const next = swap(n + 1, true);
      for (let k = n + 2; k <= n + 5; k++) map.querySelector(`.node[data-n="${k}"]`)?.style.setProperty('--warm', mapWarm(after, k));
      if (!next) return;
      next.append(badge || avatarEl(p.sign, 'node-you'));
      if (from) {
        const to = next.querySelector('.node-you').getBoundingClientRect();
        next.querySelector('.node-you').animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: 'none' }], { duration: 650, easing: 'cubic-bezier(.3, .7, .3, 1.15)', fill: 'backwards' });
      }
      Sound.powerup();
    }],
  ];
  let t = 0;
  for (const [wait, fn] of steps) { t += wait; setTimeout(() => { if (App.screen === 'mapScreen' && App.player === p && map.isConnected) fn(); }, t); }
}

// A level on the map: locked ones say so, the rest open their card.
$('map').addEventListener('click', e => {
  const node = e.target.closest('.node');
  if (!node) return;
  if (node.classList.contains('locked')) { toast('Win the levels before it to unlock ✦'); return; }
  Sound.click();
  levelPreview(+node.dataset.n);
});

function levelPreview(n) {
  const p = App.player;
  const params = Levels.campaign(n);
  const theme = getTheme(p.theme);
  const rec = p.levels[n];
  const canvas = el('canvas', { width: 220, height: 200 });
  const body = el('div');
  const show = (lvl, fresh) => {
    drawPreview(canvas, lvl, theme);
    const card = levelCard(lvl, {
      n, preview: true, canvas, best: rec ? { score: rec.score, stars: rec.stars } : null, extras: levelExtras(lvl, n, p),
      onBack: () => { Sound.click(); closeModal(); },
      onGo: () => { Sound.click(); closeModal(); startCampaign(n); },
    });
    if (fresh && !U.reducedMotion()) card.classList.add('in');
    body.replaceChildren(card);
    return card;
  };
  const quick = Levels.generate(params, { calibrate: false });
  const card = show(quick, true);
  if (quick.estimated) Calibration.later(params, lvl => { if (body.isConnected) show(lvl, false); });
  openModal({ title: `Level ${n}`, body, cls: 'modal-bare' });
  card.querySelector('.lca-go').focus({ preventScroll: true });
}

// Small thumbnail of a level's board.
function drawPreview(canvas, lvl, theme) {
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  const rows = lvl.board.rows.length;
  const scale = canvas.width / GRID.W;
  const maxRows = Math.floor(canvas.height / (GRID.RH * scale));
  const startRow = Math.max(0, rows - maxRows);
  for (const [r, c, o] of lvl.board.cells()) {
    if (r < startRow) continue;
    const x = lvl.board.x(r, c) * scale, y = (lvl.board.y(r) - startRow * GRID.RH) * scale;
    g.fillStyle = o.kind === 'stone' ? theme.stone.fill : o.kind === 'spirit' ? '#ffffff'
      : o.kind === 'mirror' ? '#d6e2f5' : o.kind === 'shade' ? '#4a1d8f' : o.kind === 'cauldron' ? '#2a2633'
      : o.veil ? '#9b92b8' : theme.orbs[o.color].fill;
    g.beginPath();
    g.arc(x, y, GRID.R * scale * 0.92, 0, Math.PI * 2);
    g.fill();
    if (o.kind === 'spirit' || o.kind === 'star' || o.crystal || o.lock || o.hex || o.timer) {
      g.strokeStyle = o.kind === 'star' ? '#ffe066' : o.crystal ? '#dff6ff' : o.lock ? '#8fd16a' : o.hex ? '#d38cff' : o.timer ? '#ffe9a0' : theme.ui.accent;
      g.lineWidth = 2;
      g.stroke();
    }
  }
  if (startRow > 0) {
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.font = '700 12px Nunito, sans-serif';
    g.textAlign = 'center';
    g.fillText(`▲ ${startRow} more rows above`, canvas.width / 2, 14);
  }
}

// ---------- Star Forge ----------
const OBSTACLE_NAMES = {
  crystal: '💎 Crystal', lock: '🌿 Thorns', veil: '🌫️ Veiled', shift: `${Icons.mark('shift')} Shifting`, timer: '⏳ Hourglass',
  hex: '🧿 Hex', cauldron: `${Icons.mark('cauldron')} Cauldron`, mirror: '🪞 Mirrors', shade: '🍄 Nightshade', wander: '🪐 Wandering', eclipse: '🌑 Eclipse',
};
// The Star Forge as an alchemist's bench. The difficulties are four potions
// on a shelf, each bottle shaped and coloured for its danger, its name and
// words beside it; the chosen one glows and bubbles. Sky and Goal are racks
// of glass vials lying on their side; the chosen one fills with glowing
// liquid, and when the tall-sky rule moves the other rack, one vial drains as
// the other fills, the reason written under the racks. The cosmic code is
// inked on a strip of parchment (the real box to type in lies over it); the
// bone die smudges the ink away and the new code is written letter by
// letter. The sky brews in a round flask over a burner, its facts written
// beside it as a recipe. Cast the sky turns up the flame: the flask boils,
// the cork flies, and the stars pour out of the neck.
// The Star Forge is open from the start (its lesson after level 15 shows the way).
function openForge() {
  renderForge();
  showScreen('forgeScreen');
}

const FORGE_SKY = [['any', '✨ Surprise'], ['static', '🌌 Still sky'], ['reveal', '🗼 Tall sky']];
const FORGE_GOAL = [['any', '✨ Surprise'], ['clear', '🧹 Clear all'], ['rescue', '🐾 Free familiars']];
// A potion for each difficulty: its bottle's shape, its liquid's colour.
function forgeBottle(id) {
  const B = {
    gentle: { c: 'color-mix(in srgb, var(--text) 70%, var(--sky2))', glass: 'M15 6h8v9c7 3 11 9 11 17 0 10-7 18-15 18S4 42 4 32c0-8 4-14 11-17Z', lq: 'M5.4 34h27.2c-.6 8-7 15-13.6 15S6 42 5.4 34Z', ck: 'M14 1h10v6H14Z' },
    mystic: { c: 'var(--foil)', glass: 'M15 4h8v12l9 6v26a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3V22l9-6Z', lq: 'M7.4 30h23.2v18a1.6 1.6 0 0 1-1.6 1.6H9a1.6 1.6 0 0 1-1.6-1.6Z', ck: 'M14 0h10v5H14Z' },
    wicked: { c: 'var(--seal)', glass: 'M16 4h6v10l10 22c3 7-1 15-9 15H15c-8 0-12-8-9-15L16 14Z', lq: 'M9.3 32h19.4l2 4.8c2.3 5.6-.8 12.6-7.4 12.6H14.7c-6.6 0-9.7-7-7.4-12.6Z', ck: 'M15 0h8v5h-8Z' },
    nightmare: { c: 'color-mix(in srgb, var(--jet) 80%, var(--seal))', glass: 'M16 3h6v8c5 2 9 5 9 11v24c0 3-2 5-5 5H12c-3 0-5-2-5-5V22c0-6 4-9 9-11Z', lq: 'M8.4 22h21.2v24c0 2.2-1.5 3.6-3.6 3.6H12c-2.1 0-3.6-1.4-3.6-3.6Z', ck: 'M15 0h8v4h-8Z' },
  }[id] || {};
  const eye = id === 'nightmare' ? '<path d="M13 36Q19 31 25 36Q19 41 13 36Z" style="fill:var(--seal)"/><circle cx="19" cy="36" r="2" style="fill:var(--brew)"/>' : '';
  return `<svg viewBox="0 0 38 56" aria-hidden="true" style="--c:${B.c}"><ellipse class="glow" cx="19" cy="38" rx="20" ry="16" style="fill:var(--c)"/><path class="lq" d="${B.lq}"/>${eye}<path class="gl" d="${B.glass}"/><path class="ck" d="${B.ck}"/><path class="hl" d="M9 26q-1 6 0 12"/>`
    + '<circle class="bb" cx="15" cy="44" r="1.6"/><circle class="bb" cx="22" cy="46" r="1.2"/><circle class="bb" cx="18" cy="42" r="1"/></svg>';
}
// A round flask, its neck and cork, over a burner; the globe of sky sits in its bulb (under the glass lines).
const FORGE_FLASK = '<svg viewBox="0 0 164 200" aria-hidden="true">'
  + '<path class="br" d="M56 194h52l5 6H51Z"/><path class="br" d="M71 182h22v12H71Z"/>'
  + '<path class="fl2" d="M82 182c-6-6-8-12-2-20 1 6 5 6 6 2 4 6 4 12-4 18Z"/><path class="fl" d="M82 182c-4-4-5-9-1-14 1 4 3 4 4 1 3 5 2 9-3 13Z"/>'
  + '<path class="gl" d="M70 8h24v36a60 60 0 1 1-24 0Z"/><path class="gl2" d="M68 3h28v7H68Z"/>'
  + '<path class="hl" d="M40 84a46 46 0 0 1 18-22M74 14v26"/><path class="ck" d="M71 -8h22l-2 14H73Z"/></svg>';
// Stars poured out of the neck: a fan of them thrown upward.
const forgeFountain = () => Array.from({ length: 20 }, (_, i) => {
  const a = (-58 + (i * 116) / 19 + (i % 3 - 1) * 5) * Math.PI / 180, d = 70 + ((i * 47) % 70), z = i % 3 ? 4.6 : 7;
  return `<path class="ab-spark" style="--dx:${Art.r2(Math.sin(a) * d)}px;--dy:${Art.r2(-Math.cos(a) * d)}px;--sd:${(i * 7) % 9 * 45}ms" d="${Art.s4(0, 0, z)}"/>`;
}).join('');
// A bone die showing n pips.
const DIE_PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
const forgeDie = n => `<svg viewBox="0 0 46 46" aria-hidden="true"><g><path class="sd" d="M9 9L15 3H42V30L36 36Z"/><rect class="fc" x="4" y="9" width="32" height="32" rx="9"/>${DIE_PIPS[n].map(([a, b]) => `<circle class="pip" cx="${20 + a * 8}" cy="${25 + b * 8}" r="3"/>`).join('')}</g></svg>`;
let forgeDieFace = 6;

// The bench's fixed parts, laid out once; renderForge marks the choices.
function forgeBuild() {
  const f = App.forge;
  const pick = (key, id) => () => {
    if (App.forge.casting || f[key] === id) return;
    f[key] = id; Sound.click(); forgeFit(key); renderForge();
  };
  $('forgeDifficulty').replaceChildren(...Object.values(DIFFICULTIES).map(d => el('button', {
    type: 'button', role: 'radio', class: 'ab-pt', 'data-v': d.id, onclick: pick('difficulty', d.id),
    html: `${forgeBottle(d.id)}<span class="tx"><b>${Icons.html(d.icon)}${d.label}</b><small></small></span>`,
  })));
  [...$('forgeDifficulty').children].forEach((b, i) => { b.querySelector('small').textContent = Object.values(DIFFICULTIES)[i].blurb; });
  const rack = (id, items, key) => $(id).replaceChildren(...items.map(([v, label]) => el('button', {
    type: 'button', role: 'radio', class: 'ab-vl', 'data-v': v, onclick: pick(key, v),
    html: `<i class="lq"></i>${Icons.html(label.split(' ')[0])}<span>${label.slice(label.indexOf(' ') + 1)}</span>`,
  })));
  rack('forgeLayout', FORGE_SKY, 'layout');
  rack('forgeObjective', FORGE_GOAL, 'objective');
  $('forgeShuffle').innerHTML = forgeDie(forgeDieFace);
  $('forgeFlask').insertAdjacentHTML('beforeend', `${FORGE_FLASK}<div class="ab-stars"><svg viewBox="-90 -150 180 180" aria-hidden="true">${forgeFountain()}</svg></div>`);
  $('forgeBoil').innerHTML = Array.from({ length: 9 }, (_, i) => `<i style="--k:${i};left:${8 + ((i * 37) % 84)}%"></i>`).join('');
}

function renderForge() {
  const f = App.forge;
  if (!$('forgeDifficulty').children.length) forgeBuild();
  for (const [id, key] of [['forgeDifficulty', 'difficulty'], ['forgeLayout', 'layout'], ['forgeObjective', 'objective']]) {
    for (const b of $(id).children) b.setAttribute('aria-checked', String(b.dataset.v === f[key]));
  }
  const code = $('forgeCode');
  if (document.activeElement !== code) code.value = f.code;
  if (!$('forgeTiles').dataset.code || $('forgeTiles').dataset.code !== f.code) forgeLetters(f.code, '');
  // Board now, calibrated casts once the taps and typing settle.
  const params = Levels.forge(f);
  const quick = Levels.generate(params, { calibrate: false });
  showForgeLevel(quick);
  if (quick.estimated) Calibration.later(params, lvl => { if (App.screen === 'forgeScreen') showForgeLevel(lvl); });
}
// The code inked on the parchment: one letter each, a caret slot while there's room.
function forgeLetters(code, cls) {
  const t = $('forgeTiles');
  t.dataset.code = code;
  t.innerHTML = [...code].map((x, i) => `<span class="ab-lt ${cls}" style="--k:${i}">${x}</span>`).join('') + (code.length < 8 ? '<span class="ab-lt slot"></span>' : '');
}

// A tall sky is always about freeing familiars, so it can't go with "Clear
// all": picking one moves the other along, and says why under the racks
// (one vial drains as the other fills).
function forgeFit(changed) {
  const f = App.forge;
  if (f.layout !== 'reveal' || f.objective !== 'clear') return;
  const [key, from, to, msg] = changed === 'layout' ? ['objective', 'clear', 'rescue', 'A tall sky always has familiars to free.'] : ['layout', 'reveal', 'static', 'Clear all is played on a still sky.'];
  f[key] = to;
  const rack = $(key === 'layout' ? 'forgeLayout' : 'forgeObjective');
  const a = rack.querySelector(`[data-v="${from}"]`), b = rack.querySelector(`[data-v="${to}"]`);
  a.classList.add('drain'); b.classList.add('fillslow');
  setTimeout(() => { a.classList.remove('drain'); b.classList.remove('fillslow'); }, 1400);
  const note = $('forgeNote');
  note.textContent = msg;
  note.classList.add('on');
  clearTimeout(forgeFit.timer);
  forgeFit.timer = setTimeout(() => note.classList.remove('on'), 4000);
}

function showForgeLevel(lvl) {
  const f = App.forge;
  const theme = getTheme(App.player.theme);
  forgeSky($('forgePreview'), lvl, theme);
  const best = App.player.forge[`${f.difficulty}|${f.code}`];
  $('forgeFacts').replaceChildren(
    el('li', { class: 'ab-goal', text: goalText(lvl, theme, true) }),
    el('li', { text: `${lvl.estimated ? '…' : lvl.shots} casts · ${lvl.palette.length} colours` }),
    el('li', { text: lvl.layout === 'reveal' ? `Tall sky · ${lvl.board.rows.length} rows` : `Still sky${lvl.descendEvery ? ' · descending veil' : ''}` }),
    Object.keys(lvl.obstacles || {}).length ? el('li', { text: Object.keys(lvl.obstacles).map(id => OBSTACLE_NAMES[id]).join(' · ') }) : null,
    best ? el('li', { class: 'ab-best', text: `Your best: ${U.fmtNum(best)}` }) : el('li', { text: 'Costs a life only if you lose.' }),
  );
}

// The level's sky in the flask's round glass: every orb as the board draws
// it (lit from the upper left, familiars in their glass) at the screen's
// sharpness, the whole sky fitted in.
function forgeSky(cv, lvl, T) {
  const w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  g.save(); g.beginPath(); g.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); g.clip();
  const pad = 0.14, rows = lvl.board.rows.length;
  let scale = (w * (1 - 2 * pad)) / GRID.W;
  const room = h * (1 - 2 * pad);
  const tall = n => (GRID.R * 2 + (n - 1) * GRID.RH) * scale;
  if (tall(rows) > room) scale *= room / tall(rows);
  const x0 = (w - GRID.W * scale) / 2, y0 = h * pad + Math.max(0, (room - tall(rows)) / 2);
  const R = GRID.R * scale * 0.92;
  const shade = (hex, t) => { const n = parseInt(hex.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; return `rgb(${c.map(v => Math.round(v * (1 - Math.abs(t)) + (t > 0 ? 255 : 0) * Math.abs(t))).join(',')})`; };
  for (const [r, c, o] of lvl.board.cells()) {
    const x = x0 + lvl.board.x(r, c) * scale, y = y0 + lvl.board.y(r) * scale;
    const fill = o.kind === 'stone' ? T.stone.fill : o.kind === 'spirit' ? T.spirit.fill : o.kind === 'mirror' ? '#d6e2f5' : o.kind === 'shade' ? '#4a1d8f' : o.kind === 'cauldron' ? '#2a2633' : o.veil ? '#9b92b8' : T.orbs[o.color].fill;
    g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2);
    if (o.kind === 'spirit') {
      g.fillStyle = fill; g.globalAlpha = 0.35; g.fill(); g.globalAlpha = 1;
      g.lineWidth = Math.max(1, R * 0.16); g.strokeStyle = 'rgba(255,255,255,0.85)'; g.stroke();
      if (R > 4.5) Familiars.draw(g, T.spirit.icon, x, y + R * 0.04, R * 1.5);
    } else {
      const lg = g.createRadialGradient(x - R * 0.35, y - R * 0.4, R * 0.1, x, y, R);
      lg.addColorStop(0, shade(fill, 0.45)); lg.addColorStop(0.55, fill); lg.addColorStop(1, shade(fill, -0.45));
      g.fillStyle = lg; g.fill();
      if (R > 3) { g.beginPath(); g.ellipse(x - R * 0.34, y - R * 0.42, R * 0.3, R * 0.17, -0.5, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.8)'; g.fill(); }
    }
    const ring = o.kind === 'star' ? '#ffe066' : o.crystal ? '#dff6ff' : o.lock ? '#8fd16a' : o.hex ? '#d38cff' : o.timer ? '#ffe9a0' : null;
    if (ring) { g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.lineWidth = Math.max(1.2, R * 0.2); g.strokeStyle = ring; g.stroke(); }
  }
  g.restore();
}

$('forgeCode').addEventListener('input', e => {
  const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  e.target.value = v;
  if (v.length >= 1) {
    const grew = v.length > App.forge.code.length;
    App.forge.code = v;
    forgeLetters(v, '');
    if (grew && !U.reducedMotion()) { const l = $('forgeTiles').querySelectorAll('.ab-lt:not(.slot)')[v.length - 1]; l.style.setProperty('--k', 0); l.classList.add('ink'); }
    renderForge();
  }
});
$('forgeCode').addEventListener('focus', () => $('forgeBench').classList.add('typing'));
$('forgeCode').addEventListener('blur', () => $('forgeBench').classList.remove('typing'));
// The die: the ink smudges away, the die tumbles, the new code is written letter by letter.
$('forgeShuffle').addEventListener('click', () => {
  if (App.forge.casting) return;
  App.forge.code = Levels.randomCode();
  Sound.swap();
  let k = forgeDieFace;
  while (k === forgeDieFace) k = 1 + Math.floor(Math.random() * 6);
  forgeDieFace = k;
  const die = $('forgeShuffle');
  die.innerHTML = forgeDie(k);
  if (U.reducedMotion()) { renderForge(); return; }
  replayClass(die, 'roll');
  $('forgeTiles').querySelectorAll('.ab-lt:not(.slot)').forEach(l => l.classList.add('smudge'));
  setTimeout(() => { forgeLetters(App.forge.code, 'ink'); renderForge(); }, 450);
});
// Cast the sky: the flame flares, the flask boils, the cork flies, the stars pour out, then the level.
$('forgePlay').addEventListener('click', () => {
  Sound.unlock();
  const f = App.forge;
  if (f.casting) return;
  if (U.reducedMotion()) { startForge(f); return; }
  f.casting = true;
  const bench = $('forgeBench');
  $('forgeFlask').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  bench.classList.add('casting');
  setTimeout(() => bench.querySelector('.ab-stars').classList.add('go'), 800);
  setTimeout(() => {
    f.casting = false;
    bench.classList.remove('casting');
    bench.querySelector('.ab-stars').classList.remove('go');
    startForge(f);
  }, 1700);
});

// ---------- Apothecary ----------
function openShop() {
  renderShop();
  showScreen('shopScreen');
}

// A dialog's buy action: { label, cant } (see openModal). One the player
// can't afford yet is red and says how much more stardust it needs.
const priceAction = (p, price, label) => (p.stardust < price ? { label: [el('span', {}, label), el('small', { class: 'btn-sub', text: `Need ${U.fmtNum(price - p.stardust)} more ✨` })], cant: true } : { label });

// The Apothecary as a brewing. At the top a cauldron bubbles over a fire;
// its brew is the Life Elixir, and the ten lives are heart bubbles rising
// over it, full ones red, missing ones empty glass, the count on a plate on
// its belly. Below, the powerups are recipes on a parchment scroll, in the
// order they arrive, each with a Brew button (out of reach it says how much
// more stardust it needs). The next powerup is a recipe not yet written.
// Brewing pours the stardust into the pot, the brew turns the powerup's
// colour and boils, and the powerup rises out of the steam and flies down to
// its recipe, whose count turns over; a refill boils the brew and fills the
// empty heart bubbles one by one.
const BREW_HUE = {
  comet: ['color-mix(in srgb, var(--seal) 35%, #ff7a2e)', '#ffc14d'],
  bomb: ['color-mix(in srgb, var(--jet) 70%, #000)', 'var(--foil)'],
  prism: ['#9a63ff', '#3fe0a0'],
  crystal: ['#58b8ff', '#e8eefc'],
};
const SHOP_HINT = 'Stardust ✨ is earned by winning levels, collecting golden orbs and drawing your daily fortune.';
// A heart, centred at (x, y), s wide (the heart icon's shape).
function heartPath(x, y, s) {
  const k = s / 17, r2 = Art.r2;
  const P = (px, py) => `${r2(x + (px - 12) * k)} ${r2(y + (py - 13) * k)}`;
  return `M${P(12, 20.5)}C${P(8, 18)} ${P(3.5, 14.2)} ${P(3.5, 9.2)}A${r2(4.6 * k)} ${r2(4.6 * k)} 0 0 1 ${P(12, 6.6)}A${r2(4.6 * k)} ${r2(4.6 * k)} 0 0 1 ${P(20.5, 9.2)}C${P(20.5, 14.2)} ${P(16, 18)} ${P(12, 20.5)}Z`;
}
// The hearth: fire, cauldron, brew, steam, and the lives as heart bubbles.
function shopHearth(lives) {
  const W = 328, cx = W / 2;
  const hearts = Array.from({ length: CONFIG.MAX_LIVES }, (_, i) => {
    const [x, y] = Art.pol(cx, 118, 104, -78 + i * (156 / 9));
    return `<g class="life${i < lives ? ' on' : ''}" style="--ld:${-i * 0.4}s"><circle class="hb" cx="${x}" cy="${y}" r="13"/><path class="hh" d="${heartPath(x, y + 1, 17)}"/><path class="hbl" d="M${Art.r2(x - 8)} ${Art.r2(y - 3)}A9 9 0 0 1 ${Art.r2(x - 3)} ${Art.r2(y - 8.5)}"/></g>`;
  }).join('');
  const bubbles = [[-30, 0.2], [-8, 1.1], [16, 0.6], [36, 1.6], [-44, 1.4], [4, 1.9]].map(([dx, d]) => `<circle class="bub" cx="${cx + dx}" cy="${108 - Math.abs(dx) * 0.04}" r="${4 + Math.abs(dx) % 3}" style="--bd:${d}s"/>`).join('');
  const steam = [[-26, 0], [6, 1.2], [30, 2.3]].map(([dx, d]) => `<path class="steam" style="--sd:${d}s" d="M${cx + dx} 96C${cx + dx - 8} 84 ${cx + dx + 8} 74 ${cx + dx} 62"/>`).join('');
  const flames = [[-30, 24, 'fl1'], [-12, 32, 'fl1'], [8, 34, 'fl1'], [28, 26, 'fl1'], [-20, 20, 'fl2'], [0, 26, 'fl2'], [18, 20, 'fl2'], [-4, 14, 'fl3'], [10, 12, 'fl3']]
    .map(([dx, h, c]) => `<path class="flame ${c}" d="M${cx + dx - 9} 214C${cx + dx - 9} ${214 - h * 0.5} ${cx + dx - 2} ${214 - h * 0.7} ${cx + dx} ${214 - h}C${cx + dx + 2} ${214 - h * 0.7} ${cx + dx + 9} ${214 - h * 0.5} ${cx + dx + 9} 214Z"/>`).join('');
  const puffs = [[-20, 0], [10, 0.15], [30, 0.3]].map(([dx, d]) => `<circle class="puff" style="--pd:${d}s" cx="${cx + dx}" cy="92" r="14"/>`).join('');
  return Art.uniq(`<svg viewBox="0 0 ${W} 224" aria-hidden="true"><defs>${Art.rg('cdF', cx, 214, 90, '#ff8a3d', 0.7, [0.4, 0.25])}<clipPath id="cdB@"><ellipse cx="${cx}" cy="106" rx="66" ry="11"/></clipPath></defs>`
    + `<ellipse class="glowF" cx="${cx}" cy="210" rx="120" ry="40" fill="url(#cdF@)"/>`
    + `<path class="log" d="M${cx - 60} 212L${cx + 50} 202L${cx + 54} 212L${cx - 56} 222Z"/><path class="log" d="M${cx + 60} 212L${cx - 50} 202L${cx - 54} 212L${cx + 56} 222Z"/>`
    + flames
    + `<path class="iron" d="M${cx - 52} 196L${cx - 62} 214L${cx - 52} 214L${cx - 40} 198ZM${cx + 52} 196L${cx + 62} 214L${cx + 52} 214L${cx + 40} 198Z"/>`
    + `<path class="iron" d="M${cx - 72} 106C${cx - 92} 128 ${cx - 92} 170 ${cx - 60} 192C${cx - 30} 208 ${cx + 30} 208 ${cx + 60} 192C${cx + 92} 170 ${cx + 92} 128 ${cx + 72} 106Z"/>`
    + `<path class="ironL" d="M${cx - 74} 130C${cx - 76} 150 ${cx - 70} 168 ${cx - 56} 180"/>`
    + `<ellipse class="rim" cx="${cx}" cy="106" rx="76" ry="15"/><ellipse class="brew" cx="${cx}" cy="106" rx="66" ry="11"/>`
    + `<g clip-path="url(#cdB@)"><ellipse class="brewL" cx="${cx - 18}" cy="103" rx="34" ry="5"/>${bubbles}</g>`
    + `<path class="rimL" d="M${cx - 70} 102C${cx - 50} 94 ${cx + 50} 94 ${cx + 70} 102"/>`
    + steam + puffs + hearts + '</svg>');
}
const dustText = n => `<span class="nw">${U.fmtNum(n)} ${Icons.svg('dust')}</span>`;
// A Brew (or Refill) button: the price under the word; out of reach, red,
// saying how much more it needs, so it never reads as just greyed out.
function brewButton(p, id) {
  if (id === 'lives' && p.lives >= CONFIG.MAX_LIVES) return el('button', { type: 'button', class: 'btn btn-primary cd-btn', disabled: true }, 'Lives full');
  const price = CONFIG.PRICES[id], short = price - p.stardust;
  if (short > 0) return el('button', { type: 'button', class: 'btn btn-cant cd-btn', disabled: true, html: `<span>${dustText(price)}</span><small class="btn-sub">Need ${dustText(short)} more</small>` });
  return el('button', { type: 'button', class: 'btn btn-primary cd-btn', onclick: () => shopBuy(id), html: `<span>${id === 'lives' ? 'Refill' : 'Brew'}</span><small class="btn-sub">${dustText(price)}</small>` });
}
const shopArrival = () => [...POWERUP_IDS].sort((a, b) => POWERUPS[a].from - POWERUPS[b].from);

function renderShop() {
  const p = App.player;
  Store.refreshLives(p);
  $('shopDust').innerHTML = `<span class="cd-dust">${Icons.svg('dust')} <b class="cd-num">${U.fmtNum(p.stardust)}</b></span>`;
  const open = Store.openPowerups(p), ids = shopArrival().filter(id => open.includes(id));
  const next = shopArrival().map(id => POWERUPS[id]).find(pu => !open.includes(pu.id));
  const rec = id => el('div', { class: 'cd-rec', 'data-rec': id }, [
    el('span', { class: 'cd-round', html: `<span class="cd-pw power-chip">${powerSvg(id)}</span>` }),
    el('div', {}, [el('p', { class: 'cd-name', text: POWERUPS[id].name }), el('p', { class: 'cd-have', html: `You have <b data-own="${id}">${p.powerups[id] || 0}</b>` })]),
    el('div', { 'data-price': id }, [brewButton(p, id)]),
    el('p', { class: 'cd-rdesc', text: POWERUPS[id].desc }),
  ]);
  const nextRec = next && el('div', { class: 'cd-rec faded' }, [
    el('span', { class: 'cd-round', 'aria-hidden': 'true', text: '?' }),
    el('div', {}, [el('p', { class: 'cd-name', text: `Level ${next.from}` }), el('p', { class: 'cd-have', text: 'not yet written' })]),
    el('span'),
    el('p', { class: 'cd-rdesc', html: `${ids.length ? 'More powerups arrive as you play: the next' : 'Powerups arrive as you play: the first'} <span class="nw">at level ${next.from}.</span>` }),
  ]);
  $('shopGrid').replaceChildren(
    el('div', { class: 'cd-hearth', 'data-hearth': '', html: `${shopHearth(p.lives)}<span class="cd-plate">Life Elixir<b><span data-lives>${p.lives}/${CONFIG.MAX_LIVES}</span> <small>lives</small></b></span>` }),
    el('div', { class: 'cd-erow' }, [el('p', { text: `The Life Elixir: refill all ${CONFIG.MAX_LIVES} lives at once.` }), el('div', { 'data-price': 'lives' }, [brewButton(p, 'lives')])]),
    el('div', { class: 'cd-scroll' }, [...ids.map(rec), nextRec].filter(Boolean)),
    el('p', { class: 'panel-hint center cd-hint', text: SHOP_HINT }),
  );
}

// Every price after a buy (what's affordable has changed); counts and the
// balance are left to the moves, which end on the same numbers.
function shopPrices() {
  const p = App.player;
  for (const box of $('shopGrid').querySelectorAll('[data-price]')) box.replaceChildren(brewButton(p, box.dataset.price));
}
// Stardust flying from the balance into the pot: little stars on an arc,
// one after another. Returns how long it takes.
function shopDustFly(from, to, n) {
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2, dx = b.left + b.width / 2 - x0, dy = b.top + b.height / 2 - y0;
  const ms = 600, gap = 55;
  for (let i = 0; i < n; i++) {
    const s = el('i', { class: 'cd-fly', 'aria-hidden': 'true', html: Icons.svg('dust') });
    s.style.cssText = `left:${x0 - 9}px;top:${y0 - 9}px`;
    document.body.append(s);
    const wob = (i % 2 ? 1 : -1) * (10 + i * 3);
    s.animate([
      { transform: 'translate(0, 0) scale(0.5) rotate(0deg)', opacity: 0 },
      { transform: `translate(${dx * 0.45 + wob}px, ${dy * 0.45 - 30}px) scale(1.1) rotate(90deg)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.4) rotate(200deg)`, opacity: 0.2 },
    ], { duration: ms, delay: i * gap, easing: 'cubic-bezier(.4, .1, .5, 1)', fill: 'both' }).finished.catch(() => {}).then(() => s.remove());
  }
  return ms + (n - 1) * gap;
}
function countBetween(node, a, b, ms, f = x => U.fmtNum(Math.round(x))) {
  const t0 = performance.now();
  const step = t => {
    const k = Math.min(1, (t - t0) / ms);
    node.textContent = f(a + (b - a) * (1 - (1 - k) ** 3));
    if (k < 1 && node.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
const replayClass = (node, cls) => { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); };
function brewTo(h, id) {
  const c = BREW_HUE[id];
  if (c) { h.style.setProperty('--brew', c[0]); h.style.setProperty('--brew2', c[1]); } else { h.style.removeProperty('--brew'); h.style.removeProperty('--brew2'); }
}

function shopBuy(id) {
  const p = App.player, price = CONFIG.PRICES[id];
  const before = { dust: p.stardust, lives: p.lives, owned: p.powerups[id] || 0 };
  if (id === 'lives') {
    if (!Store.spend(p, price, 'lives')) return;
    Store.refillLives(p); Sound.powerup(); toast('Lives refilled! 💜');
  } else {
    if (!Store.spend(p, price, `powerup:${id}`)) return;
    Store.givePowerup(p, id); Sound.coin(); Sound.powerup(); toast(`${POWERUPS[id].icon} ${POWERUPS[id].name} brewed!`);
  }
  shopPrices();
  const grid = $('shopGrid'), h = grid.querySelector('[data-hearth]'), pot = h.querySelector('.brew');
  const num = $('shopDust').querySelector('.cd-num'), lives = h.querySelector('[data-lives]');
  const own = id === 'lives' ? null : grid.querySelector(`[data-own="${id}"]`);
  if (U.reducedMotion()) {
    num.textContent = U.fmtNum(p.stardust);
    if (own) own.textContent = p.powerups[id] || 0;
    lives.textContent = `${p.lives}/${CONFIG.MAX_LIVES}`;
    h.querySelectorAll('.life').forEach((g, i) => g.classList.toggle('on', i < p.lives));
    return;
  }
  const t = shopDustFly($('shopDust').querySelector('.ic'), pot, id === 'lives' ? 7 : 6);
  countBetween(num, before.dust, p.stardust, t);
  if (id === 'lives') {
    setTimeout(() => {
      replayClass(h, 'boil');
      h.querySelectorAll('.life').forEach((g, i) => { if (i >= before.lives) { g.style.setProperty('--fd', `${(i - before.lives) * 0.14}s`); g.classList.add('on', 'fill'); } });
      countBetween(lives, before.lives, CONFIG.MAX_LIVES, (CONFIG.MAX_LIVES - before.lives) * 140 + 300, x => `${Math.round(x)}/${CONFIG.MAX_LIVES}`);
    }, t - 150);
    return;
  }
  const row = grid.querySelector(`[data-rec="${id}"]`);
  setTimeout(() => { brewTo(h, id); replayClass(h, 'boil'); }, t - 200);
  // The powerup rises from the steam, then flies down to its recipe.
  setTimeout(() => {
    if (!row.isConnected) return;
    const a = pot.getBoundingClientRect(), b = row.querySelector('.cd-round').getBoundingClientRect();
    const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2;
    const f = el('span', { class: 'cd-flyer power-chip', 'aria-hidden': 'true', html: powerSvg(id) });
    f.style.cssText = `left:${x0 - 22}px;top:${y0 - 22}px`;
    document.body.append(f);
    f.animate([
      { transform: 'translate(0, 10px) scale(0.3)', opacity: 0 },
      { transform: 'translate(0, -50px) scale(1.4)', opacity: 1, offset: 0.35 },
      { transform: 'translate(0, -56px) scale(1.4)', opacity: 1, offset: 0.5 },
      { transform: `translate(${b.left + b.width / 2 - x0}px, ${b.top + b.height / 2 - y0}px) scale(0.85)`, opacity: 1 },
    ], { duration: 1300, easing: 'cubic-bezier(.4, .1, .4, 1)', fill: 'both' }).finished.catch(() => {}).then(() => f.remove());
  }, t + 150);
  setTimeout(() => { replayClass(row, 'got'); own.textContent = p.powerups[id] || 0; replayClass(own, 'cd-flip'); }, t + 1400);
  setTimeout(() => brewTo(h, 'lives'), t + 1700);
}

// ---------- Themes ----------
// The everyday themes are tarot cards painted in their own decks: the sky
// and orbs in the window, the familiar beneath, the name on the plate. The
// festival themes sit on the Wheel of the Year: a real wheel, its rim the
// twelve months, each festival's window marked on it and its medallion at
// its sabbat's place in the year. The wheel is turned so today is under the
// gold index at the top, so the running festival is lit beside it and the
// rest come round clockwise. Open now glows, its festival falling in the
// glass; earned glass is lit, with a gold star; not open is smoked glass with
// the day it returns etched on it. Under the wheel, a reading of the
// medallion chosen (at first the running one). A tap on a card or an open
// medallion switches the theme, the new deck growing out of it; a tap on
// smoked glass lights a trail along the rim from today to its window.
function openThemes() {
  renderThemes(true);
  showScreen('themesScreen');
}

const DAY_MS_UI = 86400000;
const festIcon = f => Icons.EMOJI[f.icon] || Icons.EMOJI[f.icon.replace(/️/g, '')] || 'wheel';
// Every theme now: { t, id, kind: base|fest, st: base|open|earned|waiting, … };
// festivals in FESTIVALS order (fests) and as the year brings them, the running one first (year).
function themeState(p) {
  const now = Seasons.now(), cur = festNow(p, now);
  const base = Object.values(THEMES).filter(t => !t.festival).map(t => ({ t, id: t.id, kind: 'base', st: 'base', inUse: p.theme === t.id }));
  const fests = FESTIVALS.map(f => {
    const t = THEMES[f.id], owned = p.themesOwned.includes(f.id), open = cur?.id === f.id;
    const w = Seasons.upcoming(f, now);
    return {
      t, f, id: f.id, kind: 'fest', st: owned ? 'earned' : open ? 'open' : 'waiting', inUse: p.theme === f.id,
      daysLeft: open ? cur.daysLeft : 0, start: w.start, end: w.end, daysUntil: Math.max(0, Math.ceil((w.start - now) / DAY_MS_UI)),
      tokens: open ? Store.festival(p, cur).tokens : 0, goal: FEST_LAST(), icon: festIcon(f),
      warm: open ? 1 : Math.max(0, Math.min(1, 1 - Math.ceil((w.start - now) / DAY_MS_UI) / 330)),
      running: open,
    };
  });
  const year = [...fests].sort((a, b) => (a.running ? -1 : b.running ? 1 : a.start - b.start));
  const all = [...base, ...fests];
  return { now, cur, base, fests, year, get: id => all.find(x => x.id === id) };
}
function themeWords(x) {
  if (x.kind === 'base') return { name: x.t.name, tag: x.t.tagline };
  const { f, t } = x;
  if (x.st === 'open') return { name: t.name, tag: t.tagline, left: `${plural(x.daysLeft, 'day', 'days')} left to earn it`, keep: 'Finish its track to keep it', count: `${x.tokens} of ${x.goal}`, glyph: f.token.glyph, token: f.token.name };
  if (x.st === 'earned') return { name: t.name, tag: t.tagline, line: `Earned at ${f.name}` };
  const until = x.daysUntil === 1 ? 'tomorrow' : `in ${x.daysUntil} days`;
  return { name: t.name, tag: t.tagline, until, note: `${t.name} returns for ${f.name} on ${fmtDay(x.start)}, ${until}.` };
}
function themeLabel(x) {
  const W = themeWords(x);
  const tail = x.kind === 'base' ? W.tag : x.st === 'open' ? `open now, ${W.left}. ${W.keep}: ${W.count} ${W.token}` : x.st === 'earned' ? `${W.line}, yours to keep` : `not open: ${W.note}`;
  return [W.name, x.inUse ? 'in use' : '', tail].filter(Boolean).join(', ');
}
const themeAttrs = x => `type="button" data-t="${x.id}" aria-pressed="${x.inUse}"${x.st === 'waiting' ? ' aria-disabled="true"' : ''} aria-label="${escHtml(themeLabel(x))}"`;
// A theme's own colours, for an element that previews it (.palette).
const themePal = t => escHtml(Object.entries({ ...themeVars(t), '--sky0': t.sky[0], '--sky1': t.sky[1], '--sky2': t.sky[2] }).map(([k, v]) => `${k}:${v}`).join(';'));

// ---- Drawn parts: a theme's sky and orbs, lit as the game lights them ----
const THEME_ORB_DEFS = '<radialGradient id="oShade@" cx=".36" cy=".34" r=".78"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></radialGradient>'
  + '<radialGradient id="oLit@" cx=".34" cy=".3" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>'
  + '<filter id="oSil@" x="-20%" y="-20%" width="140%" height="140%"><feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .82 0"/></filter>';
function themeOrb(x, y, r, o) {
  const { r2 } = Art;
  return `<g><circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(r)}" style="fill:${o.fill}"/><circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(r)}" fill="url(#oLit@)"/><circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(r)}" fill="url(#oShade@)"/>`
    + (r >= 7 ? `<text x="${r2(x)}" y="${r2(y + r * 0.04)}" font-size="${r2(r * 1.02)}" text-anchor="middle" dominant-baseline="central" filter="url(#oSil@)" class="th-gl">${escHtml(o.glyph)}</text>` : '')
    + `<ellipse cx="${r2(x - r * 0.36)}" cy="${r2(y - r * 0.46)}" rx="${r2(r * 0.3)}" ry="${r2(r * 0.17)}" fill="#fff" opacity=".85" transform="rotate(-28 ${r2(x - r * 0.36)} ${r2(y - r * 0.46)})"/></g>`;
}
// A theme's sky with its orbs over the box (x, y, w, h): rows of orbs, hex-packed about cy (0-1 down the box).
function themeScene(t, { x = 0, y = 0, w, h, rows = [4, 3], r, cy = 0.5, moon = true, seed = 7, stars = 14, id = 'sky' }) {
  const { r2, circ, rng } = Art;
  const R = r ?? Math.min(w / (Math.max(...rows) * 2 + 1.2), h / (rows.length * 1.8 + 1.4));
  const rowH = R * 1.74, top = y + h * cy - ((rows.length - 1) * rowH) / 2;
  let k = 0;
  const orbs = rows.map((n, i) => Array.from({ length: n }, (_, j) => themeOrb(x + w / 2 + (j - (n - 1) / 2) * R * 2.06, top + i * rowH, R, t.orbs[k++ % t.orbs.length])).join('')).join('');
  const rnd = rng(seed);
  return `<defs><linearGradient id="${id}@" x1="0" y1="${y}" x2="0" y2="${y + h}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${t.sky[0]}"/><stop offset=".6" stop-color="${t.sky[1]}"/><stop offset="1" stop-color="${t.sky[2]}"/></linearGradient></defs>`
    + `<rect x="${r2(x)}" y="${r2(y)}" width="${r2(w)}" height="${r2(h)}" fill="url(#${id}@)"/>`
    + `<path class="th-specks" d="${Array.from({ length: stars }, () => circ(x + rnd() * w, y + rnd() * h, 0.3 + rnd() * 0.9)).join('')}"/>`
    + (moon ? `<circle cx="${r2(x + w * 0.84)}" cy="${r2(y + h * 0.17)}" r="${r2(Math.min(w, h) * 0.07)}" style="fill:${t.moon.color};opacity:.9"/>` : '')
    + orbs;
}
// The festival's effect, a few pieces falling through a lit preview (snow, leaves, fireflies, embers).
function themeFx(f, x, y, w, h, n, seed) {
  const { r2, circ, rng } = Art;
  const type = f.overlay.type, rnd = rng(seed);
  const color = f.overlay.colors ? f.overlay.colors[0] : type === 'snow' ? '#fff' : f.token.color;
  return `<g style="--fxc:${color}">${Array.from({ length: n }, () => {
    const px = x + rnd() * w, py = y + rnd() * h, s = 0.8 + rnd() * 1.4, d = (rnd() * 4).toFixed(2), dur = (3 + rnd() * 3).toFixed(2);
    const shape = type === 'snow' ? circ(px, py, s) : type === 'fireflies' || type === 'embers' ? circ(px, py, s * 0.8) : `M${r2(px)} ${r2(py - s * 1.6)}Q${r2(px + s * 1.4)} ${r2(py)} ${r2(px)} ${r2(py + s * 1.6)}Q${r2(px - s * 1.4)} ${r2(py)} ${r2(px)} ${r2(py - s * 1.6)}Z`;
    return `<path class="th-fx th-fx-${type}" style="--d:-${d}s;--dur:${dur}s;--fall:${r2(h * 0.5)}px" d="${shape}"/>`;
  }).join('')}</g>`;
}
// A drawn icon centred at (x, y), size across, inside an svg.
function themeIconAt(name, x, y, size, cls = '') {
  const s = Icons.svg(name), r2 = Art.r2;
  const inner = s.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  const cl = (s.match(/class="([^"]*)"/) || [null, 'ic'])[1];
  return `<g class="${cl} ${cls}" transform="translate(${r2(x - size / 2)} ${r2(y - size / 2)}) scale(${r2(size / 24)})">${inner}</g>`;
}

// ---- The everyday decks: tarot cards ----
function themeCardFace(t) {
  const seed = t.id.length * 31 + 7;
  return Art.uniq(`<svg class="tc-art" viewBox="0 0 100 160" aria-hidden="true"><defs>${THEME_ORB_DEFS}<clipPath id="tcw@"><rect x="9" y="17" width="82" height="101" rx="3"/></clipPath></defs>`
    + '<rect class="K" width="100" height="160" rx="7"/>'
    + `<g clip-path="url(#tcw@)">${themeScene(t, { x: 9, y: 17, w: 82, h: 101, rows: [4, 3], cy: 0.27, r: 8.2, seed, stars: 16 })}<g transform="translate(32 76) scale(1.5)">${Familiars.svg(t.spirit.icon)}</g></g>`
    + '<rect class="N sf2" stroke-width="1" x="9" y="17" width="82" height="101" rx="3"/><rect class="C sf2" stroke-width=".8" x="9" y="122" width="82" height="31" rx="3"/>'
    + `<path class="F" d="${Art.s4(50, 10.6, 3.6, 0.9)}"/><path class="F2" d="${Art.s4(16, 11, 2.2)}${Art.s4(84, 11, 2.2)}"/>`
    + '<rect class="N sf" stroke-width="2.2" x="1.6" y="1.6" width="96.8" height="156.8" rx="6"/><rect class="N sf2" stroke-width=".7" x="5" y="5" width="90" height="150" rx="4"/></svg>');
}
const themeCard = (x, i) => `<button class="tc-slot${x.inUse ? ' using' : ''}" ${themeAttrs(x)} style="--i:${i}">`
  + `<span class="tc-card palette" style="${themePal(x.t)}"><span class="tc-inner"><span class="tc-face">${themeCardFace(x.t)}<span class="tc-plate">${escHtml(x.t.name)}</span></span></span>`
  + `${x.inUse ? '<span class="tc-use">In use</span>' : ''}</span><span class="tc-cap">${escHtml(x.t.tagline)}</span></button>`;

// ---- The Wheel of the Year ----
const WH = { C: 170, RIM: 168, BAND: 154, ARC: 147, MED: 116, MR: 27, LAB: 72, HUB: 44 };
const WH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const whDoy = (m, d) => WH_DAYS.slice(0, m - 1).reduce((a, b) => a + b, 0) + d;
// Degrees round the wheel from the winter solstice.
const whAngOf = (m, d) => ((((whDoy(m, d) - whDoy(12, 21)) / 365) * 360) % 360 + 360) % 360;
const whAng = date => whAngOf(date.getMonth() + 1, date.getDate());
function whArc(r, a0, a1) {
  const { C } = WH, [x0, y0] = Art.pol(C, C, r, a0), [x1, y1] = Art.pol(C, C, r, a1);
  const sweep = ((a1 - a0) % 360 + 360) % 360;
  return `M${x0} ${y0}A${r} ${r} 0 ${sweep > 180 ? 1 : 0} 1 ${x1} ${y1}`;
}
const whDay = d => d.toLocaleDateString(undefined, { day: 'numeric' });
const whMon = d => d.toLocaleDateString(undefined, { month: 'short' });
// A medallion: lit glass with the theme's sky and orbs and the sabbat's icon;
// not open, smoked glass with the day it returns etched on it.
function whMedal(x, cx, cy) {
  const { MR } = WH, t = x.t, r2 = Art.r2, lit = x.st !== 'waiting';
  const inner = lit
    ? `<g clip-path="url(#whc-${x.id}@)">${themeScene(t, { x: cx - MR, y: cy - MR, w: MR * 2, h: MR * 2, rows: [3], r: 6.6, cy: 0.66, moon: false, seed: x.id.length * 13, stars: 6, id: `whs-${x.id}` })}`
      + (x.st === 'open' ? themeFx(x.f, cx - MR, cy - MR, MR * 2, MR * 2, 9, 3) : '') + '</g>'
      + themeIconAt(x.icon, cx, cy - 9, 17, 'wh-icon')
    : `<circle class="wh-smoke" cx="${cx}" cy="${cy}" r="${MR}" style="--tint:${t.sky[1]}"/>`
      + themeIconAt(x.icon, cx, cy - 12, 13, 'wh-icon dim')
      + `<text class="wh-d" x="${cx}" y="${r2(cy + 6)}" text-anchor="middle">${escHtml(whDay(x.start))}</text><text class="wh-m" x="${cx}" y="${r2(cy + 16)}" text-anchor="middle">${escHtml(whMon(x.start))}</text>`;
  return `<g class="wh-med ${x.st}${x.inUse ? ' using' : ''}" data-m="${x.id}" style="--i:${x.ord};--warm:${x.warm}">`
    + `<circle class="wh-halo" cx="${cx}" cy="${cy}" r="${MR + 9}" fill="url(#whHalo@)"/>`
    + `<clipPath id="whc-${x.id}@"><circle cx="${cx}" cy="${cy}" r="${MR}"/></clipPath>${inner}`
    + `<ellipse class="wh-glint" cx="${r2(cx - MR * 0.38)}" cy="${r2(cy - MR * 0.5)}" rx="${r2(MR * 0.34)}" ry="${r2(MR * 0.17)}" transform="rotate(-30 ${r2(cx - MR * 0.38)} ${r2(cy - MR * 0.5)})"/>`
    + `<circle class="wh-rim" cx="${cx}" cy="${cy}" r="${MR}"/>`
    + (x.st === 'earned' ? `<path class="wh-kept" d="${Art.s4(cx + MR * 0.72, cy + MR * 0.72, 7.5, 2)}"/>` : '')
    + (x.inUse ? `<g class="wh-ring"><circle cx="${cx}" cy="${cy}" r="${MR + 5}"/></g>` : '') + '</g>';
}
function whWheel(S) {
  const { C, RIM, BAND, ARC, MED, MR, LAB, HUB } = WH, { pol, s4, r2 } = Art;
  const A = whAng(S.now), th = a => ((a - A) % 360 + 360) % 360;
  const parts = [];
  let ticks = '', letters = '';
  for (let m = 1; m <= 12; m++) {
    const a0 = th(whAngOf(m, 1)), am = th(whAngOf(m, 15));
    ticks += `M${pol(C, C, BAND, a0).join(' ')}L${pol(C, C, RIM - 2, a0).join(' ')}`;
    const [lx, ly] = pol(C, C, (RIM + BAND) / 2, am);
    letters += `<text x="${lx}" y="${ly}" transform="rotate(${r2(am)} ${lx} ${ly})" text-anchor="middle" dominant-baseline="central">${'JFMAMJJASOND'[m - 1]}</text>`;
  }
  parts.push(`<circle class="wh-rimband" cx="${C}" cy="${C}" r="${(RIM + BAND) / 2}" stroke-width="${RIM - BAND}"/>`
    + `<circle class="wh-line" cx="${C}" cy="${C}" r="${RIM}"/><circle class="wh-line" cx="${C}" cy="${C}" r="${BAND}"/>`
    + `<path class="wh-tick" d="${ticks}"/><g class="wh-months">${letters}</g>`);
  parts.push(`<circle class="wh-track" cx="${C}" cy="${C}" r="${ARC}"/>`);
  for (const x of S.fests) parts.push(`<path class="wh-arc ${x.st}" d="${whArc(ARC, th(whAng(x.start)), th(whAng(new Date(x.end - 1))))}"/>`);
  parts.push(`<path class="wh-spoke" d="${S.fests.map(x => { const a = th(whAngOf(x.f.month, x.f.day)); return `M${pol(C, C, HUB + 2, a).join(' ')}L${pol(C, C, LAB - 9, a).join(' ')}M${pol(C, C, LAB + 9, a).join(' ')}L${pol(C, C, MED - MR, a).join(' ')}`; }).join('')}"/>`);
  parts.push(`<circle class="wh-ring0" cx="${C}" cy="${C}" r="${MED}"/>`);
  S.fests.forEach(x => {
    const a = th(whAngOf(x.f.month, x.f.day)), low = a > 95 && a < 265;
    const [x0, y0] = pol(C, C, LAB, low ? a + 40 : a - 40), [x1, y1] = pol(C, C, LAB, low ? a - 40 : a + 40);
    parts.push(`<path id="whp-${x.id}@" d="M${x0} ${y0}A${LAB} ${LAB} 0 0 ${low ? 0 : 1} ${x1} ${y1}" fill="none"/>`
      + `<text class="wh-lab ${x.st}" dominant-baseline="central"><textPath href="#whp-${x.id}@" startOffset="50%" text-anchor="middle">${escHtml(x.f.name)}</textPath></text>`);
  });
  parts.push(`<g class="wh-hub"><circle cx="${C}" cy="${C}" r="${HUB}" class="wh-hubdisc"/><circle cx="${C}" cy="${C}" r="${HUB - 6}" class="wh-line"/>`
    + `<g class="wh-hubspin"><path class="wh-hubspokes" d="${Array.from({ length: 8 }, (_, i) => `M${pol(C, C, 9, i * 45).join(' ')}L${pol(C, C, HUB - 8, i * 45).join(' ')}`).join('')}"/>`
    + `<path class="wh-hubstars" d="${Array.from({ length: 8 }, (_, i) => s4(...pol(C, C, HUB - 13, i * 45 + 22.5), 3, 0.8)).join('')}"/></g><circle cx="${C}" cy="${C}" r="8" class="wh-boss"/></g>`);
  parts.push('<path class="wh-trail" d="" pathLength="1"/>');
  S.fests.forEach(x => { const a = th(whAngOf(x.f.month, x.f.day)); x.ord = Math.round(a / 45); parts.push(whMedal(x, ...pol(C, C, MED, a))); });
  const index = `<g class="wh-index"><path d="M${C - 8} -3L${C + 8} -3L${C} 11Z"/><text class="wh-today" x="${C}" y="-10" text-anchor="middle">Today, ${escHtml(fmtDay(S.now))}</text></g>`;
  return Art.uniq(`<svg class="wh-svg" viewBox="-6 -26 352 372" aria-hidden="true"><defs>${THEME_ORB_DEFS}${Art.rgo('whHalo', 'var(--foil)', 0.75, [0.6, 0.3])}</defs>`
    + `<g class="wh-dial">${parts.join('')}</g>${index}</svg>`);
}
// Real buttons over the medallions (the wheel is one svg).
function whTargets(S) {
  const { C, MED } = WH, A = whAng(S.now);
  return S.fests.map(x => {
    const a = (((whAngOf(x.f.month, x.f.day) - A) % 360) + 360) % 360, [cx, cy] = Art.pol(C, C, MED, a);
    return `<button class="wh-hit" ${themeAttrs(x)} style="left:${Art.r2(((cx + 6) / 352) * 100)}%;top:${Art.r2(((cy + 26) / 372) * 100)}%"></button>`;
  }).join('');
}
// The reading under the wheel: the festival chosen, printed in its own deck.
function whReading(S, id) {
  const x = S.get(id) || S.year[0], W = themeWords(x);
  const line = x.st === 'open' ? `<p class="wh-st"><b>Open now</b> · ${escHtml(W.left)}</p><p class="wh-st2">${Icons.html(`${W.count} ${W.glyph}`)} gathered. ${escHtml(W.keep)}.</p>`
    : x.st === 'earned' ? `<p class="wh-st"><b>Earned at ${escHtml(x.f.name)}</b> · yours any day</p>`
    : `<p class="wh-st">Returns for ${escHtml(x.f.name)} on <b>${escHtml(fmtDay(x.start))}</b>, ${escHtml(W.until)}</p>`;
  return `<div class="wh-read palette" style="${themePal(x.t)}" data-r="${x.id}"><p class="wh-rname">${escHtml(x.t.name)}${x.inUse ? ' <span class="wh-use">In use</span>' : ''}</p><p class="wh-rtag">${escHtml(x.t.tagline)}</p>${line}</div>`;
}

let themeSel = null;
function renderThemes(deal = false, stamp = null) {
  const p = App.player, S = themeState(p);
  if (!themeSel || !S.get(themeSel) || S.get(themeSel).kind !== 'fest') themeSel = (S.fests.find(x => x.inUse) || S.year[0]).id;
  const grid = $('themeGrid');
  grid.classList.toggle('go', deal && !U.reducedMotion());
  grid.innerHTML = `<div class="tc-grid">${S.base.map(themeCard).join('')}</div>`
    + `<h3 class="theme-section">${Icons.svg('wheel')}Wheel of the Year</h3><p class="theme-section-sub">Each festival’s theme is open while it runs. Finish its track to keep it.</p>`
    + `<div class="wh-box">${whWheel(S)}${whTargets(S)}</div><div class="wh-readbox" aria-live="polite">${whReading(S, themeSel)}</div>`;
  grid.querySelectorAll('.wh-med').forEach(m => m.classList.toggle('sel', m.dataset.m === themeSel));
  if (stamp) grid.querySelector(`[data-t="${stamp}"] .tc-use`)?.classList.add('stamp');
  grid.onclick = e => {
    const b = e.target.closest('[data-t]');
    if (b) themeTap(S, S.get(b.dataset.t), b);
  };
  if (deal) setTimeout(() => grid.classList.remove('go'), 2600);
}

function themeSetReading(S, id) {
  themeSel = id;
  const box = $('themeGrid').querySelector('.wh-readbox');
  box.innerHTML = whReading(S, id);
  replayClass(box.firstElementChild, 'new');
  $('themeGrid').querySelectorAll('.wh-med').forEach(m => m.classList.toggle('sel', m.dataset.m === id));
}
function themeTap(S, x, b) {
  const grid = $('themeGrid');
  if (x.kind === 'fest') themeSetReading(S, x.id);
  if (x.st === 'waiting') {
    // A trail along the rim from today to its window; the reading says when.
    if (U.reducedMotion()) return;
    const svg = grid.querySelector('.wh-svg'), trail = svg.querySelector('.wh-trail');
    const a1 = (((whAng(x.start) - whAng(S.now)) % 360) + 360) % 360;
    trail.setAttribute('d', whArc(WH.RIM + 5, 0.5, Math.max(1, a1)));
    replayClass(trail, 'run');
    replayClass(svg.querySelector(`.wh-med[data-m="${x.id}"]`), 'peek');
    return;
  }
  if (x.inUse) {
    if (x.kind === 'base') replayClass(b, 'again');
    toast(`${x.t.name} is the theme in use ✦`);
    return;
  }
  Sound.click();
  const from = x.kind === 'base' ? b.querySelector('.tc-card') : grid.querySelector(`.wh-med[data-m="${x.id}"] .wh-rim`);
  if (x.kind === 'base') b.classList.add('pick'); else grid.querySelector(`.wh-med[data-m="${x.id}"]`)?.classList.add('pick');
  setTimeout(() => themeSwitch(x.id, from, x.kind === 'base' ? 'card' : 'circle'), U.reducedMotion() ? 0 : x.kind === 'base' ? 520 : 380);
}
// The switch: the screen drawn again in the new theme, growing out of the
// card (or the medallion) over the old one. Where view transitions are
// missing, or with reduced motion, it changes at once.
function themeSwitch(id, from, kind) {
  const go = () => { useTheme(id); renderThemes(false, id); };
  if (!document.startViewTransition || U.reducedMotion() || !from) { go(); return; }
  const r = from.getBoundingClientRect(), W = innerWidth, H = innerHeight;
  const vt = document.startViewTransition(go);
  vt.ready.then(() => {
    let a, b;
    if (kind === 'card') { a = `inset(${r.top}px ${W - r.right}px ${H - r.bottom}px ${r.left}px round 8px)`; b = 'inset(0px 0px 0px 0px round 0px)'; }
    else {
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy));
      a = `circle(${Math.min(r.width, r.height) / 2}px at ${cx}px ${cy}px)`; b = `circle(${R}px at ${cx}px ${cy}px)`;
    }
    document.documentElement.animate({ clipPath: [a, b] }, { duration: 720, easing: 'cubic-bezier(.55, 0, .25, 1)', pseudoElement: '::view-transition-new(root)' });
  }).catch(() => {});
}

// ---------- Daily fortune ----------
// Three cards lie face down on a reading cloth, each back the Eye of Fate
// (js/tarot.js): their eyes blink and glance about, and follow a finger over
// them. Picked, a card's eye opens wide and its sunburst blazes, it rises off
// the cloth and turns over to its painted face; the other two close their
// eyes and step aside. The gift is granted at the pick, and shown from
// --fo-gift-at: its stardust written on the card's name plate, its powerups
// and life rising out of it, the streak beneath. The day's three cards come
// from the player and the date, so the card picked (p.daily.pick) is enough
// to lay the same spread out again for the rest of the day.
function fortuneDeal(p) {
  const rng = U.rng(U.hash(`${p.id}|${U.todayKey()}`));
  return { rng, cards: U.shuffle(rng, TAROT).slice(0, 3) };
}

function fortuneCard(card, i, stardust) {
  const face = el('span', { class: 'fo-face' });
  face.innerHTML = Art.uniq(TarotArt.face(card.name));
  const amt = el('span', { class: 'fo-amt', plain: `+${stardust}` });
  face.append(
    el('span', { class: 'fo-num', plain: TarotArt.num(card.name) }),
    el('span', { class: `fo-plate${card.name.length > 14 ? ' long' : ''}` }, [
      el('b', { class: 'fo-name', plain: card.name }),
      el('i', { class: 'fo-gift' }, [Icons.node('dust'), amt]),
    ]),
    el('i', { class: 'fo-shine' }),
  );
  const back = el('span', { class: 'fo-back', html: Art.uniq(TarotArt.back()) });
  return el('button', { type: 'button', class: `fo-card c${i}`, 'aria-label': 'Face-down tarot card' }, [
    el('i', { class: 'fo-glow', 'aria-hidden': 'true' }),
    el('span', { class: 'fo-lift' }, el('span', { class: 'fo-turn' }, [back, face])),
  ]);
}

function fortuneSpread(cards, stardust) {
  const nodes = cards.map((c, i) => fortuneCard(c, i, stardust));
  const spread = el('div', { class: 'fo-spread' }, [el('span', { class: 'fo-decor fo-cloth', 'aria-hidden': 'true', html: Art.uniq(TarotArt.cloth) }), ...nodes]);
  return { spread, nodes };
}

// The time left until the next reading, as "5h 12m".
const untilMidnight = () => {
  const now = new Date(), midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const mins = Math.floor((midnight - now) / 60000);
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
};
const fortuneStreakLine = n => `${Icons.mark('streak')} ${n}-day streak${n < 7 ? ' · come back tomorrow for more!' : ' · maximum magic!'}`;

function openFortune() {
  const p = App.player;
  if (!Store.dailyAvailable(p)) return fortuneDrawn(p);
  const { rng, cards } = fortuneDeal(p);
  const nextStreak = p.daily.last && U.daysBetween(p.daily.last, U.todayKey()) === 1 ? p.daily.streak + 1 : 1;
  const reward = fortuneReward(nextStreak, rng);
  const meaning = el('span', { class: 'fo-meaning' });
  const chips = el('div', { class: 'fo-chips' });
  const result = el('div', { class: 'fo-result' }, chips);
  const { spread, nodes } = fortuneSpread(cards, reward.stardust);
  const fo = el('div', { class: 'fortune' }, [
    el('p', { class: 'fo-ask' }, [el('span', { class: 'fo-q', text: 'Choose a card. Let the stars decide your gift.' }), meaning]),
    spread, result,
  ]);
  // The eyes follow a finger (or a pointer) over the cloth.
  fo.addEventListener('pointermove', e => {
    if (fo.classList.contains('chosen')) return;
    spread.classList.add('look');
    for (const c of nodes) {
      const r = c.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1;
      c.style.setProperty('--lx', `${((dx / d) * 4).toFixed(2)}px`);
      c.style.setProperty('--ly', `${((dy / d) * 1.6).toFixed(2)}px`);
    }
  });
  fo.addEventListener('pointerleave', () => spread.classList.remove('look'));
  const ms = (name, d) => (U.reducedMotion() ? 0 : AstralChest.at(fo, name, d));
  nodes.forEach((node, i) => node.addEventListener('click', () => {
    if (fo.classList.contains('chosen')) return;
    const card = cards[i];
    Sound.flip();
    fo.classList.add('chosen', `p${i}`);
    let k = 0;
    nodes.forEach((c, j) => {
      c.classList.add(j === i ? 'picked' : 'passed');
      if (j !== i) c.style.setProperty('--k', k++);
      c.setAttribute('aria-label', j === i ? `${card.name}, picked` : 'Tarot card, not picked');
      c.tabIndex = -1;
    });
    const streak = Store.claimDaily(p, i);
    grant(p, reward, 'fortune');
    Tuning.use(p, 'fortune');
    shelfFortune(false);
    const giftAt = ms('--fo-gift-at', 1300);
    setTimeout(() => {
      if (!fo.isConnected) return;
      Sound.powerup();
      node.classList.add('gifted');
      countUp(node.querySelector('.fo-amt'), reward.stardust, U.reducedMotion() ? 0 : 600, '+');
      fo.classList.add('gifted');
      meaning.textContent = card.meaning;
      chips.replaceChildren(...rewardChips({ powerups: reward.powerups, lives: reward.lives }).children);
      const line = el('p', { class: 'muted fo-streak', text: fortuneStreakLine(streak) });
      result.append(line);
      if (!U.reducedMotion()) {
        result.animate([{ height: '0px' }, { height: `${result.scrollHeight}px` }], { duration: 450, easing: 'cubic-bezier(.3, .8, .3, 1)' });
        const r = node.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        [...chips.children].forEach((c, n) => {
          const b = c.getBoundingClientRect();
          c.style.setProperty('--rx', `${cx - (b.left + b.width / 2)}px`);
          c.style.setProperty('--ry', `${cy - (b.top + b.height / 2)}px`);
          c.style.animationDelay = `${0.15 + n * 0.12}s`;
          c.classList.add('fo-rise');
        });
        line.style.animationDelay = `${0.3 + chips.children.length * 0.12}s`;
      }
      updateResources();
      flyRewards(node, 'dustPill');
      if (reward.lives) flyRewards(node, 'livesPill', '💜', 3);
      $('modalActions').replaceChildren(el('button', { type: 'button', class: 'btn btn-primary', onclick: () => { closeModal(); renderHome(); } }, 'Wonderful ✦'));
      setTimeout(() => fo.classList.add('done'), Math.max(0, ms('--fo-end', 2100) - giftAt));
    }, giftAt);
  }));
  openModal({ title: 'Daily Fortune', body: fo, actions: [{ label: 'Later' }] });
}

// Already drawn today: the day's card face up on the cloth between the two
// sleeping eyes, and the time until the next reading. (A card drawn before
// the game remembered which, shows just the time.)
function fortuneDrawn(p) {
  const wait = [
    el('p', { class: 'result-score', plain: untilMidnight() }),
    el('p', { class: 'muted', text: `until your next reading · ${Icons.mark('streak')} ${p.daily.streak}-day streak` }),
  ];
  const i = p.daily.pick;
  let body;
  if (Number.isInteger(i) && i >= 0 && i < 3) {
    const { rng, cards } = fortuneDeal(p);
    const reward = fortuneReward(p.daily.streak, rng);
    const { spread, nodes } = fortuneSpread(cards, reward.stardust);
    nodes.forEach((c, j) => {
      c.classList.add(j === i ? 'picked' : 'passed');
      if (j === i) c.classList.add('gifted');
      c.tabIndex = -1;
      c.setAttribute('aria-label', j === i ? `Today's card: ${cards[i].name}` : 'Tarot card, not picked');
    });
    body = el('div', { class: `fortune chosen gifted done still p${i}` }, [
      el('p', { class: 'fo-ask' }, el('span', { text: 'The cards have spoken for today.' })),
      spread, el('div', { class: 'fo-wait' }, wait),
    ]);
  } else body = el('div', {}, [el('p', { text: 'The cards have spoken for today.' }), ...wait]);
  openModal({ title: 'Daily Fortune', body, actions: [{ label: 'OK', primary: true }] });
}

// ---------- Boot ----------
// ---------- The Star Race (js/race.js) ----------
// Nothing here shows unless the race's server answers: Race.available().

const RACE_ERRORS = {
  offline: 'The Star Race can\'t be reached right now.',
  removed: 'The group\'s owner removed you, so its invite won\'t work for you.',
  no_group: 'That invite doesn\'t work any more. Ask for a new one.',
  bad_code: 'Invite codes are 6 letters and numbers.',
  group_full: 'That group is full: 30 racers is the most.',
  too_many_groups: 'You\'re in 10 groups already. Leave one first.',
  bad_name: 'That name has symbols the race can\'t show.',
  slow_down: 'Too many tries at once. Wait a minute and try again.',
  // A race place moving with an export (Race.claim):
  moved: 'This race place moved to another device.',
  pass_used: 'Your Star Race place didn’t come across: it went with a newer export, or was imported already.',
  pass_expired: 'Your Star Race place didn’t come across: its export is more than a week old.',
  pass_gone: 'Your Star Race place didn’t come across: it left the race.',
};
const raceError = e => RACE_ERRORS[e && e.code] || 'Something went wrong. Try again in a moment.';
// Why a race pass didn't bring the place (Race.claim): it's gone either way.
const raceMoveError = code => (RACE_ERRORS[code] && code.startsWith('pass_') ? RACE_ERRORS[code] : 'Your Star Race place didn’t come across.');
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const RACE_BOARDS = { stars: '★ Stars', sky: '🌌 Weekly Sky', level: '🗺️ Star Map' };
const raceValue = (v, by) => (by === 'stars' ? `${v} ★` : by === 'sky' ? (v ? U.fmtNum(v) : '–') : `Lv ${v}`);

// Fetch the boards again, at most every 15 seconds unless asked.
async function refreshRace(p, force = false) {
  if (!Race.available() || !Race.joined(p)) return;
  if (!force && Date.now() - (App.race.triedAt || 0) < 15000) return;
  App.race.triedAt = Date.now();
  try { await Promise.all([Race.groups(p), Race.board(p)]); } catch { /* the boards keep their last copy */ }
}

// ---------- The Star Race, drawn: Pennant and Moons ----------
// On home the race is a pennant hung from a gilded rod, the days left on a
// swinging tag. On the race screen the Weekly Sky shows this week's level in
// an arched window, the top three stand as gold, silver and bronze moons, and
// Together is a constellation of five stars whose line fills with light, the
// Astral Chest drawn small on its fourth. On the join page a comet laps a
// starry track. Drawings are <svg class="rk">, coloured by the theme (css).

// The pennant's parts.
const RP_TASSEL = side => `<svg class="rk rp-tassel ${side}" viewBox="0 0 12 22" aria-hidden="true"><path class="ln" d="M6 0V5"/><circle class="f" cx="6" cy="6" r="2.6"/><path class="f" d="M3.4 8.4H8.6L10 20.5H2Z"/><path class="k" d="M4.6 10.5L4 19.5M6 10.5V19.8M7.4 10.5L8 19.5"/></svg>`;
const RP_FINIAL = side => `<svg class="rk rp-finial ${side}" viewBox="0 0 18 18" aria-hidden="true"><circle class="f" cx="9" cy="9" r="5.4"/><path class="lt" style="opacity:.8" d="M6.6 6.8a3 3 0 0 1 2.4-1.5"/><path class="f" d="${Art.s4(9, 9, 8.8, 1.3)}"/><circle class="f" cx="9" cy="9" r="3.6"/></svg>`;
const RP_CLOTH = '<svg class="rk rp-cloth-art" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">'
  + '<defs><linearGradient id="rpFold@" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".25"/><stop offset=".18" stop-color="#000" stop-opacity="0"/><stop offset=".36" stop-color="#000" stop-opacity=".16"/><stop offset=".55" stop-color="#fff" stop-opacity=".05"/><stop offset=".74" stop-color="#000" stop-opacity=".14"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient></defs>'
  + '<path class="sh" style="opacity:.6" transform="translate(0 4)" d="M0 0H100V100L50 82L0 100Z"/><path class="lq" vector-effect="non-scaling-stroke" d="M0 0H100V100L50 82L0 100Z"/>'
  + '<path fill="url(#rpFold@)" d="M0 0H100V100L50 82L0 100Z"/>'
  + '<path class="rp-rule" vector-effect="non-scaling-stroke" d="M3 8H97V89L50 73L3 89Z"/>'
  + '<path class="rp-glow" vector-effect="non-scaling-stroke" d="M0 0H100V100L50 82L0 100Z"/></svg>';

// The pennant: kind 'race' (days left on the tag), 'ready' (a Together
// reward waiting: the chest on it, glowing), 'join' or 'moving'.
function racePennant(card, kind, title, line) {
  const n = Race.daysLeft();
  const tag = kind === 'join' ? el('span', { class: 'rp-tag join' }, el('b', { text: 'Join' }))
    : kind === 'moving' ? el('span', { class: 'rp-tag' }, el('b', { text: '…' }))
    : el('span', { class: 'rp-tag' }, n === 0 ? [el('b', { text: 'Last' }), el('small', { text: 'day' })] : [el('b', { text: String(n + 1) }), el('small', { text: 'days left' })]);
  const badge = kind === 'ready' ? el('span', { class: 'rp-badge chest' }, AstralChest.node('ready'))
    : el('span', { class: 'rp-badge', html: Icons.svg('flag') });
  card.className = `race-card rp-pen ${kind}`;
  card.setAttribute('aria-label', `${title}, ${kind === 'join' ? 'join' : Race.endsText()}. ${line}`);
  card.replaceChildren(
    el('span', { class: 'rp-rod', 'aria-hidden': 'true', html: RP_FINIAL('l') + RP_FINIAL('r') }),
    el('span', { class: 'rp-flag', 'aria-hidden': 'true' }, el('span', { class: 'rp-cloth', html: Art.uniq(RP_CLOTH) + RP_TASSEL('l') + RP_TASSEL('r') }, [
      badge,
      el('span', { class: 'rp-words' }, [el('span', { class: 'rp-title', text: title }), el('span', { class: 'rp-line', plain: line })]),
    ])),
    el('span', { class: 'rp-string', 'aria-hidden': 'true' }, tag),
  );
}

// The home screen's card: who's ahead, or an invitation to join.
function renderRaceCard() {
  const card = $('raceCard');
  const p = App.player;
  if (!p || !Race.available()) { card.hidden = true; return; }
  card.hidden = false;
  if (!Race.joined(p)) {
    const moving = Race.moving(p);
    if (moving) raceMove(p);
    const line = moving ? 'Bringing your race place across…' : p.race?.moved ? 'Your race place moved to another device.' : 'Race your friends, and everyone, each week.';
    racePennant(card, moving ? 'moving' : 'join', 'Star Race', line);
    return;
  }
  const r = Race.ensure(p);
  const groups = Race.cached(p, 'groups') || [];
  const board = Race.cached(p, 'board');
  const chest = Race.chestReady(p, groups);
  let line = `★ ${r.stars} this week`;
  const g = groups.find(x => x.members.length > 1);
  const s = g && Race.standing(g);
  if (s) {
    line = s.place === 1
      ? (s.next && s.next.stars === s.me.stars ? `Tied for 1st in ${g.name}` : `You lead ${g.name} · ★ ${s.me.stars}`)
      : `${ordinal(s.place)} in ${g.name} · ${s.gap} ★ behind ${s.ahead.name}`;
  } else if (board && board.stars.you.rank) line += ` · #${board.stars.you.rank} of everyone`;
  if (chest) line = 'A Together reward is waiting!';
  racePennant(card, chest ? 'ready' : 'race', 'Star Race', line);
  if (!Race.fresh(p, 'groups')) refreshRace(p).then(() => { if (App.screen === 'homeScreen' && App.player === p) renderRaceCard(); });
}

function openRace() {
  if (!Race.available()) return;
  Sound.click();
  showScreen('raceScreen');
  App.race.enter = true;
  renderRace();
  refreshRace(App.player, true).then(() => { if (App.screen === 'raceScreen') renderRace(); });
}

// A race place on its way from an export (Race.claim): taken up as soon as
// the race answers, from the race card or screen. (An import asks at once:
// finishImport.)
function raceMove(p) {
  if (!Race.available() || App.race.moving === p.id) return; // once, however often the card is drawn meanwhile
  App.race.moving = p.id;
  Race.claim(p).then(res => {
    App.race.moving = null;
    if (res === 'later' || res === 'none') return;
    if (res === 'moved') toast('🏁 You’re in the Star Race here now.');
    else toast(`${raceMoveError(res)} Join again whenever you like.`);
    if (App.player !== p) return;
    if (App.screen === 'homeScreen') renderRaceCard();
    if (App.screen === 'raceScreen') {
      renderRace();
      refreshRace(p, true).then(() => { if (App.screen === 'raceScreen') renderRace(); });
    }
  });
}

function renderRace() {
  const p = App.player;
  const week = Race.ensure(p).week;
  $('raceWeek').textContent = `Week ${Race.weekNumber(week)}`;
  const box = $('race');
  // The entrance (the moons rise, the line lights) plays when the screen opens.
  box.classList.toggle('go', !!App.race.enter && !U.reducedMotion());
  App.race.enter = false;
  if (Race.moving(p)) {
    raceMove(p);
    box.replaceChildren(el('div', { class: 'panel race-join' }, [
      el('p', { class: 'panel-title', text: '🏁 The Star Race' }),
      el('p', { text: 'Bringing your race place across from your other device…' }),
    ]));
    return;
  }
  if (!Race.joined(p)) { box.replaceChildren(raceJoinPanel(p)); return; }
  const choice = (cls, label, on, pick) => el('button', {
    type: 'button', role: 'radio', class: `rc-opt ${cls}`, 'aria-checked': String(on),
    onclick: () => { Sound.click(); pick(); renderRace(); },
  }, label);
  const n = Race.daysLeft();
  box.replaceChildren(
    el('p', { class: 'race-ends' }, [el('span', { text: 'This week’s race' }), ' ', el('b', { text: n === 0 ? 'ends tonight' : n === 1 ? 'ends tomorrow' : `${n + 1} days left` })]),
    raceSkyPanel(p, week),
    el('div', { class: 'rc-switch' }, [
      el('div', { class: 'rc-scope', role: 'radiogroup', 'aria-label': 'Who' }, [
        choice('', '👥 My groups', App.race.tab === 'groups', () => { App.race.tab = 'groups'; }),
        choice('', '🌌 Everyone', App.race.tab === 'everyone', () => { App.race.tab = 'everyone'; }),
      ]),
      el('div', { class: 'rc-by', role: 'radiogroup', 'aria-label': 'Board' },
        Object.entries(RACE_BOARDS).map(([id, label]) => choice('', label, App.race.by === id, () => { App.race.by = id; }))),
    ]),
    App.race.tab === 'groups' ? raceGroups(p) : raceEveryone(p),
    el('button', { type: 'button', class: 'btn btn-small btn-ghost race-leave', onclick: () => leaveRaceModal(p) }, 'Leave the Star Race'),
  );
  // A Together reward waiting opens by itself: no Claim button.
  const groups = Race.cached(p, 'groups') || [];
  const best = Race.togetherPending(p, groups).length ? Race.togetherBest(groups) : null;
  if (best && !App.race.claiming && !modalOpen()) {
    App.race.claiming = true;
    setTimeout(() => {
      App.race.claiming = false;
      if (App.screen === 'raceScreen' && App.player === p && !modalOpen()) claimTogether(p, best.g);
    }, 500);
  }
}

// The Weekly Sky: this week's level in an arched window, and its button.
function raceSkyPanel(p, week) {
  const opts = Race.skyOpts(week);
  const best = Race.ensure(p).sky;
  const glass = el('span', { class: 'rp-glass' });
  const draw = lvl => { glass.innerHTML = raceSkyPic(lvl, getTheme(p.theme)) + '<i class="rp-shoot"></i>'; };
  const c = App.race.skyPic;
  if (c && c.week === week) draw(c.level);
  else {
    const params = Levels.forge(opts);
    const quick = Levels.generate(params, { calibrate: false });
    App.race.skyPic = { week, level: quick };
    draw(quick);
    if (quick.estimated) Calibration.later(params, lvl => { App.race.skyPic = { week, level: lvl }; if (glass.isConnected) draw(lvl); });
  }
  return el('div', { class: 'race-sky rp-sky' }, [
    el('span', { class: 'rp-arch', 'aria-hidden': 'true' }, [glass, el('span', { html: `<svg class="rk rp-key" viewBox="0 0 20 16"><path class="f" d="M3 1H17L14.6 15H5.4Z"/><path class="j" d="${Art.s4(10, 7.6, 4.4, 1)}"/></svg>` })]),
    el('div', { class: 'race-sky-main' }, [
      el('p', { class: 'race-sky-title', text: '🌌 The Weekly Sky' }),
      el('p', { class: 'race-sky-line', text: `${DIFFICULTIES[opts.difficulty].label} · ${opts.code} · the same level for everyone` }),
      el('p', { class: 'race-sky-best' }, best ? ['Your best this week: ', el('b', { text: U.fmtNum(best) })] : 'Best score by Sunday wins.'),
      el('button', { type: 'button', class: 'btn btn-primary btn-small', onclick: () => { Sound.click(); startForge(opts); } }, 'Play ▶'),
    ]),
  ]);
}

// A level's sky, small, as SVG: eight rows of orbs in the theme's colours
// (the bottom eight of a tall sky, where it starts).
function raceSkyPic(lvl, theme) {
  const { r2, s4, s5 } = Art;
  const b = lvl.board, rows = b.rows.length, R = GRID.R;
  const start = lvl.layout === 'reveal' ? Math.max(0, rows - 8) : 0;
  let orbs = '', marks = '';
  for (const [r, c, o] of b.cells()) {
    if (r < start || r >= start + 8) continue;
    const x = r2(b.x(r, c)), y = r2(R + (r - start) * GRID.RH);
    if (o.kind === 'stone') {
      orbs += `<path class="st" d="M${x - 13} ${y + 16}L${x - 14} ${y - 4}L${x - 9} ${y - 15}H${x + 9}L${x + 14} ${y - 4}L${x + 13} ${y + 16}Z"/>`;
      marks += `<path class="lt" style="fill:var(--foil2)" d="${s4(x, y + 1, 7, 1.6)}"/>`;
      continue;
    }
    if (o.kind === 'spirit') {
      orbs += `<circle class="o" cx="${x}" cy="${y}" r="18.6" style="fill:${theme.spirit.fill}"/>`;
      marks += `<svg x="${x - 15}" y="${y - 15}" width="30" height="30" viewBox="0 0 24 24">${Familiars.svg(theme.spirit.icon)}</svg>`;
      continue;
    }
    const fill = o.kind === 'star' ? '#ffe9a8' : o.kind === 'mirror' ? '#d6e2f5' : o.kind === 'shade' ? '#4a1d8f' : o.kind === 'cauldron' ? '#2a2633'
      : theme.orbs[o.color]?.fill || '#888';
    orbs += `<circle class="o" cx="${x}" cy="${y}" r="18.6" style="fill:${fill}"/><ellipse class="gl" cx="${x - 6}" cy="${y - 7}" rx="5.5" ry="3.4"/>`;
    if (o.kind === 'star') marks += `<circle class="gd" cx="${x}" cy="${y}" r="15.4"/><path style="fill:var(--foil);stroke:var(--jet);stroke-width:1" d="${s5(x, y + 0.6, 8.4, 3.6)}"/>`;
    if (o.veil) marks += `<circle class="vl" cx="${x}" cy="${y}" r="18.6"/>`;
  }
  return Art.uniq(`<svg class="sky-pic" viewBox="0 0 ${GRID.W} 284" aria-hidden="true"><defs>${Art.sky('rpSky', 0, 284)}</defs><rect width="${GRID.W}" height="284" fill="url(#rpSky@)"/>${orbs}${marks}</svg>`);
}

function raceRow(e, by, cls = '') {
  return el('li', { class: `race-row${e.you ? ' you' : ''}${cls ? ` ${cls}` : ''}` }, [
    el('span', { class: 'race-rank', text: String(e.rank) }),
    avatarEl(e.sign, 'race-avatar'),
    el('span', { class: 'race-name' }, [
      el('span', { plain: e.name }),
      e.crown ? el('span', { class: 'race-crown', title: e.crown, text: '👑' }) : null,
      e.you ? el('span', { class: 'race-you', text: 'you' }) : null,
    ]),
    el('span', { class: 'race-value', text: raceValue(e.value, by) }),
  ]);
}

// The top three as gold, silver and bronze moons, first in the middle; the
// rest in rows below, and your own place, lit, when you aren't among them.
const RP_ROMAN = ['', 'I', 'II', 'III'];
function racePodium(rows, by, you = null) {
  const moon = e => {
    const craters = [[22, 24, 5.4], [41, 21, 3.4], [44, 40, 6.2], [20, 44, 3.6], [32, 52, 2.6]]
      .map(([x, y, r]) => `<circle class="cr" cx="${x}" cy="${y}" r="${r}"/><path class="crl" d="M${Art.r2(x - r * 0.7)} ${Art.r2(y + r * 0.7)}A${r} ${r} 0 0 0 ${Art.r2(x + r * 0.7)} ${Art.r2(y + r * 0.7)}"/>`).join('');
    const art = Art.uniq('<svg class="rk" viewBox="0 0 64 64" aria-hidden="true"><defs><radialGradient id="rpm@" cx=".36" cy=".32" r=".75"><stop offset="0" style="stop-color:color-mix(in srgb, var(--metal) 38%, #fff)"/><stop offset=".55" style="stop-color:var(--metal)"/><stop offset="1" style="stop-color:color-mix(in srgb, var(--metal) 45%, var(--jet))"/></radialGradient></defs>'
      + '<circle class="halo" cx="32" cy="32" r="31.5"/>'
      + `<circle cx="32" cy="32" r="27" fill="url(#rpm@)" style="stroke:var(--jet);stroke-width:1.2"/>${craters}`
      + '<path class="hl" style="stroke-width:1.6;stroke-opacity:.6" d="M14 26A19 19 0 0 1 26 13.6"/>'
      + `<g transform="translate(19 19) scale(1.0833)" class="sg rp-glyph">${Art.glyph(e.sign).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g></svg>`);
    return el('li', { class: `rp-place p${e.rank} mt${e.rank}${e.you ? ' you' : ''}` }, [
      el('span', { class: 'rp-moon' }, [
        e.crown ? el('span', { class: 'rp-crown', title: e.crown, html: Icons.svg('crown') }) : null,
        el('span', { html: art }),
        el('span', { class: 'rp-rank', text: RP_ROMAN[e.rank] }),
      ]),
      el('span', { class: 'rp-who' }, [el('span', { class: 'cut', plain: e.name }), e.you ? el('span', { class: 'race-you', text: 'you' }) : null]),
      el('span', { class: 'rp-val', text: raceValue(e.value, by) }),
    ]);
  };
  const top = rows.slice(0, 3), rest = rows.slice(3);
  return el('div', { class: 'rp-board' }, [
    el('ol', { class: 'rp-podium', 'aria-label': 'Top three' }, [top[1], top[0], top[2]].filter(Boolean).map(moon)),
    rest.length ? el('ol', { class: 'race-board', start: '4' }, rest.map(e => raceRow(e, by))) : null,
    you ? el('p', { class: 'rp-gap', 'aria-hidden': 'true', text: '· · ·' }) : null,
    you ? el('div', { class: 'rp-mine' }, [el('p', { class: 'rp-mine-label', text: 'Your place' }), el('ol', { class: 'race-board' }, raceRow(you, by, 'lit'))]) : null,
  ]);
}

function raceGroups(p) {
  const groups = Race.cached(p, 'groups');
  if (!groups) return el('p', { class: 'panel-hint center', text: 'Reading the boards…' });
  return el('div', { class: 'race-groups' }, [
    ...groups.map(g => raceGroupCard(p, g)),
    groups.length ? null : el('p', { class: 'panel-hint center', text: 'Make a group and send its invite to friends, or join one with a code.' }),
    el('div', { class: 'button-row race-group-new' }, [
      el('button', { type: 'button', class: 'btn btn-ghost', onclick: () => createGroupModal(p) }, '✦ New group'),
      el('button', { type: 'button', class: 'btn btn-ghost', onclick: () => joinCodeModal(p) }, 'Join with a code'),
    ]),
  ]);
}

function raceGroupCard(p, g) {
  const by = App.race.by;
  const crowns = Race.crowns(g.members);
  const crownOf = m => [crowns.stars === m ? 'Most stars last week' : null, crowns.sky === m ? 'Best Weekly Sky last week' : null].filter(Boolean).join(' · ');
  const rows = Race.ranked(g.members, by).map((m, i) => ({ rank: i + 1, name: m.name, sign: m.sign, value: m[by], you: m.you, crown: crownOf(m) }));
  const sum = k => g.members.reduce((s, m) => s + m[k], 0);
  const last = [
    crowns.stars ? `${crowns.stars.name}, most stars (${crowns.stars.lastStars})` : null,
    crowns.sky ? `${crowns.sky.name}, Weekly Sky (${U.fmtNum(crowns.sky.lastSky)})` : null,
  ].filter(Boolean);
  return el('article', { class: 'race-group' }, [
    el('header', { class: 'race-group-head' }, [
      el('h3', { class: 'race-group-name', plain: g.name }),
      el('span', { class: 'race-group-meta', text: `${plural(g.members.length, 'racer', 'racers')}${g.owner ? ' · yours' : ''}` }),
    ]),
    racePodium(rows, by),
    raceTogether(p, g),
    el('p', { class: 'race-sums', text: `This week together: ★ ${U.fmtNum(sum('stars'))} · ${plural(sum('wins'), 'win', 'wins')}` }),
    last.length ? el('p', { class: 'race-crowns', text: `👑 Last week: ${last.join(' · ')}` }) : null,
    el('div', { class: 'race-group-actions' }, [
      g.code ? el('button', { type: 'button', class: 'btn btn-small btn-ghost', onclick: () => shareInvite(g) }, '🔗 Share invite') : null,
      g.owner
        ? el('button', { type: 'button', class: 'btn btn-small btn-ghost', onclick: () => manageGroupModal(p, g) }, '⚙️ Manage')
        : el('button', { type: 'button', class: 'btn btn-small btn-ghost', onclick: () => leaveGroupModal(p, g) }, 'Leave'),
    ]),
  ]);
}

// Measuring a drawn line, for the stars along it.
let rpMeter = null;
function racePathAt(d) {
  if (!rpMeter) {
    rpMeter = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    rpMeter.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden');
    rpMeter.setAttribute('aria-hidden', 'true');
    rpMeter.innerHTML = '<path/>';
    document.body.append(rpMeter);
  }
  rpMeter.firstChild.setAttribute('d', d);
  return rpMeter.firstChild;
}
// A smooth line through points, and how far along it each point is (0-1).
function raceCourse(pts) {
  const r2 = Art.r2;
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    d += `C${r2(p1[0] + (p2[0] - p0[0]) / 6)} ${r2(p1[1] + (p2[1] - p0[1]) / 6)} ${r2(p2[0] - (p3[0] - p1[0]) / 6)} ${r2(p2[1] - (p3[1] - p1[1]) / 6)} ${p2[0]} ${p2[1]}`;
  }
  const segs = d.split('C');
  const L = pts.map((_, i) => (i ? racePathAt(segs.slice(0, i + 1).join('C')).getTotalLength() : 0));
  const total = L[L.length - 1] || 1;
  return { d, at: L.map(x => x / total) };
}
// How much of the line is lit for n freed: the steps sit at points 1-5, the start at 0.
function raceLitAt(t, at, n) {
  const marks = [0, ...t.steps.map(s => s.at)];
  let i = 0;
  while (i < marks.length - 2 && n >= marks[i + 1]) i++;
  const k = U.clamp((n - marks[i]) / (marks[i + 1] - marks[i]), 0, 1);
  return at[i] + (at[i + 1] - at[i]) * k;
}

// The Together ladder as a constellation: five stars along a line from the
// start, each at its share of the grand goal; the line lit as far as the
// group has freed. mini: the chest step drawn as the Astral Chest (on the
// race screen); fresh: steps just paid (they flare in the reward window);
// from: lit this far before (the light runs on from there).
function togetherStrip(t, { mini = true, fresh = [], from = null } = {}) {
  const W = 300, H = 118, r2 = Art.r2, s5 = Art.s5;
  const pts = [[10, 98], ...t.steps.map((s, i) => [r2(14 + Math.min(1, s.at / t.goal) * 270), [92, 70, 84, 56, 40][i]])];
  const { d, at } = raceCourse(pts);
  const lit = t.done ? 1 : raceLitAt(t, at, t.freed);
  const lit0 = from == null ? 0 : raceLitAt(t, at, from);
  const reached = t.steps.map(s => s.at <= t.freed);
  const stars = t.steps.map((s, i) => {
    if (s.chest && !s.grand && mini) return '';
    const [x, y] = pts[i + 1], r = s.grand ? 8.5 : 6;
    return `<g class="rp-st${reached[i] ? ' on' : ''}${s.grand ? ' grand' : ''}${fresh.includes(i) ? ' fresh' : ''}" style="transform-origin:${x}px ${y}px;--dl:${r2(at[i + 1] * 1.4)}s">`
      + `<circle class="rp-gl" cx="${x}" cy="${y}" r="${r * 2.2}"/><path class="rp-sp" d="${s5(x, y, r, r * 0.45)}"/></g>`;
  }).join('');
  const labels = t.steps.map((s, i) => {
    const [x, y] = pts[i + 1];
    const up = s.grand ? el('span', { class: 'rp-lb up grand', html: Icons.svg('crown') })
      : s.chest ? (mini ? null : el('span', { class: 'rp-lb up', html: Icons.svg('chest') }))
      : el('span', { class: 'rp-lb up', html: Icons.svg(s.powerups ? 'potion' : 'dust') }, `${s.powerups ? '+' : ''}${s.stardust}`);
    const chest = s.chest && !s.grand && mini ? el('span', { class: `rp-mini${reached[i] ? ' on' : ''}` }, AstralChest.node(reached[i] ? 'open' : '')) : null;
    return el('span', { class: `rp-at${reached[i] ? ' on' : ''}`, style: { left: `${r2((x / W) * 100)}%`, top: `${r2((y / H) * 100)}%` } }, [chest, up, el('span', { class: 'rp-lb dn', text: U.fmtNum(s.at) })]);
  });
  return el('div', { class: 'rp-strip', style: { '--lit': r2(lit), '--lit0': r2(lit0) } }, [
    el('span', { html: `<svg class="rk" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path class="rp-path" d="${d}"/><path class="rp-lit rp-litg" pathLength="1" d="${d}"/><path class="rp-lit" pathLength="1" d="${d}"/><circle class="rp-start" cx="10" cy="98" r="2.4"/>${stars}</svg>` }),
    ...labels,
  ]);
}

// The Together race: the group's familiars on a ladder of rewards up to a
// grand goal, and a step at a time past it. Rewards are paid once a week,
// from whichever of your groups has gone furthest (renderRace opens them).
function raceTogether(p, g) {
  const t = Race.together(g);
  const nextLine = t.done
    ? `Grand goal reached! Next: ${togetherText(t.next)} at ${U.fmtNum(t.next.at)}`
    : `Next: ${togetherText(t.next)} at ${U.fmtNum(t.next.at)}`;
  return el('div', { class: `race-together${t.done ? ' done' : ''}` }, [
    el('p', { class: 'race-together-title' }, [el('span', { text: '🐾 Together this week' }), el('b', { class: 'tg-freed', text: `${U.fmtNum(t.freed)} freed` })]),
    togetherStrip(t),
    el('p', { class: 'tg-next', text: nextLine }),
    el('p', { class: 'race-together-count', text: t.done
      ? `Each step past the goal pays ${RACE.TOGETHER_ENCORE.stardust} ✨, and each is a little longer than the last.`
      : `The grand goal grows with the group: ${U.fmtNum(t.goal)} familiars for ${Math.max(2, g.members.length)} of you.` }),
  ]);
}

// A step's reward in words.
function togetherText(step) {
  if (step.grand) return 'the grand reward';
  if (step.chest) return 'an Astral Chest';
  if (step.powerups) return `a powerup and ${step.stardust} ✨`;
  return `${step.stardust} ✨`;
}

// The reward for a run of steps, all together.
function togetherReward(steps) {
  const r = { stardust: 0, powerups: {}, lives: 0 };
  const add = id => { r.powerups[id] = (r.powerups[id] || 0) + 1; };
  for (const s of steps) {
    if (s.chest) {
      const c = starChestReward(s.chest);
      r.stardust += c.stardust;
      r.lives += c.lives;
      for (const [id, n] of Object.entries(c.powerups)) for (let i = 0; i < n; i++) add(id);
    }
    r.stardust += s.stardust || 0;
    for (let i = 0; i < (s.powerups || 0); i++) add(U.pick(Math.random, POWERUP_IDS));
  }
  return r;
}

// The Together rewards, paid at once (renderRace opens them: no Claim) and
// shown in a window: the constellation's light runs on from the last step
// paid and the new stars flare; when the steps hold an Astral Chest it opens
// there by itself and the rewards rise out of it.
function claimTogether(p, g) {
  const before = Race.togetherClaimed(p);
  const steps = Race.claimTogether(p);
  if (!steps.length) return;
  const reward = togetherReward(steps);
  const grand = steps.some(s => s.grand);
  grant(p, reward, 'together_chest');
  updateResources();
  const t = Race.together(g);
  const still = U.reducedMotion();
  const fresh = steps.map((_, i) => before + i).filter(k => k < t.steps.length);
  const from = before ? Race.togetherStep(t.goal, before - 1).at : 0;
  const strip = el('div', { class: `rp-rw-strip${still ? '' : ' playing'}` }, togetherStrip(t, { mini: false, fresh, from }));
  const art = steps.some(s => s.chest) ? AstralChest.node(still ? 'open' : 'ready') : null;
  const loot = rewardChips(reward);
  if (!still) loot.classList.add('loot-wait');
  const freed = U.fmtNum(t.freed);
  openModal({
    title: grand ? '👑 The grand reward!' : 'Together rewards!',
    cls: 'rp-rw',
    body: el('div', {}, [
      fresh.length ? strip : null,
      art ? el('div', { class: 'chest-burst' }, art) : null,
      el('p', { class: 'rw-line', plain: grand ? `${g.name} freed ${freed} familiars between you and reached the grand goal. For everyone in it:` : `${g.name} has freed ${freed} familiars between you this week. Your share:` }),
      loot,
    ]),
    actions: [{ label: 'Wonderful ✦', primary: true }],
  });
  if (still) chestSound(grand);
  else if (art) setTimeout(() => { if (art.isConnected) AstralChest.open(art, { onLid: () => chestSound(grand) }).then(() => lootRise(art, loot)); }, fresh.length ? 1500 : 400);
  else setTimeout(() => { chestSound(grand); loot.classList.remove('loot-wait'); loot.classList.add('rp-pop'); }, fresh.length ? 1300 : 300);
  if (App.screen === 'raceScreen') renderRace();
}

function raceEveryone(p) {
  const b = Race.cached(p, 'board');
  if (!b) return el('p', { class: 'panel-hint center', text: 'Reading the boards…' });
  const by = App.race.by;
  const board = b[by];
  const t = b.totals;
  const r = Race.ensure(p);
  const inTop = board.top.some(e => e.you);
  const mine = r.global !== false && board.you.rank && !inTop
    ? { rank: board.you.rank, name: Race.cleanName(p.name), sign: p.sign, value: board.you.value, you: true } : null;
  const you = r.global === false ? 'You race in your groups only.'
    : board.you.rank ? null
    : by === 'stars' ? 'Win new stars this week to get on the board.' : by === 'sky' ? 'Play the Weekly Sky to get on the board.' : '';
  return el('div', { class: 'race-everyone' }, [
    el('p', { class: 'rp-totals' }, [
      el('span', {}, [el('b', { text: U.fmtNum(t.racers) }), ' racing this week']),
      el('span', {}, [el('b', { text: `★ ${U.fmtNum(t.stars)}` }), ' stars won']),
      el('span', { html: Icons.svg('paw') }, [el('b', { text: U.fmtNum(t.freed) }), ' familiars freed']),
    ]),
    you ? el('p', { class: 'race-you-line', text: you }) : null,
    board.top.length ? racePodium(board.top, by, mine)
    : el('p', { class: 'panel-hint center', text: 'Nobody on this board yet this week.' }),
    el('label', { class: 'toggle race-global' }, [
      el('span', { text: 'Show me on the global board' }),
      el('input', {
        type: 'checkbox', checked: r.global !== false,
        onchange: async e => {
          await Race.setGlobal(p, e.target.checked);
          await refreshRace(p, true);
          if (App.screen === 'raceScreen') renderRace();
        },
      }),
    ]),
  ]);
}

// The join page's picture: a comet lapping a starry track (still with reduced motion).
function raceJoinPic() {
  const { s4 } = Art;
  const track = 'M30 96A120 36 0 1 0 270 96A120 36 0 1 0 30 96Z';
  const path = racePathAt(track), L = path.getTotalLength();
  const dots = Array.from({ length: 40 }, (_, i) => { const q = path.getPointAtLength((i / 40) * L); return `<path class="${i % 4 ? 'lt' : 'f'}" style="${i % 4 ? 'opacity:.6' : ''}" d="${s4(Art.r2(q.x), Art.r2(q.y), i % 4 ? 1.3 : 2.4)}"/>`; }).join('');
  const still = U.reducedMotion();
  const comet = '<g class="rp-comet"><path class="rp-tail" d="M-40 0L-4 -3.4A3.6 3.6 0 0 1 -4 3.4Z"/><circle class="rp-head" cx="0" cy="0" r="5.2"/><circle cx="-1.4" cy="-1.6" r="1.6" fill="#fff" opacity=".8"/>'
    + (still ? '' : `<animateMotion dur="5.5s" repeatCount="indefinite" rotate="auto" path="${track}"/>`) + '</g>';
  const sky = Array.from({ length: 14 }, (_, i) => { const x = 12 + ((i * 97) % 276), y = 40 + ((i * 53) % 22); return `<path class="lt" style="opacity:.5" d="${s4(x, y, i % 3 ? 1.2 : 2)}"/>`; }).join('');
  return el('div', { class: 'rp-jpic' }, [
    el('span', { html: `<svg class="rk" viewBox="0 34 300 116" aria-hidden="true">${sky}<ellipse class="rp-field" cx="150" cy="96" rx="134" ry="44"/><ellipse class="rp-inner" cx="150" cy="96" rx="104" ry="24"/>${dots}`
      + '<g><path class="ln" style="stroke-width:1.4" d="M268 114V70"/><path class="lq" d="M268 71H290L284 77.5L290 84H268Z"/><path class="lt" d="M276.4 74.6l.7 1.6 1.6.7-1.6.7-.7 1.6-.7-1.6-1.6-.7 1.6-.7z"/></g>'
      + `<g ${still ? 'transform="translate(150 132) rotate(180)"' : ''}>${comet}</g></svg>` }),
    el('p', { class: 'rp-jtitle', text: '🏁 The Star Race' }),
  ]);
}

// Joining: what's shared, and whether to show on the global board.
function raceJoinPanel(p) {
  const pending = App.race.joinAfter;
  const global = el('input', { type: 'checkbox', checked: true });
  const go = el('button', {
    type: 'button', class: 'btn btn-primary race-join-go',
    onclick: async () => {
      go.disabled = true;
      try {
        await Race.join(p, { global: global.checked });
        if (pending) {
          App.race.joinAfter = null;
          await Race.joinGroup(p, pending.code);
          App.race.tab = 'groups';
          toast(`Welcome to ${pending.name}!`);
        }
        Sound.chime(3);
        await refreshRace(p, true);
      } catch (e) {
        toast(raceError(e));
      }
      if (App.screen === 'raceScreen') { App.race.enter = true; renderRace(); }
      go.disabled = false;
    },
  }, pending ? `Join the race and ${pending.name}` : 'Join the Star Race');
  const row = (icon, text) => el('li', {}, [el('span', { class: 'medal', html: Icons.svg(icon) }), el('span', { text })]);
  return el('div', { class: 'panel race-join' }, [
    raceJoinPic(),
    el('p', { class: 'rp-jlede', text: 'Each week, race your friends in groups, and everyone who plays:' }),
    el('ul', { class: 'race-join-list' }, [
      row('star', 'New Star Map stars this week'),
      row('stars', 'The Weekly Sky: one level for everyone, best score wins'),
      row('map', 'How far along the Star Map you are'),
    ]),
    p.race?.moved ? el('p', { class: 'panel-hint', text: 'Your race place moved to another device with an export. Joining here makes you a new racer, with a place of your own.' }) : null,
    el('div', { class: 'race-join-who' }, [avatarEl(p.sign), el('span', { plain: Race.cleanName(p.name) })]),
    el('label', { class: 'toggle' }, [el('span', { text: 'Show me on the global board' }), global]),
    el('p', { class: 'panel-hint', text: 'Your name, sign and race numbers are shared with your groups, and with everyone if that is ticked. While you race, your play data (see Settings) carries your race name too. No email, no password: this phone gets its own key.' }),
    go,
  ]);
}

// An invite link opened the game: offer the group once a player is chosen.
async function maybeInvite() {
  const code = App.race.invite;
  if (!code || !App.player || App.screen !== 'homeScreen' || modalOpen()) return;
  if (!Race.api()) { App.race.invite = null; return; }
  if (Race.state === 'checking') return; // the answer comes through Race.onChange
  App.race.invite = null;
  if (!Race.available()) { toast('The Star Race can\'t be reached right now. Try the invite again later.'); return; }
  let g;
  try { g = await Race.peek(code); } catch (e) { toast(raceError(e)); return; }
  const p = App.player;
  openModal({
    title: '👥 Join a group?',
    body: el('div', { class: 'race-invite' }, [
      el('p', { class: 'race-invite-name', plain: g.name }),
      el('p', { class: 'muted', plain: `${g.owner}’s group · ${plural(g.members, 'racer', 'racers')}` }),
      el('p', { plain: Race.joined(p) ? `${Race.cleanName(p.name)} races with them from now on.` : `${Race.cleanName(p.name)} joins the Star Race first: your name, sign and race numbers are shared with the group.` }),
    ]),
    actions: [
      { label: 'Not now' },
      {
        label: 'Join ✦', primary: true, onClick: async () => {
          if (!Race.joined(p)) { App.race.joinAfter = { code, name: g.name }; openRace(); return; }
          try {
            await Race.joinGroup(p, code);
            App.race.tab = 'groups';
            openRace();
            toast(`Welcome to ${g.name}!`);
          } catch (e) { toast(raceError(e)); }
        },
      },
    ],
  });
}

// Run a race change, then show the boards as they now stand.
async function raceAct(p, run, done) {
  let ok = false;
  try { await run(); ok = true; if (done) toast(done); } catch (e) { toast(raceError(e)); }
  if (App.screen === 'raceScreen') renderRace();
  return ok;
}
const raceGroup = (p, id) => (Race.cached(p, 'groups') || []).find(g => g.id === id);

function createGroupModal(p) {
  const name = el('input', { class: 'text-input', type: 'text', maxlength: RACE.GROUP_NAME_MAX, placeholder: 'Hollow Oak', autocomplete: 'off', 'aria-label': 'Group name' });
  const share = el('input', { type: 'checkbox' });
  openModal({
    title: '👥 New group',
    body: el('div', { class: 'race-form' }, [
      el('label', { class: 'field-label', text: 'Name' }), name,
      el('label', { class: 'toggle' }, [el('span', { text: 'Members can share the invite' }), share]),
      el('p', { class: 'panel-hint', text: 'Off: only you can send the invite. You can change this, and remove members, later.' }),
    ]),
    actions: [
      { label: 'Cancel' },
      {
        label: 'Create ✦', primary: true, keepOpen: true, onClick: async () => {
          if (!Race.cleanName(name.value, RACE.GROUP_NAME_MAX, '')) { name.focus(); toast('Give the group a name.'); return; }
          closeModal();
          let made = null;
          const ok = await raceAct(p, async () => {
            const d = await Race.createGroup(p, name.value, share.checked);
            made = d.groups[d.groups.length - 1];
          });
          if (ok && made) {
            App.race.tab = 'groups';
            if (App.screen === 'raceScreen') renderRace();
            openModal({
              title: '✦ Group made',
              body: el('p', { plain: `${made.name} is ready. Send its invite to the friends you want to race.` }),
              actions: [{ label: 'Later' }, { label: '🔗 Share invite', primary: true, onClick: () => shareInvite(made) }],
            });
          }
        },
      },
    ],
  });
  setTimeout(() => name.focus(), 60);
}

function joinCodeModal(p) {
  const code = el('input', {
    class: 'text-input race-code-input', type: 'text', maxlength: 6, placeholder: 'K7Q2MX', autocomplete: 'off', autocapitalize: 'characters', 'aria-label': 'Invite code',
    oninput: e => { e.target.value = Race.normalCode(e.target.value); },
  });
  openModal({
    title: '👥 Join with a code',
    body: el('div', { class: 'race-form' }, [el('p', { text: 'Type the 6-character code from the invite.' }), code]),
    actions: [
      { label: 'Cancel' },
      {
        label: 'Join ✦', primary: true, keepOpen: true, onClick: async () => {
          const c = Race.normalCode(code.value);
          if (!Race.validCode(c)) { code.focus(); toast(RACE_ERRORS.bad_code); return; }
          closeModal();
          await raceAct(p, () => Race.joinGroup(p, c), 'You joined the group!');
        },
      },
    ],
  });
  setTimeout(() => code.focus(), 60);
}

async function shareInvite(g) {
  const url = Race.inviteUrl(g.code);
  const text = `Race me in my Star Race group “${g.name}” in Infinite Bubble!`;
  if (navigator.share) {
    try { await navigator.share({ title: 'Infinite Bubble · Star Race', text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    toast('Invite copied: paste it into a message.');
  } catch {
    openModal({
      title: '🔗 Invite',
      body: el('div', { class: 'race-form' }, [el('p', { text: 'Send this link to a friend:' }), el('input', { class: 'text-input', type: 'text', readonly: true, value: url, onfocus: e => e.target.select() })]),
      actions: [{ label: 'Done', primary: true }],
    });
  }
}

// The owner's controls: who may share the invite, a new code, removing members.
function manageGroupModal(p, g) {
  const others = g.members.filter(m => !m.you);
  openModal({
    title: `⚙️ ${g.name}`,
    body: el('div', { class: 'race-manage' }, [
      el('label', { class: 'toggle' }, [
        el('span', { text: 'Members can share the invite' }),
        el('input', {
          type: 'checkbox', checked: g.membersCanShare,
          onchange: e => raceAct(p, () => Race.setSharing(p, g.id, e.target.checked), e.target.checked ? 'Members can share the invite now.' : 'Only you can share the invite now.'),
        }),
      ]),
      el('div', { class: 'race-code' }, [
        el('span', {}, ['Invite code ', el('b', { plain: g.code })]),
        el('button', {
          type: 'button', class: 'btn btn-small btn-ghost', onclick: async () => {
            closeModal();
            if (await raceAct(p, () => Race.newCode(p, g.id), 'New code made: the old invite no longer works.')) manageGroupModal(p, raceGroup(p, g.id) || g);
          },
        }, 'New code'),
      ]),
      el('p', { class: 'panel-hint', text: 'Anyone already holding the invite can still use it, until you make a new code.' }),
      el('p', { class: 'field-label', text: 'Members' }),
      others.length
        ? el('ul', { class: 'race-members' }, others.map(m => el('li', {}, [
          avatarEl(m.sign, 'race-avatar'), el('span', { class: 'race-name', plain: m.name }),
          el('button', { type: 'button', class: 'btn btn-small btn-ghost', onclick: () => removeMemberModal(p, g, m) }, 'Remove'),
        ])))
        : el('p', { class: 'panel-hint', text: 'Nobody else yet. Share the invite!' }),
    ]),
    actions: [
      { label: 'Delete group', small: true, onClick: () => deleteGroupModal(p, g) },
      { label: 'Done', primary: true },
    ],
  });
}

function removeMemberModal(p, g, m) {
  openModal({
    title: `Remove ${m.name}?`,
    body: `${m.name} leaves ${g.name} and can’t rejoin with its invite.`,
    actions: [
      { label: 'Keep', onClick: () => manageGroupModal(p, g) },
      {
        label: 'Remove', primary: true, onClick: async () => {
          if (await raceAct(p, () => Race.removeMember(p, g.id, m.id), `${m.name} was removed.`)) manageGroupModal(p, raceGroup(p, g.id) || g);
        },
      },
    ],
  });
}

function deleteGroupModal(p, g) {
  openModal({
    title: `Delete ${g.name}?`,
    body: 'Everyone leaves the group and its board is gone. Its invite stops working.',
    actions: [
      { label: 'Keep', onClick: () => manageGroupModal(p, g) },
      { label: 'Delete', primary: true, onClick: () => raceAct(p, () => Race.deleteGroup(p, g.id), `${g.name} was deleted.`) },
    ],
  });
}

function leaveGroupModal(p, g) {
  openModal({
    title: `Leave ${g.name}?`,
    body: 'You can come back with the invite, if someone sends it again.',
    actions: [{ label: 'Stay' }, { label: 'Leave', primary: true, onClick: () => raceAct(p, () => Race.leaveGroup(p, g.id), `You left ${g.name}.`) }],
  });
}

function leaveRaceModal(p) {
  openModal({
    title: 'Leave the Star Race?',
    body: 'Your race numbers and your place in every group go, and groups you made are deleted. You can join again any time; your game itself is untouched.',
    actions: [
      { label: 'Stay' },
      { label: 'Leave', primary: true, onClick: () => raceAct(p, () => Race.leave(p), 'You left the Star Race.') },
    ],
  });
}

// The server came or went: show or hide everything about the race.
function onRaceChange(state) {
  if (state === 'online') Tuning.send({ hurry: true });
  if (App.screen === 'homeScreen') renderRaceCard();
  if (state === 'offline' && App.screen === 'raceScreen') {
    goHome();
    toast(RACE_ERRORS.offline);
  }
  if (state !== 'checking') maybeInvite();
}

function boot() {
  Icons.hydrate(document);
  Store.load();
  // The Star Race starts asking its server now; it shows up only if it answers.
  // Tuning data: stardust in and out, and where an error happened.
  Store.onDust = (p, kind, amount, why) => Tuning.count(p, kind, why, amount);
  Tuning.context = () => ({ screen: App.screen, player: App.player });
  Tuning.start();
  App.race.invite = Race.readInvite();
  Race.onChange(onRaceChange);
  Race.start();
  Sky.init($('sky'));
  Sky.setTheme(getTheme('zodiac'));
  App.game = new Game($('gameCanvas'), {
    theme: () => getTheme(App.player?.theme),
    hud: updateHud,
    onEnd: onLevelEnd,
    onPowerupUsed: id => { Store.usePowerup(App.player, id); Tuning.use(App.player, `powerup:${id}`); renderPowerbar(); },
  });
  let last = performance.now();
  let skyDt = 0;
  const loop = now => {
    // Schedule the next frame first, so one bad frame can never freeze the game.
    requestAnimationFrame(loop);
    const dt = U.clamp((now - last) / 1000, 0, 0.05); // never backwards, never a huge jump
    last = now;
    try {
      // The sky drifts slowly: on menus and under the pause menu it is drawn
      // at 30fps (every 2nd frame at 60Hz, 4th at 120Hz) to save battery.
      // During play it keeps the display's full rate.
      const playing = App.screen === 'gameScreen' && !App.game.paused;
      skyDt += dt;
      if (playing || skyDt >= 1 / 30 - 0.002) { Sky.draw(skyDt); skyDt = 0; }
      if (App.screen === 'gameScreen') App.game.frame(dt);
    } catch (err) {
      console.error(err);
    }
  };
  requestAnimationFrame(loop);
  // Every tap, not just the first: it also revives audio iOS has interrupted.
  document.addEventListener('pointerdown', () => Sound.unlock());
  // Sprites bake text in webfonts: rebuild them once the fonts have arrived.
  document.fonts?.addEventListener?.('loadingdone', () => Sprites.cache.clear());
  goToPlayers();
}

boot();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
