# 돈값하네 픽 (worthbuy-picks)

돈값하네 채널(`@worth._.buy` · `@worth_buy_official`)에서 소개한 상품을 번호로 찾는 제휴 링크 허브입니다.
빌드 과정이 없는 정적 사이트이며 HTML·CSS·JS 파일을 그대로 올립니다.

- 라이브: https://wjsgptjdcldproject.github.io/worthbuy-picks/
- 검색엔진 비노출: `noindex, nofollow` 메타 + `robots.txt` 전체 차단
- 외부 요청 0: 웹폰트·CDN·추적기 없음. 페이지가 불러오는 파일은 모두 이 저장소에 있습니다.

## 폴더 구조

```
index.html               화면 뼈대, 카드 템플릿, 아이콘
assets/css/style.css     디자인 토큰과 스타일
assets/js/app.js         목록·검색·딥링크·3초 요약
assets/img/              로고와 상품 사진(개당 200KB 이하)
data/products.json       상품 데이터 — 평소에는 이 파일만 고칩니다
SEED_PRODUCTS.json       수치 대조용 원본(게이트 20번)
scripts/gate.mjs         배포 전 검사 20항
```

## v3 디자인 토큰

| 토큰 | 값 | 쓰는 곳 |
|---|---|---|
| `--ink` | `#17130F` | 히어로·TOP 3·푸터 바탕, 본문 글자 |
| `--cream` / `--cream-2` | `#F5F0E7` / `#EDE6D9` | 페이지 바탕 / 고지 띠·스펙 칩 |
| `--accent` | `#E8552A` | 어두운 바탕 위 글자와 장식 |
| `--accent-deep` | `#BF3E17` | 밝은 바탕 위 할인율, 구매 버튼 |
| `--trust` / `--trust-soft` | `#0B6E4F` / `#E3F2EC` | 돈값 포인트·장점 |
| `--warn` / `--warn-soft` | `#8A5A00` / `#FBF1DC` | 패스 조건·단점 |

밝은 바탕에 오렌지 글자를 쓸 때는 `--accent` 대신 `--accent-deep`을 씁니다(대비 기준).

## 상품 추가·수정

1. 정사각 사진을 `assets/img/product-04.webp`처럼 넣습니다.
2. `data/products.json`의 `products`에 객체를 추가합니다.
3. `node scripts/gate.mjs`를 실행해 `GATE PASS`를 확인합니다.
4. commit·push 합니다.

게이트 20번은 처음 등록한 01~03번의 이름·가격·링크·후기 수치를 `SEED_PRODUCTS.json`과 대조합니다.
이 값을 다시 확인해 바꿀 때는 시드에도 같은 값을 넣어야 통과합니다. 새로 추가한 번호는 대조하지 않습니다.

| 필드 | 설명 |
|---|---|
| `id`, `number` | 같은 두 자리 문자열. 새 번호는 최대 번호 + 1, 지운 번호도 재사용하지 않습니다 |
| `name`, `point` | 상품명 / 한 줄 특징 |
| `passNote` | 이 상품이 맞지 않는 사람. 카드의 `이런 분은 패스`에 나옵니다 |
| `category` | `categories`에 있는 값 하나(`전체` 제외) |
| `specs` | 짧은 스펙 최대 4개. 없으면 줄이 생략됩니다 |
| `price` | `now`·`list`·`discount`(1~99 정수)·`note` |
| `price.checked` | 가격을 실제로 확인한 날짜(`YYYY-MM-DD`) |
| `review` | `count`·`rating`. 평점을 확인하지 못했으면 `rating`은 `null` |
| `summary` | `pros`(첫 항목이 카드에 표시)·`cons`·`checks`·`reviews` |
| `links` | 1~3개. 첫 링크가 사진과 TOP 3의 대표 링크입니다 |
| `links[].subId` | `link.coupang.com` 주소에만 붙습니다. 비우면 `WB번호`를 씁니다 |
| `top` | TOP 3 순위 1~3, 중복 불가. 없으면 생략합니다 |
| `added` | 추가한 날짜. 최신순 정렬 기준입니다 |
| `status` | `"ended"`면 `판매 종료` 배지가 붙고 TOP 3에서 빠집니다. 번호는 유지됩니다 |

## 수치 원칙

확인하지 않은 수치(별점·만족도·판매량)는 쓰지 않습니다.
모르는 값은 `null`이나 `[미확인]`으로 남기고, `[미확인]`은 `name`·`point`·`passNote`에는 넣지 않습니다.
TOP 3의 집계 기준은 `site.topBasis`에 적은 그대로 표시됩니다.

## 딥링크와 검색

- 딥링크: `?id=01`, `?id=1`, `#01`, `?id=01&p=naver`(해당 판매처 버튼 강조)
- 번호 검색: `01`, `1`, `#01`, `01번`, `wb01`
- 판매처 코드 검색: `N02` — 네이버 링크가 있는 02번 상품
- 상품명·특징·카테고리·가격 일부로도 찾을 수 있고, 카테고리 칩과 함께 적용됩니다.
- 없는 번호로 들어오면 전체 목록과 안내 문구가 나옵니다.
