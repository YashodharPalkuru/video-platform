/** channel.yaml `youtube:` (registered by src/youtube/module.ts through the generated config list). Browser-safe: zod only. */
import {z} from 'zod';

/**
 * YouTube settings. Nothing here is secret: OAuth client and tokens live outside the repo (~/.config/video-platform/youtube,
 * see docs/youtube.md). `vp publish` never makes a video public: private or unlisted only, or a schedule the owner confirms.
 */
export const YouTube = z.object({
  /** The channel's YouTube id (UC...). When set, publish and analytics refuse a token signed in to another channel. */
  channelId: z.string().regex(/^UC[\w-]{22}$/, 'YouTube channel id like UC + 22 characters').optional(),
  /** Token profile name under ~/.config/video-platform/youtube/ (one per Google account). Default: the channel handle or name. */
  account: z.string().regex(/^[\w.-]+$/).optional(),
  defaults: z.object({
    privacy: z.enum(['private', 'unlisted']).default('private'),
    /** Category name (e.g. "Science & Technology", "Education") or numeric id. */
    category: z.string().default('Science & Technology'),
    /** Made for kids (COPPA). No default on purpose: the owner decides once, here or per video. */
    madeForKids: z.boolean().optional(),
    /** Altered or synthetic content (YouTube "AI use"). No default on purpose: decide per channel or per video. */
    containsSyntheticMedia: z.boolean().optional(),
    paidPromotion: z.boolean().default(false),
    license: z.enum(['youtube', 'creativeCommon']).default('youtube'),
    embeddable: z.boolean().default(true),
    /** Tell subscribers on upload. Off: uploads are private anyway; the owner publishes in Studio. */
    notifySubscribers: z.boolean().default(false),
    /** Playlist id per language (or "*" for all) that new uploads join. */
    playlists: z.record(z.string(), z.string()).default({}),
  }).prefault({}),
});

/** The channel.yaml section this module owns: key = module id. */
export const channelConfig = YouTube.prefault({});
