# Render 배포 및 환경변수 매뉴얼 (v2.0)

Diary.zip(`https://github.com/gurodino/diary-zip`)은 `main` 브랜치에 푸시되면 아래 두 개의 Render 서비스에 자동 배포됩니다.

- **프론트엔드 (Static Site)**: `https://diary-zip.onrender.com`
- **백엔드 (Web Service)**: `https://diary-zip-api.onrender.com`

AI 호출 및 데이터 암호화는 백엔드에서만 수행되므로, **모든 비밀 환경변수는 반드시 백엔드 Web Service에만** 설정하세요.

---

## 1. 백엔드 Web Service 환경변수

Render 대시보드 → 백엔드 서비스(`diary-zip-api`) → **Environment** 탭

### ⚠️ 기존 운영 환경변수 (절대 변경·삭제 금지)

| Key | 설명 |
|---|---|
| `DATABASE_URL` | `billiards-record`와 공유 중인 PostgreSQL 연결 문자열 |
| `ENCRYPTION_KEY` | 변경 시 기존 일기 및 할 일 데이터 복호화 불가 (AES-GCM/CBC 공통 시드) |
| `JWT_SECRET` | 변경 시 기존 로그인 세션 만료 |
| `OPENAI_API_KEY` | 1순위 AI 분석용 OpenAI API 키 |
| `GEMINI_API_KEY` | 2순위 즉시 폴백용 Google Gemini API 키 (유지 필수) |

### 선택 환경변수 (미설정 시 기본값 자동 적용)

| Key | 기본값 | 비고 |
|---|---|---|
| `OPENAI_MODEL` | `gpt-4o-mini` | 1순위 OpenAI 모델 (`gpt-4o-mini` → `gpt-4.1-mini` 최대 2종 시도) |
| `OPENAI_TIMEOUT_MS` | `15000` | AI 응답 대기 제한(ms). 초과 또는 401/429/5xx 발생 시 즉시 Gemini로 전환 |
| `GEMINI_MODEL` | `gemini-2.5-flash` | 2순위 백업 Gemini 모델 |
| `DAILY_AI_LIMIT` | `10` | 계정당 일일 최대 AI 분석 횟수 (초과 시 `quota_limit` 로컬 요약으로 안전 저장) |
| `DB_POOL_MAX` | `5` | 공유 DB 커넥션 풀 최대 크기 |

---

## 2. 빌드 및 시작 설정 확인

### 백엔드 (Web Service)

| 항목 | 값 |
|---|---|
| Repository | `gurodino/diary-zip` (`main`) |
| Root Directory | `diary-server` |
| Build Command | `npm install` |
| Start Command | `npm start` |

> `diary-server`는 Render 배포 시 `npm install`로 최신 의존성을 설치하므로 `npm ci` 대신 `npm install`을 유지하세요.

### 프론트엔드 (Static Site)

| 항목 | 값 |
|---|---|
| Repository | `gurodino/diary-zip` (`main`) |
| Root Directory | `diary-client` |
| Build Command | `npm install && npm run build` |
| Publish Directory | `dist` |

---

## 3. Cold Start 완화 (GitHub Actions Keep-Alive)

`.github/workflows/keep-alive.yml` 워크플로우가 한국 시간(KST) **08:00 ~ 익일 03:00** 사이 14분 간격으로 `https://diary-zip-api.onrender.com/health`를 자동 호출합니다.
- 새벽 03:00 ~ 08:00(5시간) 동안은 호출을 멈춰 월간 활성 시간을 약 **590시간**으로 유지하므로, Render 무료 플랜 한도(월 750시간)를 초과하지 않습니다.
- GitHub 저장소의 **Actions** 탭에서 `Keep Render API Awake` 워크플로우를 수동 실행(`Run workflow`)할 수도 있습니다.

---

## 4. 배포 후 점검 방법

1. 브라우저 또는 터미널에서 `https://diary-zip-api.onrender.com/health` 확인:
   ```bash
   cd diary-server
   node test.js https://diary-zip-api.onrender.com
   ```
   - `{"ok": true, "version": "2.0.0", "ai_configured": true}`가 반환되면 정상입니다.
2. 로그인 토큰(또는 `ADMIN_KEY`)과 함께 `/health`를 조회하면 `openai_configured`, `gemini_configured`, `daily_ai_limit`, `ai_last_success`, `ai_last_error` 상세 진단 정보를 확인할 수 있습니다.

| 진단 상태 | 원인 | 조치 |
|---|---|---|
| `ai_configured: false` | OpenAI·Gemini 키가 모두 미설정됨 | 백엔드 Environment에 `OPENAI_API_KEY` 또는 `GEMINI_API_KEY` 확인 |
| `status: 401` | API 키 오타 또는 폐기됨 | 해당 제공자 콘솔에서 유효한 키로 교체 (`GEMINI_API_KEY`가 유효하면 자동 백업 동작) |
| `status: 429` / `insufficient_quota` | OpenAI 크레딧 소진 또는 분당 제한 | 서버가 즉시 Gemini 백업으로 자동 전환함 |
