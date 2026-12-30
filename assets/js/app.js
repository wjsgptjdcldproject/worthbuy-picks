(function () {
  'use strict';

  const ALL = '전체';
  const UNKNOWN = '[미확인]';
  const CLOSE_MS = 120;
  const TOAST_MS = 2500;

  const byId = (id) => document.getElementById(id);
  const page = byId('page');
  const searchInput = byId('search');
  const searchClear = byId('search-clear');
  const chips = byId('chips');
  const top3 = byId('top3');
  const top3List = byId('top3-list');
  const count = byId('count');
  const list = byId('list');
  const empty = byId('empty');
  const modal = byId('modal');
  const modalTitle = byId('modal-title');
  const modalBody = byId('modal-body');
  const modalClose = byId('modal-close');
  const toast = byId('toast');

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let data = null;
  let products = [];
  let lastHref = location.href;
  let opener = null;
  let openerNumber = '';
  let closeTimer = 0;
  let toastTimer = 0;

  const state = { query: '', category: ALL, shared: null };

  /* ---------- 공통 도우미 ---------- */

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function icon(name) {
    return byId('icon-' + name).content.firstElementChild.cloneNode(true);
  }

  const hasText = (value) => typeof value === 'string' && value.trim() !== '';
  const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
  const comma = (value) => String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const won = (value) => comma(value) + '원';
  const squash = (value) => String(value).toLowerCase().replace(/\s+/g, '');
  const texts = (value) => (Array.isArray(value) ? value.filter(hasText) : []);

  function checkedLabel(date) {
    return hasText(date) ? date.slice(5) + ' 확인' : '';
  }

  function platformOf(link) {
    return (data.platforms && data.platforms[link.platform]) || {};
  }

  /* ---------- 데이터 ---------- */

  function uniqueByNumber(items) {
    const seen = new Set();
    return items.filter((item) => {
      if (seen.has(item.number)) {
        console.warn('번호가 겹쳐 첫 상품만 표시합니다: ' + item.number);
        return false;
      }
      seen.add(item.number);
      return true;
    });
  }

  function newestFirst(a, b) {
    if (a.added !== b.added) return a.added < b.added ? 1 : -1;
    return Number(b.number) - Number(a.number);
  }

  function load() {
    list.setAttribute('aria-busy', 'true');
    return fetch('data/products.json', { cache: 'no-cache' })
      .then((response) => {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      })
      .then((json) => {
        if (!json || !Array.isArray(json.products)) throw new Error('products 배열이 없습니다');
        data = json;
        products = uniqueByNumber(json.products).sort(newestFirst);
        renderSite();
        renderChips();
        renderTop3();
        applyDeepLink(false);
      })
      .catch((error) => {
        console.error(error);
        data = null;
        renderLoadError();
      })
      .then(() => list.removeAttribute('aria-busy'));
  }

  function renderLoadError() {
    const box = el('div', 'load-error');
    const retry = el('button', 'btn-line', '다시 불러오기');
    retry.id = 'retry';
    retry.type = 'button';
    retry.addEventListener('click', () => {
      retry.disabled = true;
      load();
    });
    box.append(el('p', '', '상품 정보를 불러오지 못했어요'), retry);
    list.replaceChildren(box);
    count.textContent = '';
    top3.hidden = true;
    empty.hidden = true;
  }

  /* ---------- 고정 영역 ---------- */

  function renderSite() {
    const site = data.site || {};
    // 상단 바는 짧은 문구(HTML 기본값 또는 site.topShort), 푸터는 전체 문장
    if (hasText(site.topShort)) byId('disclosure-top').textContent = site.topShort;
    if (hasText(data.disclosure)) byId('disclosure-bottom').textContent = data.disclosure;
    if (hasText(site.cadence)) byId('cadence').textContent = site.cadence;
  }

  function renderChips() {
    chips.replaceChildren(...texts(data.categories).map((name) => {
      const chip = el('button', 'chip', name);
      chip.type = 'button';
      chip.dataset.cat = name;
      return chip;
    }));
  }

  function renderTop3() {
    const head = byId('top3-head');
    const oldPill = head.querySelector('.top3-pill');
    if (oldPill) oldPill.remove();
    if (data.site && hasText(data.site.topBasis)) {
      head.append(el('span', 'top3-pill', data.site.topBasis));
    }

    const picks = products
      .filter((item) => isNumber(item.top) && item.status !== 'ended')
      .sort((a, b) => a.top - b.top)
      .slice(0, 3);

    top3List.replaceChildren(...picks.map((item) => {
      const row = outboundLink(item.links[0], 'top3-row');
      const thumb = el('img', 'top3-thumb');
      thumb.width = 44;
      thumb.height = 44;
      thumb.alt = '';
      thumb.decoding = 'async';
      thumb.src = item.image;
      row.append(
        el('span', 'top3-rank', String(item.top)),
        thumb,
        el('span', 'top3-name', item.name),
        el('span', 'top3-price', won(item.price.now))
      );
      const wrap = el('li');
      wrap.append(row);
      return wrap;
    }));
  }

  /* ---------- 검색 ---------- */

  // 01 · 1 · #01 · 01번 · wb01 · WB1 → "01"
  function toNumber(value) {
    const found = /^#?(?:wb)?(\d+)번?$/.exec(squash(value));
    return found ? String(parseInt(found[1], 10)).padStart(2, '0') : null;
  }

  // N02 → 02번 상품의 네이버 링크
  function toPlatformCode(query) {
    const found = /^#?([a-z])(\d+)번?$/.exec(query);
    if (!found) return null;
    const platforms = data.platforms || {};
    const key = Object.keys(platforms).find((name) =>
      hasText(platforms[name].code) && platforms[name].code.toLowerCase() === found[1]);
    return key ? { platform: key, number: toNumber(found[2]) } : null;
  }

  function matchesText(item, query) {
    return [item.name, item.point, item.category, won(item.price.now), item.price.now + '원']
      .some((value) => squash(value).includes(query));
  }

  function search() {
    const query = squash(state.query);
    if (!query) return { items: products, platform: null };

    const code = toPlatformCode(query);
    if (code) {
      return {
        items: products.filter((item) => item.number === code.number),
        platform: code.platform
      };
    }

    const exact = products.filter((item) => item.number === toNumber(query));
    if (exact.length) return { items: exact, platform: null };

    return { items: products.filter((item) => matchesText(item, query)), platform: null };
  }

  /* ---------- 목록 ---------- */

  function render() {
    const result = search();
    let items = result.items;
    if (state.category !== ALL) {
      items = items.filter((item) => item.category === state.category);
    }

    const sharedNumber = state.shared ? state.shared.number : null;
    if (sharedNumber) {
      items = items.filter((item) => item.number === sharedNumber)
        .concat(items.filter((item) => item.number !== sharedNumber));
    }

    list.replaceChildren(...items.map((item) => {
      const isShared = item.number === sharedNumber;
      const focus = result.platform || (isShared ? state.shared.platform : null);
      return renderCard(item, isShared, focus);
    }));

    const filtered = squash(state.query) !== '' || state.category !== ALL;
    count.textContent = '상품 ' + items.length + '개';
    empty.hidden = items.length > 0;
    top3.hidden = filtered || !top3List.firstElementChild;
    searchClear.hidden = searchInput.value === '';
    chips.querySelectorAll('.chip').forEach((chip) => {
      chip.setAttribute('aria-pressed', String(chip.dataset.cat === state.category));
    });
  }

  // 쿠팡 파트너스 단축 링크에만 subId 를 붙인다(다른 판매처 URL 은 건드리지 않는다)
  function linkHref(link) {
    if (!hasText(link.url) || !link.url.startsWith('https:')) return '';
    if (!hasText(link.subId)) return link.url;
    try {
      const url = new URL(link.url);
      if (url.hostname !== 'link.coupang.com') return link.url;
      url.searchParams.set('subId', link.subId);
      return url.toString();
    } catch (error) {
      return link.url;
    }
  }

  function outboundLink(link, className) {
    const anchor = el('a', className);
    const href = linkHref(link);
    if (href) anchor.href = href;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer sponsored';
    return anchor;
  }

  function buyButton(link, className) {
    const platform = platformOf(link);
    const anchor = outboundLink(link, className);
    anchor.append(el('span', '', platform.cta || '판매처에서 보기'), icon('out'));
    return anchor;
  }

  function endedButton(className) {
    return el('span', className + ' is-ended', '판매 종료');
  }

  function renderCard(item, isShared, focusPlatform) {
    const ended = item.status === 'ended';
    const card = el('article', isShared ? 'card is-shared' : 'card');
    card.dataset.num = item.number;
    if (isShared) card.append(el('span', 'shared-pill', '공유받은 상품'));

    const thumbLink = ended ? el('div', 'thumb-link') : outboundLink(item.links[0], 'thumb-link');
    if (!ended) thumbLink.setAttribute('aria-label', item.name + ' 썸네일');
    const thumb = el('img', 'thumb');
    thumb.loading = 'lazy';
    thumb.decoding = 'async';
    thumb.width = 92;
    thumb.height = 92;
    thumb.alt = '';
    thumb.src = item.image;
    thumbLink.append(thumb);

    const body = el('div', 'card-body');
    body.append(
      renderTopRow(item),
      el('h3', 'name', item.name),
      el('p', 'point', item.point),
      renderPriceRow(item.price)
    );

    if (hasText(item.passNote)) {
      const pass = el('p', 'pass');
      pass.append(el('span', 'pass-tag', '이런 분은 패스'), ' ' + item.passNote);
      body.append(pass);
    }

    body.append(renderActions(item, ended, focusPlatform));
    card.append(thumbLink, body);
    return card;
  }

  function renderTopRow(item) {
    const row = el('div', 'row-top');
    row.append(el('span', 'num', 'WB' + item.number), el('span', 'cat', item.category));
    if (isNumber(item.price.discount)) {
      row.append(el('span', 'discount', item.price.discount + '%'));
    }
    return row;
  }

  function renderPriceRow(price) {
    const row = el('div', 'price-row');
    row.append(el('span', 'price-now', won(price.now)));
    if (isNumber(price.list)) row.append(el('s', 'price-list', won(price.list)));
    if (hasText(price.checked)) row.append(el('span', 'price-checked', checkedLabel(price.checked)));
    return row;
  }

  function renderActions(item, ended, focusPlatform) {
    const actions = el('div', 'actions');
    const summary = el('button', 'btn-summary', '🔍 3초 요약');
    summary.type = 'button';
    summary.dataset.num = item.number;
    summary.setAttribute('aria-haspopup', 'dialog');
    actions.append(summary);

    if (ended) {
      actions.append(endedButton('btn-buy'));
      return actions;
    }

    if (item.links.length > 1) actions.classList.add('is-multi');
    item.links.forEach((link, index) => {
      const button = buyButton(link, index === 0 ? 'btn-buy' : 'btn-buy alt');
      if (focusPlatform && link.platform === focusPlatform) button.classList.add('is-focus');
      actions.append(button);
    });
    return actions;
  }

  function resetFilters() {
    state.query = '';
    state.category = ALL;
    searchInput.value = '';
    render();
  }

  /* ---------- 3초 요약 ---------- */

  function reviewFacts(review) {
    if (!review) return [];
    return [
      '리뷰 ' + (isNumber(review.count) ? comma(review.count) + '건' : UNKNOWN),
      '평점 ' + (isNumber(review.rating) ? String(review.rating) : UNKNOWN)
    ];
  }

  function reviewLine(item) {
    const facts = reviewFacts(item.review);
    if (!facts.length) return '';
    const label = platformOf(item.links[0]).label;
    const basis = hasText(item.review.checked) ? checkedLabel(item.review.checked) : '';
    const parts = facts.slice();
    if (basis) parts.push(basis);
    return (label ? label + ' ' : '') + parts.join(' · ');
  }

  // 서브줄에 이미 나온 리뷰 수·평점 조각을 뺀 나머지 문장
  function reviewRest(item) {
    const text = item.summary && item.summary.reviews;
    if (!hasText(text)) return '';
    const facts = reviewFacts(item.review);
    return text.split(' · ')
      .filter((part) => hasText(part) && !facts.some((fact) => part.includes(fact)))
      .join(' · ');
  }

  function modalNote(link) {
    return link.affiliate === true
      ? '이 페이지 링크는 제휴 활동으로 수수료를 받습니다.'
      : '판매처 상품 페이지로 이동합니다. 가격·재고는 판매처에서 확인하세요.';
  }

  function summaryList(title, kind, values) {
    const items = texts(values);
    if (!items.length) return [];
    const block = el('section', 'modal-block is-' + kind);
    const ul = el('ul');
    items.forEach((text) => {
      const li = el('li');
      li.append(icon(kind), el('span', '', text));
      ul.append(li);
    });
    block.append(el('h3', '', title), ul);
    return [block];
  }

  function summaryContent(item) {
    const summary = item.summary || {};
    const nodes = [];

    const review = reviewLine(item);
    if (review) nodes.push(el('p', 'modal-sub', review));

    nodes.push(
      ...summaryList('장점', 'pros', summary.pros),
      ...summaryList('단점', 'cons', summary.cons),
      ...summaryList('구매 전 체크', 'checks', summary.checks)
    );

    const rest = reviewRest(item);
    if (rest) {
      const block = el('section', 'modal-block');
      block.append(el('h3', '', '리뷰'), el('p', '', rest));
      nodes.push(block);
    }

    const price = el('div', 'modal-price');
    price.append(el('span', 'price-now', won(item.price.now)));
    if (hasText(item.price.checked)) {
      price.append(el('span', 'price-checked', checkedLabel(item.price.checked)));
    }
    if (hasText(item.price.note)) price.append(el('p', 'price-note', item.price.note));
    nodes.push(price);

    nodes.push(
      item.status === 'ended'
        ? endedButton('btn-buy modal-buy')
        : buyButton(item.links[0], 'btn-buy modal-buy'),
      el('p', 'modal-note', modalNote(item.links[0]))
    );
    // 제휴 링크면 법정 고지 전체 문장도 함께 보인다
    if (item.links[0].affiliate === true && hasText(data.disclosure)) {
      nodes.push(el('p', 'modal-note', data.disclosure));
    }
    return nodes;
  }

  const isModalOpen = () => !modal.hidden && !modal.classList.contains('is-closing');

  function openModal(button) {
    const item = products.find((entry) => entry.number === button.dataset.num);
    if (!item) return;

    clearTimeout(closeTimer);
    opener = button;
    openerNumber = item.number;
    modalTitle.textContent = 'WB' + item.number + ' · ' + item.name;
    modalBody.replaceChildren(...summaryContent(item));

    // 스크롤바가 사라지며 화면이 밀리지 않게 그 폭만큼 채운다
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.paddingRight = scrollbar > 0 ? scrollbar + 'px' : '';
    document.body.classList.add('no-scroll');

    modal.classList.remove('is-closing');
    modal.hidden = false;
    modalBody.scrollTop = 0;
    page.inert = true;
    modalClose.focus();
  }

  function closeModal() {
    if (!isModalOpen()) return;

    page.inert = false;
    document.body.classList.remove('no-scroll');
    document.body.style.paddingRight = '';

    // 목록이 다시 그려졌으면 같은 번호의 새 버튼으로 돌아간다
    const target = opener && opener.isConnected
      ? opener
      : list.querySelector('.btn-summary[data-num="' + openerNumber + '"]');
    if (target) target.focus({ preventScroll: true });
    opener = null;

    if (reducedMotion.matches) {
      modal.hidden = true;
      return;
    }
    modal.classList.add('is-closing');
    closeTimer = setTimeout(() => {
      modal.hidden = true;
      modal.classList.remove('is-closing');
    }, CLOSE_MS);
  }

  function trapFocus(event) {
    const stops = Array.from(modal.querySelectorAll('button, a[href]'));
    const first = stops[0];
    const last = stops[stops.length - 1];
    const current = document.activeElement;
    if (!modal.contains(current)) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && current === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && current === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /* ---------- 딥링크 ---------- */

  // #01 이 있으면 우선, 없으면 ?id=01(&p=naver)
  function readDeepLink() {
    const hash = /^#(\d+)$/.exec(location.hash);
    if (hash) return { number: toNumber(hash[1]), platform: null };

    const params = new URLSearchParams(location.search);
    if (!hasText(params.get('id'))) return null;
    return {
      number: toNumber(params.get('id')),
      platform: (params.get('p') || '').toLowerCase() || null
    };
  }

  function applyDeepLink(smooth) {
    const link = readDeepLink();
    const found = Boolean(link) && products.some((item) => item.number === link.number);
    state.shared = found ? link : null;

    if (!found) {
      render();
      if (link) showToast('번호를 다시 확인해 주세요');
      return;
    }

    resetFilters();
    const card = list.querySelector('.is-shared');
    if (!reducedMotion.matches) card.classList.add('is-pulse');
    card.scrollIntoView({
      block: 'start',
      behavior: smooth && !reducedMotion.matches ? 'smooth' : 'auto'
    });
  }

  function onUrlChange() {
    // 해시 이동은 popstate 와 hashchange 를 함께 일으키므로 한 번만 처리한다
    if (location.href === lastHref) return;
    lastHref = location.href;
    if (!data) return;
    closeModal();
    applyDeepLink(true);
  }

  function showToast(message) {
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.add('is-on');
    toastTimer = setTimeout(() => toast.classList.remove('is-on'), TOAST_MS);
  }

  /* ---------- 이벤트 ---------- */

  searchInput.addEventListener('input', () => {
    state.query = searchInput.value;
    if (data) render();
    else searchClear.hidden = searchInput.value === '';
  });

  // 한글 조합 중 Enter 는 건너뛰고, 확정 Enter 에서만 모바일 키보드를 내린다
  searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) searchInput.blur();
  });

  searchClear.addEventListener('click', () => {
    if (data) {
      resetFilters();
    } else {
      searchInput.value = '';
      state.query = '';
      searchClear.hidden = true;
    }
    searchInput.focus();
  });

  chips.addEventListener('click', (event) => {
    const chip = event.target.closest('.chip');
    if (!chip) return;
    state.category = chip.dataset.cat;
    render();
  });

  byId('reset').addEventListener('click', () => {
    resetFilters();
    searchInput.focus({ preventScroll: true });
  });

  list.addEventListener('click', (event) => {
    const button = event.target.closest('.btn-summary');
    if (button) openModal(button);
  });

  modalClose.addEventListener('click', closeModal);

  modal.addEventListener('click', (event) => {
    if (event.target === modal) closeModal();
  });

  document.addEventListener('keydown', (event) => {
    if (!isModalOpen()) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
    } else if (event.key === 'Tab') {
      trapFocus(event);
    }
  });

  window.addEventListener('hashchange', onUrlChange);
  window.addEventListener('popstate', onUrlChange);

  // 새로고침 때 브라우저가 되살린 검색어와 화면 상태가 어긋나지 않게 비운다
  searchInput.value = '';
  load();
})();
