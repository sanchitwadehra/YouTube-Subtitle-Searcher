// Channel and playlist search against a stand-in for YouTube: npm install && npm test
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { m, mk, launch, info } from './youtube.mjs';

let browser;
let page;
let listNumber = 0;
const DEFAULTS = {
    latency: 20, rewrite: null, count: null, offline: false, lang: 'en', spa: true, fail: () => 0, listFail: () => 0,
};
const UNREADABLE = /Could not read YouTube’s data/;

before(async () => { browser = await launch(); page = browser.page; });
after(() => browser.done());
beforeEach(() => {
    Object.assign(m, DEFAULTS, { videos: mk(30), lines: (i) => [[5, `a needle here ${i}`]], log: [] });
});

const type = (text) => page.locator('.yss-input').fill(text);
const clickAction = () => page.locator('.yss-action:not([hidden])').click();
const transcripts = () => m.log.filter(([, endpoint]) => endpoint === 'get_panel');
const wait = (ms) => page.waitForTimeout(ms);

async function open(path = `/playlist?list=PL${listNumber++}`) {
    await page.goto(`https://www.youtube.com${path}`);
    await wait(250);
    await page.keyboard.press('Control+k');
}

async function settle(ms = 30000) {
    const deadline = Date.now() + ms;
    for (;;) {
        const now = await info(page);
        if (now?.status && now.action !== 'Stop') {
            await wait(150); // The last matches are drawn a little later
            return info(page);
        }
        if (Date.now() > deadline) throw new Error(`Still loading: ${JSON.stringify(now)}`);
        await wait(100);
    }
}

async function search(query = 'needle', path) {
    await open(path);
    await type(query);
    return settle();
}

const rename = (from, to) => (answer) => JSON.parse(JSON.stringify(answer).replaceAll(`"${from}"`, `"${to}"`));
const on = (endpoint, change) => (actual, answer, video) => (actual === endpoint ? change(answer, video) : answer);

// YouTube changes its format: never pass that off as "no matches"

for (const [name, change] of Object.entries({
    'renamed video items': rename('lockupViewModel', 'newModel'),
    'an empty answer': () => ({}),
    HTML: () => '<html>Hello</html>',
})) {
    test(`format, list: ${name}`, async () => {
        m.rewrite = on('browse', change);
        const { status, action } = await search();
        assert.match(status, UNREADABLE);
        assert.equal(action, 'Try again');
        assert.equal(m.log.length, 1);
    });
}

for (const [name, change] of Object.entries({
    'renamed segments': rename('transcriptSegmentViewModel', 'newModel'),
    'renamed items': rename('macroMarkersPanelItemViewModel', 'newModel'),
    'an empty answer': () => ({}),
    HTML: () => '<html>Hello</html>',
    'no times': (answer) => rename('timestamp', 'a')(rename('startTimeSeconds', 'b')(answer)),
})) {
    test(`format, transcript: ${name}`, async () => {
        m.rewrite = on('get_panel', change);
        assert.match((await search()).status, UNREADABLE);
        assert.ok(transcripts().length <= 9, `stops early, not after ${transcripts().length}`);
    });
}

test('format, transcript: content moved elsewhere looks like no subtitles, and stops', async () => {
    m.videos = mk(300);
    m.rewrite = on('get_panel', rename('content', 'body'));
    assert.match((await search()).status, UNREADABLE);
    assert.ok(transcripts().length <= 56);
});

test('format: some unreadable videos are counted', async () => {
    m.rewrite = on('get_panel', (answer, video) => (video % 4 ? answer : rename('transcriptSegmentViewModel', 'x')(answer)));
    assert.equal((await search()).status, '22 matches in 22 of 22 videos. 8 could not be loaded.');
});

for (const [name, change] of Object.entries({
    'without a token': rename('token', 'newToken'),
    unreadable: (answer) => (answer.onResponseReceivedActions ? { responseContext: {}, other: 1 } : answer),
    gone: (answer) => JSON.parse(JSON.stringify(answer).replace(/,\{"continuationItemViewModel":\{[^[\]]*?"token":"100"\}+(?=\])/, '')),
})) {
    test(`format, next page: ${name}`, async () => {
        m.videos = mk(250);
        m.rewrite = on('browse', change);
        assert.match((await search()).status, /^100 matches in 100 of 100 videos\. Could not list the rest/);
    });
}

test('format: suggested playlists below a short playlist are not its next page', async () => {
    assert.equal((await search()).status, '30 matches in 30 of 30 videos');
    assert.equal(m.log.filter(([, endpoint]) => endpoint === 'browse').length, 1);
});

test('normal: some videos without subtitles', async () => {
    m.lines = (i) => (i % 3 ? [[5, `needle ${i}`]] : []);
    assert.equal((await search()).status, '20 matches in 20 of 30 videos');
});

test('normal: no video has subtitles', async () => {
    m.lines = () => [];
    assert.equal((await search()).status, 'Found no subtitles in 30 of 30 videos.');
});

test('normal: private or missing playlist', async () => {
    m.videos = [];
    assert.equal((await search()).status, 'No public videos in this playlist');
});

// Failures

for (const status of [429, 403]) {
    test(`${status} at the start stops at once`, async () => {
        m.fail = () => status;
        assert.equal((await search()).status, 'YouTube stopped answering.');
        await wait(1500);
        assert.ok(transcripts().length <= 4);
    });

    test(`${status} midway keeps the results, and only a click continues`, async () => {
        let count = 0;
        m.fail = () => (++count > 12 ? status : 0);
        const { status: message } = await search();
        assert.match(message, /^\d+ matches in \d+ of \d+ videos\. YouTube stopped answering\.$/);
        const requests = m.log.length;
        await type('needle here');
        await wait(1500);
        assert.equal(m.log.length, requests);
        m.fail = () => 0;
        await clickAction();
        assert.equal((await settle()).status, '30 matches in 30 of 30 videos');
    });
}

test('429 for the list stops at once', async () => {
    m.listFail = () => 429;
    assert.equal((await search()).status, 'YouTube stopped answering.');
    assert.equal(m.log.length, 1);
});

test('one-off 400s are retried', async () => {
    const seen = new Set();
    m.fail = (i) => (i % 3 === 0 && !seen.has(i) && seen.add(i) ? 400 : 0);
    assert.equal((await search()).status, '30 matches in 30 of 30 videos');
});

test('a short burst of 503s is survived', async () => {
    const start = Date.now();
    m.fail = () => (Date.now() - start < 2500 ? 503 : 0);
    assert.equal((await search()).status, '30 matches in 30 of 30 videos');
});

test('lasting 500s stop', async () => {
    m.fail = (i) => (i >= 10 ? 500 : 0);
    assert.equal((await search()).status, '10 matches in 10 of 10 videos. YouTube stopped answering.');
    assert.ok(transcripts().filter(([, , status]) => status === 500).length <= 26);
});

test('requests that never answer: gives up, and can try again', async () => {
    m.rewrite = on('get_panel', () => 'HANG');
    await open();
    await type('needle');
    const start = Date.now();
    assert.equal((await settle(60000)).status, 'YouTube stopped answering.');
    assert.ok(Date.now() - start < 45000, `took ${Date.now() - start} ms`);
    m.rewrite = null;
    await clickAction();
    assert.equal((await settle()).status, '30 matches in 30 of 30 videos');
});

test('offline midway, then online', async () => {
    m.videos = mk(200);
    m.latency = 100;
    await open();
    await type('needle');
    await wait(1200);
    m.offline = true;
    assert.match((await settle()).status, /YouTube stopped answering\.$/);
    m.offline = false;
    await clickAction();
    assert.equal((await settle()).status, '200 matches in 200 of 200 videos');
    assert.equal(new Set(transcripts().map(([, , , video]) => video)).size, 200);
});

// Stopping and moving around

test('stop and continue many times: never more than 4 downloads at once', async () => {
    m.videos = mk(200);
    m.latency = 150;
    const running = new Set();
    let mostAtOnce = 0;
    const isTranscript = (request) => request.url().includes('get_panel');
    page.on('request', (request) => {
        if (isTranscript(request)) mostAtOnce = Math.max(mostAtOnce, running.add(request).size);
    });
    page.on('requestfinished', (request) => running.delete(request));
    page.on('requestfailed', (request) => running.delete(request));
    await open();
    await type('needle');
    await wait(400);
    for (let i = 0; i < 12; i++) await clickAction();
    await wait(300);
    if ((await info(page)).action === 'Continue') await clickAction();
    assert.equal((await settle()).status, '200 matches in 200 of 200 videos');
    const { titles } = await info(page);
    assert.deepEqual(titles, titles.toSorted((a, b) => a.match(/\d+/)[0] - b.match(/\d+/)[0]));
    assert.equal(new Set(titles).size, titles.length);
    assert.equal(mostAtOnce, 4);
    page.removeAllListeners('request');
    page.removeAllListeners('requestfinished');
    page.removeAllListeners('requestfailed');
});

test('closing stops loading, and reopening picks up where it was', async () => {
    m.videos = mk(200);
    m.latency = 100;
    await open();
    await type('needle');
    await wait(1200);
    await page.keyboard.press('Escape');
    await wait(400);
    const requests = m.log.length;
    await wait(1000);
    assert.equal(m.log.length, requests);
    await page.keyboard.press('Control+k');
    await page.keyboard.press('Tab');
    assert.equal((await settle()).status, '200 matches in 200 of 200 videos');
    assert.ok(transcripts().length <= 208, `${transcripts().length} requests for 200 videos`);
});

test('moving to another channel or tab while loading shows nothing of the old one', async () => {
    m.videos = mk(200);
    m.latency = 80;
    await open('/@one/videos');
    await type('needle');
    await wait(800);
    const move = (path) => page.evaluate((to) => {
        document.dispatchEvent(new CustomEvent('yt-navigate-start'));
        history.pushState({}, '', to);
    }, path);
    await move('/@two/videos');
    assert.equal(await info(page), null);
    m.videos = mk(3, (i) => `Other channel ${i}`);
    await page.keyboard.press('Control+k');
    assert.deepEqual((await info(page)).rows, []);
    await type('needle');
    let result = await settle();
    assert.equal(result.status, '3 matches in 3 of 3 videos');
    assert.ok(result.titles.every((title) => title.startsWith('Other')));

    m.videos = mk(2, (i) => `Stream ${i}`);
    await move('/@two/streams');
    await page.keyboard.press('Control+k');
    await type('needle');
    result = await settle();
    assert.equal(result.status, '2 matches in 2 of 2 videos');
});

test('two tabs search on their own', async () => {
    m.videos = mk(60);
    await open('/playlist?list=PLtab1');
    await type('needle');
    const second = await browser.ctx.newPage();
    await second.goto('https://www.youtube.com/playlist?list=PLtab2');
    await second.waitForTimeout(300);
    await second.keyboard.press('Control+k');
    await second.locator('.yss-input').fill('here 7');
    await second.waitForTimeout(2500);
    assert.equal((await info(second)).status, '6 matches in 6 of 60 videos');
    await second.close();
    assert.equal((await settle()).status, '60 matches in 60 of 60 videos');
});

test('typing fast ends with the matches of the last query only', async () => {
    m.videos = mk(300);
    m.lines = (i) => [[1, `alpha ${i}`], [2, `beta ${i}`]];
    await open();
    await page.keyboard.type('alpha', { delay: 10 });
    await wait(500);
    for (let i = 0; i < 6; i++) {
        await type('');
        await page.keyboard.type(i % 2 ? 'beta' : 'alpha', { delay: 5 });
    }
    const { rows, status } = await settle();
    assert.equal(status, '300 matches in 300 of 300 videos');
    assert.ok(rows.every((row) => row.startsWith('beta')));
});

test('a long video offers its matches in parts', async () => {
    m.videos = mk(2);
    m.lines = () => Array.from({ length: 2500 }, (_, i) => [i, `needle ${i}`]);
    assert.equal((await search()).status, '5,000 matches in 2 of 2 videos');
    await page.locator('.yss-more').first().click();
    const { rows } = await info(page);
    assert.equal(rows[52], 'needle 52');
    assert.equal(rows[53], '2,447 more');
});

test('stops at 1,000 videos', async () => {
    m.videos = mk(1150);
    m.latency = 5;
    assert.equal((await search()).status, '1,000 matches in 1,000 of the first 1,000 videos');
});

// Languages

const TRACKS = [
    { title: 'हिन्दी', de: 'Ich habe viel fürs Leben gelernt', original: 'मैंने ज़िंदगी में बहुत कुछ सीखा' },
    { title: '日本語', original: 'カタカナとひらがなの違い' },
    { title: 'العربية', original: 'اَلسَّلامُ عَلَيْكُم' },
    { title: 'Deutsch', original: 'Das Gefühl für die Straße' },
    { title: 'English', hi: 'यह एक अनुवाद है', original: 'This is about the weather' },
];

for (const [lang, matches] of Object.entries({
    en: { जिंदगी: 0, かたかな: 1, السلام: 2, strasse: 3, weather: 4 },
    'de-DE': { gelernt: 0, かたかな: 1, السلام: 2, gefuhl: 3, weather: 4 },
    'hi-IN': { जिंदगी: 0, かたかな: 1, السلام: 2, strasse: 3, अनुवाद: 4 },
})) {
    test(`languages: page in ${lang}`, async () => {
        m.lang = lang;
        m.videos = mk(TRACKS.length, (i) => TRACKS[i].title);
        m.lines = (i, hl) => [[5, TRACKS[i][hl.split('-')[0]] ?? TRACKS[i].original]];
        await open();
        for (const [query, video] of Object.entries(matches)) {
            await type(query);
            assert.deepEqual((await settle()).titles, [TRACKS[video].title], query);
        }
        assert.ok(transcripts().every(([, , , , hl]) => hl === lang));
    });
}

test('nothing went wrong in the page', () => assert.deepEqual(browser.errors, []));
