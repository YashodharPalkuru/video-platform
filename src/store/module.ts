/** Module manifest (see src/platform-module.ts). */
import {defineModule} from '../platform-module';

export default defineModule({
  id: 'store',
  title: 'Store',
  where: '`src/store`',
  order: 85,
  docs: 'docs/store.md',
  summary: 'one place for every channel\'s work: items (DocStore, DynamoDB-shaped) and content-addressed files (BlobStore, S3-shaped), with local-file adapters under `~/StudioData`, the data model (channels, videos, versioned artifacts, picks, renders, chat, jobs, costs, licences) and the map from channel-repo files to items',
});
