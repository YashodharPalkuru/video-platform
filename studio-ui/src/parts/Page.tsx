/** The frame every page shares: its title, one line on what it is for, its main button, and its tabs. */
import type {ReactNode} from 'react';

export const PageHead = ({title, about, children}: {title: ReactNode; about?: ReactNode; children?: ReactNode}) => (
  <header className="page-head"><div><h1>{title}</h1>{about ? <p className="muted">{about}</p> : null}</div>{children ? <div className="page-acts">{children}</div> : null}</header>
);
/** Tabs that are links, so each has its own address. */
export const Tabs = ({label, tabs, on}: {label: string; tabs: {id: string; name: ReactNode; to: string}[]; on: string}) => (
  <nav className="tabs-nav" aria-label={label}>{tabs.map((t) => <a key={t.id} href={t.to} aria-current={on === t.id ? 'page' : undefined}>{t.name}</a>)}</nav>
);
