// Token Radar radar-4 dashboard. Renders window.RADAR (written by main.ts from
// the same board the gate checks), refits both models in the browser from the
// training points in data.js, and verifies the page against the board. No
// network: every number below is computed here or shipped in data.js.
//
// Model, fitted by the program and refitted here:
//   launch value = 10^(a + b*(log10 TVL - 8) + c*clamp(change_7d,-50,150)/100)
//     Huber regression on eligible live-token protocols with a market cap.
//   token odds = logistic(peer rate, log age, log TVL, log chains, change_7d,
//     listed_at missing), ridge-penalised, on all eligible protocols.
//   expected value = launch value x token odds. Rank is by expected value.

(function () {
  'use strict';
  var D = window.RADAR;
  if (!D) {
    document.body.innerHTML = '<p style="padding:40px">No data: run main.ts to write data.js beside this page.</p>';
    return;
  }
  var $ = function (id) { return document.getElementById(id); };
  var V = D.validation, A = D.accounting;

  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
    return '$' + Math.round(n);
  }
  function pct(v) {
    if (v === null || v === undefined) return '—';
    return (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  }
  function pctClass(v) { return v > 0 ? 'up' : v < 0 ? 'down' : ''; }
  function ageText(days) {
    if (days === null || days === undefined) return 'no date';
    if (days < 30) return days + 'd';
    if (days < 365) return Math.round(days / 30) + 'mo';
    return (days / 365).toFixed(1) + 'y';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // ---- browser refit: same Huber + logistic the program ran ----------------
  function solve(A, b) {
    var n = b.length, M = A.map(function (row, i) { return row.concat([b[i]]); }), i, r, j;
    for (i = 0; i < n; i++) {
      var piv = i;
      for (r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[piv][i])) piv = r;
      var tmp = M[i]; M[i] = M[piv]; M[piv] = tmp;
      var d = M[i][i];
      for (j = i; j <= n; j++) M[i][j] /= d;
      for (r = 0; r < n; r++) {
        if (r === i) continue;
        var f = M[r][i];
        for (j = i; j <= n; j++) M[r][j] -= f * M[i][j];
      }
    }
    return M.map(function (row) { return row[n]; });
  }
  function ridge(X, y, wts, lambda) {
    var n = X[0].length, A = [], b = [], i, j, k;
    for (i = 0; i < n; i++) { A.push(new Array(n).fill(0)); b.push(0); }
    for (k = 0; k < X.length; k++) for (i = 0; i < n; i++) {
      b[i] += wts[k] * X[k][i] * y[k];
      for (j = 0; j < n; j++) A[i][j] += wts[k] * X[k][i] * X[k][j];
    }
    for (i = 1; i < n; i++) A[i][i] += lambda;
    return solve(A, b);
  }
  function fitHuber(X, y) {
    var w = ridge(X, y, X.map(function () { return 1; }), 0.5), iter;
    for (iter = 0; iter < 60; iter++) {
      var wts = X.map(function (xi, k) {
        var r = Math.abs(y[k] - xi.reduce(function (s, v, i) { return s + v * w[i]; }, 0));
        return r < 0.5 ? 1 : 0.5 / Math.max(r, 1e-9);
      });
      var next = ridge(X, y, wts, 0.5);
      var move = Math.max.apply(null, next.map(function (v, i) { return Math.abs(v - w[i]); }));
      w = next;
      if (move < 1e-12) break;
    }
    return w;
  }
  function fitLogistic(X, y) {
    var n = X[0].length, w = new Array(n).fill(0), iter, i, j, k;
    for (iter = 0; iter < 100; iter++) {
      var g = new Array(n).fill(0), H = [];
      for (i = 0; i < n; i++) H.push(new Array(n).fill(0));
      for (k = 0; k < X.length; k++) {
        var z = X[k].reduce(function (s, v, t) { return s + v * w[t]; }, 0);
        var pr = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
        for (i = 0; i < n; i++) {
          g[i] += X[k][i] * (y[k] - pr) / X.length;
          for (j = 0; j < n; j++) H[i][j] += X[k][i] * X[k][j] * pr * (1 - pr) / X.length;
        }
      }
      for (i = 1; i < n; i++) { g[i] -= 2 * w[i] / X.length; H[i][i] += 2 / X.length; }
      var step = solve(H, g);
      w = w.map(function (v, t) { return v + step[t]; });
      if (Math.max.apply(null, step.map(Math.abs)) < 1e-10) break;
    }
    return w;
  }
  var refitValue = fitHuber(
    D.train_value.map(function (r) { return [1, r[0], r[1]]; }),
    D.train_value.map(function (r) { return r[2]; }));
  var refitOdds = fitLogistic(
    D.train_odds.map(function (r) { return [1].concat(r.slice(0, 6)); }),
    D.train_odds.map(function (r) { return r[6]; }));
  function maxDiff(a, b) {
    return Math.max.apply(null, a.map(function (v, i) { return Math.abs(v - b[i]); }));
  }
  var refitDiff = Math.max(maxDiff(refitValue, D.value_coef), maxDiff(refitOdds, D.odds_coef));

  // ---- self-checks, recomputed from the rows on this page ------------------
  var checks = [];
  function check(label, ok) { checks.push([label, !!ok]); }
  check('758 accounted: ' + A.ranked + ' ranked + ' + A.already_trading + ' trading + ' +
    A.set_aside + ' set aside = ' + (A.ranked + A.already_trading + A.set_aside),
    A.ranked + A.already_trading + A.set_aside === A.protocols_scanned);
  check('All ' + A.watchlist_size + ' watchlist protocols are ranked',
    D.rows.filter(function (r) { return r.on_watchlist; }).length === A.watchlist_size);
  check('Ranks 1..' + D.rows.length + ', expected value never rises with rank',
    D.rows.every(function (r, i) {
      return r.rank === i + 1 && (i === 0 || D.rows[i - 1].implied_value_usd >= r.implied_value_usd);
    }));
  check('Every row: expected = launch × odds (recomputed here)',
    D.rows.every(function (r) {
      return Math.abs(r.launch_value_usd * r.token_odds_prob - r.implied_value_usd) <=
        Math.max(2, r.implied_value_usd * 0.001);
    }));
  check('Browser refit matches program coefficients (max diff ' + refitDiff.toFixed(4) + ')',
    refitDiff < 0.01);
  check('Verdicts sum to the board: ' + A.verdict_counts.Farm + ' Farm / ' +
    A.verdict_counts.Marginal + ' Marginal / ' + A.verdict_counts.Skip + ' Skip',
    A.verdict_counts.Farm + A.verdict_counts.Marginal + A.verdict_counts.Skip === D.rows.length);

  // ---- header: evidence strip + accounting lanes ---------------------------
  $('snap').innerHTML = 'Snapshot: DefiLlama protocols<br>as of ' + esc(D.as_of) +
    ' · floor ' + money(D.floor_usd) + ' TVL';
  var ev = [
    ['AUC ' + V.odds_auc_10fold.toFixed(3), 'token odds, 10-fold held-out (n=' + V.odds_n +
      '); Brier ' + V.odds_brier_10fold.toFixed(3) + ' vs ' + V.odds_brier_baseline.toFixed(3) + ' base', 'green'],
    ['×' + V.value_walkforward_median_x.toFixed(2) + ' median miss',
      'launch value, walk-forward: train older, test newer (n=' + V.value_walkforward_n +
      '), ' + Math.round(V.value_walkforward_within_2x * 100) + '% within ×2', ''],
    ['×' + V.value_10fold_median_x.toFixed(2) + ' median miss',
      'launch value, pooled 10-fold (n=' + V.value_n + ' live protocols with a market cap)', ''],
    [A.ranked + ' ranked · ' + A.verdict_counts.Farm + ' Farm',
      'every rankable pre-token protocol; browser refit ' +
      (refitDiff < 0.01 ? '✓ matches' : 'differs by ' + refitDiff.toFixed(3)), 'green'],
  ];
  $('evidence').innerHTML = ev.map(function (e) {
    return '<div class="ev"><b class="' + e[2] + '">' + e[0] + '</b><span>' + e[1] + '</span></div>';
  }).join('');
  var total = A.protocols_scanned;
  $('lanes').innerHTML =
    '<div class="lane-bar">' +
    '<div class="lane-ranked" style="width:' + (A.ranked / total * 100) + '%">' + A.ranked + ' ranked pre-token</div>' +
    '<div class="lane-trading" style="width:' + (A.already_trading / total * 100) + '%">' + A.already_trading + ' already trading</div>' +
    '<div class="lane-aside" style="width:' + (A.set_aside / total * 100) + '%">' + A.set_aside + ' set aside</div></div>' +
    '<div class="lane-note">All ' + total + ' snapshot protocols accounted for. Set aside = wrapped / bridged / staked / CEX / versioned / exchange products of a token that already trades — never ranked, never trained on. The ' +
    A.watchlist_size + '-protocol watchlist is inside the ranked lane.</div>';

  // ---- board ---------------------------------------------------------------
  function uniq(list) {
    var seen = {}, out = [];
    list.forEach(function (v) { if (v && !seen[v]) { seen[v] = 1; out.push(v); } });
    return out.sort();
  }
  uniq(D.rows.map(function (r) { return r.category; })).forEach(function (c) {
    $('cat').innerHTML += '<option>' + esc(c) + '</option>';
  });
  uniq(D.rows.reduce(function (acc, r) { return acc.concat(r.chains); }, [])).forEach(function (c) {
    $('chain').innerHTML += '<option>' + esc(c) + '</option>';
  });

  function filteredRows() {
    var q = $('q').value.trim().toLowerCase();
    var cat = $('cat').value, chain = $('chain').value, scope = $('scope').value;
    var rows = D.rows.filter(function (r) {
      if (q && (r.name + ' ' + r.slug).toLowerCase().indexOf(q) < 0) return false;
      if (cat && r.category !== cat) return false;
      if (chain && r.chains.indexOf(chain) < 0) return false;
      if (scope === 'watchlist' && !r.on_watchlist) return false;
      if (scope === 'early' && r.on_watchlist) return false;
      if ((scope === 'Farm' || scope === 'Marginal' || scope === 'Skip') && r.verdict !== scope) return false;
      return true;
    });
    var key = {
      value: function (r) { return -r.implied_value_usd; },
      launch: function (r) { return -r.launch_value_usd; },
      odds: function (r) { return -r.token_odds_prob; },
      tvl: function (r) { return -r.tvl_usd; },
      growth: function (r) { return -(r.change_7d === null ? -999 : r.change_7d); },
      age: function (r) { return -(r.age_days === null ? -1 : r.age_days); },
    }[$('sort').value];
    return rows.sort(function (a, b) { return key(a) - key(b) || a.rank - b.rank; });
  }

  function renderBoard() {
    var rows = filteredRows();
    $('count').textContent = rows.length + ' of ' + D.rows.length + ' ranked protocols shown';
    $('rows').innerHTML = rows.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '">' +
        '<td>' + r.rank + '</td>' +
        '<td class="proto"><b>' + esc(r.name) + '</b>' +
          (r.on_watchlist ? '<span class="watch">Watchlist</span>' : '') +
          '<small>' + esc(r.slug) + ' · ' + esc(r.chains.slice(0, 2).join(', ')) +
          (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + '</small></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num ' + pctClass(r.change_7d) + '">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + ageText(r.age_days) + '</td>' +
        '<td class="num">' + money(r.launch_value_usd) + '</td>' +
        '<td class="num"><span class="oddsbar"><i style="width:' +
          Math.round(r.token_odds_prob * 100) + '%"></i></span>' +
          Math.round(r.token_odds_prob * 100) + '%</td>' +
        '<td class="num val">' + money(r.implied_value_usd) + '</td>' +
        '<td><span class="pill pill-' + r.verdict + '">' + r.verdict + '</span></td></tr>';
    }).join('');
  }

  // ---- detail: the receipt -------------------------------------------------
  function parseStep(s) {
    var m = s.match(/^(.*) Cost: (.*)\. Time: (.*)\.$/);
    return m ? { text: m[1], cost: m[2], time: m[3] } : { text: s, cost: '', time: '' };
  }
  function showDetail(slug) {
    var r = D.rows.filter(function (x) { return x.slug === slug; })[0];
    if (!r) return;
    $('detail').hidden = false;
    document.body.classList.add('detail-mode');
    $('d-name').textContent = '#' + r.rank + ' ' + r.name;
    $('d-meta').textContent = r.slug + ' · ' + (r.category || 'Uncategorised') + ' · ' +
      r.chains.join(', ') + ' · TVL ' + money(r.tvl_usd) + ' · 7d ' + pct(r.change_7d) +
      ' · tracked ' + ageText(r.age_days) + ' · records no token' +
      (r.on_watchlist ? ' · on the watchlist' : '');
    var vc = D.value_coef, oc = D.odds_coef;
    $('d-model').innerHTML =
      '<table class="receipt">' +
      '<tr><td class="k">Launch value — size curve 10^(' + vc[0].toFixed(2) + ' + ' +
        vc[1].toFixed(2) + '·(log₁₀TVL−8) + ' + vc[2].toFixed(2) + '·7d)</td>' +
        '<td class="v">' + money(r.launch_value_usd) + '</td></tr>' +
      '<tr><td class="k">Token odds — logistic(peer ' + Math.round(r.peer_rate * 100) +
        '%, age, TVL, chains, 7d' + (r.age_days === null ? ', no listed date' : '') + ')</td>' +
        '<td class="v">× ' + r.token_odds_prob.toFixed(2) + ' (' +
        Math.round(r.token_odds_prob * 100) + '%)</td></tr>' +
      '<tr class="total"><td>Expected value</td><td class="v">' +
        money(r.implied_value_usd) + '</td></tr></table>' +
      '<div class="rangebar"><i style="left:8%;width:84%"></i></div>' +
      '<div class="range-labels"><span>' + money(r.range_low_usd) + '</span>' +
      '<span>80% held-out range (÷/× ' + V.range_factor_80.toFixed(1) + ')</span>' +
      '<span>' + money(r.range_high_usd) + '</span></div>' +
      '<p class="note">Odds coefficients [' + oc.map(function (v) { return v.toFixed(2); }).join(', ') +
      '] for [intercept, peer, log age, log TVL, log chains, 7d, no date]. ' +
      'The range is wide because launch values are: the walk-forward median miss is ×' +
      V.value_walkforward_median_x.toFixed(2) + '.</p>';
    $('d-verdict').innerHTML = '<b>Verdict: ' + r.verdict + '</b> — farm with $' + r.capital_usd +
      ' for ' + r.hold_days + ' days; about $' + r.farm_gas_usd + ' of gas and ' + r.farm_minutes +
      ' active minutes. An airdrop must be worth at least $' + r.breakeven_usd +
      ' to cover gas and time at $15/hour — that is ' +
      (r.required_bps < 1 ? r.required_bps.toFixed(2) : r.required_bps.toFixed(1)) +
      ' bps of the expected value. Farm needs ≥$10M expected, ≥35% odds, 7d ≥ −15%; ' +
      'Marginal needs ≥$2M.';
    $('d-steps').innerHTML = r.farm_steps.map(function (s) {
      var p = parseStep(s);
      return '<li>' + esc(p.text) + '<span class="meta">' +
        '<span class="chip">Cost <b>' + esc(p.cost) + '</b></span>' +
        '<span class="chip">Time <b>' + esc(p.time) + '</b></span></span></li>';
    }).join('');
    document.querySelectorAll('#rows tr').forEach(function (tr) {
      tr.classList.toggle('sel', tr.getAttribute('data-slug') === slug);
    });
    window.scrollTo(0, 0);
  }
  $('rows').addEventListener('click', function (e) {
    var tr = e.target.closest('tr[data-slug]');
    if (tr) { showDetail(tr.getAttribute('data-slug')); setHash(); }
  });
  $('d-close').addEventListener('click', function () {
    $('detail').hidden = true;
    document.body.classList.remove('detail-mode');
    document.querySelectorAll('#rows tr.sel').forEach(function (tr) { tr.classList.remove('sel'); });
    setHash();
  });

  // ---- method, live table, category peers ----------------------------------
  var vc = D.value_coef, oc = D.odds_coef;
  $('formula').innerHTML =
    '<p><b>Launch value</b> = <code>10^(' + vc[0].toFixed(3) + ' + ' + vc[1].toFixed(3) +
    '·(log₁₀TVL − 8) + ' + vc[2].toFixed(3) + '·clamp(7d, −50%, +150%))</code> — Huber regression ' +
    '(δ=0.5 dex) on the ' + V.value_n + ' eligible live-token protocols with a market cap. ' +
    'The exponent ' + vc[1].toFixed(2) + ' &lt; 1 is the point: 100× the TVL is worth far less than 100× the launch. ' +
    'Category offsets were tested and rejected — they worsened both held-out checks.</p>' +
    '<p><b>Token odds</b> = <code>logistic(' + oc.map(function (v) { return v.toFixed(2); }).join(' + ') +
    ')</code> over [intercept, peer rate, log age, log TVL, log chains, 7d, listed_at missing], ' +
    'ridge-fitted on ' + V.odds_n + ' eligible protocols. Peer rate is the category token share ' +
    'shrunk to the global rate (prior 5). No protocol name is ever special-cased.</p>' +
    '<p><b>Expected value</b> = launch value × token odds. <b>Held out:</b> odds AUC ' +
    V.odds_auc_10fold.toFixed(3) + ' / Brier ' + V.odds_brier_10fold.toFixed(3) + ' (10-fold, n=' +
    V.odds_n + '); value median miss ×' + V.value_walkforward_median_x.toFixed(2) +
    ' walk-forward (n=' + V.value_walkforward_n + '), ×' + V.value_10fold_median_x.toFixed(2) +
    ' pooled 10-fold (n=' + V.value_n + ').</p>';
  $('checks').innerHTML = checks.map(function (c) {
    return '<div class="check"><b>' + (c[1] ? '✓' : '✗') + '</b> ' + esc(c[0]) + '</div>';
  }).join('');

  $('live-rows').innerHTML = D.live.map(function (p) {
    return '<tr><td class="proto"><b>' + esc(p.name) + '</b><small>' + esc(p.slug) + '</small></td>' +
      '<td>' + esc(p.category || '—') + '</td>' +
      '<td>' + esc(p.chains.slice(0, 2).join(', ')) + (p.chains.length > 2 ? ' +' + (p.chains.length - 2) : '') + '</td>' +
      '<td class="num">' + money(p.tvl_usd) + '</td>' +
      '<td class="num">' + (p.mcap_usd ? money(p.mcap_usd) : '—') + '</td>' +
      '<td class="num">' + (p.mcap_usd ? (p.mcap_usd / p.tvl_usd).toFixed(3) : '—') + '</td>' +
      '<td class="num ' + pctClass(p.change_7d) + '">' + pct(p.change_7d) + '</td></tr>';
  }).join('');
  $('mult-rows').innerHTML = D.category_multiples.map(function (m) {
    return '<tr><td>' + esc(m.category) + '</td>' +
      '<td class="num">' + m.total + '</td>' +
      '<td class="num">' + m.live + '</td>' +
      '<td class="num">' + Math.round(m.token_rate * 100) + '%</td>' +
      '<td class="num">' + m.sample + '</td>' +
      '<td class="num">' + (m.raw_median === null ? '—' : m.raw_median.toFixed(3)) + '</td></tr>';
  }).join('');
  $('foot').textContent = 'Token Radar · model ' + D.model_version + ' · DefiLlama snapshot ' +
    D.as_of + ' · ' + D.rows.length + ' pre-token protocols ranked by expected value · ' +
    'board TVL ' + money(A.board_tvl_usd) + ' · board expected value ' + money(A.board_implied_usd) +
    ' · built by an AI agent, checked against the sealed snapshot.';

  // ---- hash routing (shareable views + screenshots) ------------------------
  function setHash() {
    var parts = [];
    if (!$('detail').hidden) {
      var sel = document.querySelector('#rows tr.sel');
      if (sel) parts.push('detail=' + sel.getAttribute('data-slug'));
    }
    if ($('scope').value !== 'all') parts.push('scope=' + $('scope').value);
    if ($('sort').value !== 'value') parts.push('sort=' + $('sort').value);
    if ($('cat').value) parts.push('cat=' + encodeURIComponent($('cat').value));
    history.replaceState(null, '', parts.length ? '#' + parts.join('&') : location.pathname);
  }
  function readHash() {
    var h = location.hash.replace(/^#/, '');
    if (!h) return;
    var detail = null;
    h.split('&').forEach(function (kv) {
      var p = kv.split('='), k = p[0], v = decodeURIComponent(p.slice(1).join('='));
      if (k === 'detail') detail = v;
      if (k === 'scope') $('scope').value = v;
      if (k === 'sort') $('sort').value = v;
      if (k === 'cat') $('cat').value = v;
    });
    renderBoard();
    if (detail) showDetail(detail);
  }
  ['q', 'cat', 'chain', 'scope', 'sort'].forEach(function (id) {
    $(id).addEventListener('input', function () { renderBoard(); setHash(); });
    $(id).addEventListener('change', function () { renderBoard(); setHash(); });
  });
  renderBoard();
  readHash();
})();
