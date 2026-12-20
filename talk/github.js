'use strict';
// The host: everything that knows GitHub is in this file. Another host (Forgejo has the same calls) is another
// file that gives the same seven functions:
//   list()                      every issue, open and closed, as { number, title, body, ours, url, likes, dislikes, comments }
//   get(number)                 one issue, or null when it is gone
//   labels()                    the names of the labels that exist
//   createLabel(name, description, colour)
//   open(title, body, labels)   a new issue; `labels`: all its label names
//   edit(number, title, body, labels)   a new title, text and set of labels
//   loginOf(address)            whose account a repository's address is under, or null when it is not at this host

const PAGE = 100;            // the most issues the host gives in one answer
const PAUSE = 1000;          // between two writes: GitHub asks for a second, and allows 80 a minute and 500 an hour
const TRIES = 3;
const LONGEST = 15 * 60000;  // told to wait longer than this, the run ends and the next one goes on

/** `login` is the account that opens the issues: an issue of anybody else is never taken for ours. */
function github({ repository, token, login = 'github-actions[bot]', api = 'https://api.github.com', sleep = ms => new Promise(r => setTimeout(r, ms)) }) {
	const issues = `${api}/repos/${repository}/issues`;

	async function call(method, url, body) {
		for (let attempt = 1; ; attempt++) {
			const r = await fetch(url, {
				method, redirect: 'manual', signal: AbortSignal.timeout(60000), body: body && JSON.stringify(body),
				headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'community-talk' },
			});
			if (r.ok) return { data: await r.json(), link: r.headers.get('link') || '' };
			const { message = '' } = await r.json().catch(() => ({}));
			const error = Object.assign(new Error(`${method} ${new URL(url).pathname}: ${r.status} ${message}`), { status: r.status });
			const wait = waitOf(r, message, attempt);
			if (wait === null || wait > LONGEST || attempt >= TRIES) throw error;
			await sleep(wait);   // a refused request did nothing, so it can be sent again
		}
	}

	let wrote = false;
	async function write(method, url, body) {
		if (wrote) await sleep(PAUSE);
		wrote = true;
		return (await call(method, url, body)).data;
	}

	const issue = i => ({
		number: i.number, title: i.title, body: (i.body || '').replace(/\r\n/g, '\n'), ours: !!i.user && i.user.login === login, url: i.html_url,
		labels: (i.labels || []).map(l => (typeof l === 'string' ? l : l.name)),
		likes: i.reactions ? i.reactions['+1'] : 0, dislikes: i.reactions ? i.reactions['-1'] : 0, comments: i.comments,
	});

	return {
		async list() {
			const out = [];
			let url = `${issues}?state=all&sort=created&direction=asc&per_page=${PAGE}`;
			while (url) {
				const { data, link } = await call('GET', url);
				for (const i of data) if (!i.pull_request) out.push(issue(i));
				url = (/<([^>]+)>;\s*rel="next"/.exec(link) || [])[1];
			}
			return out;
		},
		async get(number) {
			try { return issue((await call('GET', `${issues}/${number}`)).data); }
			catch (e) { if ([301, 404, 410].includes(e.status)) return null; throw e; }   // moved to another repository, or deleted
		},
		async labels() {
			const out = [];
			let url = `${api}/repos/${repository}/labels?per_page=${PAGE}`;
			while (url) {
				const { data, link } = await call('GET', url);
				for (const l of data) out.push(l.name);
				url = (/<([^>]+)>;\s*rel="next"/.exec(link) || [])[1];
			}
			return out;
		},
		createLabel: (name, description, color) => write('POST', `${api}/repos/${repository}/labels`, { name, description, color }),
		open: async (title, body, labels) => issue(await write('POST', issues, { title, body, labels })),
		edit: async (number, title, body, labels) => issue(await write('PATCH', `${issues}/${number}`, { title, body, labels })),
		loginOf(address) {
			try { const u = new URL(address); return u.hostname === 'github.com' ? (/^\/([A-Za-z0-9-]{1,39})\//.exec(u.pathname) || [])[1] || null : null; } catch (e) { return null; }
		},
	};
}

/** How long the host wants us to wait, in ms; null when the answer is no limit. */
function waitOf(r, message, attempt) {
	if (r.status !== 403 && r.status !== 429) return null;
	const after = Number(r.headers.get('retry-after'));
	if (after > 0) return after * 1000;
	if (r.headers.get('x-ratelimit-remaining') === '0') return Math.max(1000, Number(r.headers.get('x-ratelimit-reset')) * 1000 - Date.now());
	return r.status === 429 || /rate limit/i.test(message) ? 60000 * 2 ** (attempt - 1) : null;
}

module.exports = { github };
