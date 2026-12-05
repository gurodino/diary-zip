<div align="center">

# 🗂️ Diary.zip (v2.0)

### 오늘의 기록을 AI로 가볍게 압축하고, 내일의 나를 준비하는 감성 다이어리

<p>
  <a href="https://diary-zip.onrender.com/"><strong>🌐 Diary.zip 바로 시작하기</strong></a>
</p>

<p>
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Node.js-Express_5-339933?logo=node.js&logoColor=white" alt="Node.js and Express" />
  <img src="https://img.shields.io/badge/PostgreSQL-Database-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/OpenAI_%2B_Gemini-AI_Fallback-412991?logo=openai&logoColor=white" alt="OpenAI and Gemini" />
</p>

<p>무엇이든 편하게 적어 보세요.<br />Diary.zip이 하루의 핵심과 다음 행동을 정리해 드립니다.</p>

</div>

---

## ✨ 서비스 주요 기능 (v2.0)

Diary.zip은 긴 일기를 부담 없이 기록하고, AI의 도움으로 하루와 한 주를 빠르게 돌아볼 수 있도록 만든 개인 다이어리 서비스입니다.

- 📝 **자유로운 기록 & 자정 후 `'🌙 어제'` 기록** — 자정이 지나 잠들기 전에도 `'오늘 / 🌙 어제'` 토글로 어제 날짜에 자연스럽게 일기를 남길 수 있습니다.
- 🧠 **AI 1줄·3줄 요약 & 핵심 태그** — OpenAI(`gpt-4o-mini`)를 기본으로 사용하며, 타임아웃·한도 초과 시 **Google Gemini(`gemini-2.5-flash`)** 로 즉시 자동 전환합니다.
- 🔥 **연속 작성 스트릭 & 보호권(❄️)** — 매일 이어지는 불꽃 스트릭과 어제 미작성 시 자동 방어해 주는 `❄️ 보호권`(7일 연속 달성마다 +1, 최대 3개)을 제공합니다.
- ✅ **DB 연동 통합 할 일 체크리스트** — 일기에서 AI가 추출한 할 일과 직접 추가한 할 일을 한곳에서 관리하고 완료율과 원본 일기를 바로 확인할 수 있습니다.
- 🗂️ **주간 회고 압축 (`Weekly.zip`)** — 최근 7일간의 헤드라인, 핵심 태그, 감사·돌아봄 모음, 일자별 3줄 요약 카드를 한눈에 모아 보여줍니다.
- 📈 **월간 통계 & 순수 SVG 점수 추이 그래프** — 외부 차트 라이브러리 없이 구현한 `내 점수 vs AI 점수` 꺾은선 그래프와 감정 격차 인사이트를 제공합니다.
- 🔍 **키워드·태그·감정 검색 및 일기 수정** — 제목·본문·태그 검색과 감정 이모지 필터, 기존 일기 수정(AI 재분석 선택 가능)을 지원합니다.
- 🔐 **강화된 프라이버시 & 보안** — **AES-256-GCM 인증 암호화**(기존 CBC 하위 호환), 외부 AI 전송 전 **개인정보(PII) 자동 마스킹**, 비밀 일기(`🔒`) 서버 쿼리 마스킹 및 2차 비밀번호 잠금을 지원합니다.

## 🚀 빠른 시작

### 배포된 서비스

- 프론트엔드: [https://diary-zip.onrender.com/](https://diary-zip.onrender.com/)
- 백엔드 헬스체크: [https://diary-zip-api.onrender.com/health](https://diary-zip-api.onrender.com/health)

### 로컬 개발 환경

```bash
# 저장소 복제
git clone https://github.com/gurodino/diary-zip.git
cd diary-zip

# 프론트엔드 설치 및 실행
cd diary-client
npm install
npm run dev

# 새 터미널에서 백엔드 설치 및 실행
cd ../diary-server
cp .env.example .env   # 환경변수 입력
npm install
npm start
```

## ⚙️ 환경 변수

`diary-server/.env` 또는 Render **백엔드 Web Service**의 Environment에 다음 값을 설정하세요. 예시는 [`diary-server/.env.example`](./diary-server/.env.example)을 참고하세요.

```env
PORT=5000
DATABASE_URL=postgresql://username:password@host:5432/database

OPENAI_API_KEY=sk-your_openai_api_key
OPENAI_MODEL=gpt-4o-mini
OPENAI_TIMEOUT_MS=15000

GEMINI_API_KEY=AIza-your_gemini_api_key
GEMINI_MODEL=gemini-2.5-flash

DAILY_AI_LIMIT=10

ENCRYPTION_KEY=your_long_random_encryption_key
JWT_SECRET=your_long_random_jwt_secret
DB_POOL_MAX=5
```

### 환경 변수 주의사항

- `OPENAI_API_KEY`, `GEMINI_API_KEY`는 서버 전용 키입니다. 절대 프론트엔드에 넣지 마세요.
- `DAILY_AI_LIMIT`은 계정당 하루 최대 AI 분석 횟수(기본 `10`회)이며, 초과 시 일기 본문은 안전하게 암호화 저장되고 로컬 요약(`source: 'quota_limit'`)으로 대체됩니다.
- `ENCRYPTION_KEY`는 저장된 일기와 할 일을 복호화하는 데 사용되므로 **설정 후 절대 변경하지 마세요**.
- `JWT_SECRET` 변경 시 기존 로그인 토큰은 만료되어 다시 로그인해야 합니다.
- `DATABASE_URL`은 공유 DB를 사용하는 다른 서비스와 함께 관리하므로 임의로 변경하지 마세요.

Render 설정 상세 절차는 [RENDER_SETUP.md](./RENDER_SETUP.md)를 참고하세요.

## 🧱 기술 스택

| 영역 | 기술 |
| --- | --- |
| Frontend | React 19, TypeScript 6, Vite 8, Pure SVG & CSS Variables |
| Backend | Node.js, Express 5, Helmet, CORS Whitelist, Rate Limit |
| Database | PostgreSQL (`pg` connection pool) |
| Security | AES-256-GCM (+ AES-256-CBC 하위 호환), JWT + HttpOnly Cookie, bcrypt, PII Masking |
| AI | OpenAI API (`gpt-4o-mini`) + Google Gemini (`gemini-2.5-flash`) 자동 폴백 |
| Infra | Render (Static Site + Web Service), GitHub Actions Keep-Alive (`keep-alive.yml`) |

## 📁 프로젝트 구조

```text
diary-zip/
├── .github/workflows/
│   └── keep-alive.yml       # KST 08:00~03:00 14분 간격 /health 호출 (Cold Start 완화)
├── diary-client/            # React + TypeScript 프론트엔드
│   ├── public/              # favicon, manifest 등 정적 자산
│   ├── src/
│   │   ├── App.tsx          # 작성·달력/검색·할 일·Weekly.zip/통계·설정 UI
│   │   ├── index.css        # 라이트/다크 테마 CSS 변수
│   │   └── main.tsx
│   └── package.json
├── diary-server/            # Express 백엔드
│   ├── config/db.js         # PostgreSQL 연결 풀 설정
│   ├── test/v2.test.js      # v2 보안·암호화·PII·마스킹 단위/통합 테스트
│   ├── server.js            # API 서버 (인증·암호화·AI 폴백·할 일·회고)
│   ├── test.js              # 배포 서버 /health 진단 스크립트
│   ├── .env.example
│   └── package.json
├── ARCHITECTURE.md          # MSA 확장 설계 청사진
├── RENDER_SETUP.md          # Render 배포 및 환경변수 매뉴얼
└── README.md
```

## 🔌 주요 API

| Method | Endpoint | 설명 |
| --- | --- | --- |
| `GET` | `/health` | 서버 상태 및 AI 설정 여부 진단 |
| `POST` | `/api/auth/register` | 회원가입 |
| `POST` | `/api/auth/login` | 로그인 (JWT + 세션 쿠키 발급, 5회 실패 시 3분 DB 잠금) |
| `POST` | `/api/auth/logout` | 로그아웃 (세션 쿠키 해제) |
| `GET` / `POST` | `/api/settings` | 2차 비밀번호 및 잠금 설정 조회·변경 |
| `POST` | `/api/auth/verify-lock` | 2차 비밀번호 검증 및 잠금 해제 토큰(`X-Unlock-Token`) 발급 |
| `GET` | `/api/diaries/streak` | 연속 작성 일수 및 스트릭 보호권(❄️) 상태 조회 |
| `GET` | `/api/diaries/weekly?offset=0` | 최근 7일 주간 회고 압축(`Weekly.zip`) 조회 |
| `GET` | `/api/diaries/search?q=&emoji=` | 키워드·태그·감정 필터 일기 검색 |
| `POST` | `/api/diaries` | 일기 작성 (`target_date`: `today` \| `yesterday` \| `YYYY-MM-DD`) 및 AI 분석 |
| `GET` / `PUT` / `DELETE` | `/api/diaries/:id` | 일기 상세 조회·수정(AI 재분석 선택)·삭제 |
| `GET` / `POST` | `/api/todos` | 통합 할 일 목록 조회(비밀 일기 유래 항목 잠금 전 마스킹) 및 직접 추가 |
| `PATCH` / `DELETE` | `/api/todos/:id` | 할 일 완료 상태 토글 및 삭제 |
| `GET` | `/api/calendar/month?year=&month=` | 월간 달력 데이터 조회 (잠긴 일기 서버 마스킹) |
| `GET` | `/api/calendar/insight?year=&month=` | 월간 통계 및 일별 점수 추이(`dailyTrend`) 조회 |

## 🔒 보안 및 데이터 보호

- 로그인 비밀번호와 2차 비밀번호는 `bcrypt` 해시로 저장되며, 연속 5회 실패 시 DB(`diary_login_attempts`) 기반으로 3분간 차단됩니다.
- 일기 본문, AI 분석 결과, 할 일 텍스트는 서버에서 **AES-256-GCM**으로 암호화하여 저장하며, 기존 AES-256-CBC 데이터도 하위 호환 복호화됩니다.
- 외부 AI 프롬프트 전송 직전에 전화번호·이메일·주민등록번호·카드번호는 `[전화번호]` 등으로 자동 마스킹되며, DB의 원본 일기는 변형되지 않습니다.
- 비밀 일기(`🔒`)의 이모지·점수·요약·할 일은 `X-Unlock-Token` 검증 전까지 서버 SQL 쿼리 단계에서 마스킹됩니다.

> ⚠️ `ENCRYPTION_KEY`를 분실하거나 변경하면 기존 암호화 데이터를 복호화할 수 없습니다. 안전한 비밀번호 관리자에 별도로 백업하세요.

## 🗄️ 공유 데이터베이스 주의사항

Diary.zip은 `billiards-record`와 데이터베이스를 공유할 수 있습니다. Diary.zip의 초기화 과정(`initDB`)에서는 `CREATE TABLE IF NOT EXISTS` / `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` 방식으로 Diary.zip 전용 테이블만 안전하게 확장하며, 다음 당구 기록 테이블은 절대 삭제하거나 변경하지 않습니다.

- `universities`
- `players`
- `matches`

## 📄 라이선스

개인 프로젝트로 운영 중입니다. 사용 및 배포와 관련된 문의는 [`gurodino/diary-zip`](https://github.com/gurodino/diary-zip) 이슈를 이용해 주세요.

<div align="center">

**오늘의 마음을 기록하고, 내일의 나를 가볍게 시작하세요. 🌱**

</div>
