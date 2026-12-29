(function () {
  'use strict';

  var DATA_URL = './data/products.json';
  var SAMPLE_MESSAGE = '샘플 상품이에요 — 실제 링크로 교체되면 연결됩니다';
  var LINK_REL = 'noopener noreferrer sponsored';
  var SVG_NS = 'http://www.w3.org/2000/svg';

  var dom = {
    scroller: document.getElementById('scroller'),
    search: document.getElementById('search'),
    clear: document.getElementById('search-clear'),
    chips: document.getElementById('chips'),
    top3: document.getElementById('top3'),
    top3List: document.getElementById('top3-list'),
    summary: document.getElementById('summary'),
    list: document.getElementById('list'),
    toast: document.getElementById('toast')
  };

  var state = {
    products: [],
    byKey: Object.create(null),
    platforms: {},
    query: '',
    category: '',
    shared: null,      // { key: '1', platform: 'naver' | '' }
    pulse: false       // 딥링크 직후 한 번만 강조 애니메이션
  };

  var toastTimer = 0;
  var notice = null;

  /* ---------- 도우미 ---------- */

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function button(className, text, onClick) {
    var node = el('button', className, text);
    node.type = 'button';
    node.addEventListener('click', function (event) {
      event.stopPropagation();
      onClick(node);
    });
    return node;
  }

  function empty(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  // '01' · '001' · '1' 을 같은 번호로 취급한다.
  function toKey(value) {
    return String(value).replace(/^0+(?=\d)/, '');
  }

  function normalize(value) {
    return String(value === undefined || value === null ? '' : value)
      .normalize('NFC').toLowerCase().replace(/[\s·]/g, '');
  }

  // 받침이 있는 숫자(영·일·삼·육·칠·팔) 뒤에는 '을', 나머지는 '를'
  function objectParticle(number) {
    return /[013678]$/.test(String(number)) ? '을' : '를';
  }

  function isEnded(product) {
    return product.status === 'ended';
  }

  function platformOf(id) {
    var has = Object.prototype.hasOwnProperty.call(state.platforms, id);
    return has ? state.platforms[id] : { code: null, label: '판매처', cta: '상품 보기 →' };
  }

  // 플랫폼 이름(naver) 또는 코드(N)를 플랫폼 id로 바꾼다.
  function findPlatform(value) {
    var wanted = String(value || '').trim().toLowerCase();
    if (!wanted) return '';
    var ids = Object.keys(state.platforms);
    for (var i = 0; i < ids.length; i += 1) {
      var code = state.platforms[ids[i]].code;
      if (ids[i].toLowerCase() === wanted) return ids[i];
      if (code && String(code).toLowerCase() === wanted) return ids[i];
    }
    return '';
  }

  // '01' '#1' '01번' 'N01' → { key, platform }. 번호 형식이 아니면 null
  function parseNumber(raw) {
    var text = String(raw || '').replace(/\s+/g, '');
    var match = /^#?([a-z]?)(\d+)번?$/i.exec(text);
    if (!match) return null;
    var platform = match[1] ? findPlatform(match[1]) : '';
    if (match[1] && !platform) return null;
    return { key: toKey(match[2]), platform: platform };
  }

  function isHttp(url) {
    return /^https?:\/\//i.test(String(url || ''));
  }

  /* ---------- 토스트 · 안내 배너 ---------- */

  function showToast(message, detail) {
    window.clearTimeout(toastTimer);
    empty(dom.toast);
    dom.toast.appendChild(el('span', 'toast-message', message));
    if (detail) dom.toast.appendChild(el('span', 'toast-detail', detail));
    dom.toast.classList.add('is-show');
    toastTimer = window.setTimeout(function () {
      dom.toast.classList.remove('is-show');
    }, detail ? 4000 : 2800);
  }

  function showNotice(message) {
    if (!notice) {
      notice = el('p', 'notice');
      notice.id = 'notice';
      dom.top3.parentNode.insertBefore(notice, dom.top3);
    }
    notice.textContent = message;
    notice.hidden = !message;
  }

  /* ---------- 링크 ---------- */

  function bindLink(anchor, product, link) {
    var blocked = product.sample === true || !isHttp(link.url);
    anchor.href = isHttp(link.url) ? link.url : '#';
    anchor.target = '_blank';
    anchor.rel = LINK_REL;

    function onActivate(event) {
      event.stopPropagation();
      if (!blocked) return;
      event.preventDefault();
      showToast(SAMPLE_MESSAGE);
    }

    anchor.addEventListener('click', onActivate);
    anchor.addEventListener('auxclick', function (event) {
      if (event.button === 1) onActivate(event);
    });
  }

  function shareUrl(product) {
    return location.origin + location.pathname.replace(/index\.html$/, '') +
      '?id=' + encodeURIComponent(product.number);
  }

  function legacyCopy(text) {
    var area = el('textarea', 'copy-buffer');
    var previous = document.activeElement;
    var copied = false;
    area.value = text;
    area.setAttribute('readonly', '');
    area.setAttribute('aria-hidden', 'true');
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    try {
      copied = document.execCommand('copy');
    } catch (error) {
      copied = false;
    }
    document.body.removeChild(area);
    if (previous && previous.focus) previous.focus({ preventScroll: true });
    return copied;
  }

  function copyLink(product) {
    var url = shareUrl(product);

    function report(copied) {
      showToast(copied ? '링크를 복사했어요' : '복사하지 못했어요', url);
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        report(true);
      }, function () {
        report(legacyCopy(url));
      });
    } else {
      report(legacyCopy(url));
    }
  }

  function copyIcon() {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '20');
    svg.setAttribute('height', '20');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    [
      'M10 13.5a4 4 0 0 0 6 .4l2.8-2.8a4 4 0 0 0-5.7-5.7l-1.4 1.4',
      'M14 10.5a4 4 0 0 0-6-.4l-2.8 2.8a4 4 0 0 0 5.7 5.7l1.4-1.4'
    ].forEach(function (d) {
      var path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '2');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);
    });
    return svg;
  }

  /* ---------- 카드 ---------- */

  function thumb(product, size) {
    var img = el('img', 'thumb');
    img.width = size;
    img.height = size;
    img.alt = '';
    // 외부 이미지 요청을 만들지 않도록 로컬 경로만 허용한다.
    if (product.image && !/^([a-z][a-z\d+.-]*:|\/\/)/i.test(product.image)) {
      img.src = './' + String(product.image).replace(/^\.?\//, '');
    }
    return img;
  }

  function platformClass(prefix, id) {
    return prefix + String(id).replace(/[^\w-]/g, '');
  }

  function cardBody(product) {
    var body = el('span', 'card-body');
    var meta = el('span', 'meta');
    meta.appendChild(el('span', 'num', '#' + product.number));
    if (product.links.length > 1) {
      product.links.forEach(function (link) {
        var platform = platformOf(link.platform);
        if (!platform.code) return;
        var badge = el('span', 'plat ' + platformClass('plat-', link.platform), platform.code);
        badge.title = platform.label;
        meta.appendChild(badge);
      });
    }
    if (isEnded(product)) {
      meta.appendChild(el('span', 'badge badge-ended', '판매 종료'));
    } else if (product.sample === true) {
      meta.appendChild(el('span', 'badge', '샘플 — 실제 링크 교체 예정'));
    }
    body.appendChild(meta);
    body.appendChild(el('span', 'name', product.name));
    if (product.point) body.appendChild(el('span', 'point', product.point));
    if (product.caution) body.appendChild(el('span', 'caution', product.caution));

    var priceRow = el('span', 'price-row');
    if (product.price) priceRow.appendChild(el('span', 'price', product.price));
    if (product.priceChecked) {
      priceRow.appendChild(el('span', 'price-checked', '가격 확인 ' + product.priceChecked));
    }
    if (priceRow.firstChild) body.appendChild(priceRow);
    return body;
  }

  function cardActions(product, focusPlatform) {
    var actions = el('div', 'actions');
    var copy = button('copy', null, function () { copyLink(product); });
    copy.setAttribute('aria-label', '링크 복사');
    copy.title = '링크 복사';
    copy.appendChild(copyIcon());
    actions.appendChild(copy);

    if (isEnded(product)) {
      var ended = el('button', 'cta is-ended', '판매 종료');
      ended.type = 'button';
      ended.disabled = true;
      actions.appendChild(ended);
      var replacement = replacementOf(product);
      if (replacement) {
        actions.appendChild(button('cta cta-alt cta-replace',
          '대체 상품 #' + replacement.number + ' 보기',
          function () {
            showNotice('');
            openShared(replacement, '');
          }));
      }
      return actions;
    }

    product.links.forEach(function (link, index) {
      var className = 'cta';
      if (index > 0) className += ' cta-alt ' + platformClass('is-', link.platform);
      if (focusPlatform && link.platform === focusPlatform) className += ' is-focus';
      var cta = el('a', className, platformOf(link.platform).cta);
      bindLink(cta, product, link);
      actions.appendChild(cta);
    });
    return actions;
  }

  function createCard(product, options) {
    var card = el('article', 'card');
    card.dataset.id = product.number;
    if (isEnded(product)) card.classList.add('is-ended-card');
    if (options.shared) {
      card.classList.add('is-shared');
      if (options.pulse) card.classList.add('is-pulse');
      card.appendChild(el('span', 'ribbon', '공유받은 상품'));
    }

    var hit;
    if (isEnded(product)) {
      hit = el('div', 'card-hit');
    } else {
      hit = el('a', 'card-hit');
      hit.setAttribute('aria-label', product.name + ' 제휴 링크로 이동');
      var primaryLink = product.links[0];
      if (options.platform) {
        for (var pi = 0; pi < product.links.length; pi++) {
          if (product.links[pi].platform === options.platform) { primaryLink = product.links[pi]; break; }
        }
      }
      bindLink(hit, product, primaryLink);
    }
    hit.appendChild(thumb(product, 96));
    hit.appendChild(cardBody(product));
    card.appendChild(hit);
    card.appendChild(cardActions(product, options.platform));
    return card;
  }

  /* ---------- 목록 계산 ---------- */

  function replacementOf(product) {
    if (!product.replacement) return null;
    var hit = parseNumber(product.replacement);
    var target = hit ? state.byKey[hit.key] : null;
    return target && target !== product && !isEnded(target) ? target : null;
  }

  function matchesText(product, needle) {
    return [product.name, product.point, product.category, product.price].some(function (field) {
      return normalize(field).indexOf(needle) !== -1;
    });
  }

  function currentView() {
    var hit = parseNumber(state.query);
    var exact = hit ? state.byKey[hit.key] : null;
    var items;

    if (exact) {
      items = [exact];
    } else if (hit) {
      // 번호 형식인데 해당 번호 상품이 없으면 글이 아니라 '번호 없음' 안내 + 최신 목록 전체
      items = state.products.slice();
    } else {
      var needle = normalize(state.query).replace(/^#/, '');
      items = needle
        ? state.products.filter(function (product) { return matchesText(product, needle); })
        : state.products.slice();
    }
    if (state.category) {
      items = items.filter(function (product) { return product.category === state.category; });
    }
    if (state.shared) {
      var pinned = items.filter(function (product) { return product.key === state.shared.key; });
      items = pinned.concat(items.filter(function (product) {
        return product.key !== state.shared.key;
      }));
    }
    return { items: items, exact: exact, platform: exact ? hit.platform : '', missing: Boolean(hit && !exact) };
  }

  function summaryText(view) {
    var count = view.items.length + '개';
    if (view.exact && view.items.length && view.platform) {
      var linked = view.exact.links.some(function (link) { return link.platform === view.platform; });
      if (!linked) {
        return '#' + view.exact.number + ' 상품에는 ' + platformOf(view.platform).label + ' 링크가 없어요';
      }
    }
    if (view.missing) return '해당 번호 상품이 없어요 · 전체 ' + count;
    if (state.query.trim()) return '검색 결과 ' + count;
    if (state.category) return state.category + ' ' + count + ' · 최신순';
    return '전체 ' + count + ' · 최신순';
  }

  /* ---------- 그리기 ---------- */

  function render() {
    var view = currentView();
    var filtered = Boolean(state.query.trim() || state.category);

    dom.clear.hidden = !state.query;
    dom.top3.hidden = filtered || !dom.top3List.firstChild;
    Array.prototype.forEach.call(dom.chips.children, function (chip) {
      chip.setAttribute('aria-pressed', String(chip.dataset.category === state.category));
    });

    if (view.missing) {
      showNotice('번호를 다시 확인해 주세요');
      state.missNotice = true;
    } else if (state.missNotice) {
      showNotice('');
      state.missNotice = false;
    }

    dom.summary.hidden = false;
    dom.summary.textContent = summaryText(view);
    empty(dom.list);

    if (!view.items.length) {
      var box = el('div', 'empty');
      box.appendChild(el('p', '', '조건에 맞는 상품이 없어요'));
      if (filtered) {
        box.appendChild(button('reset', '필터 초기화', function () {
          clearFilters();
          render();
          dom.search.focus();
        }));
      }
      dom.list.appendChild(box);
      return;
    }

    var fragment = document.createDocumentFragment();
    view.items.forEach(function (product) {
      var shared = Boolean(state.shared && state.shared.key === product.key);
      var platform = product === view.exact && view.platform
        ? view.platform
        : (shared ? state.shared.platform : '');
      fragment.appendChild(createCard(product, {
        shared: shared,
        pulse: shared && state.pulse,
        platform: platform
      }));
    });
    state.pulse = false;
    dom.list.appendChild(fragment);
  }

  function renderChips() {
    var categories = [];
    state.products.forEach(function (product) {
      if (product.category && categories.indexOf(product.category) === -1) {
        categories.push(product.category);
      }
    });
    empty(dom.chips);
    [''].concat(categories).forEach(function (category) {
      var chip = button('chip', category || '전체', function () {
        state.category = category;
        render();
      });
      chip.dataset.category = category;
      dom.chips.appendChild(chip);
    });
  }

  function renderTop3() {
    empty(dom.top3List);
    state.products.filter(function (product) {
      return product.top >= 1 && product.top <= 3 && !isEnded(product);
    }).sort(function (a, b) {
      return a.top - b.top;
    }).slice(0, 3).forEach(function (product) {
      var item = el('a', 'top-item');
      item.dataset.id = product.number;
      item.setAttribute('aria-label',
        product.number + '번 ' + product.name + ' 제휴 링크로 이동');
      bindLink(item, product, product.links[0]);
      item.appendChild(thumb(product, 44));
      item.appendChild(el('span', 'num', '#' + product.number));
      var text = el('span', 'top-text');
      text.appendChild(el('span', 'top-name', product.name));
      text.appendChild(el('span', 'top-point', product.point));
      item.appendChild(text);
      dom.top3List.appendChild(item);
    });
  }

  function clearFilters() {
    state.query = '';
    state.category = '';
    dom.search.value = '';
  }

  /* ---------- 딥링크 ---------- */

  function openShared(product, platform) {
    clearFilters();
    state.shared = { key: product.key, platform: platform };
    state.pulse = true;
    render();
    dom.scroller.scrollTop = 0;
  }

  // 주소의 #01 을 먼저 보고, 없으면 ?id=01 을 본다.
  function readAddress() {
    var params = Object.create(null);
    new URLSearchParams(location.search).forEach(function (value, name) {
      params[name.toLowerCase()] = value;
    });
    var hash = location.hash.slice(1);
    try {
      hash = decodeURIComponent(hash);
    } catch (error) {
      hash = '';
    }
    var fromHash = parseNumber(hash);
    var raw = (params.id || '').trim();
    if (!fromHash && !raw) return null;
    var hit = fromHash || parseNumber(raw);
    return {
      key: hit ? hit.key : '',
      platform: findPlatform(params.p) || (hit ? hit.platform : '')
    };
  }

  function applyAddress() {
    var address = readAddress();
    showNotice('');
    if (!address) {
      state.shared = null;
      render();
      return;
    }

    var product = state.byKey[address.key];
    if (!product) {
      state.shared = null;
      clearFilters();
      render();
      dom.scroller.scrollTop = 0;
      showNotice('번호를 다시 확인해 주세요');
      showToast('번호를 다시 확인해 주세요');
      return;
    }

    var replacement = isEnded(product) ? replacementOf(product) : null;
    if (replacement) {
      showNotice('판매 종료된 상품이에요 — 대체 상품 #' + replacement.number +
        objectParticle(replacement.number) + ' 보여 드려요');
      openShared(replacement, '');
      return;
    }
    openShared(product, address.platform);
  }

  /* ---------- 데이터 ---------- */

  function prepare(data) {
    if (!data || !Array.isArray(data.products)) throw new Error('상품 데이터 형식 오류');

    state.platforms = data.platforms || {};
    state.byKey = Object.create(null);
    state.products = [];

    data.products.forEach(function (source) {
      if (!source || !/^\d+$/.test(String(source.number))) return;
      var product = Object.assign({}, source);
      product.number = String(source.number);
      product.key = toKey(product.number);
      if (state.byKey[product.key]) {
        console.warn('중복 번호: ' + product.number);
        return;
      }
      product.links = (Array.isArray(source.links) ? source.links : []).filter(Boolean);
      if (!product.links.length) product.links = [{ platform: 'coupang', url: '#' }];
      state.byKey[product.key] = product;
      state.products.push(product);
    });

    state.products.sort(function (a, b) {
      var left = String(a.added || '');
      var right = String(b.added || '');
      if (left !== right) return left < right ? 1 : -1;
      return Number(b.number) - Number(a.number);
    });

    if (data.disclosure) {
      Array.prototype.forEach.call(document.querySelectorAll('[data-disclosure]'), function (node) {
        node.textContent = data.disclosure;
      });
    }
  }

  function showLoadError() {
    dom.summary.hidden = true;
    dom.top3.hidden = true;
    empty(dom.list);
    var box = el('div', 'empty');
    box.setAttribute('role', 'alert');
    box.appendChild(el('p', '', '상품 데이터를 불러오지 못했어요'));
    box.appendChild(button('reset', '다시 불러오기', load));
    dom.list.appendChild(box);
  }

  function load() {
    dom.summary.hidden = false;
    dom.summary.textContent = '상품을 불러오는 중이에요';
    empty(dom.list);
    fetch(DATA_URL, { cache: 'no-cache' }).then(function (response) {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.json();
    }).then(function (data) {
      prepare(data);
      renderChips();
      renderTop3();
      applyAddress();
    }).catch(showLoadError);
  }

  /* ---------- 이벤트 ---------- */

  dom.search.addEventListener('input', function () {
    state.query = dom.search.value;
    // 번호로 찾을 때는 고른 카테고리와 상관없이 그 상품을 보여 준다.
    var hit = parseNumber(state.query);
    if (hit) state.category = '';
    if (state.products.length) render();
    else dom.clear.hidden = !state.query;
  });

  dom.search.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && !event.isComposing) dom.search.blur();
  });

  dom.clear.addEventListener('click', function () {
    dom.search.value = '';
    state.query = '';
    if (state.products.length) render();
    else dom.clear.hidden = true;
    dom.search.focus();
  });

  window.addEventListener('hashchange', function () {
    if (state.products.length) applyAddress();
  });

  load();
}());
