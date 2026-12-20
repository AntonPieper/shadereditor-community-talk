'use strict';
// A host that does not exist: a small server on this computer with GitHub's calls for issues, and the site beside it.
const http = require('http');

const BOT = 'github-actions[bot]';

/** `world.site` is { rel: object }, `world.issues` what the host holds. `world.answer(method, path)` may return [status, headers, body] in place of the answer;
 * `world.lose` a method whose next answer is lost after it was done. */
async function host(world) {
	Object.assign(world, { issues: [], asked: [], next: 1 });
	const server = http.createServer((q, a) => {
		let text = '';
		q.on('data', d => { text += d; }).on('end', () => {
			const url = new URL(q.url, 'http://x'), body = text && JSON.parse(text);
			const say = (status, j, headers = {}) => a.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(j));
			if (url.pathname.startsWith('/site/')) { const f = world.site[url.pathname.slice(6)]; return f ? say(200, f) : say(404, {}); }
			world.asked.push(`${q.method} ${url.pathname.replace('/repos/o/talk', '')}`);
			const other = world.answer && world.answer(q.method, url.pathname);
			if (other) return say(other[0], other[2] || {}, other[1]);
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
			Object.assign(done, body);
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

/** The files of a site that lists `shaders`: [[id, name, line]]. Every author is at `https://github.com/<author>-login/shaders` unless `at` says where. */
function files(shaders, moved = {}, at = {}) {
	const rows = shaders.map(([id, name, line = '']) => [id, name, line, id.split('/')[0], 'x.webp']);
	const out = { 'search.json': { version: 1, fields: ['id', 'name', 'line', 'author', 'square'], shaders: rows }, 'moved-ids.json': { version: 1, moved } };
	for (const [, , , author] of rows) out[`lists/by-${author}-1.json`] = { shaders: [{ repository: at[author] || `https://github.com/${author}-login/shaders` }] };
	return out;
}

module.exports = { host, files, BOT };
