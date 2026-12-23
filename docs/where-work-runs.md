# Where work runs (local or cloud)

> **Not in use since 23 Dec 2026.** Only the storyboard pipeline's batch queue sent jobs elsewhere, and it is removed.
> The studio runs every job on its own computer. The routing code and the Cloud Run worker are kept for when explainer
> builds move to the cloud; the harness has its own path (packages/harness/docs/cloud.md).

By default **everything runs on the studio computer**, as before. A channel can move chosen kinds of work elsewhere
with a `run:` section in `channel.yaml`. `vp where` prints the result for the channel.

```yaml
run:
  default: local              # anything not named below
  where:                      # studio step id, vp command, or `agent` (every Claude run)
    render: cloud
    stills: cloud
    shorts: cloud
  targets:
    cloud:
      kind: cloudrun
      project: my-gcp-project
      region: asia-south1     # Mumbai
      job: vp-worker
      bucket: gs://my-studio-files/channels
      timeoutS: 3600
    bigbox:                   # any machine or service you can reach with a command
      kind: command
      command: [ssh, bigbox, "cd ~/channels/mych && npx vp"]
```

Rules: a job's studio step is checked first, then its vp command, then `default`. Unknown target names fail the job
with the reason (nothing runs).

## What can move

| Work | local | Cloud Run | own command |
|---|---|---|---|
| vp: voice, stills, render, qa, shorts, validate, check | yes | yes | yes |
| Claude/agent steps (Topic, Script, Visuals...) | yes | no: sessions, login and the workspace live on the computer | only with `agents: true` |
| Video lead (resumed session) | always local | no | no |

## Cloud Run (Google Cloud)

How a job runs: the channel folder (without `node_modules`, `.git`, queue state and **never `.env`**) is copied to
the bucket, the Cloud Run job `vp-worker` copies it in, installs the channel's pinned packages, runs
`vp <args>`, copies the results back, and the studio copies them down. The worker's log joins the job log.
Don't edit the same video while its cloud job runs: results coming back overwrite those files.

One-time setup (your project, Mumbai region):

```bash
gcloud storage buckets create gs://my-studio-files --location=asia-south1
printf %s "$GITHUB_PACKAGES_TOKEN" | gcloud secrets create github-packages-token --data-file=-
gcloud run jobs deploy vp-worker --source node_modules/@studio/video-platform/worker \
  --region asia-south1 --cpu 4 --memory 8Gi --task-timeout 3600 --max-retries 0 \
  --add-volume name=ws,type=cloud-storage,bucket=my-studio-files \
  --add-volume-mount volume=ws,mount-path=/mnt/ws \
  --set-secrets NODE_AUTH_TOKEN=github-packages-token:latest
# paid voices in the cloud: also --set-secrets ELEVENLABS_API_KEY=elevenlabs-key:latest (keys never leave .env otherwise)
```

The computer needs the gcloud CLI signed in (`gcloud auth login`).

Cost (Cloud Run jobs, Tier 1 incl. asia-south1, checked 13 Dec 2026): $0.000018 per vCPU-second and $0.000002 per
GiB-second; first 240,000 vCPU-seconds and 450,000 GiB-seconds a month free. A 10-minute render on 4 vCPU / 8 GiB
is about $0.05 (~₹4.5) before the free tier, so a few dozen renders a month cost nothing. Storage and egress extra
(small for one channel). Each job also spends 1-2 minutes on `npm ci`.

Tested: routing, the gcloud commands, and the whole flow with the real worker container against a folder standing
in for the bucket (test/run.test.ts). Not yet run against a real Google Cloud project.

## Own command

`kind: command` runs `<command> <vp args>` with the job in `VP_JOB_JSON` (and base64 in `VP_JOB_B64`). Its exit code
is the job's; its output is the job's log. Moving files is the command's job (ssh + a shared folder, rsync...).
