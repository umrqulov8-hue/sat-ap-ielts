# UFQ — SAT Prep Platform

Live production: https://satap.vercel.app

## Development & Staging Flow (F66)

1. **Work on `staging`:** All feature and fix work happens on the `staging` branch (branched from `main`).
   ```bash
   git checkout staging
   git pull --ff-only origin main
   ```
2. **Push to `staging` → Vercel Preview:** Pushing to `staging` automatically builds a Vercel Preview deployment. On any host other than `satap.vercel.app`, the UI shows a small **Preview** pill in the corner so preview deployments are never confused with production.
3. **Verify before merging:** Run automated checks (`npm run lint`, `node --check` on changed JS, and `npx playwright test`) and verify the Vercel Preview URL.
4. **Merge to `main`:** Once checks pass, fast-forward or merge `staging` into `main` and push. Pushing to `main` deploys production.

## Local Checks

```bash
npm run lint
npm run build
npx playwright test
```
