/** Which of a video's own scenes have code: a shot can name a scene nobody has written, and that must not wait for the render to show. */
import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';

/** Does any file of the scenes project (src/) name this scene? A name put together in code is not found: ask Remotion before refusing. */
export const sceneNamed = (proj: string): ((scene: string) => boolean) => {
  const dir = join(proj, 'src');
  if (!existsSync(dir)) return () => true; // no project here to judge by
  const code = readdirSync(dir, {recursive: true, encoding: 'utf8'}).filter((p) => /\.(tsx?|jsx?|json)$/.test(p) && !/(^|[\\/])node_modules[\\/]/.test(p)).map((p) => readFileSync(join(dir, p), 'utf8'));
  return (scene) => {
    const whole = new RegExp(`(?<![\\w-])${scene.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`);
    return code.some((c) => whole.test(c));
  };
};
