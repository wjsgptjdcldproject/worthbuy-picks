/* 돈값하네 픽 v3 — 목록·검색·딥링크·3초 요약 */
(function () {
  'use strict';

  const DATA_URL = 'data/products.json';
  const ALL = '전체';
  const TOAST_MS = 2500;
  const CLOSE_MS = 140;
  const HOSTS = [
    'coupang.com', 'www.coupang.com', 'link.coupang.com',
    'naver.me', 'smartstore.naver.com', 'brand.naver.com',
    'kko.to', 'toss.im'
  ];

  const $ = (id) => document.getElementById(id);
  const dom = {
    search: $('search'), clear: $('search-clear'), chips: $('chips'),
    top3: $('top3'), top3List: $('top3-list'), top3Basis: $('top3-basis'),
    count: $('count'), list: $('list'), empty: $('empty'), reset: $('reset'),
    modal: $('modal'), modalBadge: $('modal-badge'), modalTitle: $('modal-title'),
    modalBody: $('modal-body'), modalClose: $('modal-close'),
    cadence: $('cadence'), toast: $('toast')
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
  const code = (p) => 'WB' + p.number;
  const seenLabel = (p) => (filled(p.price.checked) ? p.price.checked.slice(5) + ' 확인' : '');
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

  function icon(name) {
    const svg = stamp('tpl-icon');
    svg.querySelector('use').setAttribute('href', '#i-' + name);
    return svg;
  }

  // 값이 있으면 글자를 넣고, 없으면 자리를 없앤다
  function fill(node, text) {
    if (filled(text)) node.textContent = text;
    else node.remove();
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
      url.searchParams.set('subId', filled(link.subId) ? link.subId : code(product));
    }
    return url.href;
  }

  function buyLinks(product) {
    return (Array.isArray(product.links) ? product.links : [])
      .map((link) => {
        const platform = state.platforms[link.platform];
        return {
          platform: link.platform,
          url: buildUrl(product, link),
          cta: platform && filled(platform.cta) ? platform.cta : '판매처에서 보기'
        };
      })
      .filter((link) => link.url);
  }

  function buyButton(product, link, className) {
    const a = stamp('tpl-buy');
    a.className = className;
    a.href = link.url;
    a.dataset.platform = link.platform;
    a.querySelector('.cta-label').textContent = link.cta;
    a.setAttribute('aria-label', link.cta + ' — ' + product.name + ' (새 창)');
    return a;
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
    const site = data.site || {};
    state.platforms = data.platforms || {};
    state.categories = data.categories;
    state.products = uniqueProducts(data.products).sort(byNewest);
    state.cards = new Map(state.products.map((p) => [p.number, buildCard(p)]));

    if (filled(site.cadence)) dom.cadence.textContent = site.cadence;
    dom.top3Basis.textContent = site.topBasis || '';
    dom.top3Basis.hidden = !filled(site.topBasis);

    buildChips();
    buildTop3();
    state.ready = true;
    applyUrl(true);
  }

  function showLoadError() {
    state.ready = false;
    dom.top3.hidden = true;
    dom.empty.hidden = true;
    const box = el('div', 'notice');
    const retry = el('button', 'btn-ink', '다시 불러오기');
    retry.id = 'retry';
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

  function buildTop3() {
    const ranked = state.products
      .filter((p) => isNum(p.top) && p.status !== 'ended')
      .sort((a, b) => a.top - b.top)
      .slice(0, 3);

    dom.top3List.replaceChildren(...ranked.flatMap((p) => {
      const link = buyLinks(p)[0];
      if (!link) return [];
      const li = stamp('tpl-top');
      const a = li.querySelector('.top3-item');
      a.href = link.url;
      a.setAttribute('aria-label',
        'TOP ' + p.top + ' ' + p.name + ', ' + won(p.price.now) + ', ' + link.cta + ' (새 창)');
      li.querySelector('.thumb').src = p.image;
      li.querySelector('.top3-rank').textContent = p.top;
      li.querySelector('.top3-name').textContent = p.name;
      fill(li.querySelector('.top3-off'), p.price.discount ? p.price.discount + '%' : '');
      li.querySelector('.top3-now').textContent = won(p.price.now);
      return [li];
    }));
  }

  /* ---------- 카드 ---------- */

  function specChips(product) {
    return texts(product.specs).slice(0, 4).map((s) => el('span', 'spec', s));
  }

  function verdictRow(row, text) {
    if (filled(text)) row.querySelector('.v-text').textContent = text;
    else row.remove();
  }

  function buildCard(p) {
    const card = stamp('tpl-card');
    const q = (selector) => card.querySelector(selector);
    const links = buyLinks(p);
    const ended = p.status === 'ended';

    card.dataset.num = p.number;

    const photo = q('.thumb');
    photo.alt = p.name;
    photo.src = p.image;
    const photoLink = q('.thumb-link');
    if (links[0]) {
      photoLink.href = links[0].url;
      photoLink.setAttribute('aria-label', p.name + ' 썸네일, ' + links[0].cta + ' (새 창)');
    }

    q('.num').textContent = code(p);
    q('.cat').textContent = p.category;
    fill(q('.discount'), p.price.discount ? p.price.discount + '%' : '');
    fill(q('.top-badge'), ended ? '판매 종료' : (isNum(p.top) ? 'TOP ' + p.top : ''));

    q('.name').textContent = p.name;
    q('.point').textContent = p.point;

    const specs = specChips(p);
    if (specs.length) q('.spec-row').append(...specs);
    else q('.spec-row').remove();

    verdictRow(q('.good'), texts(p.summary && p.summary.pros)[0]);
    verdictRow(q('.pass'), p.passNote);

    q('.price-now').textContent = won(p.price.now);
    fill(q('.price-list'), isNum(p.price.list) ? won(p.price.list) : '');
    fill(q('.price-checked'), seenLabel(p));

    const summary = q('.btn-summary');
    summary.dataset.num = p.number;
    summary.setAttribute('aria-label', '3초 요약 — ' + p.name);
    summary.addEventListener('click', () => openModal(p, summary));

    const multi = links.length > 1;
    const actions = q('.actions');
    actions.classList.toggle('multi', multi);
    actions.append(...links.map((link) => buyButton(p, link, multi ? 'btn-buy alt' : 'btn-buy')));
    return card;
  }

  /* ---------- 검색 ---------- */

  // 번호(01·1·#01·01번·wb01) / 플랫폼 코드(N02) / 일반 텍스트로 나눈다
  function parseQuery(raw) {
    const text = compact(raw);
    if (text === '' || text === '#' || text === 'wb') return { type: 'all' };

    const num = /^(#|wb)?0*(\d{1,2})(번)?$/.exec(text);
    if (num) {
      const number = num[2].padStart(2, '0');
      if (num[1] || num[3] || findProduct(number)) return { type: 'number', number };
    }

    const coded = /^([a-z])0*(\d{1,2})$/.exec(text);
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
    const haystack = compact([p.name, p.point, p.category, won(p.price.now)].join('|')).replace(/,/g, '');
    return haystack.includes(query.text);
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
      markShared(card, shared);
      card.querySelectorAll('.btn-buy').forEach((a) => {
        a.classList.toggle('is-focus', focus !== null && a.dataset.platform === focus);
      });
      return card;
    }));

    dom.chips.querySelectorAll('.chip').forEach((chip) => {
      chip.setAttribute('aria-pressed', String(chip.dataset.cat === state.category));
    });
    dom.count.textContent = items.length ? '상품 ' + items.length + '개' : '0개';
    dom.empty.hidden = items.length > 0;
    dom.top3.hidden = filtering || dom.top3List.childElementCount === 0;
    dom.clear.hidden = state.query === '' && state.category === ALL;
  }

  function markShared(card, on) {
    card.classList.toggle('is-shared', on);
    const pill = card.querySelector('.shared-pill');
    if (on && !pill) card.querySelector('.card-body').prepend(el('p', 'shared-pill', '공유받은 상품'));
    if (!on) {
      card.classList.remove('pulse');
      if (pill) pill.remove();
    }
  }

  function resetFilters() {
    state.query = '';
    state.category = ALL;
    dom.search.value = '';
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
      if (link) showToast('번호를 다시 확인해 주세요');
      return;
    }

    if (!dom.modal.hidden) closeModal();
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

  /* ---------- 3초 요약 모달 ---------- */

  function pointList(items, iconName) {
    const ul = el('ul', 'points');
    items.forEach((text) => {
      const li = el('li');
      li.append(icon(iconName), el('span', '', text));
      ul.append(li);
    });
    return ul;
  }

  function block(tag, className, title, content) {
    const box = el(tag, className);
    box.append(el('h3', '', title), content);
    return box;
  }

  function modalPhoto(p) {
    const box = el('div', 'media modal-media');
    const img = el('img', 'thumb');
    img.width = 358;
    img.height = 224;
    img.alt = p.name;
    img.src = p.image;
    box.append(img, el('span', 'num', code(p)), el('span', 'cat', p.category));
    if (p.price.discount) box.append(el('span', 'discount', p.price.discount + '%'));
    return box;
  }

  function conclusion(iconName, content, className) {
    const row = el('div', 'concl' + (className ? ' ' + className : ''));
    row.append(icon(iconName), content);
    return row;
  }

  function conclusions(p) {
    const box = el('div', 'verdict-chips');

    const price = el('div', 'concl-price');
    price.append(el('b', '', won(p.price.now)));
    if (p.price.discount) price.append(el('span', 'off', p.price.discount + '% 할인'));
    if (isNum(p.price.list)) price.append(el('s', '', won(p.price.list)));
    box.append(conclusion('won', price));

    const review = p.review || {};
    const rated = isNum(review.rating);
    const counted = isNum(review.count);
    if (rated || counted) {
      const line = el('div', 'concl-review');
      if (rated) {
        line.append(el('span', 'rate', '★ ' + review.rating));
        if (counted) line.append(' · 후기 ' + comma(review.count) + '건');
      } else {
        line.textContent = '리뷰 ' + comma(review.count) + '건 · 평점 [미확인]';
      }
      box.append(conclusion('chat', line, 'review'));
    }

    const specs = specChips(p);
    if (specs.length) {
      const row = el('div', 'spec-row');
      row.append(...specs);
      box.append(conclusion('list', row));
    }
    return box;
  }

  function prosAndCons(pros, cons) {
    const grid = el('div', 'pc-grid');
    if (pros.length) grid.append(block('section', 'pc pros', '장점', pointList(pros, 'check')));
    if (cons.length) grid.append(block('section', 'pc cons', '단점', pointList(cons, 'minus')));
    grid.classList.toggle('single', grid.childElementCount === 1);
    return grid;
  }

  function priceBox(p) {
    const box = el('div', 'price-box');
    const line = el('div', 'price-line');
    line.append(el('b', '', won(p.price.now)));
    if (p.price.discount) line.append(el('span', 'off', p.price.discount + '%'));
    if (isNum(p.price.list)) line.append(el('s', '', won(p.price.list)));
    if (seenLabel(p)) line.append(el('span', 'seen', seenLabel(p)));
    box.append(line);
    if (filled(p.price.note)) box.append(el('p', 'price-note', p.price.note));
    return box;
  }

  function modalContent(p) {
    const summary = p.summary || {};
    const pros = texts(summary.pros);
    const cons = texts(summary.cons);
    const checks = texts(summary.checks);
    const links = buyLinks(p);
    const parts = [modalPhoto(p)];

    if (seenLabel(p)) {
      parts.push(el('p', 'modal-caption', seenLabel(p) + ' 가격 · 판매처에서 실시간 확인'));
    }
    parts.push(conclusions(p));
    if (pros.length || cons.length) parts.push(prosAndCons(pros, cons));
    if (checks.length) parts.push(block('section', 'checks', '구매 전 체크', pointList(checks, 'alert')));
    if (filled(summary.reviews)) {
      parts.push(block('section', 'reviews', '리뷰', el('p', '', summary.reviews)));
    }
    parts.push(priceBox(p));
    if (links.length) {
      const stack = el('div', 'cta-stack');
      stack.append(...links.map((link) => buyButton(p, link, 'btn-cta')));
      parts.push(stack);
    }
    parts.push(el('p', 'modal-foot', '제휴 활동으로 수수료를 받습니다 · 가격·재고는 판매처에서 확인하세요.'));
    return parts;
  }

  let opener = null;
  let closeTimer = 0;

  // 모달 밖 영역을 보조기기·키보드에서 숨긴다
  function setBackgroundInert(on) {
    Array.from(document.body.children).forEach((node) => {
      if (node !== dom.modal && node !== dom.toast) node.toggleAttribute('inert', on);
    });
  }

  function openModal(p, button) {
    clearTimeout(closeTimer);
    opener = button;
    dom.modal.classList.remove('closing');
    dom.modalBadge.textContent = code(p);
    dom.modalTitle.textContent = code(p) + ' · ' + p.name;
    dom.modalBody.replaceChildren(...modalContent(p));
    dom.modal.hidden = false;
    dom.modalBody.scrollTop = 0;
    document.body.classList.add('no-scroll');
    dom.modalClose.focus({ preventScroll: true });
    setBackgroundInert(true);
  }

  function closeModal() {
    if (dom.modal.hidden || dom.modal.classList.contains('closing')) return;
    setBackgroundInert(false);
    document.body.classList.remove('no-scroll');
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    opener = null;

    const finish = () => {
      dom.modal.hidden = true;
      dom.modal.classList.remove('closing');
      dom.modalBody.replaceChildren();
    };
    if (reducedMotion()) {
      finish();
      return;
    }
    dom.modal.classList.add('closing');
    closeTimer = setTimeout(finish, CLOSE_MS);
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
  dom.clear.addEventListener('click', () => {
    resetFilters();
    dom.search.focus();
  });
  dom.reset.addEventListener('click', () => {
    resetFilters();
    dom.search.focus({ preventScroll: true });
  });
  dom.modalClose.addEventListener('click', closeModal);
  dom.modal.addEventListener('click', (event) => {
    if (event.target === dom.modal) closeModal();
  });
  document.addEventListener('keydown', (event) => {
    if (dom.modal.hidden || dom.modal.classList.contains('closing')) return;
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
