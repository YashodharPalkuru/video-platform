/**
 * The studio's UI kit: GitHub Primer React underneath, a small studio-shaped API on top.
 * This folder is the only place that imports @primer/react. Views import from here, so a Primer upgrade (or another
 * design system) touches these files, not forty views. Keep wrappers thin: label + hint + error in, Primer out.
 */
import {
  createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState,
  type ChangeEvent, type InputHTMLAttributes, type KeyboardEvent, type ReactNode, type TextareaHTMLAttributes,
} from 'react';
import {
  AnchoredOverlay, Banner, BaseStyles, Button as PButton, Checkbox as PCheckbox, Dialog as PDialog, FormControl, Heading, IconButton as PIconButton,
  Label, ProgressBar, Radio, RadioGroup as PRadioGroup, SegmentedControl as PSegmented, Select as PSelect, SkeletonBox, Text as PText, TextInput,
  Textarea as PTextarea, ThemeProvider, UnderlineNav,
} from '@primer/react';
import {Blankslate} from '@primer/react/experimental';
import {iconComponent, type IconName} from './icons';

export type {IconName} from './icons';
const cx = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(' ');

/* ---------- Type ---------- */
type TextVariant = 'headline-l' | 'headline-m' | 'title' | 'body' | 'body-s' | 'caption' | 'label';
export function Text({as, variant = 'body', tone, className, children, ...rest}: {as?: 'span' | 'p' | 'div' | 'h1' | 'h2' | 'h3' | 'h4'; variant?: TextVariant; tone?: 'secondary'; className?: string; children?: ReactNode; id?: string; lang?: string; title?: string}) {
  const cls = cx(`st-t-${variant}`, tone === 'secondary' && 'st-muted', className);
  if (as && /^h[1-4]$/.test(as)) {
    return <Heading as={as as 'h1'} variant={variant === 'headline-l' ? 'large' : variant === 'headline-m' ? 'medium' : 'small'} className={cls} {...rest}>{children}</Heading>;
  }
  return <PText as={as ?? 'span'} className={cls} {...rest}>{children}</PText>;
}

/* ---------- Icons ---------- */
export function Icon({name, size = 'sm', label, className}: {name: IconName; size?: 'sm' | 'md' | 'lg'; label?: string; className?: string}) {
  const C = iconComponent(name);
  const px = size === 'lg' ? 24 : size === 'md' ? 20 : 16;
  return label ? <C size={px} aria-label={label} role="img" className={cx('st-icon', className)} /> : <C size={px} aria-hidden="true" className={cx('st-icon', className)} />;
}

/* ---------- Buttons ---------- */
/** primary: the one main action of a view (Primer's green). secondary: normal. ghost: quiet. danger: destructive only. */
type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
const pVariant = (v: BtnVariant = 'secondary') => (v === 'primary' ? 'primary' : v === 'ghost' ? 'invisible' : v === 'danger' ? 'danger' : 'default');
type BtnProps = {variant?: BtnVariant; size?: 'sm' | 'md' | 'lg'; icon?: IconName; trailingIcon?: IconName; loading?: boolean; disabled?: boolean; block?: boolean; count?: number | string; labelWrap?: boolean;
  onClick?: () => void; title?: string; className?: string; children?: ReactNode; id?: string; type?: 'button' | 'submit';
  'aria-expanded'?: boolean; 'aria-label'?: string; 'aria-describedby'?: string; 'aria-pressed'?: boolean; 'aria-keyshortcuts'?: string};
export function Button({variant, size = 'md', icon, trailingIcon, loading, disabled, onClick, children, block, count, ...rest}: BtnProps) {
  return (
    <PButton variant={pVariant(variant)} size={size === 'sm' ? 'small' : size === 'lg' ? 'large' : 'medium'} leadingVisual={icon ? iconComponent(icon) : undefined}
      trailingVisual={trailingIcon ? iconComponent(trailingIcon) : undefined} loading={loading} disabled={disabled} onClick={onClick} block={block} count={count} {...rest}>
      {children}
    </PButton>
  );
}
export function IconButton({icon, label, size = 'md', variant = 'ghost', onClick, disabled, className, ...rest}: {icon: IconName; label: string; size?: 'sm' | 'md' | 'lg'; variant?: BtnVariant; onClick?: () => void; disabled?: boolean; className?: string; 'aria-pressed'?: boolean; 'aria-expanded'?: boolean; keyshortcuts?: string}) {
  return <PIconButton icon={iconComponent(icon)} aria-label={label} size={size === 'sm' ? 'small' : size === 'lg' ? 'large' : 'medium'} variant={pVariant(variant)} onClick={onClick} disabled={disabled} className={className} {...rest} />;
}
/** A filter toggle (Scenes, Claims, Comments): a small button that stays pressed. A trailing number becomes Primer's counter. */
export function Chip({label, selected, onClick}: {label: string; selected?: boolean; onClick?: () => void}) {
  const m = /^(.*?)\s+(\d+)$/.exec(label);
  return <PButton size="small" variant="invisible" className={cx('st-chip', selected && 'is-selected')} aria-pressed={!!selected} onClick={onClick} count={m ? Number(m[2]) : undefined}>{m ? m[1] : label}</PButton>;
}

/* ---------- Status ---------- */
export type BadgeVariant = 'neutral' | 'outline' | 'success' | 'warning' | 'info' | 'danger';
const LABEL = {neutral: 'secondary', outline: 'default', success: 'success', warning: 'attention', info: 'accent', danger: 'danger'} as const;
export function Badge({variant = 'neutral', className, title, children}: {variant?: BadgeVariant; className?: string; title?: string; children?: ReactNode}) {
  return <Label variant={LABEL[variant]} className={className} title={title}>{children}</Label>;
}
const ALERT_WORD = {critical: 'Error', info: 'Note', success: 'Done', warning: 'Warning'} as const;
/** Primer Banner. Without a title the banner still has one for screen readers (Error, Note...), hidden on screen. */
export function Alert({variant = 'info', title, children, action}: {variant?: 'info' | 'neutral' | 'success' | 'warning' | 'error'; title?: string; children?: ReactNode; action?: ReactNode}) {
  const v = variant === 'error' ? 'critical' : variant === 'neutral' ? 'info' : variant;
  return <Banner variant={v} title={title ?? ALERT_WORD[v]} hideTitle={!title} description={children} primaryAction={action as never} className="st-banner" />;
}
export function Progress({label, value, max, className}: {label: string; value: number; max: number; className?: string}) {
  return <ProgressBar className={cx('st-progress', className)} progress={max ? Math.round((value / max) * 100) : 0} aria-label={label} barSize="small" bg="var(--bgColor-success-emphasis)" />;
}
export function Skeleton({width = '100%', height = 16}: {width?: number | string; height?: number | string}) {
  return <SkeletonBox width={typeof width === 'number' ? `${width}px` : width} height={typeof height === 'number' ? `${height}px` : height} />;
}
export function EmptyState({title, body, action}: {title: string; body?: ReactNode; action?: ReactNode}) {
  return (
    <Blankslate border spacious={false}>
      <Blankslate.Heading as="h3">{title}</Blankslate.Heading>
      {body && <Blankslate.Description>{body}</Blankslate.Description>}
      {action && <div className="st-blank-action">{action}</div>}
    </Blankslate>
  );
}
/** One number with its label (channel stats, panel stats). */
export function Card({label, value, children}: {label: string; value: ReactNode; children?: ReactNode}) {
  return <div className="st-stat"><span className="st-stat-label">{label}</span><span className="st-stat-value">{value}</span>{children}</div>;
}
/** Initials in a rounded square (GitHub shows organisations square). */
export function Avatar({name, size = 'sm'}: {name: string; size?: 'sm' | 'md' | 'lg'}) {
  const ini = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
  return <span className={`st-avatar st-avatar-${size}`} aria-hidden="true">{ini}</span>;
}

/* ---------- Form fields: label, hint and error always come from the field ---------- */
type FieldBits = {label: string; hint?: ReactNode; error?: string; optional?: boolean; required?: boolean; className?: string; hideLabel?: boolean};
function Field({label, hint, error, optional, required, className, hideLabel, children}: FieldBits & {children: ReactNode}) {
  return (
    <FormControl required={required} className={cx('st-field', className)}>
      <FormControl.Label visuallyHidden={hideLabel}>{label}{optional && <span className="st-optional"> (optional)</span>}</FormControl.Label>
      {children}
      {hint && <FormControl.Caption>{hint}</FormControl.Caption>}
      {error && <FormControl.Validation variant="error">{error}</FormControl.Validation>}
    </FormControl>
  );
}
type InputProps = FieldBits & Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'className'>;
export function Input({label, hint, error, optional, required, className, hideLabel, ...input}: InputProps) {
  return <Field {...{label, hint, error, optional, required, className, hideLabel}}><TextInput block validationStatus={error ? 'error' : undefined} {...(input as object)} /></Field>;
}
type TextareaProps = FieldBits & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'className'> & {onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void};
export function Textarea({label, hint, error, optional, required, className, hideLabel, ...ta}: TextareaProps) {
  return <Field {...{label, hint, error, optional, required, className, hideLabel}}><PTextarea block resize="vertical" validationStatus={error ? 'error' : undefined} {...(ta as object)} /></Field>;
}
export function Select({label, hint, optional, className, options, value, onChange, placeholder, hideLabel, disabled}: FieldBits & {options: {value: string; label: string}[]; value: string; onChange: (e: ChangeEvent<HTMLSelectElement>) => void; placeholder?: string; disabled?: boolean}) {
  return (
    <Field {...{label, hint, optional, className, hideLabel}}>
      <PSelect block value={value} onChange={onChange} placeholder={placeholder} disabled={disabled}>
        {options.map((o) => <PSelect.Option key={o.value} value={o.value}>{o.label}</PSelect.Option>)}
      </PSelect>
    </Field>
  );
}
export function Checkbox({label, description, checked, onCheckedChange}: {label: string; description?: ReactNode; checked: boolean; onCheckedChange: (v: boolean) => void}) {
  return (
    <FormControl>
      <PCheckbox checked={checked} onChange={(e) => onCheckedChange(e.target.checked)} />
      <FormControl.Label>{label}</FormControl.Label>
      {description && <FormControl.Caption>{description}</FormControl.Caption>}
    </FormControl>
  );
}
export function RadioGroup({label, value, onChange, options}: {label: string; value: string; onChange: (v: string) => void; options: {value: string; label: string; description?: string}[]}) {
  const name = useId();
  return (
    <PRadioGroup name={name} onChange={(v) => onChange(v ?? '')}>
      <PRadioGroup.Label>{label}</PRadioGroup.Label>
      {options.map((o) => (
        <FormControl key={o.value}>
          <Radio value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
          <FormControl.Label>{o.label}</FormControl.Label>
          {o.description && <FormControl.Caption>{o.description}</FormControl.Caption>}
        </FormControl>
      ))}
    </PRadioGroup>
  );
}
export function SegmentedControl({label, value, onChange, options, fill}: {label: string; value: string; onChange: (v: string) => void; options: {value: string; label: string; description?: string}[]; fill?: boolean}) {
  return (
    <PSegmented aria-label={label} fullWidth={fill} size="small" onChange={(i) => onChange(options[i]!.value)}>
      {options.map((o) => <PSegmented.Button key={o.value} selected={o.value === value} title={o.description}>{o.label}</PSegmented.Button>)}
    </PSegmented>
  );
}

/* ---------- Navigation ---------- */
export type TabItem = {id: string; label: string; content: ReactNode; disabled?: boolean; icon?: IconName};
/** Underline tabs (Primer UnderlineNav). "Scenes · 12" shows 12 as a counter. Disabled tabs are left out. Narrow screens get a More menu. */
export function Tabs({label, value, onChange, tabs}: {label: string; value: string; onChange: (id: string) => void; tabs: TabItem[]}) {
  const shown = tabs.filter((t) => !t.disabled);
  return (
    <div className="st-tabs">
      <UnderlineNav aria-label={label}>
        {shown.map((t) => {
          const m = /^(.*?) · (\d+)$/.exec(t.label);
          return (
            <UnderlineNav.Item key={t.id} href={`#tab-${t.id}`} aria-current={t.id === value ? 'page' : undefined} counter={m ? Number(m[2]) : undefined}
              leadingVisual={t.icon ? <Icon name={t.icon} /> : undefined} onSelect={(e) => { e.preventDefault(); onChange(t.id); }}>
              {m ? m[1] : t.label}
            </UnderlineNav.Item>
          );
        })}
      </UnderlineNav>
      <div className="st-tabpanel">{shown.find((t) => t.id === value)?.content}</div>
    </div>
  );
}

/* ---------- Tables ---------- */
/** A plain table in Primer's look (Primer's own Table needs grid templates per table). Scrolls sideways in its own box. */
export type Column<R> = {key: string; label: string; render?: (row: R) => ReactNode};
export function Table<R extends object>({caption, columns, rows, rowKey, empty}: {caption?: string; columns: Column<R>[]; rows: R[]; rowKey: keyof R & string; empty?: string}) {
  if (!rows.length && empty) return <Text variant="body-s" tone="secondary">{empty}</Text>;
  return (
    <div className="st-table-scroll" tabIndex={0} role="region" aria-label={caption ?? 'Table'}>
      <table className="st-table">
        {caption && <caption>{caption}</caption>}
        <thead><tr>{columns.map((c) => <th key={c.key} scope="col">{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={String(r[rowKey])}>
              {columns.map((c) => <td key={c.key}>{c.render ? c.render(r) : String((r as Record<string, unknown>)[c.key] ?? '')}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- Overlays ---------- */
export function Dialog({open, onClose, title, actions, children, wide}: {open: boolean; onClose: () => void; title: string; actions?: ReactNode; children?: ReactNode; wide?: boolean}) {
  if (!open) return null;
  return (
    <PDialog title={title} onClose={onClose} width={wide ? 'xlarge' : 'large'} renderFooter={actions ? () => <PDialog.Footer>{actions}</PDialog.Footer> : undefined}>
      {children}
    </PDialog>
  );
}
/** Side sheet (narrow screens: the video list). */
export function Sheet({open, onClose, title, children, side = 'left'}: {open: boolean; onClose: () => void; title: string; children?: ReactNode; side?: 'left' | 'right'}) {
  if (!open) return null;
  return <PDialog title={title} onClose={onClose} position={side} width="medium" className="st-sheet">{children}</PDialog>;
}
/** A button that opens a floating panel (the profile menu). Closes on Escape and outside click. */
/** label names the panel; the trigger's own text (with a hidden hint when it is only an avatar) names the button. */
export function Popover({trigger, label, align = 'end', children, className}: {trigger: ReactNode; label: string; align?: 'start' | 'end'; children: ReactNode; className?: string}) {
  const [open, setOpen] = useState(false);
  return (
    <AnchoredOverlay open={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)} align={align} width="auto"
      overlayProps={{role: 'dialog', 'aria-label': label}}
      renderAnchor={(p) => <PButton {...p} variant="invisible" className={cx('st-popover-anchor', className)} trailingVisual={iconComponent('chevron-down')}>{trigger}</PButton>}>
      <div className="st-popover">{children}</div>
    </AnchoredOverlay>
  );
}

/* ---------- Toasts (Primer has none: GitHub-style, bottom left, announced) ---------- */
type ToastOpts = {variant?: 'neutral' | 'error' | 'success'; duration?: number};
type Toast = {id: number; text: string} & ToastOpts;
const ToastCtx = createContext<(text: string, o?: ToastOpts) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({children}: {children: ReactNode}) {
  const [list, setList] = useState<Toast[]>([]);
  const n = useRef(0);
  const push = useCallback((text: string, o: ToastOpts = {}) => {
    const id = ++n.current;
    setList((l) => [...l.slice(-2), {id, text, ...o}]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), o.duration ?? (o.variant === 'error' ? 8000 : 4000));
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="st-toasts" role="status" aria-live="polite">
        {list.map((t) => (
          <div key={t.id} className={`st-toast st-toast-${t.variant ?? 'neutral'}`} role={t.variant === 'error' ? 'alert' : undefined}>
            <Icon name={t.variant === 'error' ? 'circle-x' : t.variant === 'success' ? 'circle-check' : 'info'} />
            <span>{t.text}</span>
            <button className="st-toast-x" aria-label="Dismiss" onClick={() => setList((l) => l.filter((x) => x.id !== t.id))}><Icon name="x" /></button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Theme: Light, Dark or Auto (follow the system), per browser ---------- */
type Pref = 'light' | 'dark' | 'system';
const THEME_KEY = 'vp-studio-theme';
const readPref = (): Pref => {
  try { const v = localStorage.getItem(THEME_KEY) ?? localStorage.getItem('monodot-theme'); return v === 'light' || v === 'dark' || v === 'system' ? v : 'system'; } catch { return 'system'; }
};
const ThemeCtx = createContext<{preference: Pref; setTheme: (p: Pref) => void}>({preference: 'system', setTheme: () => {}});
export const useTheme = () => useContext(ThemeCtx);
/** Sets Primer's colour mode on <html> too, so the page background and native controls follow. */
export function StudioTheme({children}: {children: ReactNode}) {
  const [preference, setPref] = useState<Pref>(readPref);
  const mode = preference === 'system' ? 'auto' : preference;
  useEffect(() => {
    const h = document.documentElement;
    h.setAttribute('data-color-mode', mode); h.setAttribute('data-light-theme', 'light'); h.setAttribute('data-dark-theme', 'dark');
  }, [mode]);
  const value = useMemo(() => ({preference, setTheme: (p: Pref) => { try { localStorage.setItem(THEME_KEY, p); } catch { /* private mode */ } setPref(p); }}), [preference]);
  return (
    <ThemeCtx.Provider value={value}>
      <ThemeProvider colorMode={mode === 'auto' ? 'auto' : mode === 'light' ? 'day' : 'night'} dayScheme="light" nightScheme="dark">
        <BaseStyles>{children}</BaseStyles>
      </ThemeProvider>
    </ThemeCtx.Provider>
  );
}
export {NavList} from '@primer/react';
