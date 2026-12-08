# Usertour

[Usertour](https://github.com/usertour/usertour) is the one real product whose terms leave no doubt: open source, run on our own machine, with no account.

## What was read

Read 16 Nov 2026, at commit `814989a` (11 Nov 2026).

- **`LICENSE`**: MIT, except two parts that are under `LICENSE.enterprise`: source files with `enterprise` or `ee` in their directory name, and "any code controlling feature, permission, role and plan enablement".
- **`LICENSE.enterprise`** says of those parts:
  - They "may only be used in production" with a Usertour Business or Enterprise subscription.
  - "Subject to the foregoing sentence, you are free to copy and modify this Software for development, testing, evaluation, and integration planning purposes."
  - Nobody may "circumvent, modify, disable, or bypass any license validation, feature gating, entitlement checks, or plan enablement mechanisms", nor host the software for third parties.
  - It doesn't say what counts as production.
- **The repo has no directory named `enterprise` or `ee`** at that commit.
- **The code that controls plans and permissions is part of the app**, so it runs whenever the app runs. We run the app unmodified, built from its own Dockerfile, with no licence key, and change or bypass none of that code. With no key it runs as its free plan.
- **What we use isn't gated by plan**: flows, tooltips, the element picker, Usertour.js, the v2 API and sessions. The plan gates are for removing Usertour's branding, custom CSS, audit logs, SSO, webhooks and usage limits. We use none of them.
- **How we run it**: on one machine, reachable from that machine only, for benchmark runs. It serves no end user and is hosted for nobody.
- **[OpenPicker](https://github.com/usertour/openpicker)**, the picker: MIT. Read at commit `45a2f62` (extension 0.3.3).
- **`loader.js`** in this folder is Usertour's HTML install snippet, copied unchanged. Its licence is in `LICENSE.usertour`.

## Versions

| | |
| --- | --- |
| Usertour | commit `814989a`, 11 Nov 2026 |
| Usertour.js | 0.8.5, served by the instance |
| OpenPicker | commit `45a2f62`, extension 0.3.3 |

## Running it

Docker is needed. Everything listens on this machine only.

1. **Start Usertour.**

   ```
   git clone https://github.com/usertour/usertour && cd usertour
   git checkout 814989a
   cp .env.example .env
   ```

   In `.env`, set `APP_HOMEPAGE_URL=http://localhost:8011` and `API_URL="http://localhost:8011"`. Then bind its port to this machine alone, in a file `local.yml`:

   ```yaml
   services:
     app:
       ports: !override
         - "127.0.0.1:8011:80"
   ```

   ```
   docker compose -p usertour-bench -f docker-compose.yml -f local.yml up -d --build
   ```

   The image it builds is 2.5 GB. It also pulls `postgres:15-alpine` and `redis:alpine`.

2. **Set it up.** This makes the admin account on a fresh instance, an API token, and a published guide for every pick in `picks.json`. It writes `local.json`, which is kept out of git because it holds this machine's tokens.

   ```
   pnpm --filter @odux/benchmark usertour:setup
   ```

3. **Run the benchmark with it.**

   ```
   pnpm bench --with usertour
   ```

A run took about 23 minutes a seed on an M-series Mac on 17 Nov 2026, and takes longer as the benchmark grows: on 25 Nov 2026 a seed took 2 hours 17 minutes on the same Mac, our engine's own run and then 31,233 Usertour looks. Run nothing heavy beside it, since its looks are timing-sensitive. Run `usertour:setup` again after any change to how the guides are made. The run throws where a guide with a URL rule doesn't show on its own page as the guide without one does (`runWith` in `src/products/run.ts`).

If a pull or the build hangs at "load metadata", Docker Desktop's credential helper was the cause on one Mac (16 Nov 2026). Run the compose command with `DOCKER_CONFIG` set to a folder whose `config.json` is `{"auths":{},"cliPluginsExtraDirs":["/Applications/Docker.app/Contents/Resources/cli-plugins"]}`, and `DOCKER_HOST=unix://$HOME/.docker/run/docker.sock`. With `{"auths":{}}` alone, Docker finds none of its CLI plugins, and `docker compose -p …` fails with "unknown shorthand flag: 'p' in -p" (25 Nov 2026, on an M-series Mac with Docker Desktop). The image then built in about 3 minutes.

To stop it: `docker compose -p usertour-bench down`. Add `-v` to delete its database too. The weekly audit builds it again each week rather than keep 2.5 GB between runs (decided 23 Nov 2026, ODUX-170), so after its run it removes the images as well: `docker compose -p usertour-bench down -v --rmi all`. The build cache stays until `docker builder prune`, which clears every project's on the machine.

## The picks

`picks.json` is what OpenPicker saved for each step, at its default rules. It is checked in, so a run needs no picker. Pick again whenever a fixture or a case page is added or changes: the setup stops at a page with no picks. Picking again leaves the picks on unchanged pages as they were. CI never picks, so a PR that adds a page leaves its picks to the next run with Usertour, as 23 pages were left between 17 and 25 Nov 2026.

OpenPicker's extension is built in Docker, as any third-party code is here, and the picker then runs on this machine:

```
git clone https://github.com/usertour/openpicker && cd openpicker && git checkout 45a2f62
docker run --rm -v "$PWD:/work" -w /work node:24-bookworm \
  bash -c "corepack enable && COREPACK_ENABLE_DOWNLOAD_PROMPT=0 pnpm install --frozen-lockfile && pnpm --filter @openpicker/extension build"
OPENPICKER_REPO=$PWD pnpm --filter @odux/benchmark usertour:pick   # from this repo
```

On 25 Nov 2026 the install and the build took under a minute, and picking 48 pages about 30 seconds.

`src/products/pick-usertour.ts` loads the extension in Chromium, asks it for a pick on each fixture page as Usertour's builder does, and clicks the step's element. Three things to know:

- **The markers come off first.** OpenPicker's default rules accept `data-*` attributes, so it would save `[data-bench-step="export"]`, which no real app has.
- **It can't pick inside an iframe.** Its script isn't injected into frames. Usertour's documentation says to type a selector by hand there. An author who doesn't configure anything has no step, so those steps are `null` in `picks.json` and count as nothing.
- **On a virtualized list**, each row's step is picked after scrolling to its row, as its author would.

## The guides

Usertour's builder saves a pick as the step's selector and nothing else. The setup makes the same step through the v2 API: a flow of one tooltip on that selector, with no start rule, as the builder leaves a new flow. The page URL the builder was opened on is stored as `buildUrl`, which decides nothing at runtime.

For the fixtures that are an app of several URLs, the setup makes a second guide with the URL rule an author writes for the step's page (`startRules`, a `current_url` condition): the page's own path, query and fragment, with `:slug` where a project's name goes. `src/products/run.ts` says which looks use which.

Usertour shows one flow at a time, and the instance holds every step's guide at once. Of two steps on one page, only one's guide would start by its rule. So each of these guides has a second condition, on a user attribute, `bench_guide`, that holds its own id, and a look identifies its user with its step's guide. The URL rule alone still decides on which pages the guide shows.

## What Usertour tells its author

Seen on the instance and through its v2 API, 16 Nov 2026.

| What happened | What its author is shown |
| --- | --- |
| The selector finds no element, and Usertour gives up after its wait, 6 seconds by default | The session ends with the end reason "Tooltip target missing". The flow's Analytics tab counts it against the step, in the step funnel's warning column, with the sessions it happened in |
| The selector finds an element that stays hidden, such as MUI's checkbox input | The session ends with the same end reason, on the session's own page and in the Sessions API. The step funnel's count stays 0 |
| The selector finds another element | Nothing. Usertour shows the tooltip there and can't know |

In the first two, the flow's analytics still count the step as seen and the flow as completed.

The run reads the session's end reason for every look (`reported` in `src/products/usertour.ts`), and counts a miss as reported where it is `tooltip_target_missing`, and as silent otherwise.
