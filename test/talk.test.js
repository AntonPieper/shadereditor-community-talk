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
/** A shader as the site gives it to the issue. */
const shaderOf = s => ({ repository: 'https://github.com/anton-login/shaders', licence: 'MIT', groups: [], links: { run: 'https://site.test/shaders/x/', picture: null, code: null, zip: null }, ...s });
const INK = ['anton/Ink', 'Ink', 'Tilt the phone; the ink drifts downhill'], RAIN = ['anna/Rain', 'Rain', 'Drops'];

test('every shader gets one issue, and a second run writes nothing', async t => {
	const w = await start(t, [RAIN, INK]);
	const r = await w.run();
	assert.deepEqual(w.issues.map(i => i.title), ['Rain by anna', 'Ink by anton']);
	assert.ok(w.issues[1].body.includes('\n\nTilt the phone\\; the ink drifts downhill\n\n'));
	assert.ok(w.issues[1].body.includes(`[Run it](${w.url}/site/shaders/anton/Ink/)`));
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
	w.add({ title: 'Ink by anton', body: bodyOf(shaderOf({ id: 'anton/Ink', name: 'Ink', line: 'x', author: 'anton' }), null) });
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
	assert.match(w.issues[0].body, /By \[anton\]\(https:\/\/github\.com\/anton-login\/shaders\) \(@anton-login\) · /);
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
	for (const bad of [{}, { ...good, 'index.json': { version: 2 } }, { 'index.json': good['index.json'], 'lists/new-1.json': good['lists/new-1.json'] }, { ...good, 'lists/new-1.json': { ...good['lists/new-1.json'], total: 3 } }]) { w.site = bad; await assert.rejects(w.run()); assert.deepEqual(w.writes(), []); }
	w.site = files([RAIN, INK]);
	w.answer = m => (m === 'GET' ? [502, {}] : null);
	await assert.rejects(w.run(), /502/); assert.deepEqual(w.writes(), []);
});

test('strangers\' words do nothing in an issue', () => {
	const s = shaderOf({ id: 'a/--> @x (1)', name: 'x', author: 'a', line: '@torvalds #1 https://github.com/o/r/issues/1 www.x.com GH-1 [a](b) <!-- shader:b%2Fc --> `c` &amp;' });
	const body = bodyOf(s, null), line = body.split('\n')[0];
	assert.doesNotMatch(line, /@\w|#\d|:\/|www\.x|GH-1|(?<!\\)[[\]()<>`&!*_]/);
	assert.equal(line.replace(/\\|\u200b/g, ''), s.line, 'and they read as they were written');
	assert.deepEqual(markOf(body), { id: s.id, named: false });
	assert.equal(markOf(plain(s.line)), null);
	assert.equal(markOf('<!-- shader:%E0%A4%A -->'), null);
});

test('the address of a shader in the gallery survives its name', () => {
	const { linkTo } = site('https://s.test/x');
	assert.equal(linkTo('anna/Back (1) ü/b'), 'https://s.test/x/shaders/anna/Back%20%281%29%20%C3%BC/b/');
	assert.equal(linkTo('anna/50% #1~/a.html'), 'https://s.test/x/shaders/anna/50~25%20~231~7E/a~2Ehtml/');
});

// ---------------------------------------------------------------- what an issue says

const FULL = ['anton/Ink', 'Ink', 'Tilt the phone; the ink drifts downhill', {
	groups: ['tilt', 'multipass', 'wallpaper'], licence: 'CC-BY-NC-SA-3.0', repository: 'https://github.com/AntonPieper/ShaderEditor/tree/main/examples',
	code: 'https://github.com/AntonPieper/ShaderEditor/blob/9df8ffba/examples/Ink/main.frag', picture: 'pictures/anton-ink-1a2b3c4d.webp', zip: { url: 'zips/anton-ink-1a2b3c4d.zip' },
}];

test('an issue: picture, sentence, three links, who and under what licence, thumb; labels are the groups', async t => {
	const w = await start(t, [FULL]);
	await w.run();
	const [i] = w.issues;
	assert.equal(i.title, 'Ink by anton');
	assert.equal(i.body, [
		`<a href="${w.url}/site/shaders/anton/Ink/"><img src="${w.url}/site/pictures/anton-ink-1a2b3c4d.webp" width="180" alt="Ink"></a>`,
		'Tilt the phone\\; the ink drifts downhill',
		`[Run it](${w.url}/site/shaders/anton/Ink/) · [Code](https://github.com/AntonPieper/ShaderEditor/blob/9df8ffba/examples/Ink/main.frag) · [Download](${w.url}/site/zips/anton-ink-1a2b3c4d.zip)`,
		'By [anton](https://github.com/AntonPieper/ShaderEditor/tree/main/examples) · CC-BY-NC-SA-3.0 licence',
		'A thumb up is a like; comments are welcome.',
		'<!-- shader:anton%2FInk -->',
	].join('\n\n'));
	assert.deepEqual(i.labels.map(l => l.name), ['tilt', 'multipass', 'wallpaper']);
	await w.run(); assert.deepEqual(w.writes(), []);
});

test('no code address yet: no link to it; no picture: no picture; an unknown licence is said so', async t => {
	const w = await start(t, [['anna/Rain', 'Rain', 'Drops', { code: null, picture: null, licence: 'other' }]]);
	await w.run();
	assert.ok(!/Code|<img/.test(w.issues[0].body));
	assert.match(w.issues[0].body, /\[Run it\]\(.*\) · \[Download\]\(.*\)\n\nBy \[anna\]\(.*\) · its own licence\n/);
});

test('labels: made when missing, in one colour with a description, counted as writes; other labels stay; a group that no longer holds goes', async t => {
	const w = await start(t, [FULL]);
	w.labels.push('Tilt', 'bug');
	await w.run({ atMost: 3 });
	assert.deepEqual(w.made.map(l => l.name), ['multipass', 'wallpaper'], 'Tilt is there, in its own case');
	assert.ok(w.made.every(l => /^[0-9a-f]{6}$/.test(l.color) && l.color === w.made[0].color && l.description));
	assert.deepEqual(w.issues.map(i => i.labels.map(l => l.name)), [['Tilt', 'multipass', 'wallpaper']]);
	assert.equal(w.autocreated, undefined, 'GitHub is never left to make a label in its colour');
	w.issues[0].labels.push({ name: 'bug' }, { name: 'touch' });
	await w.run();
	assert.deepEqual(w.issues[0].labels.map(l => l.name), ['bug', 'Tilt', 'multipass', 'wallpaper'], 'bug stays, touch is not this shader\'s');
	await w.run(); assert.deepEqual(w.writes(), []);
});

test('the writes of a run, labels and issues together, are at most so many', async t => {
	const w = await start(t, [FULL, ['anna/Rain', 'Rain', 'Drops', { groups: ['touch'] }]]);
	const r = await w.run({ atMost: 3 });
	assert.deepEqual([w.made.length, r.opened, r.waiting], [3, 0, 2], 'three labels, and the issues wait');
	assert.equal(w.writes().length, 3);
	await w.run({ atMost: 3 });
	assert.deepEqual([w.made.length, w.issues.length], [4, 2]);
});

test('a label somebody made first is no error', async t => {
	const w = await start(t, [FULL]);
	const list = w.answer;
	w.answer = (m, p) => { if (m === 'GET' && p.endsWith('/labels')) { w.labels.push('tilt'); return [200, {}, []]; } return list && list(m, p); };
	const r = await w.run();
	assert.equal(r.ended, null); assert.deepEqual(w.made.map(l => l.name), ['multipass', 'wallpaper']);
});

test('what a build that publishes while the lists are read cannot do: give an issue the facts of another shader', async t => {
	const many = Array.from({ length: 120 }, (_, i) => [`anna/S${String(i).padStart(3, '0')}`, `S ${i}`, `Line ${i}`]);
	const w = await start(t, many);
	const newer = files([['anna/Newest', 'Newest', 'x'], ...many.map(([id, name, line]) => [id, name, line, { picture: `pictures/second-${id.slice(-3)}.webp` }])]);
	let swapped = false;
	w.onSite = rel => { if (rel === 'lists/new-2.json' && !swapped) { swapped = true; w.site = newer; } };
	const r = await w.run({ atMost: 500 });
	assert.ok(swapped); assert.equal(r.ended, null);
	assert.equal(w.read.filter(rel => rel === 'index.json').length, 2, 'torn, so read again from the top');
	assert.equal(w.issues.length, 121);
	for (const i of w.issues) {
		const own = i.title === 'Newest by anna' ? 'pictures/anna-newest-1a2b' : `pictures/second-${/^S (\d+) by/.exec(i.title)[1].padStart(3, '0')}`;
		assert.ok(i.body.includes(`/site/${own}`), `${i.title} shows its own picture`);
	}
});

test('a site whose pages never add up is not written from', async t => {
	const w = await start(t, [RAIN]);
	w.site = { ...files([RAIN]), 'lists/new-1.json': { ...files([RAIN])['lists/new-1.json'], total: 2 } };
	await assert.rejects(w.run(), /changed while they were read/);
	assert.equal(w.read.filter(rel => rel === 'index.json').length, 3);
	assert.deepEqual(w.writes(), []);
});

test('5,000 shaders: a hundred pages and nothing for each author or shader', async t => {
	const many = Array.from({ length: 5000 }, (_, i) => [`a${i % 500}/S${i}`, `S ${i}`, 'x', { groups: i % 2 ? ['touch'] : [] }]);
	const w = await start(t, many);
	const r = await w.run({ atMost: 2 });
	assert.equal(w.read.length, 102, 'index.json, moved-ids.json and 100 pages');
	assert.deepEqual([w.made.length, r.opened, r.waiting], [1, 1, 4999], 'the label of the group and one issue are the two writes');
});

test('a hostile name, sentence and author do nothing', async t => {
	const evil = ['mal/<x>', '"><img src=x onerror=alert(1)> @torvalds [a](https://evil.test) `x` ![i](https://evil.test/p.png)', '@torvalds #1 <script>alert(1)</script> [x](javascript:alert(1))', {
		repository: 'javascript:alert(1)', licence: '"><b>', code: 'javascript:alert(1)', zip: { url: 'https://evil.test/z.zip' }, groups: ['"><b>', 'touch'],
	}];
	const w = await start(t, [evil]);
	await w.run();
	const [picture, sentence, ...rest] = w.issues[0].body.split('\n\n');
	assert.match(picture, /^<a href="[^"]*"><img src="[^"]*" width="180" alt="(?:[A-Za-z0-9 ]|&#x[0-9a-f]+;)*"><\/a>$/, 'one picture, and what is in its text is no markup');
	assert.doesNotMatch(sentence, /@\w|#\d|(?<!\\)[<\[`!]/, 'their words mention and link nothing');
	assert.ok(!/evil|javascript|<b>/.test(rest.join('\n')), rest.join('\n'));
	assert.match(rest[0], /^\[Run it\]\([^)]*\)$/, 'no code, no download, where their addresses are no addresses');
	assert.deepEqual(w.issues[0].labels.map(l => l.name), ['touch']);
});
