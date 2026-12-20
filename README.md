# Likes and comments of the community shaders

Every shader in the [community gallery](https://antonpieper.github.io/shadereditor-community/) for ShaderEditor has one issue here. **A thumb up on it is a like, and comments are welcome.** The gallery shows the counts after its next nightly build. A script opens the issues; one that you open yourself is not a shader's and is ignored.

**Are you the author?** You get no mail when the issues of your shaders are opened. With the first comment on one, at the latest a night later, its text names your account and GitHub tells you; from then on it tells you of every comment there. To hear of no more, press *Unsubscribe* in the issue. (Only an account is named that your repository in the gallery's list is under: for an organisation or another host, press *Subscribe* in the issues you care about.)

## How it works

`.github/workflows/talk.yml` runs every night at 02:23 UTC, an hour before the gallery is built. It calls `talk/cli.js`, which

1. reads the published site: `search.json` and `moved-ids.json`, plain files;
2. reads all issues here, 100 to a request;
3. gives every shader without an issue a new one, and an issue whose shader has a new name or sentence its new title and text;
4. writes `talk.json`: for each shader the number and address of its issue, its likes, dislikes (counted, shown nowhere) and comments.

The gallery's build reads `talk.json` as a plain file. Neither repository writes to the other, so no token is needed but the one each workflow has by itself.

- **An issue is known by its number**, kept in `talk.json`. A renamed shader takes its issue along (`moved-ids.json`). The issue of a shader that is gone stays as it is, and is used again if the shader comes back. A deleted issue is opened again.
- **No shader gets two.** The last line of an issue's text, which is not shown, holds the shader's id. A run that opened an issue and ended before it kept the number is made good by the next one, which reads all issues before it opens any. Only issues opened by the workflow's own account count. One run at a time.
- **At most 300 issues are opened or edited in a run**, a second apart; the rest comes the next night. GitHub allows 80 writes a minute and 500 an hour, and 1,000 requests an hour for a workflow's token. When GitHub says wait, the run waits as long as it is told, up to 15 minutes; after that it ends and the next one goes on.
- **When a run fails, nothing is lost:** the counts are read anew every night, and the gallery keeps the last ones it has.
- **Strangers' words** (names, sentences) are data: escaped in the issues, so that they mention and link nothing, and never part of a command.

## Another list, another host

The repository's variable `SITE` is the address of the gallery; without it the workflow does nothing. Everything that knows GitHub is in `talk/github.js`, five functions; Forgejo has the same calls.

`node --test` runs the tests, against a small server that stands in for GitHub. Node 22 or newer, no package.

## Licence

MIT, see [LICENSE](LICENSE). Comments belong to those who wrote them.
