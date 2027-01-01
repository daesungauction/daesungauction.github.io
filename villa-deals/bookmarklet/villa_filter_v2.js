(() => {
  document.getElementById('custom-villa-collector')?.remove();
  document.getElementById('custom-villa-autoscroll')?.remove();
  document.getElementById('custom-villa-panel')?.remove();
  document.getElementById('custom-villa-reopen-btn')?.remove();

  // ─────────────────────────────────────────────────────────────
  // 네이버부동산 빌라·연립 매매 목록 수집 + 급매 빌라 v2 필터
  //  v2 추가: 가격 상한(전체/1.5억↓/1.2억↓/1억↓), 급매·하락·절충 뱃지+급매만,
  //          위반건축물 뱃지+위반 제외, 상세 열기(공시가격 더보기), 목록 복사(TSV)
  // ─────────────────────────────────────────────────────────────

  let ascSort = true;
  let lastRows = [];
  let lastPickedRow = null;
  let cachedRawRows = [];
  let isScrolling = false;
  let isMinimized = false;
  let onlyVirtual1F = false;
  let priceCap = 0;            // 0=전체, 15000(1.5억↓), 12000(1.2억↓), 10000(1억↓) — 단위: 만원
  let onlyDeal = false;        // 급매·하락·절충 키워드가 감지된 매물만
  let excludeViolation = false; // 위반건축물 감지 매물 제외
  let pickedInfo = '';

  // 일반적인 매매 시세/땅값 기준 동네 순위 (숫자가 작을수록 먼저 표시)
  const DONG_TIER_RANK = {
    '한남동': 1, '청담동': 2, '압구정동': 3, '반포동': 4, '잠원동': 5,
    '서초동': 6, '역삼동': 7, '삼성동': 8, '논현동': 9, '도곡동': 10,
    '대치동': 11, '성수동1가': 12, '성수동2가': 13, '용산동': 14, '이태원동': 15,
    '방배동': 16, '개포동': 17, '여의도동': 18, '옥수동': 19, '금호동4가': 20,
    '자양동': 21, '광장동': 22, '행당동': 23, '평창동': 24, '성북동': 25,
    '소공동': 26, '명동': 27, '삼청동': 28, '가회동': 29, '계동': 30,
    '종로1가': 31, '종로2가': 32, '종로3가': 33, '명륜3가': 34, '청파동': 35,
    '청파로1가': 36, '공덕동': 37, '마포동': 38, '합정동': 39, '서교동': 40,
    '연남동': 41, '망원동': 42, '상수동': 43, '당인동': 44, '연희동': 45,
    '대현동': 46, '신촌동': 47, '창천동': 48, '북아현동': 49, '아현동': 50,
    '중림동': 51, '충정로2가': 52, '충정로3가': 53,
    '홍제동': 54, '홍은동': 55, '남가좌동': 56, '북가좌동': 57,
    // 은평구 (GTX-A·주거 시세 반영: 갈현동 > 신사동)
    '갈현동': 60, '불광동': 61, '역촌동': 62, '응암동': 63, '녹번동': 64,
    '대조동': 65, '구산동': 66, '신사동': 67, '진관동': 68
  };

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function parsePriceManwon(text) {
    const m = text.match(/매매\s*(?:(\d+)\s*억)?\s*([\d,]+)?/);
    if (!m) return 0;
    const uk = parseInt((m[1] || '0').replace(/,/g, ''), 10);
    const man = parseInt((m[2] || '0').replace(/,/g, ''), 10);
    return uk * 10000 + man;
  }

  function extractDong(text) {
    const stopWords = new Set([
      '전용', '공급', '계약', '매매', '전세', '월세', '단독', '다가구',
      '다세대', '연립', '빌라', '신축', '구축', '원룸', '투룸', '쓰리룸',
      '방', '욕실', '관리비', '융자', '입주'
    ]);

    const roadGaMatches = Array.from(
      text.matchAll(/(?:^|[\s,/(])([가-힣]{1,10}(?:로|길)\s*\d+가)(?=$|[\s,)/])/g)
    )
      .map(m => m[1].replace(/\s+/g, ''))
      .filter(d => !stopWords.has(d));
    if (roadGaMatches.length) return roadGaMatches[0];

    const placeMatches = Array.from(
      text.matchAll(/(?:^|[\s,/(])([가-힣]{1,10}(?:\d+가|동))(?=$|[\s,)/])/g)
    )
      .map(m => m[1])
      .filter(d => !stopWords.has(d));

    if (!placeMatches.length) return '-';

    const regionPlace = placeMatches.find(d => /^(?:[가-힣]{2,}동|[가-힣]{1,10}\d+가)$/.test(d));
    return regionPlace || placeMatches[0];
  }

  function extractYearBuilt(text) {
    const cleaned = text.replace(
      /(?:확인매물|매물확인|등록일|수정일|최초등록|광고일|집주인확인)\s*[:.]?\s*(?:19|20)\d{2}[./-](?:0?[1-9]|1[0-2])(?:[./-](?:0?[1-9]|[12]\d|3[01]))?/g,
      ' '
    );

    const withAgeYm = cleaned.match(/\b((?:19|20)\d{2})[./-](0?[1-9]|1[0-2])\b\s*\(\s*\d+\s*년차\s*\)/);
    if (withAgeYm) return withAgeYm[1].slice(2);

    const ymMatches = Array.from(
      cleaned.matchAll(/(?:^|[^\d./-])((?:19|20)\d{2})[./-](0?[1-9]|1[0-2])(?![./-]?\d)/g)
    );
    if (ymMatches.length) return ymMatches[0][1].slice(2);

    const yMatch = cleaned.match(/\b((?:19|20)\d{2})\s*년/);
    if (yMatch) return yMatch[1].slice(2);

    return '-';
  }

  function extractRoomsBath(text) {
    const pairMatch = text.match(/방\s*(\d+)\s*개?\s*\/\s*(?:욕실|화장실)\s*(\d+)\s*개?/);
    if (pairMatch) return `${pairMatch[1]}/${pairMatch[2]}`;

    const slashNumMatch = text.match(/(?:방|룸)\s*(\d+)\s*\/\s*(\d+)/);
    if (slashNumMatch) return `${slashNumMatch[1]}/${slashNumMatch[2]}`;

    const roomOnlyMatch = text.match(/방\s*(\d+)\s*개?/);
    if (roomOnlyMatch) return `${roomOnlyMatch[1]}/-`;

    if (/원룸/.test(text)) return '1/-';
    if (/투룸|\b2룸\b/.test(text)) return '2/-';
    if (/쓰리룸|\b3룸\b/.test(text)) return '3/-';
    if (/포룸|\b4룸\b/.test(text)) return '4/-';

    const numRoomMatch = text.match(/\b([1-5])룸\b/);
    if (numRoomMatch) return `${numRoomMatch[1]}/-`;

    return '-';
  }

  // 단순 반지하(B1/3층 등)는 제외하고, 공부상 반지하 / 사실상 1층·지상층 뉘앙스만 포착
  function detectVirtualFirstFloor(text) {
    const cues = [];

    const patterns = [
      /공부상\s*반지하/g,
      /등기상\s*반지하/g,
      /(?:건축물대장|대장)상\s*반지하/g,
      /반지하\s*\(\s*(?:공부상|등기상|대장상)\s*\)/g,
      /사실상\s*(?:지상|1층|일층)/g,
      /실\s*(?:지상|1층|일층)/g,
      /1층\s*(?:같은|처럼|수준|구조)/g,
      /계단\s*(?:몇\s*개|몇개|1~2개|한두\s*개|적음|조금)/g,
      /반층/g,
      /\b0\.5층\b/g
    ];

    patterns.forEach((re) => {
      const matches = text.match(re);
      if (matches) {
        matches.forEach((m) => {
          const norm = m.replace(/\s+/g, ' ').trim();
          if (!cues.includes(norm)) cues.push(norm);
        });
      }
    });

    if (!cues.length) {
      return { isVirtual1F: false, tag: '', cues: [] };
    }

    const hasOfficialSemiBasement = /(?:공부상|등기상|건축물대장|대장)상?\s*반지하|반지하\s*\(\s*(?:공부상|등기상|대장상)\s*\)/.test(text);
    const tag = hasOfficialSemiBasement ? '공부반지' : '실1층';

    return {
      isVirtual1F: true,
      tag,
      cues
    };
  }

  // ── v2: 급매/하락/절충 키워드 감지 (매물 카드 글 기준) ──────────────
  function detectDealTags(text) {
    const tags = [];
    if (/급매|급급매|급처분|급처|초급매|특급매|급전세|급하락/.test(text)) tags.push('급매');
    if (/하락|인하|↓|▼|가격\s*내림|가격\s*조정/.test(text)) tags.push('하락');
    if (/절충|네고|조정\s*가능|금액\s*조정|금액\s*협의|가격\s*협의/.test(text)) tags.push('절충');
    return tags;
  }

  // ── v2: 위반건축물 키워드 감지 (매물 설명 기준) ──────────────────
  function detectViolation(text) {
    if (!/위반\s*건축물|무단\s*증축|불법\s*증축|무단\s*증개축|불법\s*증개축/.test(text)) return false;
    // "위반건축물 해당없음 / 없음 / 비해당" 처럼 부정 표기면 해당 없음
    if (/위반\s*건축물\s*(?:해당\s*)?(?:없음|없다|아님|비해당|미해당)/.test(text)) return false;
    if (/(?:해당\s*없음|비해당|미해당)\s*위반/.test(text)) return false;
    return true;
  }

  function findArticleLink(card) {
    if (!card) return null;
    if (card.matches && card.matches('a[href*="/articles/"]')) return card;
    return card.querySelector ? card.querySelector('a[href*="/articles/"]') : null;
  }

  function extractArticleNo(card) {
    const a = findArticleLink(card);
    if (!a) return '';
    const href = a.getAttribute('href') || a.href || '';
    const m = String(href).match(/articles\/(\d+)/);
    return m ? m[1] : '';
  }

  function collectListings() {
    const els = Array.from(document.querySelectorAll('li, a, div, article'));
    const rawCards = els.filter(el => {
      const t = (el.innerText || '').trim();
      return t.length > 15 && t.length < 600 && /매매\s*\d/.test(t) && /전용\s*\d+(?:\.\d+)?/.test(t);
    });

    const cards = rawCards.filter(el =>
      !rawCards.some(other => other !== el && el.contains(other))
    );

    const rows = [];
    cards.forEach((card, idx) => {
      const text = (card.innerText || '').replace(/\s+/g, ' ').trim();
      const priceManwon = parsePriceManwon(text);

      const areaMatch = text.match(/전용\s*(\d+(?:\.\d+)?)/);
      const sqm = areaMatch ? parseFloat(areaMatch[1]) : 0;
      const pyeong = sqm > 0 ? +(sqm / 3.305785).toFixed(1) : 0;

      const floorMatch = text.match(/([가-힣A-Za-z0-9-]+\/\d+층)/);
      const floor = floorMatch ? floorMatch[1] : '-';

      const dong = extractDong(text);
      const yearBuilt = extractYearBuilt(text);
      const roomsBath = extractRoomsBath(text);
      const virtual1F = detectVirtualFirstFloor(text);
      const dealTags = detectDealTags(text);
      const violationHit = detectViolation(text);
      const articleNo = extractArticleNo(card);

      const perPyeong = (priceManwon > 0 && pyeong > 0)
        ? Math.round(priceManwon / pyeong)
        : 0;

      if (pyeong > 0 && perPyeong > 0 && priceManwon > 0) {
        rows.push({
          id: idx,
          dong,
          pyeong,
          perPyeong,
          priceManwon,
          floor,
          yearBuilt,
          roomsBath,
          isVirtual1F: virtual1F.isVirtual1F,
          virtual1FTag: virtual1F.tag,
          virtual1FCues: virtual1F.cues,
          dealTags,
          violationHit,
          articleNo,
          el: card
        });
      }
    });

    return rows;
  }

  function findListScrollContainer() {
    const sampleCard = collectListings()[0]?.el;
    let cur = sampleCard ? sampleCard.parentElement : null;
    while (cur && cur !== document.body) {
      const style = getComputedStyle(cur);
      const canScroll = (style.overflowY === 'auto' || style.overflowY === 'scroll') && cur.scrollHeight > cur.clientHeight + 50;
      if (canScroll) return cur;
      cur = cur.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }

  async function autoScrollAndCollect(maxTarget = 250) {
    if (isScrolling) return;
    isScrolling = true;

    const btn = document.getElementById('custom-villa-collector');
    const origText = btn ? btn.textContent : '매물 수집';
    const container = findListScrollContainer();

    let prevCount = 0;
    let noGrowthTries = 0;

    for (let step = 0; step < 80; step++) {
      const currentRows = collectListings();
      if (btn) btn.textContent = `수집중 (${currentRows.length}건)`;

      if (currentRows.length >= maxTarget) break;

      if (currentRows.length === prevCount) {
        noGrowthTries++;
      } else {
        noGrowthTries = 0;
        prevCount = currentRows.length;
      }

      if (noGrowthTries >= 4) break;

      container.scrollTop = container.scrollHeight;
      await new Promise(r => setTimeout(r, 700));
    }

    if (btn) btn.textContent = origText;
    isScrolling = false;

    const finalRows = collectListings();
    isMinimized = false;
    renderPanel(finalRows);
  }

  function formatManwon(val) {
    if (val >= 10000) {
      const uk = Math.floor(val / 10000);
      const rem = val % 10000;
      return rem > 0 ? `${uk}억 ${rem.toLocaleString()}` : `${uk}억`;
    }
    return val.toLocaleString();
  }

  function formatFloorCell(r) {
    if (!r.isVirtual1F) return escHtml(r.floor);
    return `${escHtml(r.floor)} <span style="display:inline-block; margin-left:3px; padding:1px 4px; border-radius:4px; background:rgba(251, 191, 36, 0.18); border:1px solid rgba(251, 191, 36, 0.55); color:#fbbf24; font-size:10px; font-weight:700; vertical-align:middle;">${escHtml(r.virtual1FTag)}</span>`;
  }

  // ── v2: 뱃지 + 상세 버튼 (한 칸에 모아 표시) ────────────────────────
  function formatFeatureCell(r, displayIdx) {
    const parts = [];
    r.dealTags.forEach(t => {
      const color = t === '급매' ? '#fb923c' : (t === '하락' ? '#38bdf8' : '#c4b5fd');
      const bg = t === '급매' ? 'rgba(251, 146, 60, 0.18)' : (t === '하락' ? 'rgba(56, 189, 248, 0.18)' : 'rgba(196, 181, 253, 0.18)');
      const bd = t === '급매' ? 'rgba(251, 146, 60, 0.6)' : (t === '하락' ? 'rgba(56, 189, 248, 0.6)' : 'rgba(196, 181, 253, 0.6)');
      parts.push(`<span style="display:inline-block; margin:1px 2px 1px 0; padding:1px 4px; border-radius:4px; background:${bg}; border:1px solid ${bd}; color:${color}; font-size:10px; font-weight:700;">${escHtml(t)}</span>`);
    });
    if (r.violationHit) {
      parts.push(`<span title="매물 설명에서 위반건축물·무단증축 키워드가 감지됨" style="display:inline-block; margin:1px 2px 1px 0; padding:1px 4px; border-radius:4px; background:rgba(248, 113, 113, 0.2); border:1px solid rgba(248, 113, 113, 0.7); color:#fca5a5; font-size:10px; font-weight:800;">위반</span>`);
    }
    parts.push(`<button class="villa-detail-btn" data-detail-idx="${displayIdx}" title="원본 매물 상세를 열고 '공시가격 더보기'를 눌러 봅니다" style="margin:1px 0 1px 2px; padding:1px 5px; border-radius:4px; background:#334155; border:1px solid #475569; color:#e2e8f0; font-size:10px; font-weight:700; cursor:pointer;">상세</button>`);
    return parts.join('');
  }

  function focusRowInTable(row) {
    const panel = document.getElementById('custom-villa-panel');
    if (!panel || !row) return;

    const targetIdx = lastRows.findIndex(item => item === row || item.id === row.id);
    if (targetIdx < 0) return;

    panel.querySelectorAll('tr.villa-row[data-table-selected="1"]').forEach(tr => {
      tr.removeAttribute('data-table-selected');
      tr.style.outline = '';
      tr.style.boxShadow = '';
      const idx = parseInt(tr.getAttribute('data-idx'), 10);
      const orig = lastRows[idx];
      tr.style.backgroundColor = orig?.isVirtual1F ? 'rgba(251, 191, 36, 0.08)' : '';
    });

    const targetTr = panel.querySelector(`tr.villa-row[data-idx="${targetIdx}"]`);
    if (!targetTr) return;

    targetTr.setAttribute('data-table-selected', '1');
    targetTr.style.backgroundColor = 'rgba(56, 189, 248, 0.24)';
    targetTr.style.outline = '1px solid #38bdf8';
    targetTr.style.boxShadow = 'inset 3px 0 0 #38bdf8';
    targetTr.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function focusListing(row, labelPrefix = '') {
    const target = row.el;
    if (target && document.body.contains(target)) {
      document.querySelectorAll('[data-villa-focused="1"]').forEach(el => {
        el.style.outline = '';
        el.style.backgroundColor = '';
        el.removeAttribute('data-villa-focused');
      });

      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.setAttribute('data-villa-focused', '1');
      target.style.outline = '2px solid #38bdf8';
      target.style.backgroundColor = 'rgba(56, 189, 248, 0.1)';
    }

    focusRowInTable(row);
    lastPickedRow = row;

    const prefix = labelPrefix ? `[${labelPrefix}] ` : '';
    const cueNote = row.isVirtual1F && row.virtual1FCues.length
      ? ` · [${row.virtual1FCues.join(', ')}]`
      : '';
    const tagNote = row.dealTags && row.dealTags.length ? ` · ${row.dealTags.join('/')}` : '';
    const vioNote = row.violationHit ? ' · 위반건축물 키워드' : '';
    pickedInfo = `${prefix}${row.dong} · ${row.pyeong.toFixed(1)}평 · @${row.perPyeong.toLocaleString()} · ${formatManwon(row.priceManwon)} · ${row.floor} · ${row.yearBuilt} · ${row.roomsBath}${cueNote}${tagNote}${vioNote}`;
    const infoEl = document.getElementById('villa-picked-text');
    if (infoEl) infoEl.textContent = pickedInfo;
  }

  // ── v2: 상세 열기 + '공시가격 더보기' 자동 클릭 ─────────────────────
  function findClickableByText(texts) {
    const norm = (s) => String(s || '').replace(/\s+/g, '');
    for (const t of texts) {
      const target = norm(t);
      const candidates = Array.from(document.querySelectorAll('button, a, [role="button"], span, div, p'));
      const hits = candidates.filter(el => {
        if (el.closest('#custom-villa-panel')) return false;
        const txt = norm(el.innerText || el.textContent);
        if (!txt || txt.length > 40) return false;
        return txt.includes(target);
      });
      if (!hits.length) continue;
      // 가장 안쪽 요소(다른 후보를 포함하지 않는 것) 우선, 그 안의 버튼/링크가 있으면 그것
      const innermost = hits.filter(h => !hits.some(o => o !== h && h.contains(o)));
      const pick = innermost[0] || hits[hits.length - 1];
      const innerClickable = pick.querySelector && pick.querySelector('button, a, [role="button"]');
      return innerClickable || pick;
    }
    return null;
  }

  function setDetailHint(text) {
    const el = document.getElementById('villa-detail-hint');
    if (el) el.textContent = text;
  }

  function tryOpenGongsi(attempt) {
    if (attempt > 10) {
      setDetailHint('‘공시가격 더보기’ 버튼을 못 찾았어요 — 상세 화면에서 직접 눌러 주세요.');
      return;
    }
    const btn = findClickableByText(['공시가격 더보기', '공시 가격 더보기', '공시가격더보기']);
    if (btn) {
      btn.click();
      setDetailHint('‘공시가격 더보기’ 클릭 ✓ — 단지 공시가격 탭을 확인하세요.');
      return;
    }
    setDetailHint('상세 여는 중… 공시가격 더보기 찾는 중');
    setTimeout(() => tryOpenGongsi(attempt + 1), 450);
  }

  function openDetail(row) {
    if (!row) return;
    focusListing(row);
    document.querySelectorAll('[data-villa-gongsi-clicked]').forEach(el => el.removeAttribute('data-villa-gongsi-clicked'));

    const link = findArticleLink(row.el);
    if (link) {
      link.click();
    } else if (row.el && row.el.click) {
      row.el.click();
    }
    setDetailHint('원본 매물 상세 여는 중…');
    setTimeout(() => tryOpenGongsi(0), 500);
  }

  // ── v2: 목록 복사 (TSV) ─────────────────────────────────────────────
  function copyToClipboardText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(() => true).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  function buildTsv() {
    const header = ['동', '평수', '평당가(만원/평)', '가격(만원)', '가격표시', '층', '연식', '방/욕실', '급매태그', '위반건축물', '실1층', '매물번호', '링크'];
    const lines = [header.join('\t')];
    lastRows.forEach(r => {
      const no = r.articleNo || '';
      lines.push([
        r.dong,
        r.pyeong.toFixed(1),
        r.perPyeong,
        r.priceManwon,
        formatManwon(r.priceManwon),
        r.floor,
        r.yearBuilt,
        r.roomsBath,
        (r.dealTags || []).join('/'),
        r.violationHit ? '해당' : '',
        r.isVirtual1F ? r.virtual1FTag : '',
        no,
        no ? `https://fin.land.naver.com/articles/${no}` : ''
      ].join('\t'));
    });
    return lines.join('\n');
  }

  function copyTsvList(btn) {
    const tsv = buildTsv();
    copyToClipboardText(tsv).then(ok => {
      const orig = btn ? btn.getAttribute('data-orig-label') || btn.textContent : '';
      if (btn) {
        btn.setAttribute('data-orig-label', orig);
        btn.textContent = ok ? `복사됨 ${lastRows.length}건 ✓` : '복사 실패 — 다시 눌러 주세요';
        setTimeout(() => { btn.textContent = orig; }, 1800);
      }
    });
  }

  function groupAndSortByDong(rows) {
    const byDong = new Map();
    rows.forEach(r => {
      const key = r.dong || '-';
      if (!byDong.has(key)) byDong.set(key, []);
      byDong.get(key).push(r);
    });

    const groups = Array.from(byDong.entries()).map(([dong, items]) => {
      const avgPerPyeong = items.length
        ? items.reduce((sum, item) => sum + item.perPyeong, 0) / items.length
        : 0;
      const sortedItems = [...items].sort((a, b) =>
        ascSort ? a.perPyeong - b.perPyeong : b.perPyeong - a.perPyeong
      );
      const rank = Object.prototype.hasOwnProperty.call(DONG_TIER_RANK, dong)
        ? DONG_TIER_RANK[dong]
        : 9999;
      return { dong, rank, avgPerPyeong, items: sortedItems };
    });

    groups.sort((a, b) => {
      if (a.dong === '-' && b.dong !== '-') return 1;
      if (b.dong === '-' && a.dong !== '-') return -1;
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (b.avgPerPyeong !== a.avgPerPyeong) return b.avgPerPyeong - a.avgPerPyeong;
      return a.dong.localeCompare(b.dong, 'ko');
    });

    return groups.flatMap(g =>
      g.items.map(item => ({
        ...item,
        groupAvgPerPyeong: Math.round(g.avgPerPyeong)
      }))
    );
  }

  function syncReopenButton(totalCount) {
    let reopenBtn = document.getElementById('custom-villa-reopen-btn');
    if (!isMinimized || !cachedRawRows.length) {
      reopenBtn?.remove();
      return;
    }

    if (!reopenBtn) {
      reopenBtn = document.createElement('button');
      reopenBtn.id = 'custom-villa-reopen-btn';
      reopenBtn.title = '수집된 매물 창 다시 열기';
      reopenBtn.style.cssText = `
        position: fixed; bottom: 136px; right: 60px; z-index: 999999;
        background: #0f172a; color: #38bdf8; border: 1px solid #38bdf8;
        border-radius: 10px; padding: 9px 14px; font-weight: 700; font-size: 12px;
        cursor: pointer; box-shadow: 0 8px 20px rgba(0, 0, 0, 0.45);
      `;
      reopenBtn.onclick = () => setMinimized(false);
      document.body.appendChild(reopenBtn);
    }
    reopenBtn.textContent = `매물창 열기 (${totalCount}건)`;
  }

  function setMinimized(minimized) {
    isMinimized = minimized;
    const panel = document.getElementById('custom-villa-panel');
    if (panel) {
      panel.style.display = minimized ? 'none' : 'flex';
    }
    syncReopenButton(lastRows.length);
  }

  function enablePanelDragAndResize(panel, handle, resizeHandle) {
    let dragging = false;
    let resizing = false;
    let offsetX = 0;
    let offsetY = 0;
    let startX = 0;
    let startY = 0;
    let startW = 0;
    let startH = 0;

    function lockLeftTop() {
      const rect = panel.getBoundingClientRect();
      panel.style.left = `${rect.left}px`;
      panel.style.top = `${rect.top}px`;
      panel.style.right = 'auto';
      panel.style.bottom = 'auto';
      return rect;
    }

    handle.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) return;
      dragging = true;
      const rect = lockLeftTop();
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
      document.body.style.userSelect = 'none';
    });

    if (resizeHandle) {
      resizeHandle.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        resizing = true;
        const rect = lockLeftTop();
        startX = e.clientX;
        startY = e.clientY;
        startW = rect.width;
        startH = rect.height;
        document.body.style.userSelect = 'none';
      });
    }

    // 재렌더링 때마다 window 리스너가 쌓이지 않게 이전 것을 제거
    if (window.__villaV2OnMove) window.removeEventListener('mousemove', window.__villaV2OnMove);
    if (window.__villaV2OnUp) window.removeEventListener('mouseup', window.__villaV2OnUp);

    const onMove = (e) => {
      if (dragging) {
        const maxX = Math.max(8, window.innerWidth - panel.offsetWidth - 8);
        const maxY = Math.max(8, window.innerHeight - panel.offsetHeight - 8);
        const nextX = Math.min(maxX, Math.max(8, e.clientX - offsetX));
        const nextY = Math.min(maxY, Math.max(8, e.clientY - offsetY));
        panel.style.left = `${nextX}px`;
        panel.style.top = `${nextY}px`;
      } else if (resizing) {
        const rect = panel.getBoundingClientRect();
        const maxW = Math.min(window.innerWidth * 0.92, window.innerWidth - rect.left - 8);
        const maxH = Math.min(window.innerHeight * 0.92, window.innerHeight - rect.top - 8);
        const nextW = Math.min(Math.max(420, maxW), Math.max(420, startW + (e.clientX - startX)));
        const nextH = Math.min(Math.max(240, maxH), Math.max(240, startH + (e.clientY - startY)));
        panel.style.width = `${nextW}px`;
        panel.style.height = `${nextH}px`;
        panel.style.maxHeight = 'none';
      }
    };
    const onUp = () => {
      if (!dragging && !resizing) return;
      dragging = false;
      resizing = false;
      document.body.style.userSelect = '';
    };
    window.__villaV2OnMove = onMove;
    window.__villaV2OnUp = onUp;
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  function toolBtnHtml(id, label, active, activeColor = '#d97706', extra = '') {
    return `<button id="${id}" ${extra} style="background:${active ? activeColor : '#334155'}; color:${active ? '#ffffff' : '#e2e8f0'}; border:none; border-radius:6px; padding:5px 8px; font-size:11px; font-weight:600; cursor:pointer; white-space:nowrap;">${label}</button>`;
  }

  function renderPanel(rows) {
    cachedRawRows = rows;
    const groupedAll = groupAndSortByDong(rows);

    // 1) 가격 상한
    const priceScoped = priceCap > 0 ? groupedAll.filter(r => r.priceManwon <= priceCap) : groupedAll;
    const virtual1FCount = priceScoped.filter(r => r.isVirtual1F).length;
    const dealCount = priceScoped.filter(r => (r.dealTags || []).length > 0).length;
    const violationCount = priceScoped.filter(r => r.violationHit).length;

    // 2) 토글 필터
    let displayRows = priceScoped;
    if (onlyVirtual1F) displayRows = displayRows.filter(r => r.isVirtual1F);
    if (onlyDeal) displayRows = displayRows.filter(r => (r.dealTags || []).length > 0);
    if (excludeViolation) displayRows = displayRows.filter(r => !r.violationHit);
    lastRows = displayRows;

    let minRow = null;
    let maxRow = null;
    let sumP = 0;

    displayRows.forEach(r => {
      sumP += r.perPyeong;
      if (!minRow || r.perPyeong < minRow.perPyeong) minRow = r;
      if (!maxRow || r.perPyeong > maxRow.perPyeong) maxRow = r;
    });

    const minP = minRow ? minRow.perPyeong : 0;
    const maxP = maxRow ? maxRow.perPyeong : 0;
    const avgP = displayRows.length ? Math.round(sumP / displayRows.length) : 0;

    let panel = document.getElementById('custom-villa-panel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'custom-villa-panel';
      panel.style.cssText = `
        position: fixed; top: 56px; right: 48px; width: 560px; height: 72vh;
        min-width: 420px; min-height: 240px;
        background: rgba(15, 23, 42, 0.97); color: #f8fafc; border: 1px solid #334155;
        border-radius: 12px; z-index: 999999;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans KR", sans-serif;
        font-size: 12px; font-variant-numeric: tabular-nums;
        box-shadow: 0 18px 40px rgba(0, 0, 0, 0.55); overflow: hidden;
        display: ${isMinimized ? 'none' : 'flex'}; flex-direction: column;
      `;
      document.body.appendChild(panel);
    } else {
      panel.style.display = isMinimized ? 'none' : 'flex';
    }

    let prevDong = null;
    const tbodyHtml = displayRows.length ? displayRows.map((r, i) => {
      const isNewGroup = r.dong !== prevDong;
      prevDong = r.dong;
      const groupHeaderHtml = isNewGroup ? `
        <tr style="background:#1e293b; border-top:1px solid #475569; border-bottom:1px solid #334155;">
          <td colspan="8" style="text-align:left; padding:7px 8px; color:#f1f5f9; font-weight:700; font-size:11.5px; letter-spacing:-0.01em;">
            ${escHtml(r.dong)} <span style="color:#94a3b8; font-weight:400; margin-left:4px;">· 평균 @${r.groupAvgPerPyeong.toLocaleString()}</span>
          </td>
        </tr>
      ` : '';

      let rowBg = r.isVirtual1F ? 'background:rgba(251, 191, 36, 0.08);' : '';
      if (r.violationHit) rowBg += 'box-shadow: inset 2px 0 0 rgba(248, 113, 113, 0.85);';
      const titleAttr = r.isVirtual1F && r.virtual1FCues.length
        ? ` title="${escHtml(r.virtual1FCues.join(', '))}"`
        : '';

      return `
        ${groupHeaderHtml}
        <tr class="villa-row" data-idx="${i}"${titleAttr} style="${rowBg} border-bottom:1px solid rgba(51, 65, 85, 0.45); cursor:pointer; transition:background-color 0.12s ease;">
          <td style="text-align:left; padding:7px 5px; color:#cbd5e1; font-weight:500;">${escHtml(r.dong)}</td>
          <td style="text-align:left; padding:7px 5px; color:#e2e8f0;">${r.pyeong.toFixed(1)}평</td>
          <td style="padding:7px 5px; color:#38bdf8; font-weight:700;">@${r.perPyeong.toLocaleString()}</td>
          <td style="padding:7px 5px; color:#f8fafc;">${escHtml(formatManwon(r.priceManwon))}</td>
          <td style="padding:7px 5px; color:#94a3b8;">${formatFloorCell(r)}</td>
          <td style="padding:7px 5px; color:#cbd5e1;">${escHtml(r.yearBuilt)}</td>
          <td style="padding:7px 5px; color:#cbd5e1;">${escHtml(r.roomsBath)}</td>
          <td style="text-align:left; padding:5px 5px; white-space:nowrap;">${formatFeatureCell(r, i)}</td>
        </tr>
      `;
    }).join('') : `
      <tr>
        <td colspan="8" style="padding:26px 10px; text-align:center; color:#94a3b8; font-size:12px; line-height:1.6;">
          선택한 조건에 맞는 매물이 없습니다.<br>
          <span style="color:#64748b;">가격 상한·급매만·위반 제외·실1층만 필터를 풀어 보세요.</span>
        </td>
      </tr>
    `;

    panel.innerHTML = `
      <div id="villa-panel-drag-handle" style="display:flex; justify-content:space-between; align-items:center; padding:10px 12px; background:#1e293b; border-bottom:1px solid #334155; cursor:move; flex-shrink:0; gap:6px;">
        <div style="display:flex; align-items:center; gap:8px; min-width:0;">
          <span style="color:#64748b; font-size:13px;">⋮⋮</span>
          <strong style="font-size:13px; color:#f8fafc; white-space:nowrap;">매물 수집 v2</strong>
          <span title="현재 표시 중 / 수집 전체" style="background:#0f172a; color:#38bdf8; border:1px solid #334155; border-radius:999px; padding:1px 8px; font-size:11px; font-weight:600; white-space:nowrap;">${displayRows.length} / ${rows.length}건</span>
        </div>
        <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; justify-content:flex-end;">
          ${toolBtnHtml('btn-filter-1f', `실1층만 (${virtual1FCount})`, onlyVirtual1F)}
          ${toolBtnHtml('btn-filter-deal', `급매만 (${dealCount})`, onlyDeal, '#c2410c')}
          ${toolBtnHtml('btn-filter-violation', `위반 제외 (${violationCount})`, excludeViolation, '#b91c1c')}
          <button id="btn-minimize-panel" title="창 숨기기" style="background:#334155; color:#e2e8f0; border:none; border-radius:6px; padding:5px 8px; font-size:11.5px; font-weight:600; cursor:pointer;">숨김</button>
        </div>
      </div>

      <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; padding:7px 12px; background:#111c31; border-bottom:1px solid #1e293b; flex-shrink:0;">
        <span style="color:#94a3b8; font-size:11px; font-weight:700;">가격</span>
        ${toolBtnHtml('btn-price-0', '전체', priceCap === 0, '#2563eb', 'data-price-cap="0"')}
        ${toolBtnHtml('btn-price-15000', '1.5억↓', priceCap === 15000, '#2563eb', 'data-price-cap="15000"')}
        ${toolBtnHtml('btn-price-12000', '1.2억↓', priceCap === 12000, '#2563eb', 'data-price-cap="12000"')}
        ${toolBtnHtml('btn-price-10000', '1억↓', priceCap === 10000, '#2563eb', 'data-price-cap="10000"')}
        <span style="flex:1;"></span>
        <button id="btn-copy-tsv" title="지금 표시 중인 목록을 탭 구분 텍스트로 복사 (엑셀·메모 붙여넣기용)" style="background:#0f766e; color:#fff; border:none; border-radius:6px; padding:5px 9px; font-size:11px; font-weight:700; cursor:pointer; white-space:nowrap;">목록 복사(TSV)</button>
      </div>

      <div id="villa-panel-body" style="display:flex; flex-direction:column; flex:1; min-height:0; position:relative;">
        <div style="padding:9px 12px; background:#0f172a; border-bottom:1px solid #1e293b; flex-shrink:0;">
          <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:7px;">
            <div id="card-min-pp" title="클릭 시 최저 평당가 매물 위치 확인" style="background:#1e293b; border:1px solid #334155; border-radius:8px; padding:7px 6px; text-align:center; cursor:pointer; transition:border-color 0.12s ease;">
              <div style="color:#94a3b8; font-size:10px; margin-bottom:2px;">최저 평당가</div>
              <div style="color:#38bdf8; font-weight:700; font-size:12px;">@${minP.toLocaleString()}</div>
            </div>
            <div style="background:#1e293b; border:1px solid #334155; border-radius:8px; padding:7px 6px; text-align:center;">
              <div style="color:#94a3b8; font-size:10px; margin-bottom:2px;">평균 평당가</div>
              <div style="color:#e2e8f0; font-weight:700; font-size:12px;">@${avgP.toLocaleString()}</div>
            </div>
            <div id="card-max-pp" title="클릭 시 최고 평당가 매물 위치 확인" style="background:#1e293b; border:1px solid #334155; border-radius:8px; padding:7px 6px; text-align:center; cursor:pointer; transition:border-color 0.12s ease;">
              <div style="color:#94a3b8; font-size:10px; margin-bottom:2px;">최고 평당가</div>
              <div style="color:#f59e0b; font-weight:700; font-size:12px;">@${maxP.toLocaleString()}</div>
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:6px; margin-top:6px;">
            <div id="villa-picked-text" style="flex:1; min-width:0; min-height:15px; color:#cbd5e1; font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escHtml(pickedInfo)}</div>
            <button id="btn-open-detail-picked" title="선택한 매물의 원본 상세를 열고 '공시가격 더보기'를 눌러 봅니다" style="flex-shrink:0; background:#1d4ed8; color:#fff; border:none; border-radius:6px; padding:3px 8px; font-size:10.5px; font-weight:700; cursor:pointer; white-space:nowrap;">상세 열기</button>
          </div>
          <div id="villa-detail-hint" style="margin-top:3px; min-height:13px; color:#64748b; font-size:10.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;"></div>
        </div>

        <div style="overflow-y:auto; padding:0 10px 18px; flex:1;">
          <table style="width:100%; border-collapse:collapse; text-align:right;">
            <thead>
              <tr style="border-bottom:1px solid #475569; color:#94a3b8; font-size:11px;">
                <th style="text-align:left; padding:7px 5px;">동</th>
                <th style="text-align:left; padding:7px 5px;">평수</th>
                <th id="th-sort-pp" style="padding:7px 5px; cursor:pointer; color:#38bdf8; font-weight:700;">@평당가 ${ascSort ? '▲' : '▼'}</th>
                <th style="padding:7px 5px;">가격</th>
                <th style="padding:7px 5px;">층</th>
                <th style="padding:7px 5px;">연식</th>
                <th style="padding:7px 5px;">방/욕실</th>
                <th style="text-align:left; padding:7px 5px;">표시</th>
              </tr>
            </thead>
            <tbody>
              ${tbodyHtml}
            </tbody>
          </table>
          <div style="margin-top:8px; color:#64748b; font-size:10.5px; line-height:1.5;">
            뱃지: <span style="color:#fb923c; font-weight:700;">급매</span> · <span style="color:#38bdf8; font-weight:700;">하락</span> · <span style="color:#c4b5fd; font-weight:700;">절충</span> · <span style="color:#fca5a5; font-weight:700;">위반</span>(매물 설명 키워드 기준 자동 감지) · ‘상세’ 버튼 = 원본 상세 열고 공시가격 더보기 클릭
          </div>
        </div>

        <div id="villa-panel-resize-handle" title="크기 조절" style="position:absolute; right:4px; bottom:4px; width:14px; height:14px; cursor:nwse-resize; display:flex; align-items:flex-end; justify-content:flex-end; color:#64748b; font-size:11px; line-height:1;">◢</div>
      </div>
    `;

    enablePanelDragAndResize(
      panel,
      document.getElementById('villa-panel-drag-handle'),
      document.getElementById('villa-panel-resize-handle')
    );

    const minCard = document.getElementById('card-min-pp');
    const maxCard = document.getElementById('card-max-pp');
    if (minCard && minRow) {
      minCard.onmouseenter = () => { minCard.style.borderColor = '#38bdf8'; };
      minCard.onmouseleave = () => { minCard.style.borderColor = '#334155'; };
      minCard.onclick = () => focusListing(minRow, '최저');
    }
    if (maxCard && maxRow) {
      maxCard.onmouseenter = () => { maxCard.style.borderColor = '#f59e0b'; };
      maxCard.onmouseleave = () => { maxCard.style.borderColor = '#334155'; };
      maxCard.onclick = () => focusListing(maxRow, '최고');
    }

    panel.querySelectorAll('.villa-row').forEach(tr => {
      tr.onmouseenter = () => {
        if (tr.getAttribute('data-table-selected') !== '1') {
          tr.style.backgroundColor = 'rgba(56, 189, 248, 0.14)';
        }
      };
      tr.onmouseleave = () => {
        if (tr.getAttribute('data-table-selected') !== '1') {
          const idx = parseInt(tr.getAttribute('data-idx'), 10);
          const orig = lastRows[idx];
          tr.style.backgroundColor = orig?.isVirtual1F ? 'rgba(251, 191, 36, 0.08)' : '';
        }
      };
      tr.onclick = () => {
        const idx = parseInt(tr.getAttribute('data-idx'), 10);
        if (lastRows[idx]) focusListing(lastRows[idx]);
      };
    });

    panel.querySelectorAll('.villa-detail-btn').forEach(btnEl => {
      btnEl.onclick = (e) => {
        e.stopPropagation();
        const idx = parseInt(btnEl.getAttribute('data-detail-idx'), 10);
        if (lastRows[idx]) openDetail(lastRows[idx]);
      };
    });

    const pickedDetailBtn = document.getElementById('btn-open-detail-picked');
    if (pickedDetailBtn) {
      pickedDetailBtn.onclick = () => {
        if (lastPickedRow) openDetail(lastPickedRow);
      };
    }

    document.getElementById('btn-filter-1f').onclick = () => {
      onlyVirtual1F = !onlyVirtual1F;
      renderPanel(cachedRawRows);
    };
    document.getElementById('btn-filter-deal').onclick = () => {
      onlyDeal = !onlyDeal;
      renderPanel(cachedRawRows);
    };
    document.getElementById('btn-filter-violation').onclick = () => {
      excludeViolation = !excludeViolation;
      renderPanel(cachedRawRows);
    };
    panel.querySelectorAll('[data-price-cap]').forEach(b => {
      b.onclick = () => {
        priceCap = parseInt(b.getAttribute('data-price-cap'), 10) || 0;
        renderPanel(cachedRawRows);
      };
    });
    const copyBtn = document.getElementById('btn-copy-tsv');
    if (copyBtn) copyBtn.onclick = () => copyTsvList(copyBtn);

    document.getElementById('btn-minimize-panel').onclick = () => {
      setMinimized(true);
    };
    document.getElementById('th-sort-pp').onclick = () => {
      ascSort = !ascSort;
      renderPanel(cachedRawRows);
    };

    syncReopenButton(displayRows.length);
  }

  const btn = document.createElement('button');
  btn.id = 'custom-villa-collector';
  btn.textContent = '매물 수집';
  btn.style.cssText = `
    position: fixed; bottom: 90px; right: 60px; z-index: 999999;
    background: #2563eb; color: #fff; border: none; border-radius: 10px;
    padding: 10px 15px; font-weight: 700; font-size: 12.5px; cursor: pointer;
    box-shadow: 0 8px 20px rgba(37, 99, 235, 0.4);
  `;
  btn.onclick = () => autoScrollAndCollect(250);
  document.body.appendChild(btn);
})();
