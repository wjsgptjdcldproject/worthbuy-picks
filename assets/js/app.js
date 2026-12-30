/* 돈값하네 픽 v4 — 목록·검색·칩·딥링크·3초 팩트체크 */
(function () {
  'use strict';

  const DATA_URL = 'data/products.json';
  const ALL = '전체';
  const TOAST_MS = 2500;
  const OPEN_MS = 10;
  const CLOSE_MS = 250;
  const TOP3_MIN = 6; // 상품이 이보다 적으면 TOP 3가 전체 목록과 겹치므로 숨긴다
  const HOSTS = [
    'coupang.com', 'www.coupang.com', 'link.coupang.com',
    'naver.me', 'smartstore.naver.com', 'brand.naver.com',
    'kko.to', 'toss.im',
    'temu.com', 'www.temu.com', 'temu.to', 'share.temu.com'
  ];

  const $ = (id) => document.getElementById(id);
  const dom = {
    search: $('search'), clear: $('search-clear'), chips: $('chips'),
    top3: $('top3'), top3List: $('top3-list'), top3Basis: $('top3-basis'),
    count: $('count'), list: $('list'), empty: $('empty'),
    emptyTitle: $('empty-title'), emptyText: $('empty-text'), reset: $('reset'),
    modal: $('modal'), sheet: $('modal-body'), modalClose: $('modal-close'), toast: $('toast')
  };

  const state = {
    ready: false,
    platforms: {},
    categories: [ALL],
    products: [],
    cards: new Map(),
    query: '',
    category: ALL,
    shared: null,          // 딥링크로 들어온 번호
    sharedPlatform: null   // 딥링크의 p 값
  };

  /* ---------- 작은 도구 ---------- */

  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const filled = (v) => typeof v === 'string' && v.trim() !== '';
  const texts = (v) => (Array.isArray(v) ? v.filter(filled) : []);
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const comma = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const won = (n) => comma(n) + '원';
  const badge = (p) => 'No.' + p.number;
  const title = (p) => p.number + '. ' + p.name;
  const compact = (s) => String(s).normalize('NFC').replace(/\s+/g, '').toLowerCase();

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function stamp(templateId) {
    return document.importNode($(templateId).content.firstElementChild, true);
  }

  // 값이 있으면 글자를 넣고, 없으면 자리를 감춘다
  function fill(node, text) {
    node.textContent = filled(text) ? text : '';
    node.hidden = !filled(text);
  }

  // 사진을 못 받으면 회색 바탕만 남긴다
  function setImage(img, product) {
    img.style.visibility = '';
    img.onerror = () => { img.style.visibility = 'hidden'; };
    img.alt = product.name;
    img.src = product.image;
  }

  /* ---------- 표시 문구 ---------- */

  function starText(p) {
    return p.review && isNum(p.review.rating) ? '⭐ ' + p.review.rating : '';
  }

  function countText(p) {
    return p.review && isNum(p.review.count) ? '(리뷰 ' + comma(p.review.count) + ')' : '';
  }

  function modalRate(p) {
    const count = p.review && isNum(p.review.count) ? '리뷰 ' + comma(p.review.count) + '건' : '';
    return [starText(p), count].filter(filled).join(' · ');
  }

  function priceTag(p) {
    return '🏷️ ' + won(p.price.now) + (p.price.discount ? ' · ' + p.price.discount + '%↓' : '');
  }

  function seenTag(p, link) {
    if (p.status === 'ended') return '판매 종료';
    const seen = filled(p.price.checked) ? p.price.checked.slice(5) + ' 확인' : '';
    return [link ? link.label : '', seen].filter(filled).join(' · ');
  }

  function priceSummary(p) {
    const basis = [
      isNum(p.price.list) ? '정가 ' + won(p.price.list) : '',
      p.price.discount ? p.price.discount + '% 할인' : ''
    ].filter(filled).join(', ');
    // 가격추적에서 본 최저 관측가가 메모에 있으면 불리한 정보라도 함께 알린다
    const low = /관측 최저 [\d,]+원/.exec(p.price.note || '');
    return won(p.price.now) + (basis ? ' (' + basis + ')' : '') + '. '
      + (low ? low[0] + '. ' : '') + '지금 가격은 판매처에서 확인하세요.';
  }

  function footText(link) {
    return link.affiliate && filled(link.program)
      ? link.program + ' 제휴 링크입니다'
      : link.label + ' 상품 페이지로 바로 이동해요';
  }

  /* ---------- 링크 ---------- */

  function buildUrl(product, link) {
    let url;
    try {
      url = new URL(link.url);
    } catch (e) {
      return null;
    }
    if (url.protocol !== 'https:' || !HOSTS.includes(url.hostname)) return null;
    if (url.hostname !== 'link.coupang.com') return link.url;
    if (!url.searchParams.has('subId')) {
      url.searchParams.set('subId', filled(link.subId) ? link.subId : 'WB' + product.number);
    }
    return url.href;
  }

  function buyLinks(product) {
    return (Array.isArray(product.links) ? product.links : [])
      .map((link) => {
        const platform = state.platforms[link.platform] || {};
        return {
          platform: link.platform,
          url: buildUrl(product, link),
          affiliate: link.affiliate === true,
          label: platform.label || '판매처',
          program: platform.program,
          cta: platform.cta || '판매처 가격 확인',
          ctaLong: platform.ctaLong || '판매처에서 가격·구성 확인하기'
        };
      })
      .filter((link) => link.url);
  }

  function setBuy(a, product, link, text) {
    a.href = link.url;
    a.dataset.platform = link.platform;
    a.setAttribute('aria-label', text + ' — ' + product.name + ' (새 창)');
  }

  /* ---------- 데이터 ---------- */

  function uniqueProducts(items) {
    const seen = new Set();
    return items.filter((p) => {
      if (seen.has(p.number)) {
        console.warn('번호가 중복된 상품은 첫 항목만 표시합니다:', p.number, p.name);
        return false;
      }
      seen.add(p.number);
      return true;
    });
  }

  function byNewest(a, b) {
    if (a.added !== b.added) return a.added < b.added ? 1 : -1;
    return Number(b.number) - Number(a.number);
  }

  const findProduct = (number) => state.products.find((p) => p.number === number);

  async function load() {
    dom.count.textContent = '';
    try {
      const res = await fetch(DATA_URL, { cache: 'no-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      setup(await res.json());
    } catch (err) {
      console.error(err);
      showLoadError();
    }
  }

  function setup(data) {
    state.platforms = data.platforms || {};
    state.categories = data.categories;
    state.products = uniqueProducts(data.products).sort(byNewest);
    state.cards = new Map(state.products.map((p) => [p.number, buildCard(p)]));
    buildChips();
    buildTop3(data.site || {});
    state.ready = true;
    applyUrl(true);
  }

  function showLoadError() {
    state.ready = false;
    dom.top3.hidden = true;
    dom.empty.hidden = true;
    const box = el('div', 'notice');
    const retry = el('button', 'btn-dark', '다시 불러오기');
    retry.type = 'button';
    retry.addEventListener('click', () => {
      retry.disabled = true;
      load();
    });
    box.append(el('p', '', '상품 정보를 불러오지 못했어요'), retry);
    dom.list.replaceChildren(box);
  }

  /* ---------- 칩·TOP 3 ---------- */

  function buildChips() {
    dom.chips.replaceChildren(...state.categories.map((name) => {
      const chip = stamp('tpl-chip');
      chip.dataset.cat = name;
      chip.textContent = name;
      chip.addEventListener('click', () => {
        state.category = name;
        render();
      });
      return chip;
    }));
  }

  function buildTop3(site) {
    dom.top3List.replaceChildren();
    if (state.products.length < TOP3_MIN) return;
    fill(dom.top3Basis, site.topBasis);
    state.products
      .filter((p) => isNum(p.top) && p.status !== 'ended')
      .sort((a, b) => a.top - b.top)
      .slice(0, 3)
      .forEach((p, i) => {
        const link = buyLinks(p)[0];
        if (!link) return;
        const li = stamp('tpl-top');
        setBuy(li.querySelector('.top3-item'), p, link, link.cta);
        setImage(li.querySelector('.top3-img'), p);
        li.querySelector('.top3-name').textContent = ['🥇', '🥈', '🥉'][i] + ' ' + title(p);
        fill(li.querySelector('.top3-off'), p.price.discount ? p.price.discount + '%' : '');
        li.querySelector('.top3-now').textContent = won(p.price.now);
        dom.top3List.append(li);
      });
  }

  /* ---------- 카드 ---------- */

  // 카드와 모달이 같은 모양의 BEFORE/AFTER 두 줄을 쓴다
  function fillCompare(box, compare) {
    const c = compare || {};
    ['before', 'after'].forEach((key) => {
      const row = box.querySelector('.' + key);
      row.querySelector('.ba-text').textContent = filled(c[key]) ? c[key] : '';
      row.hidden = !filled(c[key]);
    });
    box.hidden = !filled(c.before) && !filled(c.after);
  }

  function buildCard(p) {
    const card = stamp('tpl-card');
    const q = (selector) => card.querySelector(selector);
    const link = buyLinks(p)[0];

    card.dataset.num = p.number;
    q('.no').textContent = badge(p);
    q('.cat').textContent = p.category;
    if (starText(p)) q('.star').textContent = starText(p);
    else q('.star').remove();
    fill(q('.cnt'), countText(p));

    setImage(q('.pic img'), p);
    q('.name').textContent = title(p);
    q('.point').textContent = p.point;
    q('.t-price').textContent = priceTag(p);
    fill(q('.t-seen'), seenTag(p, link));

    fillCompare(q('.ba'), p.compare);

    const specs = texts(p.specs).slice(0, 4).map((s) => el('span', 'spec', s));
    if (specs.length) q('.specs').append(...specs);
    else q('.specs').remove();

    // 막대 폭은 실제 할인율 그대로다
    if (p.price.discount) {
      q('.meter-val').textContent = p.price.discount + '% 할인';
      q('.meter-fill').style.width = p.price.discount + '%';
    } else {
      q('.meter').remove();
    }

    if (filled(p.passNote)) q('.pass-text').textContent = '이런 분은 패스 — ' + p.passNote;
    else q('.pass').remove();

    const fact = q('.btn-fact');
    fact.setAttribute('aria-label', '3초 팩트체크 — ' + p.name);
    fact.addEventListener('click', () => openModal(p, fact));

    const buy = q('.btn-buy');
    if (link) {
      setBuy(buy, p, link, link.cta);
      buy.textContent = link.cta + ' 👉';
    } else {
      buy.remove();
    }
    return card;
  }

  /* ---------- 검색 ---------- */

  // 번호(01·1·#01·01번·wb01·[01]·01번 검색) / 플랫폼 코드(N02) / 일반 텍스트로 나눈다
  function parseQuery(raw) {
    const text = compact(raw);
    if (text === '' || text === '#' || text === 'wb') return { type: 'all' };

    // 댓글 문구를 붙여넣어도 찾도록 번호를 볼 때만 괄호와 끝말을 뗀다(상품명 검색에는 원문을 쓴다)
    const code = text.replace(/[[\](){}]/g, '').replace(/(검색어|검색|보기)$/, '');
    const num = /^(#|wb|no\.?)?0*(\d{1,2})(번)?$/.exec(code);
    if (num) {
      const number = num[2].padStart(2, '0');
      if (num[1] || num[3] || findProduct(number)) return { type: 'number', number };
    }

    const coded = /^([a-z])0*(\d{1,2})$/.exec(code);
    if (coded) {
      const platform = Object.keys(state.platforms).find((key) => {
        const c = state.platforms[key].code;
        return filled(c) && c.toLowerCase() === coded[1];
      });
      if (platform) return { type: 'platform', number: coded[2].padStart(2, '0'), platform };
    }

    return { type: 'text', text: text.replace(/,/g, '') };
  }

  function matches(p, query) {
    if (query.type === 'all') return true;
    if (query.type === 'number') return p.number === query.number;
    if (query.type === 'platform') {
      return p.number === query.number && buyLinks(p).some((l) => l.platform === query.platform);
    }
    const fields = [p.name, p.point, p.category, ...texts(p.specs), won(p.price.now)];
    return compact(fields.join('|')).replace(/,/g, '').includes(query.text);
  }

  /* ---------- 그리기 ---------- */

  function render() {
    if (!state.ready) return;
    const query = parseQuery(state.query);
    const filtering = query.type !== 'all' || state.category !== ALL;

    const items = state.products.filter((p) =>
      (state.category === ALL || p.category === state.category) && matches(p, query));
    if (state.shared) {
      items.sort((a, b) => (b.number === state.shared) - (a.number === state.shared));
    }

    dom.list.replaceChildren(...items.map((p) => {
      const card = state.cards.get(p.number);
      const shared = p.number === state.shared;
      const focus = query.type === 'platform' ? query.platform : (shared ? state.sharedPlatform : null);
      card.classList.toggle('is-shared', shared);
      if (!shared) card.classList.remove('pulse');
      card.querySelectorAll('.btn-buy').forEach((a) => {
        a.classList.toggle('is-focus', focus !== null && a.dataset.platform === focus);
      });
      return card;
    }));

    dom.chips.querySelectorAll('.chip').forEach((chip) => {
      chip.setAttribute('aria-pressed', String(chip.dataset.cat === state.category));
    });

    const searched = query.type !== 'all';
    dom.emptyTitle.textContent = searched ? '검색 결과가 없습니다' : '아직 올린 상품이 없어요';
    dom.emptyText.textContent = searched
      ? '다른 번호나 키워드로 다시 검색해보세요.'
      : '다른 카테고리를 눌러 보세요.';
    dom.empty.hidden = items.length > 0;
    dom.count.textContent = '상품 ' + items.length + '개';
    dom.top3.hidden = filtering || dom.top3List.childElementCount === 0;
    dom.clear.hidden = state.query === '';
  }

  function setQuery(text) {
    state.query = text;
    dom.search.value = text;
  }

  function resetFilters() {
    setQuery('');
    state.category = ALL;
    render();
  }

  /* ---------- 딥링크 ---------- */

  function toNumber(raw) {
    const m = /^#?(?:wb)?0*(\d{1,2})$/i.exec(String(raw).trim());
    return m ? m[1].padStart(2, '0') : null;
  }

  // #01 이 있으면 ?id= 보다 우선한다. 숫자가 아닌 해시는 딥링크로 보지 않는다
  function readUrl() {
    const params = new URLSearchParams(window.location.search);
    const platform = (params.get('p') || '').toLowerCase() || null;
    const fromHash = toNumber(window.location.hash);
    if (fromHash) return { number: fromHash, platform };
    if (params.has('id')) return { number: toNumber(params.get('id')), platform };
    return null;
  }

  let appliedUrl = null;

  function applyUrl(first) {
    // 해시 이동은 popstate와 hashchange가 함께 오므로 같은 주소는 한 번만 처리한다
    if (!state.ready || (!first && appliedUrl === window.location.href)) return;
    appliedUrl = window.location.href;

    const link = readUrl();
    const product = link && link.number ? findProduct(link.number) : null;
    state.shared = product ? product.number : null;
    state.sharedPlatform = product ? link.platform : null;

    if (!product) {
      render();
      if (link) showToast('없는 번호예요. 번호를 다시 확인해 주세요');
      return;
    }

    closeModal();
    if (first && 'scrollRestoration' in history) history.scrollRestoration = 'manual';
    resetFilters();
    const card = state.cards.get(product.number);
    if (!reducedMotion()) {
      card.classList.add('pulse');
      card.addEventListener('animationend', () => card.classList.remove('pulse'), { once: true });
    }
    requestAnimationFrame(() => card.scrollIntoView({ block: 'start' }));
  }

  let toastTimer = 0;

  function showToast(message) {
    clearTimeout(toastTimer);
    dom.toast.textContent = message;
    dom.toast.hidden = false;
    toastTimer = setTimeout(() => {
      dom.toast.hidden = true;
      dom.toast.textContent = '';
    }, TOAST_MS);
  }

  /* ---------- 3초 팩트체크 모달 ---------- */

  function fillList(selector, mark, items) {
    const box = dom.modal.querySelector(selector);
    box.hidden = items.length === 0;
    box.querySelector('ul').replaceChildren(...items.map((text) => {
      const li = el('li');
      const sign = el('span', 'mark', mark);
      sign.setAttribute('aria-hidden', 'true');
      li.append(sign, el('span', '', text));
      return li;
    }));
  }

  function fillModal(p) {
    const q = (selector) => dom.modal.querySelector(selector);
    const links = buyLinks(p);

    q('.m-no').textContent = badge(p);
    setImage(q('.m-img'), p);
    q('.m-cat').textContent = p.category;
    fill(q('.m-rate'), modalRate(p));
    q('.m-title').textContent = title(p);
    q('.t-price').textContent = priceTag(p);
    fill(q('.t-seen'), seenTag(p, links[0]));

    q('.m-why p').textContent = p.why || '';
    q('.m-why').hidden = !filled(p.why);
    fillList('.m-fit', '✔', texts(p.fit));
    fillList('.m-check', '!', texts(p.buyCheck));
    fillCompare(q('.m-ba'), p.compare);

    fill(q('.m-seen'), filled(p.price.checked) ? p.price.checked + ' 확인 가격:' : '');
    q('.m-sum').textContent = priceSummary(p);

    q('.m-ctas').replaceChildren(...links.map((link) => {
      const a = stamp('tpl-cta');
      setBuy(a, p, link, link.ctaLong);
      a.querySelector('.m-cta-text').textContent = link.ctaLong;
      return a;
    }));
    fill(q('.m-foot'), [...new Set(links.map(footText))].join(' · '));
  }

  let isOpen = false;
  let opener = null;
  let openTimer = 0;
  let closeTimer = 0;

  // 모달 밖 영역을 보조기기·키보드에서 숨긴다
  function setBackgroundInert(on) {
    Array.from(document.body.children).forEach((node) => {
      if (node !== dom.modal && node !== dom.toast) node.toggleAttribute('inert', on);
    });
  }

  function openModal(p, button) {
    clearTimeout(closeTimer); // 닫는 중에 다시 열면 앞선 숨김 예약을 취소한다
    clearTimeout(openTimer);
    isOpen = true;
    opener = button;
    fillModal(p);
    dom.modal.hidden = false;
    // 스크롤바가 사라지는 폭만큼 채워 뒤 화면이 옆으로 밀리지 않게 한다
    const bar = window.innerWidth - document.documentElement.clientWidth;
    if (bar > 0) document.body.style.paddingRight = bar + 'px';
    document.body.classList.add('modal-open');
    dom.sheet.scrollTop = 0;
    openTimer = setTimeout(() => dom.modal.classList.add('is-open'), OPEN_MS);
    dom.modalClose.focus({ preventScroll: true });
    setBackgroundInert(true);
  }

  function closeModal() {
    if (!isOpen) return;
    isOpen = false;
    clearTimeout(openTimer);
    dom.modal.classList.remove('is-open');
    setBackgroundInert(false);
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    opener = null;

    const finish = () => {
      dom.modal.hidden = true;
      document.body.classList.remove('modal-open');
      document.body.style.paddingRight = '';
    };
    if (reducedMotion()) finish();
    else closeTimer = setTimeout(finish, CLOSE_MS);
  }

  function trapFocus(event) {
    const items = Array.from(dom.modal.querySelectorAll('button, a[href]'));
    const first = items[0];
    const last = items[items.length - 1];
    const inside = dom.modal.contains(document.activeElement);
    if (event.shiftKey && (!inside || document.activeElement === first)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (!inside || document.activeElement === last)) {
      event.preventDefault();
      first.focus();
    }
  }

  /* ---------- 이벤트 ---------- */

  dom.search.addEventListener('input', () => {
    state.query = dom.search.value;
    render();
  });
  // 지우기는 검색어만 비우고 고른 카테고리는 유지한다
  dom.clear.addEventListener('click', () => {
    setQuery('');
    render();
    dom.search.focus();
  });
  dom.reset.addEventListener('click', () => {
    resetFilters();
    dom.search.focus({ preventScroll: true });
  });
  dom.modalClose.addEventListener('click', closeModal);
  dom.modal.querySelector('.modal-back').addEventListener('click', closeModal);
  document.addEventListener('keydown', (event) => {
    if (!isOpen) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
    } else if (event.key === 'Tab') {
      trapFocus(event);
    }
  });
  window.addEventListener('hashchange', () => applyUrl(false));
  window.addEventListener('popstate', () => applyUrl(false));

  load();
})();
