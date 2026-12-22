import type { ReactNode } from 'react';

/** The practice site in the pictures, under a made-up address. */
export const SITE = 'northwind-supply.example';

/** The heading of a section. */
export function Title({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2
      id={id}
      className="title text-[2.125rem] tracking-[-0.045em] sm:text-[2.875rem] xl:text-[3.25rem]"
    >
      {children}
    </h2>
  );
}
