'use strict';
// A host that does not exist: a small server on this computer with GitHub's calls for issues, and the site beside it.
const http = require('http');

const BOT = 'github-actions[bot]';

/** `world.site` is { rel: object }, `world.issues` what the host holds. `world.answer(method, path)` may return [status, headers, body] in place of the answer;
 * `world.lose` a method whose next answer is lost after it was done. */
async function host(world) {
	Object.assign(world, { issues: [], asked: [], next: 1, labels: [], made: [], read: [] });
	const server = http.createServer((q, a) => {
		let text = '';
		q.on('data', d => { text += d; }).on('end', () => {
			const url = new URL(q.url, 'http://x'), body = text && JSON.parse(text);
			const say = (status, j, headers = {}) => a.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(j));
			if (url.pathname.startsWith('/site/')) { const rel = url.pathname.slice(6); world.read.push(rel); if (world.onSite) world.onSite(rel); const f = world.site[rel]; return f ? say(200, f) : say(404, {}); }
			world.asked.push(`${q.method} ${url.pathname.replace('/repos/o/talk', '')}`);
			const other = world.answer && world.answer(q.method, url.pathname);
			if (other) return say(other[0], other[2] || {}, other[1]);
			if (url.pathname.endsWith('/labels')) {
				if (q.method === 'GET') return say(200, world.labels.map(name => ({ name })));
				if (world.labels.some(n => n.toLowerCase() === body.name.toLowerCase())) return say(422, { message: 'Validation Failed' });
				world.labels.push(body.name); world.made.push(body);
				return say(201, body);
			}
			const number = Number((/\/issues\/(\d+)$/.exec(url.pathname) || [])[1]), issue = world.issues.find(i => i.number === number);
			if (q.method === 'GET' && !number) {
				const per = Number(url.searchParams.get('per_page')), page = Number(url.searchParams.get('page') || 1);
				const all = url.searchParams.get('state') === 'all' ? world.issues : world.issues.filter(i => i.state === 'open');
				const next = new URL(url); next.searchParams.set('page', page + 1); next.host = q.headers.host;
				return say(200, all.slice((page - 1) * per, page * per), page * per < all.length ? { link: `<${next}>; rel="next"` } : {});
			}
			if (number && !issue) return say(q.method === 'GET' ? 410 : 404, { message: 'This issue was deleted' });
			if (q.method === 'GET') return say(200, issue);
			const done = issue || world.add({ user: { login: BOT } });
			if (body.labels) for (const n of body.labels) if (!world.labels.some(l => l.toLowerCase() === n.toLowerCase())) (world.autocreated = world.autocreated || []).push(n);
			Object.assign(done, body, body.labels && { labels: body.labels.map(name => ({ name })) });
			if (world.lose === q.method) { world.lose = null; return q.socket.destroy(); }
			say(issue ? 200 : 201, done);
		});
	});
	world.add = i => {
		const number = world.next++;
		const issue = { number, title: '', body: '', state: 'open', user: { login: 'somebody' }, comments: 0, reactions: { '+1': 0, '-1': 0 }, html_url: `https://host.test/o/talk/issues/${number}`, ...i };
		world.issues.push(issue);
		return issue;
	};
	await new Promise(r => server.listen(0, '127.0.0.1', r));
	world.url = `http://127.0.0.1:${server.address().port}`;
	world.close = () => { server.closeAllConnections(); return new Promise(r => server.close(r)); };
	return world;
}

/**
 * The files of a site that lists `shaders`: [[id, name, line, more]], where `more` changes the entry. Every author is at
 * `https://github.com/<author>-login/shaders` unless `at` says where. The lists hold 50 to a page, as the site's do.
 */
function files(shaders, moved = {}, at = {}) {
	const entries = shaders.map(([id, name, line = '', more = {}]) => {
		const author = id.split('/')[0], file = id.replace(/\W+/g, '-').toLowerCase();
		return {
			id, name, line, author, repository: at[author] || `https://github.com/${author}-login/shaders`,
			commit: 'c'.repeat(40), code: `https://github.com/${author}-login/shaders/blob/${'c'.repeat(40)}/${encodeURIComponent(name)}.frag`,
			licence: 'MIT', groups: [], picture: `pictures/${file}-1a2b.webp`, zip: { url: `zips/${file}-1a2b.zip`, bytes: 1, sha256: 'x' }, ...more,
		};
	});
	const pages = Math.max(1, Math.ceil(entries.length / 50));
	const out = { 'index.json': { version: 1, shaders: entries.length }, 'moved-ids.json': { version: 1, moved } };
	for (let n = 1; n <= pages; n++) out[`lists/new-${n}.json`] = { list: 'new', page: n, pages, total: entries.length, shaders: entries.slice((n - 1) * 50, n * 50) };
	return out;
}

module.exports = { host, files, BOT };
