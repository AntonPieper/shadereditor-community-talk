#!/usr/bin/env node
'use strict';
// node talk/cli.js <the site's address> <talk.json> <at most n issues opened or edited>
// The host is told by the environment: GITHUB_REPOSITORY, GITHUB_TOKEN, and, when the token is not a workflow's
// own, TALK_LOGIN: the account it belongs to.
const fs = require('fs');
const { github } = require('./github');
const { site } = require('./site');
const { talk, readNumbers, format } = require('./talk');

// A line of the log holds strangers' words: one line, and it never begins with them.
const log = m => console.log('- ' + String(m).replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '?'));

(async () => {
	const [address, file, atMost] = process.argv.slice(2);
	const { GITHUB_REPOSITORY: repository, GITHUB_TOKEN: token, TALK_LOGIN: login } = process.env;
	if (!/^https:\/\//.test(address) || !file || !/^\d+$/.test(atMost) || !repository || !token) throw new Error('usage: GITHUB_REPOSITORY=... GITHUB_TOKEN=... node talk/cli.js https://the.site/ talk.json 300');
	const numbers = fs.existsSync(file) ? readNumbers(fs.readFileSync(file, 'utf8')) : new Map();
	const r = await talk({ site: site(address), host: github({ repository, token, login }), numbers, atMost: Number(atMost), log });
	fs.writeFileSync(file, format(numbers, r.issues));
	console.log(`${numbers.size} issues kept; ${r.opened} opened, ${r.edited} edited, ${r.refused} refused, ${r.waiting} wait for the next run`);
	if (r.ended || r.refused) process.exitCode = 1;
})().catch(e => { log(e.message); process.exitCode = 1; });
