// Token Radar dashboard: renders window.RADAR (written by main.ts from the same
// board), with search, category / chain / scope filters, sorting, and a detail view
// for every protocol. No network: all data is local, all rendering is here.

(function () {
  'use strict';
  var D = window.RADAR;
  if (!D) {
    document.body.innerHTML = '<p style="padding:40px">No data: run main.ts to write data.js beside this page.</p>';
    return;
  }

  var $ = function (id) { return document.getElementById(id); };

  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + n;
  }
  function pct(v) {
    if (v === null || v === undefined) return '—';
    var s = (v > 0 ? '+' : '') + v.toFixed(1) + '%';
    return s;
  }
  function pctClass(v) {
    if (v === null || v === undefined) return '';
    return v > 0 ? 'up' : v < 0 ? 'down' : '';
  }
  function ageText(days) {
    if (days === null || days === undefined) return '—';
    if (days < 30) return days + 'd';
    if (days < 365) return Math.round(days / 30) + 'mo';
    return (days / 365).toFixed(1) + 'y';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ---- stats strip -------------------------------------------------------
  var stats = [
    [D.rows.length + D.live_size, 'protocols on this page'],
    [D.watchlist_size, 'on the watchlist'],
    [D.board_size, 'ranked by value'],
    [D.early_size, 'early finds below the floor'],
    [D.live_size, 'already trading, shown apart'],
  ];
  // The first stat is the snapshot size: protocols scanned.
  stats[0] = [D.protocols_scanned, 'protocols scanned'];
  $('stats').innerHTML = stats.map(function (s) {
    return '<div class="stat"><b>' + s[0] + '</b><span>' + s[1] + '</span></div>';
  }).join('');

  // ---- integrity strip + held-out checks -----------------------------------
  (function () {
    var A = D.accounting, V = D.validation;
    var items = [
      [A.protocols_scanned, 'protocols scanned'],
      [A.pre_token_count, 'record no token'],
      [A.live_count, 'already trading'],
      [A.watchlist_size, 'on the watchlist'],
      [A.board_size, 'ranked on this board'],
      [money(A.board_tvl_usd), 'board TVL, summed'],
      [money(A.board_implied_usd), 'board implied value, summed'],
    ];
    $('integrity').innerHTML = items.map(function (s) {
      return '<div class="istat"><b>' + s[0] + '</b><span>' + s[1] + '</span></div>';
    }).join('');
    var wf = V.walkforward_med_abs_log_err === null ? '—' : V.walkforward_med_abs_log_err.toFixed(3);
    var w2 = V.walkforward_within_2x === null ? '—' : Math.round(V.walkforward_within_2x * 100) + '%';
    $('validation').innerHTML =
      '<div class="val"><b>Leave-one-out Brier ' + V.loo_brier.toFixed(3) + '</b><span>predicting “records a token” from the category rate, n = ' + V.loo_n + '; predicting the global rate for everyone scores ' + V.loo_baseline_brier.toFixed(3) + ' (lower is better)</span></div>' +
      '<div class="val"><b>Walk-forward Brier ' + V.walkforward_brier.toFixed(3) + '</b><span>trained on protocols listed before ' + V.walkforward_cutoff + ', tested on the newer ' + V.walkforward_n + '; median abs log error vs market cap ' + wf + ', within 2× ' + w2 + ' (n = ' + V.walkforward_valuation_n + ')</span></div>';
  })();

  // ---- filter controls ---------------------------------------------------
  function uniq(list) {
    var seen = {};
    var out = [];
    list.forEach(function (v) { if (v && !seen[v]) { seen[v] = 1; out.push(v); } });
    return out.sort();
  }
  var cats = uniq(D.rows.map(function (r) { return r.category; }));
  var chains = uniq(D.rows.reduce(function (acc, r) { return acc.concat(r.chains); }, []));
  cats.forEach(function (c) {
    var o = document.createElement('option');
    o.value = c; o.textContent = c;
    $('cat').appendChild(o);
  });
  chains.forEach(function (c) {
    var o = document.createElement('option');
    o.value = c; o.textContent = c;
    $('chain').appendChild(o);
  });

  // ---- board -------------------------------------------------------------
  function filteredRows() {
    var q = $('q').value.trim().toLowerCase();
    var cat = $('cat').value;
    var chain = $('chain').value;
    var scope = $('scope').value;
    var rows = D.rows.filter(function (r) {
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      if (cat && r.category !== cat) return false;
      if (chain && r.chains.indexOf(chain) < 0) return false;
      if (scope === 'watchlist' && !r.on_watchlist) return false;
      if (scope === 'early' && r.on_watchlist) return false;
      return true;
    });
    var sort = $('sort').value;
    var key = { value: 'implied_value_usd', tvl: 'tvl_usd', growth: 'change_7d', age: 'age_days', odds: 'token_odds' }[sort];
    rows.sort(function (a, b) {
      if (sort === 'age') return (b[key] === null ? -1 : b[key]) - (a[key] === null ? -1 : a[key]);
      if (sort === 'growth') return (b[key] === null ? -999 : b[key]) - (a[key] === null ? -999 : a[key]);
      return b[key] - a[key];
    });
    return rows;
  }

  function renderBoard() {
    var rows = filteredRows();
    $('count').textContent = rows.length + ' of ' + D.rows.length + ' ranked protocols shown';
    $('rows').innerHTML = rows.map(function (r) {
      var badge = r.on_watchlist ? '<span class="badge">Watchlist</span>' : '<span class="badge early">Early</span>';
      var vclass = r.verdict === 'Farm' ? 'v-farm' : r.verdict === 'Marginal' ? 'v-marg' : 'v-skip';
      return '<tr data-slug="' + esc(r.slug) + '">' +
        '<td>' + r.rank + '</td>' +
        '<td><b>' + esc(r.name) + '</b>' + badge + '<br><span style="color:var(--muted);font-size:12px">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + esc(r.chains.slice(0, 1).join(', ')) + (r.chains.length > 1 ? ' +' + (r.chains.length - 1) : '') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num ' + pctClass(r.change_7d) + '">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + ageText(r.age_days) + '</td>' +
        '<td class="num">' + r.token_odds.toFixed(2) + '×</td>' +
        '<td><span class="verdict ' + vclass + '">' + r.verdict + '</span></td>' +
        '<td class="num"><b>' + money(r.implied_value_usd) + '</b></td>' +
        '</tr>';
    }).join('');
    var sel = document.querySelector('tbody tr.sel');
    if (sel) sel.classList.remove('sel');
    var open = currentDetail;
    if (open) {
      var tr = document.querySelector('tr[data-slug="' + open + '"]');
      if (tr) tr.classList.add('sel');
    }
  }

  // ---- detail view -------------------------------------------------------
  var currentDetail = null;

  function parseStep(s) {
    var cost = '';
    var time = '';
    var text = s;
    var ci = s.indexOf(' Cost: ');
    if (ci >= 0) {
      text = s.slice(0, ci);
      var rest = s.slice(ci + 7);
      var ti = rest.indexOf(' Time: ');
      if (ti >= 0) { cost = rest.slice(0, ti); time = rest.slice(ti + 7).replace(/\.$/, ''); }
      else cost = rest.replace(/\.$/, '');
    }
    return { text: text, cost: cost, time: time };
  }

  function showDetail(slug) {
    var r = null;
    for (var i = 0; i < D.rows.length; i++) if (D.rows[i].slug === slug) { r = D.rows[i]; break; }
    if (!r) { $('detail').hidden = true; currentDetail = null; return; }
    currentDetail = slug;
    var base = r.tvl_usd * r.category_multiple;
    var parts = [
      ['TVL × category multiple', money(r.tvl_usd) + ' × ' + r.category_multiple.toFixed(3), base, base],
      ['Growth ×' + r.growth_multiplier.toFixed(2), '7d ' + pct(r.growth_pct), r.growth_multiplier, 2.2],
      ['Maturity ×' + r.maturity_multiplier.toFixed(2), ageText(r.age_days) + ' tracked', r.maturity_multiplier, 1.1],
      ['Breadth ×' + r.breadth_multiplier.toFixed(2), r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's'), r.breadth_multiplier, 1.12],
      ['Token odds ×' + r.token_odds.toFixed(2), (r.token_rate * 100).toFixed(0) + '% of peers trade', r.token_odds, 1.25],
    ];
    $('d-name').textContent = '#' + r.rank + ' ' + r.name;
    $('d-meta').textContent = r.slug + ' · ' + (r.category || 'Uncategorised') + ' · ' + r.chains.join(', ') +
      ' · TVL ' + money(r.tvl_usd) + ' · 7d ' + pct(r.change_7d) +
      ' · tracked since ' + (r.listed_at || 'unknown') + ' · records no token' +
      (r.on_watchlist ? ' · on the watchlist' : ' · early find');
    $('d-rank').textContent = r.rank;
    $('d-model').innerHTML = parts.map(function (p) {
      var w = Math.max(4, Math.min(100, (p[2] / p[3]) * 100));
      return '<div class="mrow"><span>' + esc(p[0]) + '</span>' +
        '<span class="bar"><i style="width:' + w.toFixed(0) + '%"></i></span>' +
        '<span class="v">' + esc(p[1]) + '</span></div>';
    }).join('') +
    '<div class="mrow total"><span>Implied value</span><span class="bar"><i style="width:100%"></i></span>' +
    '<span class="v">' + money(r.implied_value_usd) + '</span></div>';
    $('d-note').textContent = 'Category multiple ' + r.category_multiple.toFixed(3) + ' comes from the live-token protocols in ' +
      (r.category || 'this category') + ' (see the model table below). Token odds ' + r.token_odds.toFixed(2) + '× comes from the share of that category that already records a token. The implied value is the model’s claim, not a prediction that a token launches.';
    $('d-verdict').innerHTML = '<b>Verdict: ' + r.verdict + '</b> — farm it for about $' + r.farm_gas_usd + ' of gas and ' + r.farm_minutes +
      ' active minutes. An airdrop must be worth at least $' + r.breakeven_usd + ' to cover the gas and the time (priced at $15/hour). ' +
      (r.verdict === 'Farm' ? 'Implied value clears $20M and the 7-day move is not worse than −10%.' :
       r.verdict === 'Marginal' ? 'Implied value clears $3M, but the margin over cost is thin — farm it only if you are already on this chain.' :
       'Implied value is under $3M: the gas and time cost more than this launch is worth on the model’s numbers.');
    $('d-steps').innerHTML = r.farm_steps.map(function (s) {
      var p = parseStep(s);
      return '<li>' + esc(p.text) +
        '<br><span class="chip">Cost: <b>' + esc(p.cost) + '</b></span>' +
        '<span class="chip">Time: <b>' + esc(p.time) + '</b></span></li>';
    }).join('');
    $('detail').hidden = false;
    document.querySelectorAll('tbody tr').forEach(function (tr) {
      tr.classList.toggle('sel', tr.getAttribute('data-slug') === slug);
    });
  }

  $('rows').addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-slug]');
    if (!tr) return;
    showDetail(tr.getAttribute('data-slug'));
    $('detail').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    setHash();
  });
  $('d-close').addEventListener('click', function () {
    $('detail').hidden = true;
    currentDetail = null;
    document.querySelectorAll('tbody tr.sel').forEach(function (tr) { tr.classList.remove('sel'); });
    setHash();
  });

  // ---- live table --------------------------------------------------------
  $('live-rows').innerHTML = D.live.map(function (p) {
    var ratio = (p.mcap_usd && p.tvl_usd) ? (p.mcap_usd / p.tvl_usd).toFixed(2) + '×' : '—';
    return '<tr><td><b>' + esc(p.name) + '</b><br><span style="color:var(--muted);font-size:12px">' + esc(p.slug) + '</span></td>' +
      '<td>' + esc(p.category || '—') + '</td>' +
      '<td>' + esc(p.chains.slice(0, 2).join(', ')) + (p.chains.length > 2 ? ' +' + (p.chains.length - 2) : '') + '</td>' +
      '<td class="num">' + money(p.tvl_usd) + '</td>' +
      '<td class="num">' + (p.mcap_usd ? money(p.mcap_usd) : '—') + '</td>' +
      '<td class="num">' + ratio + '</td>' +
      '<td class="num ' + pctClass(p.change_7d) + '">' + pct(p.change_7d) + '</td></tr>';
  }).join('');

  // ---- model table -------------------------------------------------------
  $('mult-rows').innerHTML = D.category_multiples.map(function (m) {
    return '<tr><td>' + esc(m.category) + '</td>' +
      '<td class="num">' + m.sample + '</td>' +
      '<td class="num">' + (m.raw_median === null ? '—' : m.raw_median.toFixed(3)) + '</td>' +
      '<td class="num"><b>' + m.multiple.toFixed(3) + '</b></td>' +
      '<td class="num">' + (m.token_rate * 100).toFixed(0) + '% (' + m.live + '/' + m.total + ')</td>' +
      '<td class="num"><b>' + m.token_odds.toFixed(2) + '×</b></td></tr>';
  }).join('') +
  '<tr><td><b>Global median (fallback)</b></td><td class="num">—</td><td class="num">' + D.global_multiple.toFixed(3) + '</td><td class="num"><b>' + D.global_multiple.toFixed(3) + '</b></td><td class="num">' + (D.global_token_rate * 100).toFixed(0) + '%</td><td class="num"><b>—</b></td></tr>';

  // ---- hash routing (shareable views + screenshots) ----------------------
  function setHash() {
    var parts = [];
    if ($('q').value) parts.push('q=' + encodeURIComponent($('q').value));
    if ($('cat').value) parts.push('cat=' + encodeURIComponent($('cat').value));
    if ($('chain').value) parts.push('chain=' + encodeURIComponent($('chain').value));
    if ($('scope').value !== 'all') parts.push('scope=' + $('scope').value);
    if ($('sort').value !== 'value') parts.push('sort=' + $('sort').value);
    if (currentDetail) parts.push('detail=' + encodeURIComponent(currentDetail));
    var h = parts.length ? '#' + parts.join('&') : '';
    if (location.hash !== h) history.replaceState(null, '', h || location.pathname);
  }
  function readHash() {
    var h = location.hash.replace(/^#/, '');
    if (!h) return;
    h.split('&').forEach(function (kv) {
      var p = kv.split('=');
      var k = p[0], v = p[1] ? decodeURIComponent(p[1]) : '';
      if (k === 'q') $('q').value = v;
      if (k === 'cat') $('cat').value = v;
      if (k === 'chain') $('chain').value = v;
      if (k === 'scope') $('scope').value = v;
      if (k === 'sort') $('sort').value = v;
      if (k === 'detail') showDetail(v);
    });
  }

  ['q', 'cat', 'chain', 'scope', 'sort'].forEach(function (id) {
    $(id).addEventListener('input', function () { renderBoard(); setHash(); });
    $(id).addEventListener('change', function () { renderBoard(); setHash(); });
  });

  readHash();
  renderBoard();
})();
