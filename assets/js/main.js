/* 경매 클래스 — 정적 페이지 스크립트 (백엔드 없이 100% 브라우저에서 동작) */
(function () {
  'use strict';

  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var scrollMode = reduceMotion ? 'auto' : 'smooth';

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ---------- 헤더 스크롤 상태 (투명 → 화이트) ---------- */
  var header = $('#siteHeader');
  function updateHeader() {
    if (!header) return;
    header.classList.toggle('is-scrolled', window.scrollY > 40);
    if (window.scrollY < 120) {
      $all('#primaryNav .nav__list a').forEach(function (a) { a.classList.remove('is-active'); });
    }
  }
  updateHeader();
  window.addEventListener('scroll', updateHeader, { passive: true });

  /* ---------- 모바일 메뉴 ---------- */
  var nav = $('#primaryNav');
  var toggle = $('.nav-toggle');
  function setNav(open) {
    if (!nav || !toggle) return;
    nav.classList.toggle('is-open', open);
    document.body.classList.toggle('nav-open', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
  }
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      setNav(!nav.classList.contains('is-open'));
    });
    $all('#primaryNav a').forEach(function (a) {
      a.addEventListener('click', function () { setNav(false); });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('is-open')) {
        setNav(false);
        toggle.focus();
      }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 1024 && nav.classList.contains('is-open')) setNav(false);
    });
  }

  /* ---------- 스크롤 스파이 (현재 섹션 메뉴 표시) ---------- */
  var navLinks = $all('#primaryNav .nav__list a');
  var spySections = navLinks.map(function (a) {
    var href = a.getAttribute('href') || '';
    return href.charAt(0) === '#' ? document.querySelector(href) : null;
  }).filter(Boolean);

  if ('IntersectionObserver' in window && spySections.length) {
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var id = '#' + en.target.id;
        navLinks.forEach(function (a) {
          a.classList.toggle('is-active', a.getAttribute('href') === id);
        });
      });
    }, { rootMargin: '-45% 0px -50% 0px', threshold: 0 });
    spySections.forEach(function (sec) { spy.observe(sec); });
  }

  /* ---------- 등장 애니메이션 ---------- */
  var revealEls = $all('.reveal');
  if (!reduceMotion && 'IntersectionObserver' in window && revealEls.length) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('is-visible');
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add('is-visible'); });
  }

  /* ---------- 비교표 이미지 모달 ---------- */
  var modal = $('#compareModal');
  var openBtn = $('#openCompareBtn');
  var closeBtn = $('#closeCompareBtn');
  if (modal && openBtn) {
    var lastFocus = null;
    function openModal() {
      lastFocus = document.activeElement;
      modal.classList.add('open');
      document.body.classList.add('modal-open');
      if (closeBtn) closeBtn.focus();
    }
    function closeModal() {
      modal.classList.remove('open');
      document.body.classList.remove('modal-open');
      if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    }
    openBtn.addEventListener('click', openModal);
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal.classList.contains('open')) closeModal();
    });
  }

  /* ---------- 1:1 무료 상담 폼 ---------- */
  var form = $('#consultForm');
  if (!form) return;

  var resBox = $('#formResult');
  var smsLink = $('#smsSendLink');
  var resText = $('#formResultText');
  var resPreview = $('#formPreview');
  var fName = $('#cName');
  var fP1 = $('#cPhone1');
  var fP2 = $('#cPhone2');
  var fP3 = $('#cPhone3');
  var fCourse = $('#cCourse');
  var fMemo = $('#cMemo');
  var fAgree = $('#cAgree');

  function setError(key, show) {
    var msg = document.querySelector('[data-err-for="' + key + '"]');
    if (msg) msg.hidden = !show;
    if (key === 'name' && fName) {
      fName.classList.toggle('invalid', show);
      if (show) fName.setAttribute('aria-invalid', 'true'); else fName.removeAttribute('aria-invalid');
    }
    if (key === 'phone') {
      [fP2, fP3].forEach(function (el) {
        if (!el) return;
        el.classList.toggle('invalid', show);
        if (show) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
      });
    }
    if (key === 'agree' && fAgree) {
      fAgree.classList.toggle('invalid', show);
    }
  }
  function clearError(key) { setError(key, false); }

  if (fName) fName.addEventListener('input', function () { clearError('name'); });
  [fP2, fP3].forEach(function (el) {
    if (el) el.addEventListener('input', function () { clearError('phone'); });
  });
  if (fAgree) fAgree.addEventListener('change', function () { clearError('agree'); });

  function digits(el) {
    return el ? el.value.replace(/[^0-9]/g, '') : '';
  }

  function buildMessage() {
    var name = fName ? fName.value.trim() : '';
    var fullPhone = [digits(fP1) || '010', digits(fP2), digits(fP3)].join('-');
    var course = fCourse ? fCourse.value : '';
    var memo = (fMemo && fMemo.value.trim()) || '1:1 무료 상담 요청';
    return '[경매 클래스 1:1 무료 상담 신청]\n• 성함: ' + name + '\n• 연락처: ' + fullPhone + '\n• 관심 과정: ' + course + '\n• 문의내용: ' + memo;
  }

  function syncResult() {
    if (!resBox || resBox.hidden) return;
    if (resPreview) resPreview.textContent = buildMessage();
    if (smsLink) smsLink.href = 'sms:010-8340-9727?body=' + encodeURIComponent(buildMessage());
  }

  form.addEventListener('input', syncResult);
  form.addEventListener('change', syncResult);

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var ok = true;

    var name = fName ? fName.value.trim() : '';
    if (!name) { setError('name', true); ok = false; } else clearError('name');

    var p2 = digits(fP2);
    var p3 = digits(fP3);
    if (p2.length < 3 || p3.length < 3) { setError('phone', true); ok = false; } else clearError('phone');

    if (fAgree && !fAgree.checked) { setError('agree', true); ok = false; } else clearError('agree');

    if (!ok) {
      if (!resBox) return;
      resBox.hidden = false;
      if (resText) resText.textContent = '입력하지 않았거나 동의가 필요한 항목을 확인해 주세요.';
      if (resPreview) resPreview.textContent = '';
      if (smsLink) smsLink.href = 'tel:010-8340-9727';
      if (!name && fName) {
        fName.scrollIntoView({ behavior: scrollMode, block: 'center' });
        try { fName.focus({ preventScroll: true }); } catch (err) { fName.focus(); }
      } else if (fP2 && (p2.length < 3 || p3.length < 3)) {
        fP2.scrollIntoView({ behavior: scrollMode, block: 'center' });
        try { fP2.focus({ preventScroll: true }); } catch (err) { fP2.focus(); }
      }
      return;
    }

    var msg = buildMessage();
    if (resPreview) resPreview.textContent = msg;
    if (smsLink) smsLink.href = 'sms:010-8340-9727?body=' + encodeURIComponent(msg);
    if (resText) resText.textContent = '아래 [문자로 바로 전송하기]를 누르면 내용이 채워진 문자가 열립니다. 카톡으로 보내실 경우 위 내용을 길게 눌러 복사해 주세요.';
    resBox.hidden = false;
    window.setTimeout(function () {
      resBox.scrollIntoView({ behavior: scrollMode, block: 'nearest' });
      var smsBtn = smsLink;
      if (smsBtn) {
        try { smsBtn.focus({ preventScroll: true }); } catch (err) { smsBtn.focus(); }
      }
    }, 40);
  });
})();
