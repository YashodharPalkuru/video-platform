/** The studio's icon names, mapped to GitHub Octicons. Views use names, never Octicon imports, so the icon set can change here. */
import {
  AlertIcon, ArrowLeftIcon, ArrowRightIcon, CheckCircleIcon, CheckIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, ClockIcon,
  CommentIcon, AgentIcon, CopyIcon, DashIcon, DotFillIcon, EyeIcon, FileIcon, FileMediaIcon, GearIcon, InfoIcon, LockIcon, PaperAirplaneIcon,
  PencilIcon, PersonIcon, PlayIcon, PlusIcon, ReplyIcon, SquareFillIcon, SyncIcon, ThreeBarsIcon, VideoIcon, XCircleIcon, XIcon, ZapIcon, MegaphoneIcon,
  SidebarExpandIcon, SidebarCollapseIcon, RocketIcon, UndoIcon, SearchIcon, HomeIcon, KebabHorizontalIcon, UploadIcon, BookIcon, GraphIcon, InboxIcon, ListUnorderedIcon, type Icon as Octicon,
} from '@primer/octicons-react';

export const ICONS = {
  'arrow-left': ArrowLeftIcon, 'arrow-right': ArrowRightIcon, check: CheckIcon, 'chevron-down': ChevronDownIcon, 'chevron-left': ChevronLeftIcon,
  'chevron-right': ChevronRightIcon, 'circle-check': CheckCircleIcon, 'circle-x': XCircleIcon, clock: ClockIcon, 'corner-down-left': ReplyIcon,
  eye: EyeIcon, file: FileIcon, image: FileMediaIcon, info: InfoIcon, menu: ThreeBarsIcon, 'message-circle': CommentIcon, minus: DashIcon,
  pencil: PencilIcon, play: PlayIcon, plus: PlusIcon, 'refresh-cw': SyncIcon, send: PaperAirplaneIcon, settings: GearIcon, 'triangle-alert': AlertIcon,
  user: PersonIcon, x: XIcon, zap: ZapIcon, lock: LockIcon, copy: CopyIcon, stop: SquareFillIcon, video: VideoIcon, claude: AgentIcon, dot: DotFillIcon,
  talk: MegaphoneIcon, 'pane-open': SidebarExpandIcon, 'pane-close': SidebarCollapseIcon, rocket: RocketIcon, undo: UndoIcon,
  search: SearchIcon, home: HomeIcon, kebab: KebabHorizontalIcon, upload: UploadIcon, book: BookIcon, graph: GraphIcon, inbox: InboxIcon, list: ListUnorderedIcon,
} satisfies Record<string, Octicon>;
export type IconName = keyof typeof ICONS | 'mic';

const px = (s: number | string) => (typeof s === 'number' ? s : s === 'large' ? 32 : s === 'medium' ? 24 : 16);
/** Octicons has no microphone: a 16 px mic in the same stroke style. */
export function MicIcon({size = 16, ...rest}: {size?: number | 'small' | 'medium' | 'large'; className?: string; 'aria-hidden'?: boolean | 'true'; 'aria-label'?: string; role?: string}) {
  return (
    <svg viewBox="0 0 16 16" width={px(size)} height={px(size)} fill="currentColor" className={`octicon ${rest.className ?? ''}`} aria-hidden={rest['aria-label'] ? undefined : true} aria-label={rest['aria-label']} role={rest.role}>
      <path d="M8 1a2.5 2.5 0 0 1 2.5 2.5v4a2.5 2.5 0 0 1-5 0v-4A2.5 2.5 0 0 1 8 1Zm0 1.5a1 1 0 0 0-1 1v4a1 1 0 0 0 2 0v-4a1 1 0 0 0-1-1Z" />
      <path d="M3.75 7a.75.75 0 0 1 .75.75 3.5 3.5 0 0 0 7 0 .75.75 0 0 1 1.5 0 5 5 0 0 1-4.25 4.94v1.56h1.5a.75.75 0 0 1 0 1.5h-4.5a.75.75 0 0 1 0-1.5h1.5v-1.56A5 5 0 0 1 3 7.75.75.75 0 0 1 3.75 7Z" />
    </svg>
  );
}

export const iconComponent = (name: IconName): Octicon | typeof MicIcon => (name === 'mic' ? MicIcon : ICONS[name]);
