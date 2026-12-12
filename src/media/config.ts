/** channel.yaml `media:` (registered through the generated config list). */
import {z} from 'zod';

export const MediaConfig = z.object({
  /** Folder under remotion.publicDir that holds media files and their licence records. Storyboards use "media/<file>". */
  dir: z.string().default('media'),
  /** Providers `vp media search` asks, in order. Pexels and Pixabay need PEXELS_API_KEY / PIXABAY_API_KEY. */
  providers: z.array(z.enum(['nasa', 'met', 'commons', 'loc', 'pexels', 'pixabay'])).default(['nasa', 'met', 'commons', 'loc', 'pexels', 'pixabay']),
  /** Results per provider. */
  limit: z.number().int().min(1).max(40).default(8),
}).prefault({});
export type MediaConfig = z.infer<typeof MediaConfig>;

/** The channel.yaml section this module owns: key = module id. */
export const channelConfig = MediaConfig;
