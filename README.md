# jenkins-cicd-pipeline

A small Node.js HTTP service with a declarative Jenkins CI/CD pipeline:
checkout → install → test → build a Docker image → smoke-test the container →
optionally push to a registry → (placeholder) deploy.

Built as a cloud/DevOps portfolio project by **Ganesh Katikala**
(MSc Cloud Computing, University of East London).

## Honest status

| Item | Status |
|---|---|
| Node app + tests | ✅ Written and run locally — `npm test` passes (6 tests, Node's built-in test runner, zero dependencies) |
| Dockerfile | ✅ Written (`node:24-alpine`, non-root `node` user, `/health` HEALTHCHECK). Not built in the environment where this project was authored, so treat the first `docker build` as the real check |
| Jenkinsfile | ✅ Written as declarative pipeline code. ❌ **Not yet run on a live Jenkins controller** |
| Local Jenkins (`docker-compose.yml`) | 📝 Documented for local use. ❌ Not run as part of building this project |
| Jenkins on AWS EC2 | 📝 Documented procedure below. ❌ **Not provisioned, not deployed** |
| Registry push / Deploy stages | 🔒 Guarded by parameters (`PUSH_IMAGE`, `DEPLOY`, both default `false`). Deploy is an echo-only placeholder — nothing is deployed |
| GitHub | ❌ Not pushed anywhere yet; this is a local project directory |

No metrics, uptime figures, or deployment claims are made for this project,
because it has not been deployed.

## The app

Zero-dependency Node.js (`node:http` only), so tests run offline with no
`node_modules` install needed beyond validating the lockfile.

| Route | Response |
|---|---|
| `GET /` | `{ "service": "jenkins-cicd-pipeline", "version": "1.0.0", "status": "ok" }` |
| `GET /health` | `{ "status": "ok", ... }` — used by the Docker HEALTHCHECK and the Jenkins smoke test |
| `GET /api/greet?name=Ganesh` | `{ "message": "Hello, Ganesh!" }` (defaults to `world`) |
| anything else | `404` JSON; non-GET methods get `405` |

### Run locally

```bash
npm test          # node --test — 6 tests
npm start         # listens on $PORT (default 3000)
curl http://127.0.0.1:3000/health
```

### Run in Docker

```bash
docker build -t jenkins-cicd-pipeline:latest .
docker run --rm -p 3000:3000 jenkins-cicd-pipeline:latest
curl http://127.0.0.1:3000/health
```

## Pipeline stages

```mermaid
flowchart LR
    A[Checkout] --> B[Install<br/>npm ci]
    B --> C[Test<br/>node --test + JUnit XML]
    C --> D[Build Docker Image<br/>tag = build number + latest]
    D --> E[Smoke Test<br/>run container, curl /health]
    E --> F{PUSH_IMAGE?}
    F -- "true" --> G[Push to Registry<br/>credentials binding]
    F -- "false (default)" --> H[Skip push]
    G --> I{DEPLOY?}
    H --> I
    I -- "true" --> J[Deploy<br/>placeholder: echo only]
    I -- "false (default)" --> K[Done]
    J --> K
```

Pipeline details (`Jenkinsfile`):

- **Options:** 30-minute timeout, timestamps, `disableConcurrentBuilds()`,
  keep last 20 builds.
- **Parameters:** `PUSH_IMAGE` (bool, default `false`), `REGISTRY`
  (e.g. `docker.io/<your-username>`), `DEPLOY` (bool, default `false`).
- **Test stage** emits JUnit XML via Node's `--test-reporter=junit`; the
  `post { always }` block publishes it with the `junit` step and archives
  `test-results/**`, so results show in the Jenkins UI even if a later
  stage fails.
- **Smoke Test** runs the built image with a random host port (`-P`),
  polls `/health` for up to ~30s, prints container logs on failure, and
  always removes the container.
- **Push** only runs when `PUSH_IMAGE=true` and fails fast with a clear
  message if `REGISTRY` is empty. Secrets come from a Jenkins credentials
  binding (`docker-registry-credentials`) — nothing is hardcoded.
- **Deploy** is a documented placeholder: it echoes the image that *would*
  be deployed and does nothing else, because no target environment exists yet.
- **`post` blocks:** `always` (publish tests, archive, clean workspace),
  `success`, and `failure` messages.

Agent requirements: Node.js ≥ 20, npm, Docker CLI with daemon access, `curl`.

A GitHub Actions workflow (`.github/workflows/ci.yml`) mirrors just the
`npm test` step on push/PR. It is a CI safety net, **not** a replacement for
the Jenkins pipeline this project demonstrates.

## Try Jenkins locally (docker-compose)

`docker-compose.yml` runs Jenkins LTS itself (not the app):

```bash
docker compose up -d
docker compose logs -f jenkins   # copy the initial admin password from the log
# open http://localhost:8080, paste the password, install suggested plugins
docker compose down              # stop; add -v to delete the Jenkins home volume
```

Ports: `8080` (web UI), `50000` (inbound agents). Jenkins home persists in
the `jenkins_home` named volume.

> **Docker stages caveat:** the pipeline's Docker stages shell out to the
> `docker` CLI on the agent. A stock Jenkins container has no Docker, so
> those stages will fail in this compose setup until you run the build on an
> agent/host with Docker installed, or deliberately mount the host Docker
> socket (commented out in `docker-compose.yml`, with a warning — socket
> access is effectively root on the host, so local-demo only).

## Create the pipeline job (from SCM)

Once this repo is pushed to a Git host and Jenkins can reach it:

1. Jenkins home → **New Item** → name it `jenkins-cicd-pipeline` → **Pipeline** → OK.
2. (Optional) Tick **GitHub project** and paste the repo URL.
3. Under **Pipeline**: Definition = **Pipeline script from SCM**,
   SCM = **Git**, Repository URL = your repo URL,
   Branch = `*/main`, Script Path = `Jenkinsfile`.
4. Save, then **Build Now**. The first build registers the parameters;
   after that use **Build with Parameters** to set `PUSH_IMAGE` / `REGISTRY`
   / `DEPLOY`.
5. Check the build page for the stage view and published test results.

For a private repo, add a Jenkins credential for Git access and select it in
the SCM section — never embed a token in the repo URL in the Jenkinsfile.

## Credentials setup (registry push)

Only needed if you run with `PUSH_IMAGE=true`:

1. Jenkins → **Manage Jenkins → Credentials → System → Global credentials →
   Add Credentials**.
2. Kind: **Username with password**. Username/password = your registry
   login (for Docker Hub, prefer an access token as the password).
3. **ID: `docker-registry-credentials`** — this exact ID is what the
   Jenkinsfile's `withCredentials` binding looks up.
4. Run **Build with Parameters**: `PUSH_IMAGE=true`,
   `REGISTRY=docker.io/<your-username>` (or your ECR/GHCR namespace).

## Jenkins on AWS EC2 (documented procedure — not yet done)

> ⚠️ This section is a plan written from standard Jenkins-on-EC2 practice.
> It has **not** been executed for this project: no EC2 instance has been
> provisioned and Jenkins is not running on AWS for this repo. Follow it
> when ready, and expect to adjust details (AMI IDs, package names) to the
> current AWS console.

1. **Launch an instance:** Ubuntu Server 24.04 LTS, `t3.medium` (Jenkins +
   Docker builds are memory-hungry; `t3.small` is the practical floor),
   20–30 GB gp3 root volume, in a region close to you (e.g. `eu-west-2`
   London). Note the cost — stop/terminate the instance when not in use,
   and set a billing alarm.
2. **Security group:** SSH `22` from **your IP only**; Jenkins `8080` from
   **your IP only** (never `0.0.0.0/0` for a personal Jenkins). `50000`
   only if you use inbound agents, restricted the same way.
3. **Install Docker and Jenkins** (SSH in first):

   ```bash
   sudo apt-get update
   sudo apt-get install -y docker.io git curl
   sudo systemctl enable --now docker
   sudo usermod -aG docker "$USER"   # log out/in for this to take effect

   # Jenkins LTS from the official apt repo (needs a JDK — Jenkins docs
   # list the supported Java versions; install one, e.g. openjdk-21-jre):
   sudo apt-get install -y fontconfig openjdk-21-jre
   sudo wget -O /usr/share/keyrings/jenkins-keyring.asc \
     https://pkg.jenkins.io/debian-stable/jenkins.io-2023.key
   echo "deb [signed-by=/usr/share/keyrings/jenkins-keyring.asc] https://pkg.jenkins.io/debian-stable binary/" \
     | sudo tee /etc/apt/sources.list.d/jenkins.list > /dev/null
   sudo apt-get update && sudo apt-get install -y jenkins
   sudo systemctl enable --now jenkins
   ```

   Alternative: run the same `docker-compose.yml` from this repo on the
   instance instead of the apt install.
4. **First unlock:** `sudo cat /var/lib/jenkins/secrets/initialAdminPassword`,
   open `http://<instance-public-ip>:8080`, paste it, install suggested
   plugins, create your admin user. Put Jenkins behind HTTPS (e.g. a
   reverse proxy + Let's Encrypt) before using it beyond initial setup.
5. **Agent tooling:** install Node.js ≥ 20 on the instance (or configure a
   separate agent / Docker-based agent), and add the `jenkins` user to the
   `docker` group if builds run on the controller — note that Docker group
   membership is root-equivalent, which is another reason to keep `8080`
   restricted and consider a separate agent for anything beyond a demo.
6. **Create the job** as in "Create the pipeline job (from SCM)" above,
   add the registry credential if pushing, and run a CI-only build first
   (`PUSH_IMAGE=false`, `DEPLOY=false`).

## Screenshots

_TODO — placeholders only. Add real screenshots after the first successful
Jenkins run; do not add mock-ups._

- [ ] Jenkins stage view of a green build
- [ ] Published test results on the build page
- [ ] `curl /health` against the smoke-tested container

## Project layout

```
.
├── Jenkinsfile               # declarative pipeline (the point of the project)
├── Dockerfile                # node:24-alpine, non-root, HEALTHCHECK
├── docker-compose.yml        # local Jenkins LTS (not the app)
├── package.json              # zero dependencies; npm test = node --test
├── src/
│   ├── app.js                # createServer(): /, /health, /api/greet
│   └── server.js             # listens on $PORT, graceful shutdown
├── test/
│   └── app.test.js           # node:test suite (6 tests)
└── .github/workflows/ci.yml  # CI mirror: npm test on push/PR
```

## What I would do next

1. Push to GitHub, run the pipeline on a real Jenkins (local compose first),
   fix whatever the first real run surfaces, and add the screenshots above.
2. Push the image to a registry (Docker Hub or ECR) via `PUSH_IMAGE=true`.
3. Replace the Deploy placeholder with a real target (e.g. EC2 + compose,
   or ECS) plus a post-deploy `/health` check and rollback note.
