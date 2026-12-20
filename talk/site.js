'use strict';
// The published site (the FORMAT.md of shadereditor-community, version 1): which shaders there are, and what an issue says of each.

const AT_ONCE = 10;   // list pages read at the same time
const TRIES = 3;

/** `address` is the folder of the site. */
function site(address) {
	const base = address.replace(/\/*$/, '/');
	async function read(rel) {
		const r = await fetch(base + rel, { signal: AbortSignal.timeout(60000) });
		if (!r.ok) throw new Error(`${base}${rel}: ${r.status}`);
		return r.json();
	}
	const version1 = (j, rel) => { if (!j || j.version !== 1) throw new Error(`${base}${rel} is not of version 1`); return j; };
	/** The address of a file of the site, which `rel` (as FORMAT.md has it) leads to; null when it is no file name. */
	const file = rel => (typeof rel === 'string' && /^[\w-]+\/[\w.-]+$/.test(rel) ? base + rel : null);
	/** A shader's page, by the rule of FORMAT.md ("The page of a shader"); brackets would end a link in Markdown. */
	const linkTo = id => {
		const folder = id.replace(/[~%#]|\.(?=html(?:\/|$))/gi, c => `~${c.charCodeAt(0).toString(16).toUpperCase()}`);
		return `${base}shaders/${folder.split('/').map(encodeURIComponent).join('/').replace(/[()]/g, c => (c === '(' ? '%28' : '%29'))}/`;
	};

	/**
	 * Every entry of `lists/new-<n>.json`, which holds all shaders in pages. A build that publishes while the pages are read
	 * can move an entry from one page to another, so that one is read twice or not at all: then the count is wrong, and all is read again.
	 * Each entry stands for itself, whichever build it comes from, and is found by its id.
	 */
	async function entries() {
		const { shaders: total } = version1(await read('index.json'), 'index.json');
		const first = await read('lists/new-1.json');
		const pages = [first, ...(await readAll(Array.from({ length: Math.max(first.pages - 1, 0) }, (_, i) => `lists/new-${i + 2}.json`)))];
		const all = pages.flatMap(p => (Array.isArray(p.shaders) ? p.shaders : [null]));
		const ids = new Set(all.map(e => e && e.id));
		if (all.includes(null) || pages.some(p => p.total !== total) || ids.size !== total || all.length !== total) return null;
		return all;
	}
	async function readAll(rels) {
		const out = [];
		for (let i = 0; i < rels.length; i += AT_ONCE) out.push(...(await Promise.all(rels.slice(i, i + AT_ONCE).map(read))));
		return out;
	}

	return {
		/** Every shader, with what its issue says: { id, name, line, author, repository, licence, groups, links: { run, picture, code, zip } }. */
		async shaders() {
			for (let attempt = 1; attempt <= TRIES; attempt++) {
				const all = await entries();
				if (all) return all.map(e => ({
					id: String(e.id), name: String(e.name), line: String(e.line), author: String(e.author),
					repository: String(e.repository), licence: String(e.licence), groups: Array.isArray(e.groups) ? e.groups.map(String) : [],
					links: { run: linkTo(String(e.id)), picture: file(e.picture), code: e.code ? String(e.code) : null, zip: file(e.zip && e.zip.url) },
				}));
			}
			throw new Error(`${base}: the lists changed while they were read, ${TRIES} times`);
		},
		/** The ids that were renamed: [[old, new]]. */
		async moved() { return Object.entries(version1(await read('moved-ids.json'), 'moved-ids.json').moved); },
		linkTo,
	};
}

module.exports = { site };
