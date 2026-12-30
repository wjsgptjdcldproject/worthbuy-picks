# 돈값하네 픽 (worthbuy-picks) v4

돈값하네 채널(`@worth._.buy`)에서 소개한 상품을 번호로 찾는 제휴 링크 허브입니다.
빌드 과정이 없는 정적 사이트이며 HTML·CSS·JS 파일을 그대로 올립니다.

- 라이브: https://wjsgptjdcldproject.github.io/worthbuy-picks/
- 디자인: `items.dearmywish.com`의 실측 수치(390×844, 1440×900)를 손 CSS로 1:1 구현
- 데이터: 상품·가격·리뷰는 2026-12-30에 확인한 값만 사용
- 검색엔진 비노출: `noindex, nofollow` 메타 + `robots.txt` 전체 차단
- 외부 요청 0: 글꼴까지 이 저장소에서 불러옵니다. CDN·추적기는 없습니다.

## 폴더 구조

```
index.html               화면 뼈대, 모달, 카드·칩·CTA 템플릿
assets/css/style.css     색 토큰과 스타일
assets/js/app.js         목록·검색·칩·딥링크·3초 팩트체크
assets/fonts/            Pretendard 가변 글꼴 서브셋(굵기 45~930)
assets/img/              로고와 상품 사진(개당 200KB 이하)
data/products.json       상품 데이터
data/number_seq.json     마지막으로 발급한 번호(재사용 방지)
data/uploads.json        번호별 4채널 업로드 상태
drafts/                  새 상품 초안. WB04.example.json은 모양을 보여주는 예시
SEED_PRODUCTS.json       수치 대조용 원본(게이트 30번)
scripts/gate.mjs         배포 전 검사 30항
scripts/register-product.mjs  번호 자동 배정과 상품 등록
scripts/sns-kit.mjs      채널별 SNS 문구 생성
scripts/mark-upload.mjs  업로드 주소 기록
scripts/deploy-check.mjs 배포 반영 확인
scripts/lib/common.mjs   위 네 스크립트의 공통 도구
out/                     생성한 SNS 문구(git 제외)
PIPELINE.md              새 영상 1편의 전체 절차와 문구 규격
```

## 레퍼런스와 같은 것

| 영역 | 수치 |
|---|---|
| 컬럼 | 최대 440px, 좌우 16px, 바탕 `#f8fafc` |
| 상단 배너 | 높이 32, `#f59e0b`, 25초 무한 이동, hover 정지 |
| 히어로 | 로고 링 80, 체크 배지 20, 이름 20/700, pill 높이 34, 링크 높이 30 |
| 검색 | 높이 48, `top:48px` 고정, 모서리 16 |
| 칩 | 활성 28 / 비활성 30 |
| 카드 | 모서리 16, 안쪽 16, 간격 16, 사진 96, 버튼 40(41.7 : 58.3), 전환 0.15s |
| 모달 | 640px 미만 하단 시트, 이상 중앙 정렬, 최대 420px·90vh |

첫 카드 위치는 390px에서 (16, 384), 1440px에서 (516, 384)입니다.

## 레퍼런스와 다르게 한 것

| 레퍼런스 | v4 | 이유 |
|---|---|---|
| 고정 별점·리뷰 수 | 상품별 실제 평점·리뷰 수. 평점이 없으면 생략 | 확인한 값만 표시 |
| 만족 지수 막대 | `정가 대비 할인율`, 폭 = `price.discount` | 근거가 있는 비율 |
| 특가·배송 태그 | 가격·할인율 / 판매처·확인일 | 확인한 값만 표시 |
| 후기처럼 보이는 인용문 | `✋ 이런 분은 패스 — {passNote}` | 후기 원문이 없음 |
| 구매 버튼 문구 | `쿠팡 가격 확인 👉` / `네이버 가격 확인 👉` | 가격 보장 표현 제거 |
| 모달 8블록 | `✋ 구매 전 체크` 1블록 추가 | 단점과 확인 사항 안내 |
| 배너가 중간에 튐 | 트랙 폭 = 내용 폭, 이음매 없음 | 원본의 결함 수정 |
| 옅은 글자색 | 작은 글자만 진하게(CSS `대비 보정` 블록) | 가독성. 구매 버튼 색은 원본 유지 |

## 상품 추가·수정

1. `drafts/WB04.example.json`을 복사해 초안을 만듭니다. `_note`와 `_example`은 지웁니다.
2. 정사각 WebP 사진(200KB 이하)을 준비합니다. 초안의 `image`에는 `assets/img/product-04.webp`처럼 배정될 번호를 적습니다.
3. 미리 검사한 뒤 등록합니다. 번호 배정, 사진 복사, 게이트 실행까지 자동입니다.

```
node scripts/register-product.mjs --draft drafts/WB04.json --image <사진.webp> --dry-run
node scripts/register-product.mjs --draft drafts/WB04.json --image <사진.webp>
```

4. commit·push 한 뒤 `node scripts/deploy-check.mjs`로 반영을 확인합니다.

SNS 문구 생성과 업로드 기록까지 포함한 전체 절차는 `PIPELINE.md`에 있습니다.

기존 상품을 고칠 때는 `data/products.json`을 직접 편집하고 `node scripts/gate.mjs`로 `GATE PASS`를 확인합니다.
새 상품도 직접 추가할 수 있지만, 이때는 `data/number_seq.json`의 `lastIssued`도 새 번호로 올려야 합니다.

게이트 30번은 처음 등록한 01~03번의 이름·가격·링크·리뷰 수치를 `SEED_PRODUCTS.json`과 대조합니다.
이 값을 다시 확인해 바꿀 때는 시드에도 같은 값을 넣어야 통과합니다. 새로 추가한 번호는 대조하지 않습니다.

| 필드 | 설명 |
|---|---|
| `id`, `number` | 같은 두 자리 문자열. 새 번호는 최대 번호 + 1, 지운 번호도 재사용하지 않습니다 |
| `name`, `point` | 상품명 / 한 줄 특징. 화면의 `03.` 번호는 자동으로 붙습니다 |
| `passNote` | 이 상품이 맞지 않는 사람 |
| `compare.before`, `compare.after` | 카드와 모달의 BEFORE / AFTER 문구 |
| `why` | 모달 `왜 골랐을까요?` 한 문장 |
| `fit` | 모달 `이런 분께 맞아요` 목록 |
| `buyCheck` | 모달 `구매 전 체크` 목록(단점 + 인증·보증·미확인 안내) |
| `category` | `categories`에 있는 값 하나(`전체` 제외) |
| `specs` | 짧은 스펙 1~4개 |
| `price` | `now`·`list`·`discount`(1~99 정수, 소수점 버림)·`note`. `note`에 `관측 최저 0원` 형식이 있으면 모달에도 표시됩니다 |
| `price.checked` | 가격을 실제로 확인한 날짜(`YYYY-MM-DD`) |
| `review` | `count`·`rating`. 평점을 확인하지 못했으면 `rating`은 `null` |
| `summary` | 조사 기록. 화면에는 나오지 않습니다 |
| `links` | 1~3개. 카드에는 첫 링크, 모달에는 모두 나옵니다 |
| `links[].affiliate` | `true`면 모달 아래에 제휴 링크라고 표시합니다. 제휴 링크를 발급받기 전에는 `false`로 둡니다 |
| `links[].subId` | `link.coupang.com` 주소에만 붙습니다. 비우면 `WB번호`를 씁니다 |
| `top` | TOP 3 순위 1~3, 중복 불가. **상품이 6개 이상일 때만** 화면에 나옵니다 |
| `added` | 추가한 날짜. 최신순 정렬 기준입니다 |
| `sns` | 선택. SNS 키트용 `title`·`titleAlt`(최대 2개 사용)·`hashtags`. 화면에는 나오지 않습니다 |
| `status` | `"ended"`면 확인일 자리에 `판매 종료`가 나오고 TOP 3에서 빠집니다 |

`platforms`에는 판매처별 `label`(이름), `cta`(카드 버튼), `ctaLong`(모달 버튼), `program`(제휴 프로그램 이름)을 둡니다.
글꼴 서브셋에 없는 글자는 기기 글꼴로 표시됩니다.

## 딥링크와 검색

- 딥링크: `?id=01`, `?id=1`, `#01`, `?id=01&p=naver`(해당 판매처 버튼 강조)
- 번호 검색: `03`, `3`, `03번`, `#03`, `wb03`, `no.3`
- 댓글 문구를 붙여넣어도 번호로 찾습니다: `03번 검색`, `03 검색`, `[03]`, `03번 보기`
- 판매처 코드 검색: `N02` — 네이버 링크가 있는 02번 상품
- 상품명·특징·카테고리·스펙·가격 일부로도 찾을 수 있고, 카테고리 칩과 함께 적용됩니다.
- 없는 번호로 들어오면 전체 목록과 안내 문구가 나옵니다.
