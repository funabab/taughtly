import { cn } from '@taughtly/shared-ui';
import { type ComponentProps, type ReactNode, useEffect, useId, useRef } from 'react';

const buttonStyles = {
  primary: 'bg-brand text-inverse enabled:hover:bg-brand-hover',
  default: 'border border-line bg-transparent text-subtle enabled:hover:bg-quiet-hover',
  subtle: 'bg-transparent text-subtle enabled:hover:bg-quiet-hover',
  danger: 'bg-danger text-inverse enabled:hover:bg-danger-hover',
};

interface ButtonProps extends ComponentProps<'button'> {
  appearance?: keyof typeof buttonStyles;
}

export function Button({ appearance = 'default', className, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 font-medium transition-colors duration-100 disabled:cursor-not-allowed disabled:opacity-60',
        buttonStyles[appearance],
        className,
      )}
      {...props}
    />
  );
}

export function IconButton({
  label,
  className,
  ...props
}: Omit<ButtonProps, 'aria-label' | 'appearance'> & { label: string }) {
  return (
    <Button
      appearance="subtle"
      aria-label={label}
      title={label}
      className={cn('w-8 px-0', className)}
      {...props}
    />
  );
}

const lozengeStyles = {
  neutral: 'bg-neutral text-ink',
  success: 'bg-success-soft text-success-ink',
  danger: 'bg-danger-soft text-danger-ink',
  information: 'bg-info-soft text-info-ink',
  /** Solid, so a skill that changes data stands out from every status. */
  change: 'bg-brand text-inverse',
};

export function Lozenge({
  appearance = 'neutral',
  children,
}: {
  appearance?: keyof typeof lozengeStyles;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center whitespace-nowrap rounded px-1.5 font-medium text-xs',
        lozengeStyles[appearance],
      )}
    >
      {children}
    </span>
  );
}

export function Message({
  appearance = 'danger',
  title,
  children,
  action,
}: {
  appearance?: 'danger' | 'success';
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      role={appearance === 'danger' ? 'alert' : undefined}
      className={cn(
        'flex items-start gap-4 rounded-lg px-4 py-3',
        appearance === 'danger' ? 'bg-danger-soft' : 'bg-success-soft',
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        <p className="mt-1 max-w-prose">{children}</p>
      </div>
      {action}
    </div>
  );
}

interface FieldProps {
  label: string;
  hint?: string;
  error?: string | undefined;
  required?: boolean;
  /** Receives the ids that tie the control to its label, hint and error. */
  children: (control: {
    id: string;
    'aria-describedby': string | undefined;
    'aria-invalid': boolean;
    'aria-required': boolean;
    className: string;
  }) => ReactNode;
}

export function Field({ label, hint, error, required = false, children }: FieldProps) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-semibold text-subtle text-xs">
        {label}
        {required && (
          <span aria-hidden="true" className="ml-0.5 text-danger-ink">
            *
          </span>
        )}
      </label>
      {children({
        id,
        'aria-describedby': describedBy || undefined,
        'aria-invalid': Boolean(error),
        'aria-required': required,
        className: cn(
          'block w-full rounded border border-line-input bg-input px-2 py-1.5 text-ink placeholder:text-subtlest focus-visible:outline-offset-0',
          error && 'border-danger',
        ),
      })}
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-subtlest text-xs">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1 text-danger-ink text-xs">
          {error}
        </p>
      )}
    </div>
  );
}

/** Native modal dialog: the browser supplies the focus trap, Escape and focus return. */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  busy,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      className="mx-auto mt-16 w-[min(25rem,calc(100vw-2rem))] rounded-xl bg-raised p-6 text-ink shadow-overlay"
    >
      <h2 id={titleId} className="text-xl leading-6">
        {title}
      </h2>
      <div className="mt-3">{children}</div>
      <div className="mt-6 flex justify-end gap-2">
        <Button appearance="subtle" onClick={() => ref.current?.close()}>
          Cancel
        </Button>
        <Button appearance="danger" disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
