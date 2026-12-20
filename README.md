# Likes and comments of the community shaders

Every shader in the [community gallery](https://antonpieper.github.io/shadereditor-community/) for ShaderEditor has one issue here. **A thumb up on it is a like, and comments are welcome.** The gallery shows the counts after its next nightly build. A script opens the issues; one that you open yourself is not a shader's and is ignored.

**Are you the author?** You get no mail when the issues of your shaders are opened. With the first comment on one, at the latest a night later, its text names your account and GitHub tells you; from then on it tells you of every comment there. To hear of no more, press *Unsubscribe* in the issue. (Only an account is named that your repository in the gallery's list is under: for an organisation or another host, press *Subscribe* in the issues you care about.)

## How it works

`.github/workflows/talk.yml` runs every night at 02:23 UTC, an hour before the gallery is built, and again at 04:23, after it. The second run is there because a shader's picture has an address of its own that changes with the shader, and the site drops the old file when it publishes: an issue written at 02:23 for a shader the build then changed would show a picture that is gone. At 04:23 it is written again with the new one. It calls `talk/cli.js`, which

1. reads the published site: `index.json`, `moved-ids.json` and the pages of `lists/new-<n>.json` (100 requests for 5,000 shaders), plain files. A build that publishes while they are read can move a shader from one page to another; when the entries do not add up to the count, all is read again, and an entry is always used with its own id, never by its place;
2. reads all issues and labels here, 100 to a request;
3. gives every shader without an issue a new one, and an issue whose shader has changed its new text, title and labels;
4. writes `talk.json`: for each shader the number and address of its issue, its likes, dislikes (counted, shown nowhere) and comments.

The gallery's build reads `talk.json` as a plain file. Neither repository writes to the other, so no token is needed but the one each workflow has by itself.

- **What an issue holds**, in this order: the shader's picture (a tap opens it in the gallery, where it runs), its sentence, links to run it, to its code (the file that runs, in the author's repository at the commit the gallery was built from; left out while the site has no `code` for it) and to its ZIP, who made it with a link to the repository or folder it comes from and the licence, and that a thumb up is a like. The shader's groups (touch, tilt, sound, camera, clock, phone, multipass, wallpaper) are the issue's labels, so the list can be filtered by them. A label that is missing is made, with a short description and one colour; labels of any other name that somebody put on an issue stay, and the eight above are the script's.
- **An issue is known by its number**, kept in `talk.json`. A renamed shader takes its issue along (`moved-ids.json`). The issue of a shader that is gone stays as it is, and is used again if the shader comes back. A deleted issue is opened again.
- **No shader gets two.** The last line of an issue's text, which is not shown, holds the shader's id. A run that opened an issue and ended before it kept the number is made good by the next one, which reads all issues before it opens any. Only issues opened by the workflow's own account count. One run at a time.
- **At most 300 writes in a run** (an issue opened or edited, a label made), a second apart; the rest comes in the next run. GitHub allows 80 writes a minute and 500 an hour, and 1,000 requests an hour for a workflow's token. When GitHub says wait, the run waits as long as it is told, up to 15 minutes; after that it ends and the next one goes on.
- **When a run fails, nothing is lost:** the counts are read anew every night, and the gallery keeps the last ones it has.
- **Strangers' words** (names, sentences) are data: escaped in the issues, so that they mention and link nothing, and never part of a command.

## Another list, another host

The repository's variable `SITE` is the address of the gallery; without it the workflow does nothing. Everything that knows GitHub is in `talk/github.js`, seven functions; Forgejo has the same calls.

`node --test` runs the tests, against a small server that stands in for GitHub. Node 22 or newer, no package.

## Licence

MIT, see [LICENSE](LICENSE). Comments belong to those who wrote them.
