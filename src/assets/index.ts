/** Line-art asset generator: style rules, SVG checker/normaliser, kit part format, contact sheet, channel store. */
export {AssetsConfig, DEFAULT_STYLE, KINDS, KindStyle, styleFor, type AssetKind} from './style';
export {checkSvg, type CheckResult, type Issue} from './check';
export {partsToSvg, readPart, formatPart, type Part} from './parts';
export {assetRefs, missingAssets, type AssetRef} from './missing';
export {contactSheet, SHEET_THEMES, type SheetItem} from './sheet';
export {brief} from './brief';
export {AssetStore, LICENCE, NAME, type AssetMeta, type DraftMeta, type IndexEntry} from './store';
