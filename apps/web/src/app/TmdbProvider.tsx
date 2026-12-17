import { useMemo, type ReactNode } from 'react';
import { createTmdbClient } from '@physical-movies/core';
import { TmdbContext } from './context';

export function TmdbProvider({ children, token }: { children: ReactNode; token: string }) {
  const client = useMemo(() => createTmdbClient({ readToken: token }), [token]);

  return <TmdbContext value={client}>{children}</TmdbContext>;
}
