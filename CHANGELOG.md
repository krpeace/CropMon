# 변경 기록

이 저장소의 주요 변경을 버전별로 적는다.

## [Unreleased]

### 수정 (Vercel CPU — 미리 받기 요청이 프록시를 깨우지 않게 · 자동 배포는 main 만 — 이슈 #291, 결정 0095)

- 공개 메뉴 17곳의 미리 받기(prefetch) 요청은 프록시를 건너뛴다. 세 화면 열기 기준 프록시 실행 PC 110 → 3번, 휴대폰 60 → 9번(로컬 측정). 로그인 필요 · 회원제 전용 주소와 인증 동작은 그대로.
- `robots.txt` · `/_vercel/*` 도 프록시에서 뺐다. `/help` 의 물 화면 링크는 브라우저가 지역 · 작물을 잇는다(서버 그리기 줄임).
- `vercel.json`: `main` 가지만 자동 배포(사람이 보지 않는 PR 미리보기 끔). 직원 시연이 끝나 `demo` 가지는 지웠다(2026-12-16).

### DB (옛 적산 표 지우기 — 이슈 #211, 데이터 계약 v2.5, 결정 0074)

- `heat_daily` · `sun_daily` 표를 지웠다(되돌릴 수 없음). 같은 값은 `heat_series_daily` · `sun_series_daily`에 있고 화면 모습은 바뀌지 않는다. 옛 표의 포도 줄(1월 1일 누적, 화면에서 안 씀)만 사라졌다.
- 가짜 Supabase(e2e)의 옛 표를 없앴다. 없는 표는 실제와 같은 404로 답한다.

### 수정 (날짜가 지나면 깨지던 화면 테스트 — 이슈 #146)

- 증상: 11월 16일부터 `test:e2e` 12개가 실패(데스크톱 9·휴대폰 3). 가짜 Supabase의 사과 작기가 `04-01 ~ 11-15` 달력 날짜로 고정돼, 오늘이 작기를 벗어나면 사과가 모두 휴면기가 됐다. 해마다 11월 16일 ~ 3월 31일에 반복될 문제였다.
- 고침(시험 쪽만, `src/`는 그대로): `e2e/fake-supabase.mjs`의 작기를 오늘 기준 상대 날짜로 바꿨다(사과 = 올해 2월 1일 ~ 오늘+30일, 오늘이 2월 1일 이전이면 시작 1월 2일. 배추 = 오늘 밖). 겨울철(12~2월) 토양 줄은 어제만 겨울철에서 빼고, 적산온도 곡선에 바닥값을 둬 1월 초에도 0으로 나누지 않게 했다.
- 날짜를 바꿔 돌려 보는 방법: `E2E_TODAY=YYYY-MM-DD npm run test:e2e`. 서버 쪽은 `e2e/fake-clock.mjs`(가짜 Supabase·화면 서버에만 미리 읽힘), 시험·브라우저 쪽은 `e2e/fixtures.ts`(`e2eNow()`, 브라우저 시계 `context.clock`). 모든 spec 이 `./fixtures`의 `test`를 쓴다.
- 한국 날짜가 1월 1~3일이면 `E2E_TODAY`가 없어도 자동으로 그해 1월 4일로 돌린다(올해 자료가 거의 없어서). `playwright.config.ts`.
- 시험 조정: `water.spec.ts`(1월 줄 휴면기 확인은 2월 2일 이후, 겨울 날짜는 올해 1월 1일), `sunlight.spec.ts`("3월이 가장 적은 달"·3월 막대 주황 확인은 3월 이후), `temperature.spec.ts`("평년과 같음" 꼬리표는 단계 도달일 개수에서 제외).

### 기능 (햇빛 미관측 지점의 "대신 볼 지점"을 가까운 실측 지점으로 — 이슈 #78)

- 햇빛을 재지 않는 지점(`kind === "notMeasured"`)에서 고정 춘천(101)·안동(136) 대신, 실제로 최근 일사 자료(`rs_cum_mj is not null`)가 있는 가까운 1~2곳을 대신 볼 지점으로 추천한다 (`NotMeasuredCard`, 결정 0044).
- `src/infra/stations.ts`: `StationEntry`에 `lat`, `lon`을 추가해 사전 SQL(`20261028030000_seed_stations_asos.sql`) 105곳과 일치시켰다(`seed.test.ts` 검증 추가).
- `src/domain/nearby.ts`: 하버사인 거리(km) 순수 정렬 함수 `nearestStations`를 추가했다.
- `src/infra/supabase/sun-source.ts` · `src/services/sunlight.ts`: `readMain`이 `notMeasured`를 돌려줄 때만 가까운 운영 지점 8곳을 `sun_daily`(`stn_id` 1열, 최근 14일)에서 한 번에 조회해 유효 자료가 있는 가까운 1~2곳을 고른다(`SunlightView.nearby`). 8곳 모두 비거나 읽기 실패 시 대표 실측 지점 중 가까운 2곳으로 대체한다. 측정 지점·종합 화면(`loadGrowth`)은 추가 읽기가 없다.
- 시험: `nearby.test.ts` 신규 추가, `seed.test.ts`·`sunlight.test.ts`·`e2e/sunlight.spec.ts`에 거리순 추천·폴백·실측 재확인·측정 지점 미호출 시험 추가 (`e2e/sunlight.spec.ts` 진주 `192` 기존 `"춘천 햇빛 보기"` 클릭 시험을 거리순 `"광주 햇빛 보기"`로 갱신).

### 기능 (온도·햇빛 지역 비교에 지금 보는 지점 함께 표시 — 이슈 #79)

- 온도·햇빛 상세 화면의 지역 비교 카드(`CompareCard`, `SunCompareCard`)에서 대표 10곳 밖 지점을 보고 있을 때, 맨 위에 지금 보는 지점 줄을 함께 띄우고 얇은 구분선으로 대표 10곳과 구분한다 (결정 0043).
- `services/growth-latest.ts`: `latestRows`가 지점 목록(`ids`)을 인자로 받도록 하고 `readHeatLatest`·`readSunLatest`에 선택 인자 `stationIds?: readonly number[]`를 추가했다. 인자를 넘기지 않으면 기존처럼 대표 10곳만 읽으므로 종합 화면(`loadGrowth`, 30분 캐시)·전국 표·헤더 동작과 egress는 그대로다.
- `services/temperature.ts`·`services/sunlight.ts`: `readCompare`에서 대표 밖 지점을 고르면 대표 10곳 읽기와 선택 지점 1곳 읽기를 `Promise.all`로 함께 수행하고, 1곳 읽기만 실패해도 대표 10곳은 그대로 보이고 선택 지점 줄만 `"자료 없음"`으로 표시한다. `detail-cache.ts` 폴백 경로의 `buildHeatCompare`·`buildSunCompare`에도 동일 규칙을 적용했다.
- 기준일 표기(#132): 상단 안내문(`compareNote`)은 대표 10곳 기준으로 유지하고, 맨 위 선택 지점 줄만 대표 기준일과 다를 때 자기 줄에 `(M/D)`를 표시한다(`extraCompareDateTag`).
- 시험: `growth-latest.test.ts`·`temperature.test.ts`·`sunlight.test.ts`·`detail-cache.test.ts`·`e2e/temperature.spec.ts`·`e2e/sunlight.spec.ts`·`e2e/fake-supabase.mjs`에 대표 밖 지점(서울 108, 미관측 진도군 268) 단위·E2E 시험 추가 (`sunlight.test.ts` 기존 미측정 130 울진 비교 길이 기대값 10 → 11 갱신).

### 수정 (대표 밖 지점의 사과·배추 선택 줄이 "자료 없음"으로 나오던 문제 — 이슈 #138)

- 증상: `/water?st=105&crop=apple`, `st=108&crop=cabbage` 처럼 대표 10곳 밖 지점의 사과·배추를 보면 지역 선택 줄이 "강릉 105 자료 없음"으로 나왔다 (본문 값은 있었음). 대표 10곳과 작물 공통(토양)은 정상.
- 원인: `services/station-status.ts`의 `emptyBoard()`가 사과·배추 칸을 대표 10곳으로만 만들어 채우는 반복문이 그 밖을 건너뛰었고, `statusesOf()`도 대표 10곳으로 고정돼 있었다.
- 고침: 사과·배추 칸을 읽는 지점 범위(운영 97곳)로 만들고(`emptyBoard`에 선택 인자 `waterStations`, 기본값은 토양 범위), `statusesOf()`는 보드의 칸을 그대로 따른다(토양과 같은 방식). 범위가 대표 10곳인 호출은 그대로 10곳이고, 운영 97곳 밖 지점과 판정 줄이 없는 지점은 기존처럼 "자료 없음".
- DB 변경·추가 요청 없음 (기본 조건 194개와 대표 밖 물수지·전망은 이미 읽고 있었다). 종합 화면 캐시 30분·전국 표(대표 10곳) 설계는 그대로.
- 시험: `station-status.test.ts`·`shell.test.ts`에 대표 밖 판정·rep 범위 고정·운영 97곳 밖 null·선택 줄/지역 목록 일치 시험 추가. `e2e/fake-supabase.mjs`에 강릉 배추, 서울 사과·배추 줄을 더하고 `e2e/selection-mobile.spec.ts`(휴대폰)·`e2e/selection.spec.ts`(데스크톱)에 선택 줄 시험 추가.

### 데이터 (대표 밖 87곳 기본 계산 조건 시드 및 '검증 전' 안내 확대 — 이슈 #103)

- `croplib-dp` #28 2단계-나 S5 대비, 현행 운영 87곳의 기본 계산 조건(`scenarios`) 2종(사과 k3, 여름배추 k1)을 2026년(174행)과 2027년(174행) 총 348개 등록하는 마이그레이션(`20261110000000_seed_scenarios_non_rep.sql`) 추가 (결정 0042). 2026년 물 전망은 소급하지 않으며, 2026년 조건은 `croplib-dp`의 2026 작기 돌아보기(`water_balance_daily`) 소급 계산 대상(`croplib-dp` #87 계획 §7) 및 향후 S5 전망 적재 시 시드된 조건 참조를 위해 등록
- 폐지·휴지 8곳을 정확히 배제하고 운영 87곳에 대해 FAO-56 표준 공식으로 TAW(사과 130mm, 배추 65mm), RAW(사과 65mm, 배추 29.25mm), 작기 시작·끝일을 시드하고 멱등성 보장
- `status-source.ts`: 194개 조건 대량 조회 시 URL 길이 한도 초과를 방지하기 위해 `summaries`, `recentBalance`, `outlookDays`에 100개 단위 분할 조회 도우미(`chunkedByScenarios`) 적용 및 단위 시험 추가
- `services/water.ts`: 대표 밖 지점에서 사용자가 기본이 아닌 재배 방식(청경 재배 등)을 선택했을 때 "대표 지점 밖은 기본 재배 방식만 계산해요. 다른 재배 방식은 가까운 대표 지점을 골라 보세요" 안내 문구 분기 추가
- `e2e/water.spec.ts` 및 `e2e/fake-supabase.mjs`: 대표 밖 지점(105 강릉)의 "춘천 값을 빌려 써서 아직 검증 전" 표시 E2E 브라우저 시험 및 mock 데이터 추가

### 기능 (전국 표·지역 비교·작기 그래프 채운 값/적산 기준일 확장 — 이슈 #128 PR 2)

- 전국 종합 표·모바일 목록(`NationalTable`, `NationalList`, `home.ts`)에 물·토양 `filled = true` **안 3**(0곳 생략, 전체 채움 상단 1줄, 일부 채움 상단 안내 + 해당 지점 `"추정"` 표식)과 적산온도·일사 **후보 3**(전원 어제 생략, 전원 동일 과거일 상단 1줄, 지점 혼재 시 기준일 안내 + 예외 지점 `(M/D)` 표식)을 적용하고 모든 문구를 `water-outlook.ts` 상수(`FILLED_COPY`, `OBSERVED_DATE_COPY`)로 통합
- 온도·햇빛 상세 지역 비교(`CompareCard`, `SunCompareCard`, `temperature.ts`, `sunlight.ts`, `detail-cache.ts` 폴백 공용 `buildHeatCompare`·`buildSunCompare`)에도 후보 3 기준일 안내와 예외 지점 `(M/D)` 표식을 반영
- 물 상세 `② 앞으로 3일`(`OutlookCard`, `water.ts`)에 예보 출발일(`start_date`) 및 지난 날 `filled = true` 시 `"추정 포함"` 배지·출발 안내를 추가하고, `③ 작기 돌아보기`(`SeasonCard`, `ChartHover`, `season-chart.ts`)에서 활성 `filled` 구간 음영·범례·안내 및 호버 툴팁 `"추정 포함"` 배지를 구분 표시 (휴면기·겨울철 제외)

### 기능 (채운 값 '추정 포함' 구분 표시 · 적산 기준일 표시 · 일사 미측정 7곳 보완 — 이슈 #128 PR 1)

- 데이터 계약 **v1.10**: `soil_water_latest` 뷰 마지막 열에 `filled` 추가(`20261111000000_data_contract_v1_10_soil_water_latest_filled.sql`, `DATA_CONTRACT.md`, 결정 `0041`) 및 `status-source.ts`(`recentBalance`, `latestSoilWater`) 조회 확장
- 물·토양 화면에서 `filled = true`(결측을 메운 뒤 `Dr = 0` 전까지 추정의 영향을 받는 날)일 때 `"어제까지 관측 기준"` 대신 `"추정 포함"` 배지와 기준 문구(`"어제까지 기준 (추정 포함)"` 등), 안내 문구(`FILLED_COPY` 상수 1곳 관리)를 첫 화면 카드·갱신 줄과 물 상세 카드(`NowCard`, `CommonNowCard`)에 표시 (휴면기 `dormant` 및 겨울철 `winter` 제외)
- 적산온도·적산일사(`HeatLatest`, `SunLatest`)에 유효 누적 값 마지막 `date`를 담아 첫 화면 카드에서 `yesterday`보다 이전이면 `"OO월 OO일까지의 값이에요"` 안내 표시 (`heat_daily.filled`·`sun_daily.filled` 미사용, DB 변경 없음)
- 일사 미측정 32개 지점 중 `sun_daily`에 `rs_cum_mj = null` 365줄이 적재된 7곳(`130`, `174`, `188`, `217`, `221`, `272`, `273`)이 빈 차트로 나오던 문제를 `sunlight.ts` `readMain`에서 `!rows.some((r) => r.rs_cum_mj != null)`로 보완해 `"햇빛을 재지 않아요"` 표시
- 기상청 사후 정정·철회 시 기존 적재 값으로 최신 날짜가 하루 어긋날 수 있는 한계를 `DATA_CONTRACT.md`와 푸터 "CropMon 소개"(`AboutSheet`)에 명시

### 수정 (CI Playwright 브라우저 설치 안정화 — 이슈 #130)

- CI `quality` 작업 러너를 `ubuntu-24.04`로 고정하고 `npx playwright install chromium`(최대 3회 재시도) + `ldd` 공유 라이브러리 누락 시에만 `apt` 재시도·타임아웃(`Retries=3`, `Timeout=15`) 폴백으로 `install-deps`를 실행하도록 수정

### 수정 (PPR 대기 셸의 작물 버튼 및 범례 스켈레톤 로딩 처리 — 이슈 #122)

- 주소창 파라미터 미수신 대기 화면(`selection === null`)에서 작물 버튼(작물명·보조 문구)과 오른쪽 물 관리 범례 영역이 "토양 물"로 섣부르게 렌더링되지 않도록 스켈레톤 펄스(`motion-safe:animate-pulse`)와 "작물 불러오는 중" 안내를 적용하여, `?crop=apple` 등으로 첫 진입 시 작물 깜빡임 현상 개선

### 수정 (지점 판정 DB 읽기 실패 시 헤더 실패 안내 및 결측 구분 — 이슈 #121)

- 지점 판정 DB 조회 실패(`board.ok = false`) 시 `StationStatuses`에 `failed: true`를 전달하여, 헤더 상단 notice 자리에 "판정 자료를 불러오지 못했어요. 잠시 뒤 다시 확인해 주세요." 안내 줄을 표시하고 지역 칩과 선택 버튼에 "자료 없음" 결측과 구분되는 실패 상태("불러오지 못함")를 반영

### 수정 (PPR 정적 셸 초기 렌더 시 지역 칩 로딩 상태 표시 — 이슈 #115)

- 첫 화면 접속 시 PPR 정적 셸(`SiteHeaderFallback`)의 지점 물 판정 대기 상태(`statuses === null`)에서 대표 칩·선택 지역 버튼·지역 고르기 목록이 "자료 없음" 대신 펄스 애니메이션(`motion-safe:animate-pulse`)과 "판정 불러오는 중"으로 렌더링되도록 개선하고, 칩 묶음에 `aria-busy="true"`를 부여해 웹 접근성 보완 (결측 지점은 로드 완료 후 기존대로 "자료 없음" 유지)

### 데이터 (단기예보 지점 2차 확대 c2 — 이슈 #102)

- 기상청 ASOS 현행 운영 지점 중 나머지 67곳의 `stations.has_forecast`를 true로 전환하는 마이그레이션(`20261109030000_stations_has_forecast_c2.sql`) 추가 (`croplib-dp` S4 연동)
- 운영 97곳 전체의 `has_forecast`가 true로 완성 (대표 10곳 + 1차 c1 20곳 + 2차 c2 67곳)
- 대표 10곳 보호(`is_representative = false` 조건) 및 멱등성 보장, 되돌리기 SQL 주석 포함

### 데이터 (일사 관측 실태 반영 — 이슈 #117)

- 기상청 ASOS 관측소 중 태백(216) 및 비대표 운영 지점 55곳의 일사 관측 여부를 정상(`measures_sunlight = true`)으로 전환하고, 일사 센서 없이 일조시간만 관측하는 지점 32곳을 미관측(`measures_sunlight = false`)으로 전환하는 마이그레이션(`20261109020000_stations_measures_sunlight.sql`) 추가 (`croplib-dp` 결정 0021 및 실태표 연동)
- 결과: 현행 운영 97곳(true 65곳, false 32곳, null 0곳), 폐지·휴지 보존 8곳(null 8곳)
- `src/infra/stations.ts` 및 E2E mock 데이터에 태백 및 55곳 true, 미관측 32곳 false 동기화
- 대표 10곳 보호(`is_representative = false` 조건) 및 멱등성 보장, 되돌리기 SQL 주석 포함

### 성능 (상세 화면 읽기 함수 단위 캐시 적용 및 실패 미캐시 — 이슈 #81)

- 상세 화면(/water, /temperature, /sunlight)별 읽기 함수 단위 `use cache` (30분 수명, SWR 지원, 인스턴스별 캐시) 도입으로 중복 DB 조회 대폭 절감 (`src/app/_components/shell/detail-cache.ts`, 결정 0040)
- "오늘" 날짜(`today`, 한국 시각 기준)는 캐시 함수 인자로 전달하여 캐시 열쇠로만 활용하고, `now`는 실제 요청 시각을 그대로 유지하여 17시 예보 회차 등 시간 의존 로직 왜곡 방지
- 실패 미캐시 원칙: 서비스 결과의 명시적 `failed: true` 플래그로 DB 읽기 실패를 감지해 Error를 던져 Next.js 캐시 저장을 취소(bypass)하고, 호출부에서 안전한 폴백(fallback) 객체를 반환하여 크래시 방지 및 복구 후 즉시 DB 재조회 보장
- 일사 센서 미설치 지점(태백 등 `kind: "notMeasured"`)의 정상 "자료 없음"은 30분 동안 정상 캐시
- SWR 시뮬레이션 및 실패 미캐시 단위 테스트(`detail-cache.test.ts`), 18:00 KST 17시 회차 선택 테스트 추가 및 결정 문서 `docs/decisions/0040-detail-cache-swr.md` 작성

### 데이터 (단기예보 지점 1차 확대 c1 — 이슈 #102)

- 기상청 ASOS 현행 운영 지점 중 1차 대상 20곳(속초·북춘천·철원·동두천·파주·대관령·백령도·북강릉·강릉·동해·서울·인천·원주·울릉도·영월·충주·울진·대전·추풍령·상주)의 `stations.has_forecast`를 true로 전환하는 마이그레이션(`20261109010000_stations_has_forecast_c1.sql`) 추가 (`croplib-dp` S4 연동)
- 대표 10곳 보호(`is_representative = false` 조건) 및 멱등성 보장, 되돌리기 SQL 주석 포함

### 문서 (하루 강수량 상한 1,000mm로 현실화 — 이슈 #109)

- `docs/DATA_CONTRACT.md`의 `weather_daily.rain_mm` 상한을 `0~500`에서 `0~1,000`으로 현실화 (croplib-dp 결정 0027 연동, 2026-08-17 거제 654.3mm 사례 반영)

### 안정성 (예보 지점 확대 S4 대비 forecast_runs 밀림 방지 및 range 페이징 — 이슈 #110)

- `croplib-dp` S4(단기예보 30곳 → 97곳 확대) 시 예보 회차 급증으로 인해 판정 표의 대표 지점 회차가 밀려나 누락되는 문제를 방지하기 위해 `status-source.ts`의 `recentRuns`를 "줄 수 limit"에서 "필요한 지점(`stn_id in`) + 최근 3일(`run_at`, 한국 시각 기준) + range 페이징"으로 개선
- `station-status.ts`에서 판정 표 대상 지점(`targetStnIds`: active 97곳 / rep 10곳) 전체를 전달하여 `board.updated` 갱신 시각에 예보 지점의 최신 회차가 누락 없이 반영되도록 보장
- 최신 회차가 실패·미완료 상태일 때 직전 정상 회차로의 자연스러운 대체(fallback) 동작 및 36시간 유효성 유지

### 안정성 (첫 화면 판정 표 DB 읽기 실패 시 캐시 방지 — 이슈 #106)

- `board.ts`의 판정 표(`cachedBoard`), 적산온도(`cachedHeat`), 적산일사(`cachedSun`) 캐시 함수에서 DB 읽기 실패(`board.ok === false` 또는 에러 throw) 시 Error를 throw하여 Next.js 캐시 저장을 취소(bypass)하도록 개선 (#81 선행)
- 결정 0017 원칙 준수: 적산온도와 적산일사 캐시를 분리하여 한쪽이 실패해도 성공한 쪽은 정상 표시되고, 실패한 쪽만 에러가 throw되어 캐시되지 않고 다음 요청에서 다시 읽도록 처리 (`loadGrowth`, `Promise.allSettled`)
- `loadBoard` 및 `loadGrowth`에서 캐시 실패 시 폴백 객체를 반환하여 크래시를 방지하고, 일시 오류 발생 시에도 다음 요청에서 즉시 DB 재조회를 시도할 수 있도록 안정성 확보
- 오늘 날짜(`today`)를 캐시 함수 인자로 전달하여 캐시 열쇠에 날짜 포함
- 결정 0038에 운영 97곳 확대 반영 후의 1회 캐시 채움 실측치(약 0.29~0.38MB, 일일 약 14~18MB, 평균 약 17MB) 근거 보강

## [0.1.0] - 2026-11-09

첫 공개 버전. 2026-11-06 비회원 공개(물·온도·햇빛, 대표 10곳)와 그 뒤 11/09까지의 변경을 담는다. 화면 아래쪽 버전 표시가 v0.1.0 으로 바뀐다.

### 성능 (water_balance_daily 읽기에 range 페이징 적용 — 이슈 #104)

- 향후 대표 밖 87곳 계산 조건 확대(#103, croplib-dp #28 C6/S5) 시 194개 조건 × 최근 7일치(1,358줄) 조회 시 PostgREST 1,000줄 기본 제한으로 인한 데이터 누락을 방지하기 위해 `status-source.ts`의 `recentBalance`에 `while (true)` 및 `range(from, from + PAGE_SIZE - 1)` 분할 페이징 적용
- 결정적 정렬(`order("scenario_id", { ascending: true })` 및 `order("date", { ascending: false })`)로 페이지 경계 누락·중복 방지
- 빈 `scenarioIds` 전달 시 DB 호출 없이 즉시 빈 배열 반환하는 방어 로직 추가

### 변경 (운영 97곳 물 표시 정리 및 회차·기상 지점 필터링 — 이슈 #98)

- 판정 표 범위 확장: 종합 화면 및 지역 칩의 토양수분(`board.soil`)과 갱신 시각(`board.updated`)을 기상청 ASOS 운영 97곳 전체로 확장 (`board.ts`, `station-status.ts`)
- 비대표 지점 화면 정상화: 비대표 지점도 토양수분 자료가 있으면 물 카드 게이지와 갱신 줄("어제까지 관측")이 정상 표출되며, 자료가 없을 때만 "이 지역의 물 판정 자료가 아직 없어요" 표출 (`home.ts`)
- 안내 문구 정리: 작물 공통 물 화면에서 대표 밖 안내를 제거하고 토양 계산 자료 유무로 안내 (`water.ts`), 적산온도 화면에서 대표 밖 안내는 작물별(사과·배추) 화면에만 적용 (`temperature.ts`)
- 쿼리 최적화 및 페이징: `forecast_runs` 조회 시 대표 지점(`repStnIds`)으로 필터링하고 지점 수 기반 동적 한도(지점 수 × 4 = 40줄) 적용. `weather_daily` 및 `soil_water_latest`는 고정 정렬과 1,000줄 단위 `range` 페이징 적용 (`status-source.ts`)
- 데이터 계약 `docs/DATA_CONTRACT.md` 갱신: 물 계산 대상 기준 명시 (관측 = 운영 지점 `is_active`, 예보 = `has_forecast`)

### 추가 (DB 용량 측정 RPC 함수 db_size_bytes() — 이슈 #77)

- croplib-dp #28 S3(croplib-dp#61) DB 400MB 경고 및 450MB 오류 감시를 위한 RPC 함수 `public.db_size_bytes()` 추가 (`supabase/migrations/20261108050000_db_size_bytes.sql`)
- 전체 데이터베이스 크기(`db_bytes`) 및 `public`·`krei` 스키마에서 용량이 큰 상위 10개 테이블 크기(`tables`)를 JSON 객체로 반환
- 보안 및 권한 격리: `service_role` 전용 호출로 `anon`, `authenticated` 권한을 완전히 회수하고 `service_role`에만 실행 권한 부여
- `docs/DATA_CONTRACT.md`에 함수 명세 및 권한 규칙 추가

### 문서 (PR 전 로컬 확인 목록에 test:e2e 명시 — 이슈 #92)

- `CLAUDE.md`에 PR을 올리기 전 로컬에서 필수적으로 확인해야 하는 6단계 체크리스트(`lint` → `typecheck` → `format:check` → `test` → `build` → `test:e2e`) 및 가짜 Supabase 연동 안내 명시

### 성능 (판정 표 토양수분 읽기를 지점·토성별 최신 1줄 뷰로 최적화 — 이슈 #82)

- 데이터 계약 v1.9: `soil_water_daily`의 한국 기준 최근 7일 이내 지점·토성별 최신 1줄을 반환하는 보안 뷰 `soil_water_latest` 및 `(stn_id, soil_code, date desc)` 복합 색인 추가 (`supabase/migrations/20261108010000_data_contract_v1_9.sql`)
- `getStationBoard`가 7일치 전체(1,000줄 제한) 대신 대표 10곳의 최신 1줄(120줄, 약 0.015MB)만 직접 조회하도록 변경 (`status-source.ts`, `station-status.ts`)
- 전 지점 확대(croplib-dp #28 S2) 시 1,000줄 초과로 인한 지점 데이터 누락 장애를 예방하고, 토양수분 1회 읽기량 91% 절감

### 추가 (관측 일자료 일사 산출 출처 열 추가 — 이슈 #93)

- `weather_daily`에 일사 산출 출처를 기록하는 `rs_source text null` 열 추가 (`supabase/migrations/20261108030000_weather_daily_rs_source.sql`, croplib-dp #28 C7, #76 선행)
- 허용 값: `observed`(관측), `sunshine`(일조시간 추정), `temp_range`(기온차 추정), 없을 때 `null` (`check (rs_source is null or rs_source in ('observed', 'sunshine', 'temp_range'))`)
- 데이터 계약 `docs/DATA_CONTRACT.md` 갱신

### 수정 (CI gitleaks 설치 안정성 — 이슈 #87)

- GitHub Releases 일시 장애(504 등) 대응을 위해 curl 다운로드에 `-f --retry 3 --retry-delay 5` 및 `gh release download` 대체 경로 추가
- `actions/cache`로 gitleaks 바이너리를 캐시하여 반복 다운로드 제거 (체크섬 검증 유지)

### 성능 (켜 둔 화면 반복 읽기 방지 및 30분 캐시 — 이슈 #80)

- 첫 화면의 5초 주기 자동 순환을 서버 요청(RSC) 없이 클라이언트 상태로만 전환(`HomeBoardClient`, `replaceState`)하도록 개선하여 5초 순환 시 서버 요청 0회 달성
- 탭이 숨겨지면(`document.hidden`) 순환 및 갱신 타이머를 멈추고 다시 보이면 재개
- 켜 둔 화면의 서버 자료 백그라운드 갱신을 30분에 한 번으로 제한
- 판정 표 및 적산온도·일사 캐시(`board.ts` `cacheLife`)를 stale 1800초(30분)로 조정하여, 서버 인스턴스 1개당 Supabase DB 읽기 상한을 하루 최대 48회, 약 17MB로 제한
- 결정 0038

### 추가 (Vercel Web Analytics — 이슈 #83)

- 방문 트래픽 및 페이지뷰 측정을 위해 `@vercel/analytics` 도입 (루트 레이아웃에 `<Analytics />` 추가)

### 추가 (폐지·휴지 지점 주소 이동 및 안내 — 이슈 #73)

- 폐지·휴지 지점 주소(`st=116`, `st=175` 등) 접속 시 미들웨어(`src/middleware.ts`)에서 기본 지점(춘천 101) 및 `from=<번호>`로 이동시킴. 개별 화면 수정 없이 전 화면 공통 적용
- 상단 공용 셸(`SiteHeader`)에서 `from`을 읽어 "○○(번호)은 관측이 중단된 지점이라 기본 지점을 보여 드려요" 한 줄 안내 표시
- 사전에 없는 잘못된 지점 번호는 안내 없이 기존 기본값 처리 유지
- 결정 0037

### 수정 (햇빛 자료 상자 '자료 없음' 기준)

- 햇빛 화면 자료 상자가 사전(`measuresSunlight`)이 아니라 `sun_daily` 실제 줄 유무로 '자료 없음'을 정함. 본문과 같은 기준이 되어, 사전이 틀려도 어긋나지 않음 (예: 사전은 '확인 안 됨'인 홍천 212 도 DB 자료가 있으면 보임)
- 결정 0036

### 변경 (온도·햇빛 갱신 시각 — 데이터 계약 v1.8)

- 온도·햇빛 화면 자료 상자의 갱신 시각을 ASOS 관측을 받은 시각이 아니라 `heat_daily`·`sun_daily`를 마지막으로 올린 시각(매일 09:20 `heat-sun`)으로 바꿈. 지점별 가장 늦은 `updated_at`. 물 화면은 그대로
- `heat_daily`·`sun_daily`에 `updated_at timestamptz not null default now()`와 고쳐 쓸 때 시각을 바꾸는 트리거 추가 (`20261108000000_data_contract_v1_8.sql`). croplib-dp 수정 없음
- 쓸 곳이 없어진 `getObserved`·`cachedObserved`·`lastObserved` 정리
- 결정 0035, `docs/DATA_CONTRACT.md` v1.8

### 변경 (Supabase 서울 리전 이전)

- Supabase 프로젝트를 시드니(ap-southeast-2)에서 서울(ap-northeast-2)로 옮김 (2026-11-02). Vercel 함수(icn1)와 같은 리전이 되어 화면이 빨라짐. 코드·DB 구조 변경 없음
- 수집 자료 8개 표 행 수 일치, 02시 회차·09:20 적산 수집이 새 DB 에 정상 기록된 것 확인 후 옛 프로젝트 삭제
- 결정 0034(이유·옮긴 순서·검증), `docs/ARCHITECTURE.md` "리전" 절, README 에 "예약 마이그레이션 전 Vault 토큰 먼저"·"서울 리전으로 만들기" 안내 추가

### 추가 (앱 대비 원칙 — 이슈 #62)

- 모바일 앱(Capacitor, 배포된 웹 주소를 불러오는 방식) 결정 0033 추가. 네이티브는 푸시·지오펜스·로컬 알림만. 앱 소스 위치·정식 도메인·위치정보법 확인은 아직 미정(#63)
- `src/services`·`src/infra` 에서 `next`, `next/*` 를 불러오면 `npm run lint` 가 실패 (테스트 파일 포함). 기존 코드는 그대로 통과, 화면·기능 변경 없음
- `docs/ARCHITECTURE.md` "앱 대비" 절, PR 체크리스트·CLAUDE.md·AGENTS.md 에 안내 한 줄씩 추가

### 변경 (적산온도 "며칠 빠름" → "평년 대비 ℃")

- 적산온도를 평년 대비 차이(℃)로 보여 줌: 종합 카드·전국 표(`+180℃`)·휴대폰 온도 탭, 온도 화면 생육 속도 카드(`평년보다 +180℃`, 같으면 `평년과 같아요`)·지역 비교. 작은 차이도 항상 숫자로. 단위는 사이트 전체에서 "℃"만 ("℃·일" 삭제)
- 휴대폰 온도 막대 눈금: 가운데 0, 한쪽 끝 = 300℃ (최소 1.5%). 지역 비교 막대 최소 눈금: 낮음 100℃ · 높음 200℃, 넘으면 넓힘. 지역 비교 카드 제목 "지역 비교 · 평년 대비 적산온도"
- 온도 화면 단계 카드 날짜 옆에 도달일 비교 꼬리표(`5일 빠름` / `6일 지연` / `평년과 같음`). 종합표에는 넣지 않음
- 생육 속도 카드 작은 설명에서 "쌓인 따뜻함" 삭제 (`적산온도 GDD · 기준 온도 5℃ · 1월 1일부터`)
- "평년 한 해 치를 넘었어요"·`leadVerdict`·`leadShort`·평년 12/31 읽기(`annualNormal`) 삭제. DB `lead_days` 열은 계약에 그대로 두고 화면에서만 쓰지 않음
- 작물 공통 적산온도 단계 [1000, 2000] → [500, 1000, 1500, 2000, 2500, 3000], 데이터 계약 v1.6 → v1.7 (구조 그대로, 사전 값만) (마이그레이션 `20261030000000_common_gdd_stages.sql`, 시드 파일도 같은 값). 테스트·결정 0032

### 수정 (갱신 멈춤 기준 — croplib-dp#37)

- "마지막 갱신" 멈춤 기준을 13시간 → 17시간으로 변경. 물 회차가 02시·17시 두 번이라 사이가 15시간인데 13시간이면 매일 15:30~17:30에 정상인데도 멈춤으로 보였음. croplib-dp 수집 감시(`STALE_H`)와 같은 값. 테스트(17시간 경계, 오후 02:29 갱신 → 15:40·17:00 정상)

### 수정 (휴대폰 주소창 색 — 이슈 #15)

- 안드로이드 크롬·삼성 인터넷의 주소창·상태 표시줄 색(theme-color)이 휴대폰 설정이 아니라 화면 테마(해·달 버튼으로 고른 것 포함)를 따르게 함. meta 는 `media` 없이 한 개이고 `THEME_SCRIPT` 가 만들어 처음 열 때·버튼·새로 고침·휴대폰 설정 변화 모두 화면 테마와 같은 색(색 값은 0024 그대로, `THEME_COLOR`). 결정 0031

### 추가 (작물 공통 작기 돌아보기 그래프 — 이슈 #45)

- 물 화면 `crop=common` 에서도 ③ 작기 돌아보기를 보여 줌. 사과·배추 그래프 틀을 그대로 다시 쓰고, 위 칸은 증발 수요(ETo)·비, 아래 칸은 부족한 물(Dr)
- 기준선 두 줄(건조 시작 = 남은 물 60%, 매우 건조 시작 = 30%)과 사이 바탕색(주황·빨강), 오른쪽 "남은 물" 100·60·30·0 % 눈금(작물 공통에만), 겨울철 회색 음영, 범례·안내 문구, 추정 토성이면 "추정값"
- 값 상자(마우스·손가락): 상태 이름·증발 수요·비·부족한 물/건조 시작·흙 속 남은 물. ETc 줄 없음, 겨울철·자료 없음 표시
- 월별 요약은 작물 공통에서 ETc·관수 필요 일수 칸을 뺌
- `readCommonView` 가 `season`·`months` 를 채우고 `SeasonDay` 에 `awPct`·작물 공통 상태를 더함 (DB·계약 변경 없음). 테스트·결정 0029

### 변경 (휴대폰 작물·지역 선택 — 이슈 #15)

- 휴대폰(폭 1024 미만) 선택 줄을 항상 한 줄로: 작물·지역 버튼이 너비를 반씩 나누고, 넘치면 보조 글자·지점번호부터 `…`. 지역 버튼의 "지역 ·" 은 핀 아이콘(화면 읽기용 글자는 유지)
- 작물·지역 고르기를 하단 시트에서 선택 줄 바로 아래 펼침 판으로 변경(`SelectionPanel`, 포털). 덮개는 탭바를 덮고 머리말은 덮지 않음. 키보드가 떠도 `visualViewport` 기준으로 목록 끝까지 스크롤, 뒤 화면 스크롤 잠금(`html`·`body`), 머리말을 누르면 판이 먼저 닫힘, 닫히면 연 버튼으로 포커스 복귀
- 휴대폰에서는 지역 검색칸에 자동 포커스하지 않음(키보드가 목록을 가리지 않게). 검색 "지우기" 버튼 누르는 영역 44px. 결정 0030

### 수정 (휴대폰 누르는 곳·문구 — 이슈 #15)

- 휴대폰에서 누르는 곳을 44px 이상으로: 보이는 모양은 그대로 누르는 영역만 넓히는 `hit-44` 유틸(재배 방식 칩·"02시"·"미리보기"·온도/햇빛 지점 줄·내 농장 사과/배추), "CropMon 소개"·"계산에 쓴 토양" 버튼과 토양 12종 칩은 높이 44
- 화면 오류 문구에서 "DB"라는 말을 빼고 "자료를 불러오지 못했어요"로 바꿈. 결정 0028

### 수정 (유리 흐림 — 이슈 #15)

- 안드로이드 크롬에서 유리(머리말·하단 탭바) 흐림이 빠지던 문제 수정. `tokens.css` 의 `glass`·`glass-strong` 에서 `-webkit-backdrop-filter` 를 `backdrop-filter` 앞에 둠 (압축 때 표준 줄이 지워지지 않게)

### 추가 (작기 돌아보기 그래프 따라 보기 — 이슈 #46)

- 물 화면 ③ 작기 그래프에서 마우스를 올리면(휴대폰은 누르고 끌면) 세로 안내선·점 2개·값 상자가 그날을 따라감. 마우스는 누르면 그날로 이동(지금과 같음), 휴대폰은 손을 떼면 값 상자가 고정되고 "이 날 보기 ›" 를 눌러야 이동(실수 이동 방지)
- 값 상자: 날짜(요일)·상태 배지(DB 값 그대로), 기준 증발산 ETo·작물이 쓴 물 ETc·비·부족한 물 Dr(관수 시작점 RAW 함께). ETo·ETc 는 소수 첫째 자리, 비·부족한 물은 정수, 값이 없으면 "자료 없음", 휴면기 ETc 는 "휴면기"/"작기 아님"
- 안내 문구를 마우스용·휴대폰용 두 벌로 (CSS `pointer: coarse`), 커서 "+" → 손가락
- `season-chart.ts` 에 `dayIndexAt`·`tipSide`·`yDr`·`hoverInfo` 추가 (`ChartClick` 은 `ChartHover` 로 대체)
- 테스트: `season-chart.test.ts` 4묶음, `e2e/water.spec.ts` 마우스·휴대폰 각 1건. 결정 0027

### 수정 (로고·캐릭터 이미지 — 이슈 #15 관련)

- 다크모드에서 로고·캐릭터의 눈과 글자 안쪽이 투명하게 뚫려 보이던 이미지를 다시 만들어 교체. mon.png 그림자는 반투명 검정으로 바꿔 다크에서 하얗게 뜨지 않게 함

### 수정 (휴대폰 작물 고르기 — 이슈 #15)

- 휴대폰에서 작물 버튼을 누르면 "작물 고르기" 시트 위에 "CropMon 소개" 창이 같이 뜨던 문제 수정. `Sheets` 는 `login`·`about` 일 때만 그린다

### 변경 (휴대폰 하단 탭바 — 시안 v0.3.0)

- 휴대폰(폭 1024 미만)에서 메뉴를 화면 아래 탭바(유리 캡슐, 6개)로 옮김. 상단 머리말은 로고·테마·로그인만. 데스크톱은 그대로
- `viewportFit: cover`, 토큰 `--tabbar-h`·`--shadow-tabbar`, `glass-strong` 유틸 추가

### 추가 (종합 전국 표 휴대폰 버전 1b + '주의' 주황 테두리)

- 휴대폰(폭 1024 미만) 종합 화면에 "전국 물·기상·생육 종합" 목록(`NationalList`): 지점·오늘 배지는 늘 보이고 셋째 칸만 물·3일·온도·햇빛 탭으로 바뀜. 고른 탭은 `cropmon-national-tab` 에 기억
- `HomeRow` 에 막대용 `leadDays`·`sunPct` 추가 (계산 없이 DB 값 그대로), `WATER_STATUS_SHORT`(3일 캡슐 두 글자 이름)
- 물 판정 '주의'를 사이트 전체에서 주황 테두리(속 빈 배지·빈 점)로 변경, 카드는 흰 바탕, 게이지·막대는 주황 채움(`STATUS_FILL`)
- 토큰 이름 정리: `--color-caution-*` → `--color-ok-*` (값 그대로)

### 추가 (다크모드 — 시안 v0.3.0)

- 사이트 전체 다크모드: 색 토큰 두 벌(`:root[data-theme="dark"]`), 처음 열 때 저장된 선택 → 휴대폰·PC 설정 → 라이트 순으로 정하고 그리기 전에 적용(깜빡임 없음)
- 헤더에 해·달 버튼(로그인 왼쪽). 누르면 `localStorage` `cropmon-theme` 에 기억, 선택이 없으면 휴대폰 설정 변화를 따라감
- 새 토큰 `brand-ink`·`tile`·`selbar`·`seg`·`warn`·`bubble`·`plate`, 안쪽 테두리 그림자 3종, 매우 건조 다크 값(직접 정함), 로고 바탕판, 브라우저 위 띠 색(`themeColor`)
- 그래프 선·격자와 내 농장의 하드코딩 색·그림자를 토큰으로 교체 (라이트 값은 그대로)
- 테스트: `src/domain/theme.test.ts`, `e2e/theme.spec.ts`(휴대폰 390×844 프로젝트)

### 추가 (작물 고르기에 '작물 공통' 추가 — 토양 물 상태 보기 — 이슈 #36)

- 작물 고르기 목록 및 기본 작물을 시안 v0.2.1 대로 개편:
  - 항목 3개(`작물 공통` → `사과` → `배추`), 주소창에 `crop`이 없을 때 기본값을 `"common"`(`작물 공통`)으로 변경
  - 데스크톱 팝오버·모바일 바닥 시트(`작물 고르기`) 및 선택 바 오른쪽 `"오늘 {작물} 물 관리"` 범례(작물 공통은 토양 5단계 + 겨울철) 적용
  - 작물 공통일 때 토성 12종 선택을 주소창 `&soil=<코드>`(기본 `"loam"` 생략, 사과·배추 전환 시 제거)로 유지
- 물 화면 작물 공통(`crop=common`) 구현:
  - ① 지금 토양 상태 카드(`CommonNowCard`): `soil_water_daily`의 상태 배지(`물 고임`·`충분`·`보통`·`건조`·`매우 건조`·`겨울철`), `"토양 속 남은 물 N%"`, 30%·60% 눈금 게이지, `"남은 물 / 담을 수 있는 물 (mm)"`, 한 줄 설명, `fair` 단계 건조 예상일(`"비가 오지 않으면 약 N일 뒤 건조 단계에 들어가요."`), 최근 7일 비·증발 수요 합계 표시
  - 카드 안 `"계산에 쓴 토양: 양토 ▾"` 12종 토양 선택기(`SoilPicker`) 및 추정 토성 3종(`사질식양토`·`식양토`·`사질식토`) `"추정값"` 표시, 계산근거 말풍선(`Saxton & Rawls (2006)` 안내 포함)
  - ② 앞으로 3일 카드: `"작물 공통은 앞으로 3일 전망을 아직 제공하지 않아요."` 안내 (③ 돌아보기 그래프는 후속 이슈로 분리)
- 종합·온도·도매시장 화면 작물 공통 연동:
  - 종합 첫 질문 받침 처리(`"오늘 {지점}은/는 어떤가요?"`), 자동 전환을 대표 지점 10곳(`1 / 10`)만 순환하도록 변경
  - 종합 물 카드(`"토양 속 남은 물 N%"`, `"{토양} 기준"`) 및 전국 표(`"남은 물 / 담을 수 있는 물"`, 앞으로 3일 `"—"`) 연동
  - 온도 화면: `heat_daily`(`crop_id = 'common'`, 기준온도 5℃, 1,000·2,000 ℃·일 단계) 연동 및 저온요구량 `"작물 공통에서는 저온요구량을 따지지 않아요"` 안내
  - 도매시장 준비 중: 작물 공통일 때 ① `"오늘 주요 작물 도매 가격"` 표시
- 단위 테스트(`selection.test.ts`, `soil-water.test.ts`, `water-source.test.ts`, `status-source.test.ts`, `station-status.test.ts`, `shell.test.ts`, `home.test.ts`, `water.test.ts`, `temperature.test.ts`) 및 E2E 테스트(`e2e/*.spec.ts`) 추가, 결정 기록 `docs/decisions/0023-common-crop-screen.md` 및 `docs/ARCHITECTURE.md` 반영

### 추가 (지역 고르기 — 전체 ASOS 지점 검색 및 데스크톱 1440 최대 폭 — 이슈 #39)

- 헤더 지역 고르기 검색 UI 및 반응형 접기 구현 (시안 v0.2.1):
  - 넓은 화면(`>= 1280px`): 대표 10곳 칩 오른쪽에 `"지역 고르기"` 버튼과 380px 검색 팝오버 추가, 대표 밖 지점 선택 시 진초록 선택 칩(`● 홍천 212 ▾`)으로 전환
  - 좁은 화면(`< 1280px`): 대표 10곳 칩을 단일 버튼(`지역 · ● 춘천 101 ▾`, 높이 44px)으로 접고, 모바일(`< 1024px`)에서는 바닥 시트(`role="dialog"`, `"지역 고르기"`)로 열림
  - 검색창(`role="searchbox"`)과 목록(`role="listbox"` / `role="option"`): 한글 가나다순 정렬(`localeCompare("ko")`), 이름·지점번호 앞자리·시도 검색, 방향키·Enter·Escape 키보드 조작 지원
- 현행 운영 ASOS 97곳(`isActive: true`) 전체에 대해 주소창 `?st=` 선택 및 새로고침 유지 지원 (폐지·휴지 8곳과 없는 번호는 `101` 춘천으로 복귀)
- 대표 10곳 밖 지점 선택 시 종합 화면 자동 순환 일시정지(`"대표 지점 밖"` 표시) 및 종합·물·온도 화면 `"이 지점은 아직 물 계산을 하지 않아요. 가까운 대표 지점을 골라 보세요"` 안내, 일사 관측 미확인 지점 `"(확인 안 됨)"` 표시
- 데스크톱 내용 최대 폭 토큰 `--page-max`를 `1296px` → `1440px`로 변경하고 `--breakpoint-wide: 80rem`(1280px) 추가
- 단위 테스트(`selection.test.ts`, `shell.test.ts`, `home.test.ts`, `water.test.ts`, `temperature.test.ts`) 및 E2E 테스트(`e2e/selection.spec.ts`) 추가, 결정 기록 `docs/decisions/0022-region-picker.md` 및 `docs/ARCHITECTURE.md` 반영

### 추가 (데이터 계약 v1.6 — 기상청 ASOS 105곳 지점 사전 현행화 — 이슈 #38)

- DB 구조(데이터 계약)를 v1.5 → v1.6으로 판올림:
  - `public.stations`에 지역 고르기·현행화용 열 5개 추가 (`sido`, `is_representative`, `is_active`, `measures_sunlight`, `synced_at`) — `supabase/migrations/20261028020000_data_contract_v1_6.sql`
  - 기상청 ASOS 105곳(현행 운영 97곳 + 폐지·휴지 보존 8곳, `krpeace/croplib-dp#30` 결과) 사전 자료 반영 — `supabase/migrations/20261028030000_seed_stations_asos.sql`
  - 대표 10곳은 기존 순서(1~10)·좌표·고도·풍속계 높이·예보 격자·`has_forecast = true`를 그대로 유지하고, 나머지 95곳은 가나다순(11~105)으로 등록(`has_forecast = false`, 격자·일사 여부 빈 칸)
- 화면 지점 사전(`src/infra/stations.ts`)을 105곳(`id, name, sido, isRepresentative, isActive, measuresSunlight`)으로 확장하고, 대표 10곳만 필요한 화면(지역 칩·자동 전환·종합 표·온도/햇빛 지역 비교·기본 지점)은 `isRepresentative`로 거름
- 계약·사전 검증 테스트(`contract.test.ts`, `seed.test.ts`, `shell.test.ts`) 갱신 및 결정 기록 `docs/decisions/0021-station-sync.md` 추가

### 추가 (데이터 계약 v1.5 — 작물 공통 토양 물 상태 표와 추정 토성 3종 — 이슈 #35)

- DB 구조(데이터 계약)를 v1.4 → v1.5로 판올림:
  - 새 표 `soil_water_daily`: 지점 × 토성 × 날짜 키 구조, ETo·강수, 최근 7일 합, 심층침투(dp), 부족한 물(dr), TAW·RAW, 남은 물 %(aw_pct), 상태(status), 건조까지 남은 날(days_to_dry) 등 14개 열
  - 작물 공통 상태 판정 코드 6종: `winter`(겨울철), `pool`(물 고임), `ample`(충분), `fair`(보통), `dry`(건조), `very_dry`(매우 건조)
  - `soil_types`에 `is_estimated boolean not null default false` 열 추가
  - 마이그레이션 `20261028000000_data_contract_v1_5.sql`: 새 표 생성, RLS 및 select 정책 설정, `is_estimated` 열 추가
  - 마이그레이션 `20261028010000_seed_soil_estimates.sql`: FAO-56 Table 19에 없는 토성 3종(사질식양토·식양토·사질식토) Saxton & Rawls (2006) 추정값 반영(`is_estimated = true`), 적산온도 저장용 `common` 작물 행 등록
- 계약 문서 및 결정 기록:
  - `docs/DATA_CONTRACT.md`: v1.5 판올림, 공개 테이블 14개(총 15개), 작물 공통 물 상태 판정 절, 테이블 열 명세 및 추정값 근거 정리
  - `docs/decisions/0020-soil-only-water.md`: 작물 공통 및 추정 토성 3종 결정 기록
- 계약서 검증 테스트(`src/infra/supabase/contract.test.ts`) 갱신 및 v1.5 검증 테스트 추가

### 변경 (데이터 계약서 status_start 휴면기 판정 기준 문구 — 이슈 #37)

- `docs/DATA_CONTRACT.md`:
  - `water_outlook_summary.status_start`: 오늘 아침 흙 상태 설명 보강 (부족한 물은 출발 날짜 끝 값, 휴면기는 회차 발표 날짜 기준, 과습은 출발 날짜 작기 안 관측 물수지 날일 때만)
  - 토양수분 상태 판정 절에 `status_start` 휴면기 기준(회차 발표 날짜의 Kc로 판정하여 작기 전환 시 하루 어긋남 방지, croplib-dp 결정 0015) 추가
  - 변경 기록 v1.4에 `(구조 그대로, 문구만) status_start 휴면기 판정 기준 = 회차 발표 날짜` 반영
- 계약서 검증 테스트(`src/infra/supabase/contract.test.ts`)에 해당 문구 존재 확인 테스트 추가

### 추가 (자동 검사에 비밀키 검사 gitleaks 추가 — 이슈 #33)

- GitHub Actions CI(`.github/workflows/ci.yml`)에 `secrets` 작업 추가:
  - 공식 MIT 바이너리(`v8.30.1`)를 직접 다운로드하고 SHA256 체크섬을 검증하여 설치
  - 전체 커밋 이력(`fetch-depth: 0`) 대상 gitleaks 검사 (`gitleaks git --redact --verbose .`)
  - 런타임 자체 시험(Self-test): AWS Key 형식(Base32 `[A-Z2-7]` 16자, 엔트로피 조건 충족)의 가짜 키를 분할 결합하여 임시 파일로 만든 후 `gitleaks dir --redact`로 검출 확인(미검출 시 CI 실패). 가짜 키는 저장소 파일에 온전한 문자열로 남기지 않음
- 기본 규칙 상속 및 엄격한 예외 관리 설정 `.gitleaks.toml` 추가 (`[extend] useDefault = true`)
- 전체 42개 커밋 이력 스캔 결과 0건 유출 확인
- 결정 기록 `docs/decisions/0019-secret-scan.md` 및 `docs/ARCHITECTURE.md` 반영

### 추가 (내 농장 데모 화면 정적 미리보기 — 이슈 #31)

- `/my-farm` 에 디자인 시안과 동일한 정적 미리보기 화면 구현:
  - 상단 엠블럼 및 회원제(2027년 1월 오픈) 안내 카드
  - 내 밭 등록: ① 밭 주소 입력 및 실시간 지점·거리 자동 연결 / ② 흙의 종류 토성 12종 선택 그리드 / ③ 작물(사과/배추) 토글 및 정식일 날짜 입력
  - 내 밭의 물 판정: 상태 톤 배경색 카드, 판정 배지, 부족한 물/관수 시작점 게이지 바(45% 기준선), TAW 안내
  - 한 해 농사 돌아보기: 스마트팜 CSV 파일 올리기 상자(파일명만 노출, 실제 파싱 안 함), "예시 파일로 보기" 버튼, 리포트(4개 통계 그리드, 4~8월 관수 막대그래프, 캐릭터 팁 말풍선, "다시 올리기")
  - 자료 상자(`MetaBox`): 주소 매칭 관측 지점에 따라 실시간 연동
- 순수 함수 `farmMatch(addr)` 및 토성 12종 목록 `SOILS` (`src/domain/farm-preview.ts`, 단위 테스트 9개 통과)
- 240개 조합(`지점 10 × 작물 2 × 흙 12`)의 사전 계산 표 `FARM_SAMPLES` (`src/mocks/farm.ts`)
- 화면 테스트 `e2e/pages.spec.ts` 에 내 농장 데모 관련 E2E 테스트 7개 추가 (기본 상태, 토성 변경, 작물 변경, 주소 변경, 미매칭 안내, 예시 리포트 열기/초기화, 390px 모바일 넘침 없음)
- 결정 기록 `docs/decisions/0018-farm-demo.md` 및 `docs/ARCHITECTURE.md` 반영

### 추가 (파비콘 적용 — 이슈 #29)

- Next.js 파일 규칙에 따라 `src/app/` 에 파비콘 및 앱 아이콘 적용: `favicon.ico`(16·32·48 멀티 해상도), `icon.png`(512×512), `apple-icon.png`(180×180, iOS 검은 배경 방지용 흰 배경)
- 화면 테스트 `e2e/pages.spec.ts` 에 파비콘 및 홈 화면 아이콘 연결·응답 확인 추가
- `docs/ARCHITECTURE.md` 에 파비콘 파일 위치 및 규칙 추가

### 추가 (토양·도매시장 "준비 중" 본문 — 이슈 #27)

- `/soil`·`/market` 본문을 시안대로: 위 큰 카드(말풍선 "준비하고 있어요"·캐릭터·"이 메뉴가 답할 질문"과 질문), 아래 두 칸("열리면 보여 줄 것" 4개 | "쓸 자료"와 "지금은 자료 없음", "그동안 물 판정 보기" 버튼). 두 메뉴가 같은 조각(`ComingSoon`)에 글만 다르게 들어감
- 글은 `src/services/shell.ts` 의 `getComingSoon` 값으로, 질문은 쪽 정보(`PAGE_INFO`)에서 읽음(두 곳에 적지 않음). 도매시장 ①은 고른 작물 이름
- "그동안 물 판정 보기"는 물 화면으로 가며 지역·작물·재배 방식을 주소에 남김. DB 읽기·마이그레이션 없음
- 토큰 추가: `--text-soon-question`, `--radius-bubble`. 화면 테스트 `e2e/pages.spec.ts` (390·1280 폭)

### 바꿈 (종합 화면 온도·햇빛을 DB 값으로, 온1 마무리 — 이슈 #22)

- 종합 화면 온도 카드("평년보다 생육 N일 빠름", 적산온도 올해 / 평년)와 햇빛 카드("올해 햇빛은 평년의 N%", 적산일사), 전국 표 "생육 (적산온도)"·"생육 (적산일사)" 칸이 DB 값. "예시" 표시를 뗌. 자료가 없거나 DB 실패면 회색 "자료 없음"
- 읽기는 온도·햇빛 화면 지역 비교와 같은 함수(`src/services/growth-latest.ts`)로 모으고, 종합 화면은 판정 표와 따로 5분 캐시(`loadGrowth`)
- 태백 햇빛도 DB 기준 (자료가 있으면 보임)
- `src/mocks/home.ts` 지움. 결정 0003 대체됨(전부), 0011 갱신, 결정 기록 `docs/decisions/0017-home-heat-sun.md`

### 추가 (햇빛 화면 본문, 온1 — 이슈 #21)

- 햇빛 화면이 DB(`sun_daily`)를 읽음: 올해 쌓인 햇빛("올해 햇빛은 평년의 N%", 적산일사 올해 / 평년, 설명 한 줄), 적산일사 누적 그래프(올해·평년·오늘), 월별 햇빛(올해·평년 막대, 평년 대비 %, 95% 미만 주황, "10월은 24일까지"), 지역 비교 10곳(누르면 그 지역)
- 그 지점 `sun_daily` 줄이 없으면 "○○ 관측소는 햇빛을 재지 않아요"와 춘천·안동 버튼 (판단은 DB 기준, `measuresSunlight` 정리는 별도 이슈)
- 햇빛 자료 상자 출처에 평년 기간을 붙임 ("평년값 1991–2020" 지움). 누적 그래프 카드는 온도·햇빛이 함께 씀
- 화면 테스트용 가짜 DB 에 적산일사 표 (`e2e/fake-supabase.mjs`, 진주는 줄 없음), `e2e/sunlight.spec.ts`. 결정 기록 `docs/decisions/0016-sunlight-screen.md`

### 추가 (온도 화면 본문, 온1 — 이슈 #20)

- 온도 화면이 DB(`heat_daily`, `crops.gdd_stages`)를 읽음: 생육 속도("평년보다 생육 N일 빠름", 적산온도 올해 / 평년 (+차이), 기준 온도), 적산온도 단계 카드 2개(올해·평년 도달일, 아직이면 "아직"), 누적 그래프(올해·평년·오늘), 저온요구량 "준비 중", 지역 비교 10곳(누르면 그 지역)
- 시안과 다르게: 평년 기간은 DB 값(2016–2025), 기준 온도는 DB 값(4℃), 만개·수확 카드 대신 단계 카드, "올해 예상" 점선 없음, 지역 비교 눈금은 날 수가 크면 넓힘 — 결정 기록 `docs/decisions/0015-temperature-screen.md`
- 온도 자료 상자 출처에 평년 기간을 붙임 ("평년값 1991–2020" 지움)
- 화면 테스트용 가짜 DB 에 적산온도 표·작물 단계 (`e2e/fake-supabase.mjs`), `e2e/temperature.spec.ts`

### 추가 (수집 예약을 Supabase 가 직접, 대책 2)

- Supabase pg_cron → GitHub `workflow_dispatch` 로 croplib-dp 수집(02:15·02:45·17:15·17:45), 적산온도(09:20), 감시(매시간 40분)를 정시에 실행 — `supabase/migrations/20261026010000_ops_dispatch_cron.sql`. 토큰은 Vault 에만
- 결정 기록 `docs/decisions/0014-ops-cron-dispatch.md`

### 추가 (데이터 계약 v1.4, 온1)

- 적산온도 `heat_daily`, 적산일사 `sun_daily` — `supabase/migrations/20261026000000_data_contract_v1_4.sql`. 평년은 지난 10년(2016–2025) 같은 날 평균
- 작물 사전에 적산온도 기준온도 `t_base_c`·단계 `gdd_stages` (사과·배추 4℃)
- `docs/DATA_CONTRACT.md` v1.3 → v1.4, 결정 기록 `docs/decisions/0013-contract-v1-4-heat-sun.md`

### 바꿈 (예보 수집 10곳, 물6)

- 단기예보를 10곳 모두 받음 — `supabase/migrations/20261025010000_forecast_all_stations.sql` (사전 값만, 구조 그대로)
- 춘천 밖 지점은 물 화면 ②에 "예보 범위는 춘천 값을 빌려 써서 아직 검증 전" 안내
- 결정 기록 `docs/decisions/0012-forecast-all-stations.md`

### 추가 (종합 화면 DB 연결, 첫1)

- 종합 화면 물 카드와 전국 표가 DB 의 지점 판정 표를 씀: 판정 문구·배지·부족한 물·게이지, 앞으로 3일(예보 지점), 첫 줄 갱신 시각·회차
- 예보가 없는 지점은 앞날을 말하지 않고 "어제까지 관측 기준", 전국 표 앞으로 3일은 "예보 준비 중" (물 화면도 같은 문구)
- 온도·햇빛 카드와 표의 적산온도·적산일사 칸은 시안 예시 값에 "예시" 표시
- 종합 화면 예시 물 판정 값을 지움. 결정 기록 `docs/decisions/0011-home-db.md`

### 추가 (공통 틀 DB 연결, 기5)

- 지역 칩 점 색이 DB 의 오늘 물 판정 (기본 재배 방식의 최신 회차 출발 상태, 없으면 최근 관측 물수지, 둘 다 없으면 회색 "자료 없음"). 화면 읽기 도구에는 판정 이름을 읽어 줌
- 온도·햇빛 자료 상자의 갱신 시각이 그 지점 ASOS 관측을 받은 실제 시각 (예시 "8월 12일" 대신)
- 지점 목록을 예시 값 폴더에서 `src/infra/stations.ts` 로 옮김 (예시 판정 값은 지움)
- 결정 기록 `docs/decisions/0010-shell-status.md`

### 추가 (물 화면 본문, 물5)

- 시안대로 물 화면 본문: 기준 날짜 줄(전날·다음날·날짜 고르기·오늘로), ① 지금 토양 상태(판정 문구, 배지 둘, 게이지, ETo·ETc·비, 휴면기 안내, 토성 말풍선), ② 앞으로 3일(02·17시 발표 고르기, 관수 필요 예상일·권장 관수량, 마지막 참고일), ③ 2026 작기 돌아보기(ETo·ETc·비 그래프, 부족한 물 그래프, 누르면 그날로, 월별 요약)
- 지난 날을 고르면 그날 관측 물수지와 다음 3일 관측값(없으면 예보)
- 화면 테스트용 가짜 Supabase `e2e/fake-supabase.mjs`, 물 화면 브라우저 테스트(날짜 이동, 재배 방식, 휴면기, DB 오류, 휴대폰 폭)
- 결정 기록 `docs/decisions/0009-water-screen.md`

### 추가 (물 화면 DB 연결, 물5 첫 단계)

- 물 화면이 DB(데이터 계약 v1.3)를 읽는다: 지금 토양 상태, 관수 필요 예상일(중심·빠르면·늦으면), 권장 관수량, 자료 상자의 실제 발표 회차·갱신 시각(백업 회차는 표시)
- 재배 방식 선택(사과 4가지, 기본 초생 재배). 주소창 `&kc=`
- 주소창 `cabbage` → DB `kimchi_cabbage`
- DB에 닿지 못하면 "자료 없음"과 이유. 본문 카드·3일 표·작기 그래프는 시안을 받아 다음 PR
- 결정 기록 `docs/decisions/0008-water-db-read.md`

### 추가 (데이터 계약 v1.3)

- 3일 전망 요약 `water_outlook_summary` — `supabase/migrations/20261025000000_data_contract_v1_3.sql`. 서비스 엑셀 "관수 전망" 위쪽과 같은 내용: 출발 상태, 관수 필요 예상일(중심·빠르면·늦으면, 주 지표 3일), 권장 관수량, 3일 합
- `docs/DATA_CONTRACT.md` v1.2 → v1.3, 결정 기록 `docs/decisions/0007-outlook-summary.md`

### 고침 (데이터 계약 v1.2)

- `water_outlook.lead_day` 0~3 → 0~4. 저녁 회차는 D+1~D+4를 계산하는데 v1은 0~3만 받았다 — `supabase/migrations/20261024040000_data_contract_v1_2.sql`
- 원자료를 둘 비공개 Storage 버킷 `raw` (같은 파일, Supabase에서만 실행)
- `docs/DATA_CONTRACT.md` v1.1 → v1.2, 결정 기록 `docs/decisions/0006-contract-v1-2.md`

### 추가 (데이터 계약 v1.1, 재배 방식별 Kc)

- 재배 방식별 Kc 표 `crop_kc_sets` — `supabase/migrations/20261024020000_data_contract_v1_1.sql`. 사과는 FAO-56 Table 12 네 가지, 기본은 3번(초생 재배, 서리 지역 0.50 / 1.20 / 0.95)
- 계산 조건 `scenarios`에 `kc_set_id`. 공개 조건 20개 → 50개(지점 10 × (사과 4 + 배추 1)), 이름에 재배 방식 번호(`101-apple-main-k3-loam-2026`)
- 사전 자료 `20261024030000_seed_kc_sets.sql`: 재배 방식 5개, 계산 조건 50개, `crops`의 Kc 칸을 기본 재배 방식 값으로 맞춤
- v1 사전 자료 파일의 계산 조건 부분을 새 파일로 옮김 (다시 실행해도 오류가 나지 않게)
- `docs/DATA_CONTRACT.md` v1 → v1.1, 결정 기록 `docs/decisions/0005-kc-sets.md`

### 추가 (사전 자료, 공1·공2)

- `supabase/migrations/20261024010000_seed_dictionaries.sql`: 지점 10곳(좌표·고도·풍속계 높이·예보 격자), 작물 2개(사과·김치배추), 작형 5개(사과, 배추 봄·여름·가을·월동. 값은 사과와 여름배추만), 토성 12종(Table 19 9종, 3종 빈 칸), 기본 계산 조건 20개(지점 × 작물, 양토, 2026)
- 사전 자료 검사 테스트 `src/infra/supabase/seed.test.ts`: 화면과 같은 지점 10곳, 기본 작형·토성 하나, 토성 가운데 값, TAW·RAW(FAO-56 식 82·83), 작기 끝 날짜를 다시 계산해 확인

### 추가 (데이터 계약 v1)

- 공개 테이블 9개: `stations`, `crops`, `crop_seasons`, `soil_types`, `scenarios`, `forecast_runs`, `weather_daily`, `water_balance_daily`, `water_outlook` — `supabase/migrations/20261024000000_data_contract_v1.sql` (표만 만든다. 지점·작물·토성의 실제 값은 다음 PR)
- 작형 사전 `crop_seasons`: 배추처럼 작형이 여러 개인 채소를 위해 작물과 작형을 나눔
- 모든 테이블 RLS, 비회원·회원은 읽기만. `forecast_runs`의 `error`, `raw_path`는 공개하지 않음
- 토양수분 상태 다섯 가지를 코드로 저장: `need`(관수 필요), `caution`(주의), `normal`(보통), `wet`(과습), `dormant`(휴면기). 예보 전망에는 과습이 없음
- 화면의 상태 이름을 계약에 맞춤: 아직 여유 → 주의(`caution`), 토양 수분 충분 → 보통(`normal`), 과습 경고 → 과습. 색 토큰 이름도 같이 바꿈(색 값은 그대로)
- 계약 일치 테스트 `src/infra/supabase/contract.test.ts`: 계약서와 마이그레이션의 테이블 목록, RLS·읽기 정책·쓰기 권한 없음, 상태 코드를 검사
- `docs/DATA_CONTRACT.md` v0 → v1, 결정 기록 `docs/decisions/0004-data-contract-v1.md`

### 변경

- 서비스 이름을 CropMon 으로 바꿈 (화면 제목·부제·메타, package.json 의 name `cropmon`, README)
- CLAUDE.md 를 "공통 규칙"과 "CropMon 전용 규칙" 두 섹션으로 나눔 (규칙 내용은 그대로)
- 홈 화면의 "데이터베이스 연결" 표시를 뺌. 연결 확인은 `/api/health` 에서만
- 어두운 화면(다크 모드)을 뺌. 시안대로 밝은 화면만
- 자동 검사(CI)에 화면 테스트(test:e2e) 단계 추가

### 추가 (화면 껍데기, 데스크톱 시안 기준)

- 디자인 토큰 `src/app/tokens.css`: 시안의 색·글꼴(Pretendard CDN)·글자 크기·모서리·그림자·배치 기준 폭
- 공통 틀: 헤더(로고·메뉴 6개·로그인 "곧 열려요"), 지역 칩 10곳(점 색은 오늘 물 판정)·작물(사과·배추) 선택 줄, 바닥글, 로그인 안내·CropMon 소개 창
- 쪽 7개: `/`, `/temperature`, `/sunlight`, `/water`, `/soil`, `/market`, `/my-farm` — 제목·질문·짧은 갱신 표시·자료/발표/갱신 상자 (본문은 다음 작업)
- 종합 화면 첫 줄 "오늘 춘천 사과는 어떤가요?"와 5초 자동 전환(사과 10곳 → 배추 10곳), 멈춤 버튼
- 지역·작물 선택을 주소창(`?st=101&crop=apple`)에 남겨 모든 메뉴에 이어 줌 — `src/domain/selection.ts`
- 예시 값 `src/mocks/` 와 화면용 정리 `src/services/shell.ts`
- 화면 테스트(Playwright) `e2e/`: 모든 쪽이 열리는지, 지역·작물이 다른 메뉴에서도 유지되는지, 자동 전환

### 추가 (종합 화면 본문, 시안 예시 값)

- 물·온도·햇빛 카드: 판정 문구, 배지("내일 관수 필요" 포함), 숫자 줄, 부족한 물 게이지. 물 카드는 판정 색으로 옅게 칠함
- 토양·도매시장 "준비 중" 작은 카드
- 전국 물·기상·생육 종합 표 (10곳, 줄을 누르면 그 지역으로) — 데스크톱에서만
- "내 밭 단위로 보고 싶다면" 줄 → 내 농장 미리보기
- 지역·작물이 바뀌면 카드가 넘어가듯 나타나는 효과 (시안 그대로)
- 예시 값 `src/mocks/home.ts` (지점 10곳 × 작물 2종, 기준일 8월 12일)와 화면용 정리 `src/services/home.ts`

### 고침

- 기본 줄 높이를 시안과 같게(브라우저 기본) 맞춤. 표 줄·작은 카드가 시안보다 높던 문제
- 화면 테스트는 3100 번에 따로 띄움. 켜 둔 개발 서버(3000)에 붙어 엉뚱한 화면을 검사하던 문제

### 추가

- Next.js 16 뼈대 (App Router, TypeScript strict, `src/`, Tailwind CSS, npm), Node 24 (`.nvmrc`)
- 품질 도구: ESLint, Prettier, Vitest 와 스크립트 `lint`, `typecheck`, `format`, `format:check`, `test`, `build`
- 폴더 구조 `src/domain`, `src/services`, `src/infra`, `src/app` 와 `docs/ARCHITECTURE.md`
- domain 이 화면·DB를 불러오지 못하게 막는 ESLint 규칙
- `getFreshness`: 마지막 갱신 시각을 "N분 전"처럼 보여 주고, 13시간 넘게 갱신이 없으면 멈춤으로 표시
- 홈 페이지 (제목, "준비 중", 버전 표시)
- 자동 검사(CI) `.github/workflows/ci.yml`: PR과 main 에서 lint → typecheck → format:check → test → build
- CLAUDE.md 에 개발 명령어 섹션
- Supabase 연결 확인
  - DB: 연결 확인용 `public.app_health` 테이블 (RLS, 읽기 전용) — `supabase/migrations/20261022000000_app_health.sql`
  - 데이터 계약 `docs/DATA_CONTRACT.md` v0 (연결 확인용)
  - `/api/health`: 연결 상태 JSON (정상 200, 실패 503)
  - 홈 화면에 "데이터베이스 연결: 정상 / 확인 필요"와 확인 시각 표시
  - CI 의 test·build 단계에 가짜 Supabase 환경변수
  - README·CLAUDE.md 에 환경변수 설정과 SQL 실행 방법

## [0.0.0] - 2026-10-22

### 추가

- 개발 규칙 세팅: CLAUDE.md, README.md, .gitignore, .env.example, PR 체크리스트 템플릿
