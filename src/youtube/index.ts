/** YouTube publishing and analytics for the vp CLI (and the studio app). Network code only in api.ts and auth.ts. */
export * from './limits';
export * from './pack';
export * from './record';
export * from './plan';
export * from './publish';
export * from './analytics';
export {YouTubeApi, YouTubeError, type VideoResource} from './api';
export {SCOPES, configDir, clientFile, tokenFile, loadClient, loadToken, hasScopes, type Token, type Purpose} from './auth';
