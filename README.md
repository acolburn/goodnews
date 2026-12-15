# Good News

This app is set up for Netlify deployment.

## Local development

```bash
npm install
npm run dev
```

## Deploy to Netlify

1. Push the repository to GitHub.
2. In Netlify, choose New site from Git and connect the repository.
3. Use these build settings:
   - Build command: `npm run build`
   - Publish directory: `dist`
4. Netlify will read `netlify.toml`, including the function in `netlify/functions/article-image.mjs`.

## Notes

- GitHub Pages deployment is no longer used.
- The app keeps the GitHub Pages base path only when `NETLIFY` is not set, so Netlify builds work from `/`.
- The Guardian feed is proxied through `netlify/functions/guardian-feed.mjs` so the API key stays server-side. Set the `GUARDIAN_API_KEY` environment variable in Netlify (Site settings > Environment variables). For local testing, add `GUARDIAN_API_KEY` to a local `.env` file and run `netlify dev` instead of `npm run dev` so the functions are served too. Without the key, the Guardian feed is skipped and the other feeds still load.
