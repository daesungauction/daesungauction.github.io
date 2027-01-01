/* 수도권 급매 빌라 대시보드 — 순수 JS (빌드 없음) */
(function () {
  'use strict';

  var DATA_URL = 'data/listings.json';
  var LS_FAV = 'villaDeals:favorites:v1';
  var LS_HIDDEN = 'villaDeals:hidden:v1';
  var BOOKMARKLET_PATH = 'bookmarklet/villa_filter_v2.js';
  var LOADER_CODE = "javascript:(()=>{const s=document.createElement('script');s.src='https://daesungauction.github.io/villa-deals/bookmarklet/villa_filter_v2.js?t='+Date.now();document.body.appendChild(s);})();";

  var data = null;          // listings.json
  var favs = loadSet(LS_FAV);
  var hidden = loadSet(LS_HIDDEN);

  var state = {
    tab: 'listings',
    sido: '전체',
    sigungu: '전체',
    ratio: 'all',       // all | 110 | 100 | 90
    violation: 'all',   // all | no | yes
    price: 'all',       // all | 100 | 120 | 150
    query: '',
    sort: 'ratio',      // ratio | price | checked
    showHidden: false,
    showAllScans: false
  };

  // ── 유틸 ─────────────────────────────────────────────
  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function loadSet(key) {
    try {
      var raw = localStorage.getItem(key);
      var arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch (e) { return new Set(); }
  }
  function saveSet(key, set) {
    try { localStorage.setItem(key, JSON.stringify(Array.from(set))); } catch (e) {}
  }

  function formatWon(won) {
    if (won == null || isNaN(won)) return '–';
    won = Math.round(Number(won));
    var eok = Math.floor(won / 100000000);
    var man = Math.round((won % 100000000) / 10000);
    if (eok > 0 && man > 0) return eok + '억 ' + man.toLocaleString('ko-KR') + '만';
    if (eok > 0) return eok + '억';
    return man.toLocaleString('ko-KR') + '만';
  }

  function fmtDateTime(iso) {
    if (!iso) return '–';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    // 항상 한국 시간(KST)으로 표시
    var parts = new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(d).reduce(function (acc, p) { acc[p.type] = p.value; return acc; }, {});
    return parts.year + '.' + parts.month + '.' + parts.day + ' ' + parts.hour + ':' + parts.minute;
  }

  function fmtDate(ymd) {
    if (!ymd) return '–';
    return String(ymd).replace(/-/g, '.');
  }

  function fmtPct(r) {
    if (r == null || isNaN(r)) return '–';
    return (Math.round(Number(r) * 10) / 10).toFixed(1).replace(/\.0$/, '') + '%';
  }

  function tierOf(ratioPct) {
    if (ratioPct == null) return 'tier-borderline';
    if (ratioPct <= 90) return 'tier-90';
    if (ratioPct <= 100) return 'tier-100';
    if (ratioPct <= 110) return 'tier-110';
    return 'tier-borderline';
  }

  function verdictText(l) {
    if (l.verdict === 'borderline') return '경계선 통과';
    if (l.ratioPct <= 90) return '90% 이하 통과';
    if (l.ratioPct <= 100) return '100% 이하 통과';
    return '110% 이하 통과';
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  function copyText(text, okMsg) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus(); ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      if (ok) toast(okMsg); else toast('복사에 실패했어요. 직접 선택해 복사해 주세요.');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, fallback);
    } else fallback();
  }

  // ── 탭 ───────────────────────────────────────────────
  function setTab(tab) {
    state.tab = tab;
    var tabs = ['listings', 'favs', 'bookmarklet', 'log'];
    tabs.forEach(function (t) {
      var btn = $('tab-btn-' + t);
      var panel = $('tab-' + t);
      var on = (t === tab);
      if (btn) {
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      }
      if (panel) panel.hidden = !on;
    });
    if (tab === 'favs') renderFavs();
    if (tab === 'bookmarklet') initBookmarklet();
    if (tab === 'log') renderLog();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  // ── 헤더/요약 ─────────────────────────────────────────
  function renderMeta() {
    var m = data.meta || {};
    var listings = data.listings || [];
    var scans = data.scans || [];
    var excluded = data.excluded || [];

    var strict = listings.filter(function (l) { return l.ratioPct != null && l.ratioPct <= 110; }).length;
    var border = listings.length - strict;

    $('meta-last-scan').textContent = (m.lastScanRound || '–') + ' 회차';
    $('meta-updated').textContent = fmtDateTime(m.updatedAt);
    $('stat-total').textContent = listings.length + '건';
    $('stat-borderline').textContent = border + '건';
    $('stat-excluded').textContent = excluded.length + '건';
    $('stat-scans').textContent = scans.length + '회';
    $('footer-updated').textContent = '최근 업데이트 ' + fmtDateTime(m.updatedAt) + ' (KST)';

    var note = $('count-note');
    if (listings.length === 0) {
      note.textContent = '현재 공시가 110% 이하로 통과한 매물이 없습니다. 새 통과 매물이 나오면 이 화면에 올라옵니다.';
    } else if (border > 0) {
      note.textContent = '통과 매물 ' + listings.length + '건 중 엄격 기준(공시가 110% 이하) ' + strict + '건 · 경계선(110% 초과) ' + border + '건을 함께 표시합니다.';
    } else {
      note.textContent = '공시가 110% 이하로 실조회 통과한 매물 ' + listings.length + '건입니다.';
    }
    document.title = '수도권 급매 빌라 (' + listings.length + '건) | 호가 1.5억 이하 · 공시가 110% 이하';
  }

  // ── 필터 UI ──────────────────────────────────────────
  var SIDO_LIST = ['전체', '서울', '경기', '인천'];

  function countsBy(fn) {
    var out = {};
    (data.listings || []).forEach(function (l) {
      var k = fn(l);
      out[k] = (out[k] || 0) + 1;
    });
    return out;
  }

  function buildChip(container, opt) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip' + (opt.active ? ' active' : '') + (opt.count === 0 ? ' is-zero' : '');
    b.dataset.value = String(opt.value);
    b.innerHTML = esc(opt.label) + (opt.count != null ? ' <span class="c">' + opt.count + '</span>' : '');
    if (opt.title) b.title = opt.title;
    container.appendChild(b);
    return b;
  }

  function renderFilterControls() {
    var listings = data.listings || [];

    // 지역(시도)
    var sidoCounts = countsBy(function (l) { return l.sido; });
    var sidoBox = $('filter-sido');
    sidoBox.innerHTML = '';
    SIDO_LIST.forEach(function (s) {
      var c = s === '전체' ? listings.length : (sidoCounts[s] || 0);
      buildChip(sidoBox, { value: s, label: s, count: c, active: state.sido === s });
    });

    // 세부 구
    var sel = $('filter-sigungu');
    var sigunguCounts = countsBy(function (l) { return l.sigungu || ''; });
    var guList = Object.keys(sigunguCounts).filter(function (g) { return g; }).sort();
    if (state.sido !== '전체') {
      var allowed = {};
      listings.filter(function (l) { return l.sido === state.sido; }).forEach(function (l) { allowed[l.sigungu] = 1; });
      guList = guList.filter(function (g) { return allowed[g]; });
    }
    sel.innerHTML = '';
    var allOpt = document.createElement('option');
    allOpt.value = '전체'; allOpt.textContent = '세부 구 · 전체';
    sel.appendChild(allOpt);
    guList.forEach(function (g) {
      var o = document.createElement('option');
      o.value = g; o.textContent = g + ' (' + (sigunguCounts[g] || 0) + ')';
      sel.appendChild(o);
    });
    if (state.sigungu !== '전체' && guList.indexOf(state.sigungu) < 0) state.sigungu = '전체';
    sel.value = state.sigungu;

    // 공시가 대비율
    var ratioBox = $('filter-ratio');
    ratioBox.innerHTML = '';
    [
      { v: 'all', label: '전체', n: function (l) { return true; }, t: '통과 매물 전체 (경계선 포함)' },
      { v: '110', label: '≤110%', n: function (l) { return l.ratioPct != null && l.ratioPct <= 110; } },
      { v: '100', label: '≤100%', n: function (l) { return l.ratioPct != null && l.ratioPct <= 100; } },
      { v: '90', label: '≤90%', n: function (l) { return l.ratioPct != null && l.ratioPct <= 90; } }
    ].forEach(function (o) {
      buildChip(ratioBox, { value: o.v, label: o.label, active: state.ratio === o.v, title: o.t, count: listings.filter(o.n).length });
    });

    // 위반건축물
    var violBox = $('filter-violation');
    violBox.innerHTML = '';
    [
      { v: 'all', label: '전체', n: function () { return true; } },
      { v: 'no', label: '비해당만', n: function (l) { return !l.violation; } },
      { v: 'yes', label: '해당만', n: function (l) { return !!l.violation; } }
    ].forEach(function (o) {
      buildChip(violBox, { value: o.v, label: o.label, active: state.violation === o.v, count: listings.filter(o.n).length });
    });

    // 호가 상한
    var priceBox = $('filter-price');
    priceBox.innerHTML = '';
    [
      { v: 'all', label: '전체', n: function () { return true; } },
      { v: '100', label: '1억 이하', n: function (l) { return l.price <= 100000000; } },
      { v: '120', label: '1.2억 이하', n: function (l) { return l.price <= 120000000; } },
      { v: '150', label: '1.5억 이하', n: function (l) { return l.price <= 150000000; } }
    ].forEach(function (o) {
      buildChip(priceBox, { value: o.v, label: o.label, active: state.price === o.v, count: listings.filter(o.n).length });
    });

    $('filter-query').value = state.query;
    $('filter-sort').value = state.sort;
    $('toggle-show-hidden').checked = state.showHidden;
    $('hidden-count').textContent = String(hidden.size);
  }

  // ── 필터/정렬 ────────────────────────────────────────
  function matchesFilters(l) {
    if (!state.showHidden && hidden.has(String(l.id))) return false;
    if (state.sido !== '전체' && l.sido !== state.sido) return false;
    if (state.sigungu !== '전체' && l.sigungu !== state.sigungu) return false;
    if (state.ratio !== 'all') {
      if (l.ratioPct == null || l.ratioPct > Number(state.ratio)) return false;
    }
    if (state.violation === 'no' && l.violation) return false;
    if (state.violation === 'yes' && !l.violation) return false;
    if (state.price !== 'all' && !(l.price <= Number(state.price) * 1000000)) return false;
    var q = state.query.trim().toLowerCase().replace(/\s+/g, '');
    if (q) {
      var hay = [l.name, l.address, l.dong, l.sigungu, l.sido, l.articleNo, l.id, l.memo, l.gongsiHo]
        .join(' ').toLowerCase().replace(/\s+/g, '');
      if (hay.indexOf(q) < 0) return false;
    }
    return true;
  }

  function sortListings(list) {
    var arr = list.slice();
    if (state.sort === 'price') {
      arr.sort(function (a, b) { return (a.price || 0) - (b.price || 0); });
    } else if (state.sort === 'checked') {
      arr.sort(function (a, b) {
        var d = String(b.checkedAt || '').localeCompare(String(a.checkedAt || ''));
        if (d !== 0) return d;
        return (a.ratioPct || 999) - (b.ratioPct || 999);
      });
    } else {
      arr.sort(function (a, b) {
        var ra = a.ratioPct == null ? 9999 : a.ratioPct;
        var rb = b.ratioPct == null ? 9999 : b.ratioPct;
        if (ra !== rb) return ra - rb;
        return (a.price || 0) - (b.price || 0);
      });
    }
    return arr;
  }

  function resetFilters() {
    state.sido = '전체'; state.sigungu = '전체';
    state.ratio = 'all'; state.violation = 'all'; state.price = 'all';
    state.query = ''; state.sort = 'ratio'; state.showHidden = false;
    renderFilterControls();
    renderListings();
  }

  // ── 매물 카드 ────────────────────────────────────────
  function listingCard(l, opts) {
    opts = opts || {};
    var isHidden = hidden.has(String(l.id));
    var isFav = favs.has(String(l.id));
    var tier = tierOf(l.ratioPct);
    var isBorder = l.verdict === 'borderline' || (l.ratioPct != null && l.ratioPct > 110);

    var badges = [];
    if (l.violation) {
      var vNote = String(l.violationNote || '').trim();
      if (vNote && vNote.indexOf('위반건축물') < 0) vNote = '위반건축물 ' + vNote;
      badges.push('<span class="tag tag-violation">⚠ ' + esc(vNote || '위반건축물 해당') + '</span>');
    } else if (l.violation === false) {
      badges.push('<span class="tag">위반건축물 해당 없음</span>');
    }
    if (l.propertyType) badges.push('<span class="tag">' + esc(l.propertyType) + '</span>');
    if (l.builtDate) {
      var bd = String(l.builtDate).split('-');
      if (bd.length >= 2) badges.push('<span class="tag">' + esc(bd[0] + '.' + bd[1]) + ' 준공</span>');
    }
    if (l.agent) badges.push('<span class="tag">' + esc(l.agent) + '</span>');

    var meta = [];
    if (l.exclusiveArea != null) meta.push('<span><span class="k">전용</span> ' + esc(l.exclusiveArea) + '㎡</span>');
    if (l.supplyArea != null) meta.push('<span><span class="k">공급</span> ' + esc(l.supplyArea) + '㎡</span>');
    if (l.floor) meta.push('<span><span class="k">층</span> ' + esc(l.floor) + '</span>');
    if (l.orientation) meta.push('<span><span class="k">향</span> ' + esc(l.orientation) + '</span>');
    if (l.checkedAt) meta.push('<span><span class="k">확인일</span> ' + esc(fmtDate(l.checkedAt)) + '</span>');
    if (l.scanRound) meta.push('<span><span class="k">확인 회차</span> ' + esc(l.scanRound) + '</span>');

    var naver = l.articleNo
      ? '<a class="link-naver" href="https://fin.land.naver.com/articles/' + encodeURIComponent(l.articleNo) + '" target="_blank" rel="noopener noreferrer">네이버부동산 보기 ↗</a>'
      : '';

    var favBtn = opts.mode === 'fav'
      ? '<button type="button" class="icon-btn on" data-act="fav" data-id="' + esc(l.id) + '">★ 찜 해제</button>'
      : '<button type="button" class="icon-btn' + (isFav ? ' on' : '') + '" data-act="fav" data-id="' + esc(l.id) + '" aria-pressed="' + (isFav ? 'true' : 'false') + '">' + (isFav ? '★ 찜함' : '☆ 찜') + '</button>';

    var hideBtn = opts.mode === 'fav' ? '' :
      '<button type="button" class="icon-btn' + (isHidden ? ' on-hidden' : '') + '" data-act="hide" data-id="' + esc(l.id) + '">' + (isHidden ? '숨김 해제' : '숨김') + '</button>';

    var hiddenFlag = (isHidden && opts.mode !== 'fav') ? '<span class="tag">숨긴 매물</span>' : '';

    return '' +
      '<article class="listing' + (isBorder ? ' is-borderline' : '') + (isHidden && opts.mode !== 'fav' ? ' is-hidden-item' : '') + '" data-id="' + esc(l.id) + '">' +
        '<div class="listing-top">' +
          '<span class="loc">' + esc([l.sido, l.sigungu].filter(Boolean).join(' ')) + (l.dong ? ' · ' + esc(l.dong) : '') + '</span>' +
          '<div class="listing-actions">' + favBtn + hideBtn + '</div>' +
        '</div>' +
        '<h3 class="listing-name">' + esc(l.name || '') + '</h3>' +
        (l.address ? '<p class="listing-addr">' + esc(l.address) + '</p>' : '') +
        '<div class="price-row">' +
          '<div class="price-box"><span class="k">호가</span><span class="v">' + esc(formatWon(l.price)) + '</span></div>' +
          '<div class="price-box"><span class="k">' + esc(l.gongsiYear || '2026.1.1') + ' 공시가</span><span class="v">' + esc(formatWon(l.gongsiPrice)) + '</span>' +
            (l.gongsiBasis ? '<span class="sub">' + esc(l.gongsiBasis) + '</span>' : '') + '</div>' +
          '<div class="ratio-box ' + tier + '"><span class="r">' + esc(fmtPct(l.ratioPct)) + '</span><span class="rt">' + esc(verdictText(l)) + '</span></div>' +
        '</div>' +
        (l.verdictNote ? '<p class="verdict-note">' + esc(l.verdictNote) + '</p>' : '') +
        (badges.length || hiddenFlag ? '<div class="badges">' + badges.join('') + hiddenFlag + '</div>' : '') +
        (meta.length ? '<div class="listing-meta">' + meta.join('') + '</div>' : '') +
        (l.memo ? '<p class="listing-memo">' + esc(l.memo) + '</p>' : '') +
        '<div class="listing-bottom">' +
          '<span class="article-no">' + (l.articleNo ? '매물번호 ' + esc(l.articleNo) : '') + '</span>' +
          naver +
        '</div>' +
      '</article>';
  }

  function renderListings() {
    var box = $('listing-list');
    var all = data.listings || [];
    var filtered = sortListings(all.filter(matchesFilters));
    var hiddenInData = all.filter(function (l) { return hidden.has(String(l.id)); }).length;
    $('hidden-count').textContent = String(hiddenInData);

    var countEl = $('result-count');
    var strict = all.filter(function (l) { return l.ratioPct != null && l.ratioPct <= 110; }).length;
    var borderCount = all.length - strict;

    if (all.length === 0) {
      countEl.innerHTML = '<b>0건</b> — 공시가 110% 이하로 실조회 통과한 매물이 아직 없습니다.';
      box.innerHTML = '' +
        '<div class="empty">' +
          '<h3>아직 통과한 매물이 없습니다</h3>' +
          '<p>매일 09:10 · 21:10 회차에서 공시가 110% 이하로 실조회 통과한 물건이 나오면 여기에 표시됩니다.<br>지금까지의 확인 내역은 <strong>점검 로그</strong> 탭에서 볼 수 있어요.</p>' +
          '<button type="button" class="btn btn-primary" data-act="goto" data-goto="log">점검 로그 보기</button>' +
        '</div>';
      bindListEvents();
      return;
    }

    var hiddenShown = state.showHidden ? filtered.filter(function (l) { return hidden.has(String(l.id)); }).length : 0;
    var visibleCount = filtered.length - hiddenShown;
    var hiddenNote = '';
    if (!state.showHidden && hiddenInData > 0) hiddenNote = ' · 숨긴 매물 ' + hiddenInData + '건 제외';
    var borderNote = '';
    if (borderCount > 0 && state.ratio === 'all') borderNote = ' · <span class="warn">경계선 ' + borderCount + '건 포함</span>';
    countEl.innerHTML = '조건에 맞는 매물 <b>' + filtered.length + '건</b>' + (state.showHidden && hiddenShown ? ' (숨긴 매물 ' + hiddenShown + '건 포함)' : '') + hiddenNote + borderNote;

    if (filtered.length === 0) {
      var msg = '선택한 조건에 맞는 매물이 없습니다.';
      var extra = '';
      if (state.ratio !== 'all' && borderCount > 0) {
        extra = '<br>엄격 기준(≤' + esc(state.ratio) + '%)에는 해당하지 않아요. 경계선 ' + borderCount + '건(' + esc(fmtPct(Math.max.apply(null, all.map(function (l) { return l.ratioPct || 0; })))) + ')은 대비율 <strong>전체</strong>에서 볼 수 있습니다.';
      } else if (hiddenInData > 0 && !state.showHidden) {
        extra = '<br>숨긴 매물 ' + hiddenInData + '건이 제외돼 있습니다. ‘숨긴 매물 보기’를 켜 보세요.';
      }
      box.innerHTML = '' +
        '<div class="empty">' +
          '<h3>조건에 맞는 매물이 없습니다</h3>' +
          '<p>' + msg + extra + '</p>' +
          '<button type="button" class="btn btn-primary" data-act="reset">필터 초기화</button>' +
        '</div>';
      bindListEvents();
      return;
    }

    box.innerHTML = filtered.map(function (l) { return listingCard(l, { mode: 'list' }); }).join('');
    bindListEvents();
    void visibleCount;
  }

  function bindListEvents() {
    var box = $('listing-list');
    if (!box || box.dataset.bound === '1') return;
    box.dataset.bound = '1';
    box.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var act = btn.getAttribute('data-act');
      if (act === 'reset') {
        resetFilters();
        return;
      }
      var id = btn.getAttribute('data-id');
      if (act === 'fav') {
        if (favs.has(id)) { favs.delete(id); toast('찜을 해제했어요.'); }
        else { favs.add(id); toast('찜한 매물에 담았어요.'); }
        saveSet(LS_FAV, favs);
        updateFavCount();
        renderListings();
        if (state.tab === 'favs') renderFavs();
      } else if (act === 'hide') {
        if (hidden.has(id)) { hidden.delete(id); toast('숨김을 해제했어요.'); }
        else { hidden.add(id); toast('숨겼어요. ‘숨긴 매물 보기’에서 다시 볼 수 있어요.'); }
        saveSet(LS_HIDDEN, hidden);
        renderListings();
      } else if (act === 'goto') {
        setTab(btn.getAttribute('data-goto'));
      }
    });
    var gotoLog = $('result-count');
    if (gotoLog && gotoLog.dataset.boundGoto !== '1') {
      gotoLog.dataset.boundGoto = '1';
      gotoLog.addEventListener('click', function (e) {
        var b = e.target.closest('[data-goto]');
        if (b) setTab(b.getAttribute('data-goto'));
      });
    }
  }

  function updateFavCount() {
    var n = Array.from(favs).filter(function (id) {
      return (data.listings || []).some(function (l) { return String(l.id) === id; });
    }).length;
    $('fav-count').textContent = String(n);
  }

  // ── 찜한 매물 탭 ──────────────────────────────────────
  function renderFavs() {
    var box = $('fav-list');
    var line = $('fav-count-line');
    if (!data) return;
    var favList = (data.listings || []).filter(function (l) { return favs.has(String(l.id)); });
    if (favList.length === 0) {
      line.innerHTML = '찜한 매물 <b>0건</b>';
      box.innerHTML = '' +
        '<div class="empty">' +
          '<h3>찜한 매물이 없습니다</h3>' +
          '<p><strong>통과 매물</strong> 탭의 매물 카드에서 <strong>☆ 찜</strong> 버튼을 누르면 여기에 모여요.<br>이 브라우저에만 저장됩니다(localStorage).</p>' +
          '<button type="button" class="btn btn-primary" data-act="goto" data-goto="listings">통과 매물 보기</button>' +
        '</div>';
    } else {
      line.innerHTML = '찜한 매물 <b>' + favList.length + '건</b>';
      box.innerHTML = favList.map(function (l) { return listingCard(l, { mode: 'fav' }); }).join('');
    }
    if (box.dataset.bound !== '1') {
      box.dataset.bound = '1';
      box.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-act]');
        if (!btn) return;
        var act = btn.getAttribute('data-act');
        if (act === 'goto') { setTab(btn.getAttribute('data-goto')); return; }
        if (act === 'fav') {
          var id = btn.getAttribute('data-id');
          favs.delete(id);
          saveSet(LS_FAV, favs);
          updateFavCount();
          renderFavs();
          toast('찜을 해제했어요.');
        }
      });
    }
  }

  // ── 점검 로그 탭 ──────────────────────────────────────
  function renderLog() {
    if (!data) return;
    var m = data.meta || {};
    var scans = data.scans || [];
    var excluded = data.excluded || [];
    var listings = data.listings || [];

    var near = excluded.filter(function (e) {
      return e.ratioPct != null && e.ratioPct > 110 && e.ratioPct <= 120;
    }).sort(function (a, b) { return a.ratioPct - b.ratioPct; });

    var latest = scans[0];
    var summary = $('log-summary');
    var totalLooked = scans.reduce(function (s, x) { return s + (x.lookedUpCount || 0); }, 0);
    summary.innerHTML = '' +
      '<p class="log-lead">최근 점검 ' + esc(m.lastScanRound || '–') + ' 회차 · 총 ' + scans.length + '회 점검 기록</p>' +
      (latest ? '<p class="log-latest"><strong>최신 회차 결과</strong> · ' + esc(latest.conclusion || '') + '</p>' : '') +
      '<ul class="log-list">' +
        '<li>지금까지 공시가 실조회로 <strong>통과 매물 ' + listings.length + '건</strong>(엄격 110% 이하 0건 · 경계선 110.1% 1건), <strong>110% 초과 제외 ' + excluded.length + '건</strong>(추정·공동주택 아님 포함).</li>' +
        '<li>점검 방식: 매일 <strong>09:10 · 21:10</strong>에 네이버부동산 수도권 빌라/연립 매매(호가 1천만~1억5천만)의 신규·하락 매물을 확인하고, 국토교통부 2026.1.1 공동주택 공시가격을 실조회해 <strong>호가 ≤ 공시가의 110%</strong>만 통과시킵니다.</li>' +
        '<li>2026-12-14 · 12-17 초기 실사에서도 통과 0건(서울 빌라 공시가 대조 16건, 원앙빌라 185% · 한성하이츠 155% 등).</li>' +
        '<li>스캔 지역은 아직 넓지 않습니다 — 서울 은평·관악·노원·도봉·금천, 인천 부평·서구·미추홀, 경기 부천 일부 위주입니다.</li>' +
      '</ul>';

    var scanList = $('scan-list');
    var shown = state.showAllScans ? scans : scans.slice(0, 8);
    scanList.innerHTML = shown.map(scanCard).join('');
    var moreBtn = $('btn-more-scans');
    moreBtn.textContent = state.showAllScans ? '최근 회차만 보기' : '전체 회차 보기 (' + scans.length + '회)';
    moreBtn.style.display = scans.length > 8 ? '' : 'none';

    $('near-list').innerHTML = near.length
      ? near.map(function (e) { return excludedCard(e, 'near'); }).join('')
      : '<div class="empty"><h3>근접 제외 이력이 없습니다</h3><p>공시가 실조회 결과 110~120%에 걸린 매물이 아직 없습니다.</p></div>';

    $('excluded-count').textContent = String(excluded.length);
    $('excluded-list').innerHTML = excluded.map(function (e) { return excludedCard(e, 'all'); }).join('');
    void totalLooked;
  }

  function scanCard(s) {
    var statusLabel = s.status === 'timeout' ? '타임아웃 · 시간 초과' : '점검 완료';
    var statusClass = s.status === 'timeout' ? 'timeout' : 'done';
    function num(v) { return (v == null) ? '–' : String(v); }
    var nums = '' +
      '<span class="snum">신규 <b>' + num(s.newCount) + '</b></span>' +
      '<span class="snum">공시가 실조회 <b>' + num(s.lookedUpCount) + '</b></span>' +
      '<span class="snum ' + (s.passedCount > 0 ? 'pass-hit' : 'pass-zero') + '">통과 <b>' + num(s.passedCount) + '</b></span>' +
      (s.borderlineCount > 0 ? '<span class="snum borderline-hit">경계선 <b>' + num(s.borderlineCount) + '</b></span>' : '');
    return '' +
      '<article class="scan">' +
        '<div class="scan-head">' +
          '<span class="scan-date">' + esc(s.date) + ' ' + esc(s.slot) + ' 회차</span>' +
          '<span class="scan-status ' + statusClass + '">' + statusLabel + '</span>' +
          (s.executed ? '<span class="scan-exec">' + esc(s.executed) + ' 실행</span>' : '') +
        '</div>' +
        '<div class="scan-nums">' + nums + '</div>' +
        (s.coverage ? '<p class="scan-line"><span class="k">확인 범위</span>' + esc(s.coverage) + '</p>' : '') +
        (s.conclusion ? '<p class="scan-line"><span class="k">결과</span>' + esc(s.conclusion) + '</p>' : '') +
        (s.pending ? '<p class="scan-pending">↳ 이월·미확인: ' + esc(s.pending) + '</p>' : '') +
      '</article>';
  }

  function excludedCard(e, mode) {
    var ratioCls = e.ratioPct == null ? 'excluded' : (e.ratioPct <= 120 ? 'near' : 'far');
    var facts = [];
    if (e.price != null) facts.push('호가 ' + formatWon(e.price));
    if (e.gongsiPrice != null) facts.push('공시가 ' + formatWon(e.gongsiPrice));
    if (e.areaFloor) facts.push(e.areaFloor);

    var vioTag = e.violation === '해당'
      ? '<span class="tag tag-violation">⚠ 위반건축물 해당</span>'
      : '';
    var noGongsi = e.gongsiPrice == null ? '<span class="tag">공동주택 공시가 아님</span>' : '';

    return '' +
      '<article class="near">' +
        '<div class="near-head">' +
          '<span class="near-name">' + esc(e.name || '') + '</span>' +
          '<span class="near-ratio ' + ratioCls + '">' + (e.ratioPct != null ? esc(fmtPct(e.ratioPct)) : '제외') + '</span>' +
        '</div>' +
        (e.address ? '<p class="near-addr">' + esc(e.address) + '</p>' : '') +
        (facts.length ? '<div class="near-facts">' + facts.map(esc).join('<span class="sep">·</span>') + '</div>' : '') +
        (e.gongsiNote || e.violation === '해당' || noGongsi ? '<div class="badges">' + (e.gongsiNote ? '<span class="tag">' + esc(e.gongsiNote) + '</span>' : '') + vioTag + noGongsi + '</div>' : '') +
        (e.memo ? '<p class="near-memo">' + esc(e.memo) + '</p>' : '') +
        '<div class="near-bottom">' +
          '<span class="near-meta">' + esc(e.scanRound || '') + ' 회차 · 확인 ' + esc(fmtDate(e.checkedAt)) + '</span>' +
          (e.articleNo ? '<a class="near-link" href="https://fin.land.naver.com/articles/' + encodeURIComponent(e.articleNo) + '" target="_blank" rel="noopener noreferrer">매물 보기 ↗</a>' : '') +
        '</div>' +
      '</article>';
  }

  // ── 북마클릿 탭 ───────────────────────────────────────
  var bmInit = false;
  var bmSource = null;

  function initBookmarklet() {
    if (bmInit) return;
    bmInit = true;

    var loaderLink = $('bm-loader-link');
    loaderLink.setAttribute('href', LOADER_CODE);
    loaderLink.addEventListener('click', function (e) {
      e.preventDefault();
      toast('이 버튼을 북마크바로 끌어다 놓아 주세요.');
    });

    $('bm-loader-code').textContent = LOADER_CODE;

    ['bm-copy-loader', 'bm-copy-loader-2'].forEach(function (id) {
      var b = $(id);
      if (b) b.addEventListener('click', function () { copyText(LOADER_CODE, '로더 코드를 복사했어요. 북마크 URL에 붙여넣어도 됩니다.'); });
    });

    var inlineLink = $('bm-inline-link');
    inlineLink.addEventListener('click', function (e) {
      e.preventDefault();
      toast('전체 코드가 담긴 북마클릿입니다. 북마크바로 끌어다 놓아 주세요.');
    });

    var status = $('bm-status');
    $('bm-inline-code').textContent = '불러오는 중…';
    fetch(BOOKMARKLET_PATH + '?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(function (src) {
        bmSource = src;
        $('bm-inline-code').textContent = src;
        // 전체 코드를 담은 직접 실행 북마클릿 URL
        var wrapped = '(function(){' + src.replace(/<\/script/gi, '<\\/script') + '\n})();';
        var inlineUrl = 'javascript:' + encodeURIComponent(wrapped);
        inlineLink.setAttribute('href', inlineUrl);
        status.textContent = '불러왔어요 · 전체 코드 ' + src.length.toLocaleString('ko-KR') + '자 (북마클릿 URL ' + inlineUrl.length.toLocaleString('ko-KR') + '자)';
        status.className = 'bm-status ok';
      })
      .catch(function (err) {
        status.textContent = '북마클릿 스크립트를 불러오지 못했어요 (' + err.message + ') — 아래 주소를 직접 열어 복사해 주세요: ' + BOOKMARKLET_PATH;
        status.className = 'bm-status err';
        $('bm-inline-code').textContent = '불러오기 실패';
      });

    $('bm-copy-inline').addEventListener('click', function () {
      if (!bmSource) { toast('아직 북마클릿 스크립트를 불러오는 중이에요.'); return; }
      copyText(bmSource, '전체 코드를 복사했어요. 콘솔에 붙여넣고 Enter를 누르세요. (또는 북마크 URL에 붙여넣기)');
    });
  }

  // ── 로드 & 이벤트 ─────────────────────────────────────
  function bindStaticEvents() {
    // 탭
    document.querySelectorAll('.tab').forEach(function (btn) {
      btn.addEventListener('click', function () { setTab(btn.getAttribute('data-tab')); });
    });

    // 칩 공통 처리 (위임)
    ['filter-sido', 'filter-ratio', 'filter-violation', 'filter-price'].forEach(function (boxId) {
      var box = $(boxId);
      box.addEventListener('click', function (e) {
        var chip = e.target.closest('.chip');
        if (!chip) return;
        var v = chip.getAttribute('data-value');
        if (boxId === 'filter-sido') {
          state.sido = v;
          state.sigungu = '전체';
        } else if (boxId === 'filter-ratio') state.ratio = v;
        else if (boxId === 'filter-violation') state.violation = v;
        else if (boxId === 'filter-price') state.price = v;
        renderFilterControls();
        renderListings();
      });
    });

    $('filter-sigungu').addEventListener('change', function (e) {
      state.sigungu = e.target.value;
      renderListings();
    });
    $('filter-query').addEventListener('input', function (e) {
      state.query = e.target.value;
      renderListings();
    });
    $('filter-sort').addEventListener('change', function (e) {
      state.sort = e.target.value;
      renderListings();
    });
    $('toggle-show-hidden').addEventListener('change', function (e) {
      state.showHidden = e.target.checked;
      renderListings();
    });
    $('btn-reset').addEventListener('click', resetFilters);
    $('btn-more-scans').addEventListener('click', function () {
      state.showAllScans = !state.showAllScans;
      renderLog();
    });
  }

  function loadData() {
    return fetch(DATA_URL + '?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (json) {
        data = json;
        data.listings = data.listings || [];
        data.scans = data.scans || [];
        data.excluded = data.excluded || [];
        renderMeta();
        renderFilterControls();
        renderListings();
        updateFavCount();
        if (state.tab === 'favs') renderFavs();
        if (state.tab === 'log') renderLog();
      });
  }

  function showLoadError(err) {
    var box = $('listing-list');
    if (box) {
      box.innerHTML = '' +
        '<div class="empty">' +
          '<h3>데이터를 불러오지 못했습니다</h3>' +
          '<p>data/listings.json 요청이 실패했어요 (' + esc(err && err.message || err) + ').<br>잠시 뒤 다시 시도해 주세요.</p>' +
          '<button type="button" class="btn btn-primary" id="btn-retry">다시 불러오기</button>' +
        '</div>';
      var b = $('btn-retry');
      if (b) b.addEventListener('click', function () { loadData().catch(showLoadError); });
    }
  }

  function init() {
    bindStaticEvents();
    loadData().catch(showLoadError);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
