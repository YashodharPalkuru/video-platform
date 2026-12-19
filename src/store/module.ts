/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'store',
  title: 'Store',
  where: '`src/store`, `vp pull`, `vp push`, `vp import`, `vp store`',
  order: 85,
  docs: 'docs/store.md',
  summary: 'one place for every channel\'s work: items (DocStore, DynamoDB-shaped) and content-addressed files (BlobStore, S3-shaped), with local-file adapters under `~/StudioData`, the data model (channels, videos, versioned artifacts, picks, renders, chat, jobs, costs, licences) and the map from channel-repo files to items; `vp pull` / `vp push` sync a channel folder in today\'s layout, one editor per video (lease)',
  commands: [
    {name: 'pull', file: 'store', prepend: ['pull'],
      usage: ['vp pull <channel> [video] [--steal] [--yes] [--force] [--no-runtime]   store -> ~/StudioCache/<channel>/ (today\'s layout); takes the video\'s lease (2 h)']},
    {name: 'push', file: 'store', prepend: ['push'],
      usage: ['vp push <channel> [video] [--by owner|claude|tool] [--keep] [--dry-run]   edited files -> new versions; needs the lease and an unmoved base']},
    {name: 'import', file: 'store', prepend: ['import'],
      usage: ['vp import <channel-repo> --id <channel-id> [--store <dir>] [--dry-run] [--json]   a channel repo -> the store: files, chat, picks, ledger, queue history; the repo is only read']},
    {name: 'store', file: 'store',
      usage: ['vp store init | status [channel] | verify | plan <channel-dir> [--json] | runtime <channel-folder> | lease <channel> <video> --take|--renew|--release']},
  ],
});
