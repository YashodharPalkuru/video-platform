/**
 * Line-art style rules for generated assets. The platform defaults match the design-studio video-core kit
 * (48-unit grid, live area 4-44, stroke 3 at 48, round caps and joins, no fills except small dots, one accent part),
 * so a generated icon sits next to kit icons without looking different. A channel changes any rule per kind in
 * channel.yaml `assets.style.<kind>`; the brief Claude reads (`vp asset brief`) is printed from these same numbers.
 */
import {z} from 'zod';

export const KINDS = ['icon', 'diagram'] as const;
export type AssetKind = (typeof KINDS)[number];

export const KindStyle = z.object({
  /** viewBox size [width, height], in grid units (viewBox is always "0 0 w h"). */
  box: z.tuple([z.number().positive(), z.number().positive()]),
  /** Margin of the live area: shape geometry stays inside [live, w - live] x [live, h - live]. */
  live: z.number().min(0),
  /** Stroke width in grid units, used by previews and to check that ink is never clipped. The renderer sets the real width. */
  stroke: z.number().positive(),
  /** none = outlines only; dots = only small filled circles; any = filled shapes allowed. */
  fills: z.enum(['none', 'dots', 'any']),
  /** A filled circle at most this radius is a dot (drawn at radius 2.4). */
  dotRadius: z.number().positive(),
  /** Most accent parts (class="accent"). The accent is the one thing the eye should land on. */
  maxAccent: z.number().int().min(0),
  /** More parts than this reads as clutter at small sizes (warning). */
  maxParts: z.number().int().positive(),
  /** Most commands in one path (warning): long paths are usually traced, not drawn. */
  maxPathCommands: z.number().int().positive(),
  /** Smallest feature, in grid units (warning): anything smaller turns to mush at 48 px. */
  minDetail: z.number().min(0),
  /** Accent colour for previews and the stored file (the video renderer uses the channel theme). */
  accentColor: z.string().default('#D02A06'),
});
export type KindStyle = z.infer<typeof KindStyle>;

export const DEFAULT_STYLE: Record<AssetKind, KindStyle> = {
  icon: {box: [48, 48], live: 4, stroke: 3, fills: 'dots', dotRadius: 3, maxAccent: 1, maxParts: 16, maxPathCommands: 40, minDetail: 2, accentColor: '#D02A06'},
  diagram: {box: [480, 270], live: 12, stroke: 3, fills: 'dots', dotRadius: 3, maxAccent: 3, maxParts: 60, maxPathCommands: 60, minDetail: 4, accentColor: '#D02A06'},
};

/** channel.yaml `assets`: where generated assets live and which style overrides apply. */
export const AssetsConfig = z.object({
  /** Folder for the channel's own assets: <dir>/<kind>s/<name>.svg + .json, <dir>/index.json, drafts in <dir>/drafts/. */
  dir: z.string().default('assets'),
  /** Per-kind rule overrides, merged over the platform defaults. */
  style: z.object({icon: KindStyle.partial().optional(), diagram: KindStyle.partial().optional()}).default({}),
  /**
   * Where storyboards name icons, for `vp asset missing` and `vp validate`: a prop name anywhere in scene props
   * (any depth), or "Component.prop" for one component. Defaults cover `icon`, `icons` and the kit's Icon `name`.
   */
  refs: z.array(z.string().min(1)).default(['icon', 'icons', 'Icon.name']),
}).prefault({});
export type AssetsConfig = z.infer<typeof AssetsConfig>;

export const styleFor = (kind: AssetKind, cfg?: Pick<AssetsConfig, 'style'>): KindStyle => ({...DEFAULT_STYLE[kind], ...(cfg?.style?.[kind] ?? {})});
