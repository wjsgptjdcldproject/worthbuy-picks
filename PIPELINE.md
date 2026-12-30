# 번호 연동 파이프라인

새 영상 1편을 상품 번호 하나로 묶어 사이트·SNS 문구·업로드 기록까지 잇는 절차입니다.
시청자는 댓글에서 `03번`을 보고, 프로필 링크의 사이트에서 `03번`을 검색해 상품을 찾습니다.

모든 명령은 저장소 폴더에서 실행합니다. Node 외에 설치할 것은 없습니다.

## 새 영상 1편 → 7단계 (04번 예시)

**1. 초안 작성** — `drafts/WB04.example.json`을 복사해 채웁니다. `_note`와 `_example`은 지웁니다.

```
cp drafts/WB04.example.json drafts/WB04.json
```

**2. 미리 검사** — 아무 파일도 쓰지 않고 배정될 번호와 문제 목록만 보여줍니다.

```
node scripts/register-product.mjs --draft drafts/WB04.json --image <사진.webp> --dry-run
```

**3. 번호 등록** — 번호 배정, 사진 복사, 데이터 3개 파일 갱신, 게이트 실행까지 한 번에 합니다.

```
node scripts/register-product.mjs --draft drafts/WB04.json --image <사진.webp>
```

**4. SNS 키트 생성** — `out/sns/04/`에 7개 파일이 생깁니다.

```
node scripts/sns-kit.mjs 04
```

**5. 업로드·기록** — `out/sns/04/upload_checklist.md`를 보며 채널별 문구를 붙여넣고, 올린 주소를 남깁니다.

```
node scripts/mark-upload.mjs 04 youtube https://youtube.com/shorts/xxxx
node scripts/mark-upload.mjs 04 tiktok <주소>
node scripts/mark-upload.mjs 04 instagram <주소>
node scripts/mark-upload.mjs 04 threads <주소>
```

잘못 기록했으면 `node scripts/mark-upload.mjs 04 youtube --reset`으로 되돌립니다.

**6. 배포** — 배포하기 전에는 사이트에서 04번이 검색되지 않으므로 업로드에 이어 바로 진행합니다.

```
git add -A
git commit -m "feat(worthbuy-picks): 04번 등록"
git push
```

**7. 확인** — `DEPLOY OK`가 나오면 라이브 상품 데이터가 로컬과 같습니다. 시간 초과면 차이를 출력하고 종료 코드 1로 끝납니다.

```
node scripts/deploy-check.mjs
```

## 파일 지도

| 파일 | 내용 | 고치는 도구 |
|---|---|---|
| `data/products.json` | 상품 데이터(사이트가 읽는 원본) | `register-product.mjs` 또는 직접 편집 |
| `data/number_seq.json` | 마지막으로 발급한 번호 | `register-product.mjs` |
| `data/uploads.json` | 번호별 4채널 업로드 상태 | `register-product.mjs`, `mark-upload.mjs` |
| `drafts/` | 상품 초안 | 직접 작성 |
| `out/sns/{번호}/` | 생성한 SNS 문구. git에 올리지 않습니다 | `sns-kit.mjs` |
| `data/*.bak` | 등록 직전 백업. git에 올리지 않습니다 | `register-product.mjs` |

사이트는 Cloudflare Pages(`https://worthbuy-official.pages.dev/`)로 공개됩니다. `out/`과 `*.bak`을 뺀 파일은 `drafts/`와 `data/uploads.json`까지 주소를 알면 누구나 볼 수 있습니다.

## 번호 규칙

- 두 자리 문자열 `01`~`99`. 발급은 `number_seq.json`과 등록된 최대 번호 중 큰 값 + 1입니다.
- 상품을 지워도 그 번호는 다시 쓰지 않습니다. 이미 나간 영상과 댓글이 그 번호를 가리키기 때문입니다. `number_seq.json`의 값을 낮추지 마세요.
- 대외 표기는 `03번`입니다. `WB03`은 파일명과 `subId`에만 쓰는 내부 표기입니다.

## 문구 규격

| 항목 | 문구 |
|---|---|
| 제목 | 유튜브·틱톡은 제목 맨 앞, 인스타그램·스레드는 캡션 첫 줄에 `[광고]` |
| 번호 안내(고정댓글·캡션) | `🔎 번호 안내 → 프로필 링크에서 03번 검색하면 바로 나옵니다` |
| 번호 안내(영상 엔딩 자막) | `프로필 링크에서 / 03번 검색!` |
| 네이버 고지 | `이 포스팅은 네이버 쇼핑 커넥트 활동의 일환으로, 판매 발생 시 수수료를 제공받습니다.` |
| 쿠팡 고지 | `이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.` |

- 고지는 `links`의 판매처에 맞춰 자동으로 들어갑니다. 판매처가 둘이면 두 문장이 모두 들어갑니다.
- 카카오·토스는 고지 원문이 정해지지 않아 키트 생성이 멈춥니다. 원문을 확정한 뒤 `sns-kit.mjs`의 `DISCLOSURES`에 추가합니다.
- 영상 안에는 고지 문구를 넣지 않습니다.
- 제목과 해시태그는 상품의 `sns` 필드로 바꿉니다. `out/`의 파일을 직접 고치면 다시 생성할 때 사라집니다.

## 주의

- `SEED_PRODUCTS.json`, 01~03번의 수치와 문구, 디자인·CSS, `noindex`·`robots.txt`는 바꾸지 않습니다.
- `scripts/gate.mjs`의 검사를 지우거나 느슨하게 하지 않습니다. 등록 도구는 허용 호스트와 금지어를 이 파일에서 읽으므로 `HOSTS`·`PLATFORMS`·`BANNED_PHRASES`·`BANNED_STRINGS`·`V3_LEFTOVERS`의 이름과 배열 형태를 유지합니다.
- 게이트 15번은 사진을 포함한 사이트 전체를 400KB로 제한합니다. 3개 상품일 때 약 239KB이고 사진이 한 장에 10~15KB이므로, 상품이 십여 개 더 늘면 등록이 막힙니다. 그 전에 사진 용량이나 기준을 정해야 합니다.
- 등록 뒤 게이트가 실패하면 화면에 나온 명령으로 되돌립니다. 이미 안내한 번호는 되돌리지 않습니다.
