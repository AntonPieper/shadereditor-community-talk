'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { github } = require('../talk/github');
const { site } = require('../talk/site');
const { talk, plain, bodyOf, markOf, readNumbers, format } = require('../talk/talk');
const { host, files, BOT } = require('./helpers');

/** A world, and run(): one run that reads the talk.json of the run before, unless `lost` (it was never committed). */
async function start(t, shaders, opts = {}) {
	const w = await host({ site: files(shaders) });
	t.after(() => w.close());
	let json = null;
	w.slept = []; w.log = [];
	w.run = async ({ atMost = 300, lost = false } = {}) => {
		const numbers = json ? readNumbers(json) : new Map();
		w.asked.length = 0;
		const r = await talk({
			site: site(`${w.url}/site`), numbers, atMost, log: m => w.log.push(m),
			host: github({ repository: 'o/talk', token: 't', api: w.url, sleep: async ms => { w.slept.push(ms); }, ...opts }),
		});
		const text = format(numbers, r.issues);
		if (!lost) json = text;
		return { ...r, json: JSON.parse(text).shaders, text };
	};
	w.writes = () => w.asked.filter(a => !a.startsWith('GET'));
	return w;
}
const INK = ['anton/Ink', 'Ink', 'Tilt the phone; the ink drifts downhill'], RAIN = ['anna/Rain', 'Rain', 'Drops'];

test('every shader gets one issue, and a second run writes nothing', async t => {
	const w = await start(t, [RAIN, INK]);
	const r = await w.run();
	assert.deepEqual(w.issues.map(i => i.title), ['Rain by anna', 'Ink by anton']);
	assert.match(w.issues[1].body, /^Tilt the phone\\; the ink drifts downhill\n/);
	assert.ok(w.issues[1].body.includes(`(${w.url}/site/#anton/Ink)`));
	assert.ok(!w.issues.some(i => i.body.includes('@')), 'nobody is named');
	assert.deepEqual(r.json['anton/Ink'], { issue: 2, talk: 'https://host.test/o/talk/issues/2', likes: 0, dislikes: 0, comments: 0 });
	const again = await w.run();
	assert.deepEqual(w.writes(), []);
	assert.equal(again.text, r.text);
});

test('thumbs and comments are read, of a closed issue too', async t => {
	const w = await start(t, [INK]);
	await w.run();
	Object.assign(w.issues[0], { state: 'closed', comments: 3, reactions: { '+1': 5, '-1': 2, heart: 9 } });
	const { likes, dislikes, comments } = (await w.run()).json['anton/Ink'];
	assert.deepEqual([likes, dislikes, comments], [5, 2, 3]);
});

test('a run whose numbers were never kept opens no second issue', async t => {
	const w = await start(t, [RAIN, INK]);
	await w.run({ lost: true });
	const r = await w.run();
	assert.equal(w.issues.length, 2);
	assert.equal(r.json['anna/Rain'].issue, 1);
});

test('an issue that was opened while its answer got lost is found again', async t => {
	const w = await start(t, [RAIN, INK]);
	w.lose = 'POST';
	const r = await w.run();
	assert.ok(r.ended); assert.equal(r.waiting, 2); assert.deepEqual(r.json, {});
	const next = await w.run();
	assert.equal(w.issues.length, 2); assert.equal(next.json['anna/Rain'].issue, 1); assert.equal(next.opened, 1);
});

test('the same, and the shader was renamed before the next run', async t => {
	const w = await start(t, [RAIN]);
	await w.run({ lost: true });
	w.site = files([['anna/Drizzle', 'Drizzle', 'Drops']], { 'anna/Rain': 'anna/Drizzle' });
	const r = await w.run();
	assert.equal(w.issues.length, 1); assert.equal(w.issues[0].title, 'Drizzle by anna'); assert.equal(r.json['anna/Drizzle'].issue, 1);
});

test('an issue that somebody else opened is never taken for ours', async t => {
	const w = await start(t, [INK]);
	w.add({ title: 'Ink by anton', body: bodyOf({ id: 'anton/Ink', name: 'Ink', line: 'x', author: 'anton' }, 'https://evil.test', null) });
	w.add({ user: null, body: '<!-- shader:anton%2FInk -->' });
	w.add({ user: { login: BOT }, pull_request: {}, body: '<!-- shader:anton%2FInk -->' });
	assert.equal((await w.run()).json['anton/Ink'].issue, 4);
	assert.equal(w.issues[0].title, 'Ink by anton'); assert.deepEqual(w.writes(), ['POST /issues']);
});

test('a renamed shader keeps its issue, which gets the new title; a new one under the old id gets its own', async t => {
	const w = await start(t, [RAIN]);
	await w.run();
	w.issues[0].reactions['+1'] = 4;
	w.site = files([['anna/Drizzle', 'Drizzle', 'Drops'], ['anna/Rain', 'Rain', 'Another']], { 'anna/Rain': 'anna/Drizzle' });
	const r = await w.run();
	assert.deepEqual(w.issues.map(i => i.title), ['Drizzle by anna', 'Rain by anna']);
	assert.equal(r.json['anna/Drizzle'].likes, 4); assert.equal(r.json['anna/Rain'].issue, 2);
	assert.equal(markOf(w.issues[0].body).id, 'anna/Drizzle');
	await w.run(); assert.deepEqual(w.writes(), []);
});

test('a shader that is gone keeps its issue untouched, and has it again when it comes back', async t => {
	const w = await start(t, [RAIN, INK]);
	await w.run();
	const before = { ...w.issues[0] };
	w.site = files([INK]);
	await w.run(); assert.deepEqual(w.writes(), []); assert.deepEqual(w.issues[0], before);
	w.site = files([RAIN, INK]);
	assert.equal((await w.run()).json['anna/Rain'].issue, 1); assert.deepEqual(w.writes(), []);
});

test('a deleted issue is opened again, once, also when that run was not kept', async t => {
	const w = await start(t, [RAIN, INK]);
	await w.run();
	w.issues.shift();
	await w.run({ lost: true });
	assert.equal((await w.run()).json['anna/Rain'].issue, 3); assert.deepEqual(w.issues.map(i => i.number), [2, 3]);
});

test('an issue that a list in pages missed is asked for by its number, not opened again', async t => {
	const w = await start(t, [RAIN, INK]);
	await w.run();
	w.answer = (m, p) => (m === 'GET' && p.endsWith('/issues') ? [200, {}, w.issues.slice(1)] : null);
	w.issues[0].comments = 2;
	const r = await w.run();
	assert.equal(r.json['anna/Rain'].comments, 2); assert.equal(w.issues.length, 2); assert.ok(w.asked.includes('GET /issues/1'));
});

test('the author is named with the first comment, once, by the account the repository is under', async t => {
	const w = await start(t, [INK, RAIN]);
	w.site = files([INK, RAIN], {}, { anna: 'https://codeberg.org/anna/shaders' });
	await w.run();
	for (const i of w.issues) i.comments = 1;
	await w.run();
	assert.match(w.issues[0].body, /By anton \(@anton-login\)\./);
	assert.ok(!w.issues[1].body.includes('@'), 'no account at this host, nobody to name');
	assert.deepEqual(w.writes(), ['PATCH /issues/1']);
	w.issues[0].comments = 0;   // the comment was deleted: no edit to and fro
	await w.run(); assert.deepEqual(w.writes(), []);
});

test('at most so many are opened in a run, first comments go first, the rest comes next time', async t => {
	const many = Array.from({ length: 250 }, (_, i) => [`anna/S${String(i).padStart(3, '0')}`, `S ${i}`, 'x']);
	const w = await start(t, many);
	let r = await w.run({ atMost: 120 });
	assert.deepEqual([r.opened, r.waiting, w.issues.length], [120, 130, 120]);
	assert.equal(w.slept.length, 119); assert.ok(w.slept.every(ms => ms >= 1000), 'a second between two writes');
	w.issues[119].comments = 1;
	r = await w.run({ atMost: 1 });
	assert.deepEqual([r.edited, r.opened], [1, 0]);
	assert.equal(w.asked.filter(a => a === 'GET /issues').length, 2, '100 issues to a request');
	r = await w.run();
	assert.deepEqual([r.opened, r.waiting, Object.keys(r.json).length], [130, 0, 250]);
	assert.equal(new Set(w.issues.map(i => i.title)).size, 250);
});

test('told to wait, the run waits as long as it is told and goes on', async t => {
	const w = await start(t, [RAIN, INK]);
	const limits = [[403, { 'retry-after': '37' }], [429, {}], null];
	w.answer = m => (m === 'POST' && limits.length ? limits.shift() : null);
	const r = await w.run();
	assert.equal(r.opened, 2); assert.equal(w.issues.length, 2);
	assert.deepEqual(w.slept, [37000, 120000, 1000]);
});

test('told to wait for too long, or again and again, the run ends with what it has, and the next one goes on', async t => {
	for (const limit of [[403, { 'retry-after': '3000' }], [403, {}, { message: 'You have exceeded a secondary rate limit' }], [403, {}, { message: 'Forbidden' }], [500, {}]]) {
		const w = await start(t, [RAIN, INK]);
		w.answer = m => (m === 'POST' && w.issues.length ? limit : null);
		const r = await w.run();
		assert.equal(r.ended.status, limit[0]); assert.deepEqual([r.opened, r.waiting], [1, 1]); assert.deepEqual(Object.keys(r.json), ['anna/Rain']);
		w.answer = null;
		assert.equal((await w.run()).opened, 1); assert.equal(w.issues.length, 2);
	}
});

test('one title the host refuses does not stop the others', async t => {
	const w = await start(t, [RAIN, INK]);
	let first = true;
	w.answer = m => (m === 'POST' && first ? (first = false, [422, {}, { message: 'Validation Failed' }]) : null);
	const r = await w.run();
	assert.deepEqual([r.refused, r.opened, r.waiting], [1, 1, 0]); assert.deepEqual(Object.keys(r.json), ['anton/Ink']);
});

test('a site or a host that cannot be read changes nothing', async t => {
	const w = await start(t, [RAIN]);
	await w.run();
	const good = w.site;
	for (const bad of [{}, { ...good, 'search.json': { version: 2 } }, { 'search.json': good['search.json'] }]) { w.site = bad; await assert.rejects(w.run()); assert.deepEqual(w.writes(), []); }
	w.site = files([RAIN, INK]);
	w.answer = m => (m === 'GET' ? [502, {}] : null);
	await assert.rejects(w.run(), /502/); assert.deepEqual(w.writes(), []);
});

test('strangers\' words do nothing in an issue', () => {
	const s = { id: 'a/--> @x (1)', name: 'x', author: 'a', line: '@torvalds #1 https://github.com/o/r/issues/1 www.x.com GH-1 [a](b) <!-- shader:b%2Fc --> `c` &amp;' };
	const body = bodyOf(s, 'https://site.test/', null), line = body.split('\n')[0];
	assert.doesNotMatch(line, /@\w|#\d|:\/|www\.x|GH-1|(?<!\\)[[\]()<>`&!*_]/);
	assert.equal(line.replace(/\\|\u200b/g, ''), s.line, 'and they read as they were written');
	assert.deepEqual(markOf(body), { id: s.id, named: false });
	assert.equal(markOf(plain(s.line)), null);
	assert.equal(markOf('<!-- shader:%E0%A4%A -->'), null);
});

test('the address of a shader in the gallery survives its name', () => {
	assert.equal(site('https://s.test/x').linkTo('anna/Back (1) ü/b'), 'https://s.test/x/#anna/Back%20%281%29%20%C3%BC/b');
});
