const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');

const db = require('../config/db');
const {
    app,
    isAllowedOrigin,
    encrypt,
    decrypt,
    encryptWithKey,
    decryptWithKey,
    maskPII,
    buildPrompt,
    extractJson,
    shouldFastFailOpenAI,
    buildFallbackAnalysis,
    normalizeAiResult,
    resolveTargetDiaryDate,
    signSessionToken,
    signUnlockToken,
    verifyToken
} = require('../server');

test('CORS 화이트리스트: 허용된 도메인만 통과하고 외부 도메인은 차단한다', () => {
    assert.equal(isAllowedOrigin(undefined), true);
    assert.equal(isAllowedOrigin('https://diary-zip.onrender.com'), true);
    assert.equal(isAllowedOrigin('http://localhost:5173'), true);
    assert.equal(isAllowedOrigin('http://localhost:4173'), true);
    assert.equal(isAllowedOrigin('http://localhost:3000'), true);
    assert.equal(isAllowedOrigin('https://diary-zip-pr-42.onrender.com'), true);

    // 차단 대상
    assert.equal(isAllowedOrigin('https://evil.example.com'), false);
    assert.equal(isAllowedOrigin('https://evilonrender.com'), false);
    assert.equal(isAllowedOrigin('https://onrender.com'), false);
    assert.equal(isAllowedOrigin('http://insecure.onrender.com'), false);
});

test('암호화 호환성: AES-256-GCM 암복호화 + 기존 AES-256-CBC(iv:cipher) 하위 호환 + 위변조 감지', () => {
    const sampleKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const plain = '오늘 14:30에 친구와 커피를 마셨다! 비밀 기록 🔐';

    // 1) 신규 AES-256-GCM 저장 형식 검증
    const gcmCipher = encryptWithKey(plain, sampleKey);
    assert.ok(gcmCipher.startsWith('gcm:'));
    assert.equal(decryptWithKey(gcmCipher, sampleKey), plain);

    // 2) 위변조된 GCM 태그 복호화 차단 검증
    const parts = gcmCipher.split(':');
    const tamperedTag = (parts[2][0] === 'a' ? 'b' : 'a') + parts[2].slice(1);
    const tampered = `gcm:${parts[1]}:${tamperedTag}:${parts[3]}`;
    assert.equal(decryptWithKey(tampered, sampleKey), '[복호화 실패]');

    // 3) 레거시 AES-256-CBC (iv:cipher) 데이터 하위 호환 검증
    const iv = crypto.randomBytes(16);
    const cbcCipherObj = crypto.createCipheriv('aes-256-cbc', Buffer.from(sampleKey.slice(0, 32)), iv);
    const legacyCipher = iv.toString('hex') + ':' + cbcCipherObj.update(plain, 'utf8', 'hex') + cbcCipherObj.final('hex');
    assert.equal(decryptWithKey(legacyCipher, sampleKey), plain);

    // 4) 콜론(':')이 포함된 구형 평문 데이터 호환성 검증
    assert.equal(decryptWithKey('14:00 치과 예약 다녀옴', sampleKey), '14:00 치과 예약 다녀옴');
});

test('PII 마스킹: 전화번호·이메일·주민등록번호·카드번호만 프롬프트에서 치환하고 일반 숫자는 보존한다', () => {
    const raw = [
        '오늘 2026-12-05 점수는 85점!',
        '연락처 010-1234-5678, 회사 02-345-6789로 전화했다.',
        '메일은 test.user+1@diary.co.kr 로 보냈고,',
        '주민번호 950101-1234567 과 카드 1234-5678-9012-3456 은 비밀이다.'
    ].join('\n');

    const masked = maskPII(raw);
    assert.ok(!masked.includes('010-1234-5678'));
    assert.ok(!masked.includes('02-345-6789'));
    assert.ok(!masked.includes('test.user+1@diary.co.kr'));
    assert.ok(!masked.includes('950101-1234567'));
    assert.ok(!masked.includes('1234-5678-9012-3456'));

    assert.ok(masked.includes('[전화번호]'));
    assert.ok(masked.includes('[이메일]'));
    assert.ok(masked.includes('[주민등록번호]'));
    assert.ok(masked.includes('[카드번호]'));
    // 일반 날짜·점수는 그대로 보존
    assert.ok(masked.includes('2026-12-05'));
    assert.ok(masked.includes('85점'));

    // buildPrompt 내부에서만 마스킹되고 원본 문자열은 변하지 않음
    const prompt = buildPrompt(raw, '😃', 85);
    assert.ok(prompt.includes('[전화번호]'));
    assert.ok(raw.includes('010-1234-5678'));
});

test('자정 후 날짜 지정(resolveTargetDiaryDate): today, yesterday, 과거 YYYY-MM-DD 허용 및 미래 날짜 차단', () => {
    // UTC 2026-12-04 16:30:00 == KST 2026-12-05 01:30:00 (자정 직후 새벽 1시 반)
    const fakeNow = new Date('2026-12-04T16:30:00Z');

    const todayRes = resolveTargetDiaryDate('today', fakeNow);
    assert.equal(todayRes.ok, true);
    assert.equal(todayRes.dateKey, '2026-12-05');

    const yesterdayRes = resolveTargetDiaryDate('yesterday', fakeNow);
    assert.equal(yesterdayRes.ok, true);
    assert.equal(yesterdayRes.dateKey, '2026-12-04');
    assert.equal(yesterdayRes.diaryTimestamp, '2026-12-04 23:59:00');

    const customPast = resolveTargetDiaryDate('2026-12-01', fakeNow);
    assert.equal(customPast.ok, true);
    assert.equal(customPast.dateKey, '2026-12-01');

    const futureBlocked = resolveTargetDiaryDate('2026-12-06', fakeNow);
    assert.equal(futureBlocked.ok, false);
    assert.match(futureBlocked.error, /미래 날짜/);

    const invalidDate = resolveTargetDiaryDate('2026-02-30', fakeNow);
    assert.equal(invalidDate.ok, false);
});

test('AI 빠른 폴백 및 로컬 쿼터 요약: 401/429/5xx/타임아웃 즉시 전환 및 quota_limit 요약 생성', () => {
    assert.equal(shouldFastFailOpenAI(new Error('429'), { status: 429, code: null, message: 'Rate limit' }), true);
    assert.equal(shouldFastFailOpenAI(new Error('503'), { status: 503, code: null, message: 'Service unavailable' }), true);
    assert.equal(shouldFastFailOpenAI(new Error('timeout'), { status: 0, code: 'ETIMEDOUT', message: '응답 시간 초과' }), true);
    assert.equal(shouldFastFailOpenAI(new Error('bad param'), { status: 400, code: 'invalid_parameter', message: 'bad param' }), false);

    const quotaFallback = buildFallbackAnalysis('내일 병원 예약 챙겨야 한다. 오늘도 열심히 살았다.', '🙂', 75, 'quota_limit');
    assert.equal(quotaFallback.source, 'quota_limit');
    assert.equal(quotaFallback.provider, 'local');
    assert.equal(quotaFallback.reminders.length, 1);

    const parsed = extractJson('```json\n{"title":"제목","one_line_summary":"요약","three_line_summary":["1","2","3"],"ai_emoji":"😊","ai_score":88,"ai_comment":"좋아요","gratitude":"감사","reflection":null,"reminders":["운동"],"tags":["#운동"]}\n```');
    const normalized = normalizeAiResult(parsed, quotaFallback, { provider: 'gemini', model: 'gemini-2.5-flash' });
    assert.equal(normalized.provider, 'gemini');
    assert.equal(normalized.ai_score, 88);
    assert.deepEqual(normalized.tags, ['운동']);
});

test('HTTP 통합 검증: CORS 헤더, 비밀 일기 마스킹(달력/검색/할 일/주간회고/월간통계), 잠금 해제 토큰 동작', async (t) => {
    const origQuery = db.query;
    const lockedAiResult = encrypt(JSON.stringify({
        title: '비밀 제목',
        one_line_summary: '비밀 한 줄',
        three_line_summary: ['비밀1', '비밀2', '비밀3'],
        gratitude: '비밀 감사',
        reflection: '비밀 반성',
        reminders: ['비밀 할 일'],
        tags: ['비밀태그']
    }));
    const publicAiResult = encrypt(JSON.stringify({
        title: '공개 제목',
        one_line_summary: '공개 한 줄',
        three_line_summary: ['공개1', '공개2', '공개3'],
        gratitude: '따뜻한 커피',
        reflection: '일찍 자기',
        reminders: ['우유 사기'],
        tags: ['일상', '커피']
    }));

    db.query = async (sql, params = []) => {
        if (sql.includes('FROM diary_todos t')) {
            const unlocked = Boolean(params[1]);
            return {
                rows: [
                    {
                        id: 1,
                        diary_id: 10,
                        task_text: unlocked ? encrypt('비밀 할 일') : null,
                        is_completed: false,
                        date_key: '2026-12-05',
                        is_locked_source: true,
                        is_masked: !unlocked
                    },
                    {
                        id: 2,
                        diary_id: 11,
                        task_text: encrypt('우유 사기'),
                        is_completed: true,
                        date_key: '2026-12-05',
                        is_locked_source: false,
                        is_masked: false
                    }
                ]
            };
        }
        if (sql.includes('FROM diaries d') && sql.includes('LIMIT 300')) {
            const unlocked = Boolean(params[1]);
            return {
                rows: [
                    {
                        id: 10,
                        date_key: '2026-12-05',
                        time_label: '21:00',
                        is_locked: true,
                        is_masked: !unlocked,
                        content: unlocked ? encrypt('비밀 본문 키워드') : null,
                        user_emoji: unlocked ? '😢' : '🔒',
                        user_score: unlocked ? 30 : null,
                        ai_emoji: unlocked ? '😢' : '🔒',
                        ai_score: unlocked ? 35 : null,
                        ai_result: unlocked ? lockedAiResult : null
                    },
                    {
                        id: 11,
                        date_key: '2026-12-04',
                        time_label: '20:00',
                        is_locked: false,
                        is_masked: false,
                        content: encrypt('공개 본문 커피'),
                        user_emoji: '😃',
                        user_score: 80,
                        ai_emoji: '😃',
                        ai_score: 85,
                        ai_result: publicAiResult
                    }
                ]
            };
        }
        if (sql.includes('AND diary_date >= $2::date')) {
            // /api/diaries/weekly
            const unlocked = Boolean(params[3]);
            return {
                rows: [
                    {
                        id: 10,
                        date_key: '2026-12-05',
                        time_label: '21:00',
                        is_locked: true,
                        is_masked: !unlocked,
                        user_emoji: unlocked ? '😢' : '🔒',
                        user_score: unlocked ? 30 : null,
                        ai_emoji: unlocked ? '😢' : '🔒',
                        ai_score: unlocked ? 35 : null,
                        ai_result: unlocked ? lockedAiResult : null
                    },
                    {
                        id: 11,
                        date_key: '2026-12-04',
                        time_label: '20:00',
                        is_locked: false,
                        is_masked: false,
                        user_emoji: '😃',
                        user_score: 80,
                        ai_emoji: '😃',
                        ai_score: 85,
                        ai_result: publicAiResult
                    }
                ]
            };
        }
        if (sql.includes('COUNT(*) FILTER')) {
            return { rows: [{ total: 1, locked_count: params[3] ? 0 : 1, avg_ai: 85, avg_user: 80 }] };
        }
        if (sql.includes('GROUP BY ai_emoji')) {
            return { rows: [{ emoji: '😃', count: 1 }] };
        }
        if (sql.includes('EXTRACT(DAY FROM diary_date)')) {
            return { rows: [{ date_key: '2026-12-04', day: 4, user_score: 80, ai_score: 85, emoji: '😃' }] };
        }
        return { rows: [] };
    };

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => {
        db.query = origQuery;
        server.close();
    });

    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const sessionToken = signSessionToken(7);
    const unlockToken = signUnlockToken(7);
    assert.equal(verifyToken(sessionToken, 'session'), 7);
    assert.equal(verifyToken(unlockToken, 'unlock'), 7);

    // 1) CORS 응답 헤더 검증 (허용 Origin vs 차단 Origin)
    const allowedHealth = await fetch(`${baseUrl}/health`, {
        headers: { Origin: 'https://diary-zip.onrender.com' }
    });
    assert.equal(allowedHealth.headers.get('access-control-allow-origin'), 'https://diary-zip.onrender.com');

    const blockedHealth = await fetch(`${baseUrl}/health`, {
        headers: { Origin: 'https://attacker.evil.com' }
    });
    assert.equal(blockedHealth.headers.get('access-control-allow-origin'), null);

    // 2) 잠금 해제 전 할 일 목록 마스킹 검증
    const todosLockedRes = await fetch(`${baseUrl}/api/todos`, {
        headers: { Authorization: `Bearer ${sessionToken}` }
    });
    const todosLocked = await todosLockedRes.json();
    assert.equal(todosLocked.unlocked, false);
    assert.equal(todosLocked.data[0].is_masked, true);
    assert.ok(!todosLocked.data[0].task_text.includes('비밀 할 일'));
    assert.equal(todosLocked.data[1].task_text, '우유 사기');

    // 3) 잠금 해제 토큰 포함 시 할 일 복호화 노출 검증
    const todosUnlockedRes = await fetch(`${baseUrl}/api/todos`, {
        headers: { Authorization: `Bearer ${sessionToken}`, 'X-Unlock-Token': unlockToken }
    });
    const todosUnlocked = await todosUnlockedRes.json();
    assert.equal(todosUnlocked.unlocked, true);
    assert.equal(todosUnlocked.data[0].is_masked, false);
    assert.equal(todosUnlocked.data[0].task_text, '비밀 할 일');

    // 4) 검색 API: 잠금 해제 전 비밀 일기 키워드/이모지 오라클 차단 검증
    const searchLockedRes = await fetch(`${baseUrl}/api/diaries/search?emoji=${encodeURIComponent('😢')}`, {
        headers: { Authorization: `Bearer ${sessionToken}` }
    });
    const searchLocked = await searchLockedRes.json();
    assert.equal(searchLocked.data.length, 0);

    const searchUnlockedRes = await fetch(`${baseUrl}/api/diaries/search?emoji=${encodeURIComponent('😢')}`, {
        headers: { Authorization: `Bearer ${sessionToken}`, 'X-Unlock-Token': unlockToken }
    });
    const searchUnlocked = await searchUnlockedRes.json();
    assert.equal(searchUnlocked.data.length, 1);
    assert.equal(searchUnlocked.data[0].title, '비밀 제목');

    // 5) 주간 회고(Weekly.zip): 잠금 해제 전 비밀 일기 요약 마스킹 검증
    const weeklyRes = await fetch(`${baseUrl}/api/diaries/weekly?offset=0`, {
        headers: { Authorization: `Bearer ${sessionToken}` }
    });
    const weekly = await weeklyRes.json();
    assert.equal(weekly.data.totalDiaries, 1);
    assert.equal(weekly.data.lockedCount, 1);
    assert.equal(weekly.data.days[0].is_masked, true);
    assert.equal(weekly.data.days[0].ai_score, null);
    assert.equal(weekly.data.days[1].title, '공개 제목');

    // 6) 월간 통계: dailyTrend 반환 검증
    const insightRes = await fetch(`${baseUrl}/api/calendar/insight?year=2026&month=12`, {
        headers: { Authorization: `Bearer ${sessionToken}` }
    });
    const insight = await insightRes.json();
    assert.equal(Array.isArray(insight.data.dailyTrend), true);
    assert.equal(insight.data.dailyTrend[0].ai_score, 85);

    // 7) 일기 작성: 미래 target_date 요청 시 400 차단 검증
    const futureDiaryRes = await fetch(`${baseUrl}/api/diaries`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${sessionToken}`
        },
        body: JSON.stringify({
            content: '미래 날짜 테스트 일기',
            user_emoji: '🙂',
            user_score: 70,
            is_locked: false,
            target_date: '2099-12-31'
        })
    });
    assert.equal(futureDiaryRes.status, 400);
});
