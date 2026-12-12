/** Promise-style confirm on the design-system Dialog (no browser confirm()). */
import {createContext, useCallback, useContext, useRef, useState, type ReactNode} from 'react';
import {Button, Dialog, Text} from '@studio/monodot-react';

type Ask = (o: {title: string; body?: ReactNode; ok?: string}) => Promise<boolean>;
const Ctx = createContext<Ask>(async () => false);
export const useConfirm = () => useContext(Ctx);

export function ConfirmProvider({children}: {children: ReactNode}) {
  const [q, setQ] = useState<{title: string; body?: ReactNode; ok?: string} | null>(null);
  const done = useRef<(v: boolean) => void>(() => {});
  const ask = useCallback<Ask>((o) => new Promise((res) => { done.current = res; setQ(o); }), []);
  const close = (v: boolean) => { setQ(null); done.current(v); };
  return (
    <Ctx.Provider value={ask}>
      {children}
      <Dialog open={!!q} onClose={() => close(false)} title={q?.title ?? ''}
        actions={<><Button variant="ghost" onClick={() => close(false)}>Cancel</Button><Button variant="inverse" onClick={() => close(true)}>{q?.ok ?? 'Continue'}</Button></>}>
        {typeof q?.body === 'string' ? <Text as="p" variant="body">{q.body}</Text> : q?.body}
      </Dialog>
    </Ctx.Provider>
  );
}
