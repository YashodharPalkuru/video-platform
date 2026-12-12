/** Find asset names a storyboard uses that neither the kit nor the channel has. Pure. */
export type AssetRef = {scene: string; path: string; name: string};

/**
 * refs: "prop" matches that key at any depth of scene props; "Component.prop" only on that component.
 * Values may be a string or an array of strings. "$text.*", "@marker" and URLs are not names and are skipped.
 */
export function assetRefs(storyboard: {scenes?: Array<{id: string; component: string; props?: Record<string, unknown>}>}, refs: string[]): AssetRef[] {
  const anyProp = new Set(refs.filter((r) => !r.includes('.')));
  const onComp = refs.filter((r) => r.includes('.')).map((r) => r.split('.') as [string, string]);
  const out: AssetRef[] = [];
  const take = (scene: string, path: string, v: unknown) => {
    for (const s of Array.isArray(v) ? v : [v]) if (typeof s === 'string' && /^[A-Za-z][\w-]*$/.test(s)) out.push({scene, path, name: s});
  };
  for (const sc of storyboard.scenes ?? []) {
    const walk = (v: unknown, path: string, top: boolean) => {
      if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`, false));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
        const p = path ? `${path}.${k}` : k;
        if (anyProp.has(k) || (top && onComp.some(([c, pr]) => c === sc.component && pr === k))) take(sc.id, p, x);
        else walk(x, p, false);
      }
    };
    walk(sc.props ?? {}, '', true);
  }
  return out;
}

export const missingAssets = (refs: AssetRef[], known: Set<string>) => refs.filter((r) => !known.has(r.name));
