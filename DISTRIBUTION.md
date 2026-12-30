# Studs Up releases

Run `npm ci`, then `npm run dist`. Only the generated folder is needed for play.

- `dist/Studs-Up/studs-up.html` is the standalone game, including Three.js and PeerJS.
- `dist/Studs-Up-offline.zip` contains the standalone game and the folder version.
- Serve `dist/Studs-Up` over HTTP for the model workers. The first model download needs internet access. Online rooms also require a connection.

The main mirror uses a direct upload. After testing the build and verifying
the Cloudflare account, publish with

```sh
npx wrangler pages deploy dist/Studs-Up --project-name=bhatball --branch=main
```

The public project slug, GitHub repository and browser storage keys are kept
for existing links and saves. The room Worker has its own release command
documented in README.md.
