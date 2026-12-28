/**
 * year.js: the year in every header, for example "Sinulog Duty 2027". Nothing has to be edited each year.
 * Signed in: the Duty Year of the people list that was loaded from the tracker (Settings > Duty Year).
 * Before that: worked out from the date. Sinulog is in January, so July to December show the next year, January to June this year.
 * To put it in a page: load this file, and give an element the attribute data-year.
 */
(function () {
  const ok = (y) => /^20\d\d$/.test(String(y || '')), KEY = 'duty.year';
  const byDate = (d) => d.getFullYear() + (d.getMonth() >= 6 ? 1 : 0);
  let known = '';                                                  // from the people list, once it is loaded
  const year = () => { if (known) return known; let s = ''; try { s = localStorage.getItem(KEY); } catch (e) { /* no storage */ } return String(Math.max(byDate(new Date()), ok(s) ? +s : 0)); };
  const base = document.title;
  const show = () => { document.querySelectorAll('[data-year]').forEach((e) => { e.textContent = year(); }); if (document.documentElement.hasAttribute('data-year-title')) document.title = base + ' ' + year(); };
  window.dutySeason = { year, byDate, set(y) { if (!ok(y) || String(y) === known) return; known = String(y); try { localStorage.setItem(KEY, known); } catch (e) { /* no storage */ } show(); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show); show();
})();
