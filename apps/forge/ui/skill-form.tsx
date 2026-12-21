import { type SkillContract, type SkillRecord, skillContractSchema } from '@taughtly/skill-schema';
import { Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useRef, useState } from 'react';
import { messageOf, registry } from './api.js';
import { Button, Field, Message } from './components.js';

interface InputDraft {
  key: number;
  title: string;
  type: 'string' | 'integer' | 'number' | 'boolean' | 'date';
  required: boolean;
}

const typeLabels: Record<InputDraft['type'], string> = {
  string: 'Text',
  integer: 'Whole number',
  number: 'Number',
  date: 'Date',
  boolean: 'Yes or no',
};

const effectLabels: Record<SkillContract['effect'], string> = {
  read_only: 'Only reads information',
  bounded_write: 'Makes a small, reversible change',
  consequential_write: 'Makes an important change',
};

/** Turns a label such as "Order ID" into the key an agent fills in, such as "order_id". */
function toInputName(title: string): string {
  return title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[^a-z]+|_+$/g, '')
    .slice(0, 40);
}

type Errors = Record<string, string>;

function buildContract(
  name: string,
  intent: string,
  effect: SkillContract['effect'],
  inputs: InputDraft[],
): { contract: SkillContract } | { errors: Errors } {
  const errors: Errors = {};
  if (name.trim().length < 3) errors.name = 'Enter a name with at least 3 characters.';
  if (intent.trim().length < 10) errors.intent = 'Describe the purpose in at least 10 characters.';
  const names = new Set<string>();
  for (const { key, title } of inputs) {
    const inputName = toInputName(title);
    if (!inputName) errors[`input-${key}`] = 'Enter a label that contains a letter from A to Z.';
    else if (names.has(inputName)) errors[`input-${key}`] = 'Use a different label for each input.';
    names.add(inputName);
  }
  if (Object.keys(errors).length > 0) return { errors };
  const parsed = skillContractSchema.safeParse({
    schema_version: '1',
    name,
    intent,
    effect,
    input_schema: {
      type: 'object',
      additionalProperties: false,
      required: inputs.filter(({ required }) => required).map(({ title }) => toInputName(title)),
      properties: Object.fromEntries(
        inputs.map(({ title, type }) => [
          toInputName(title),
          type === 'date' ? { type: 'string', format: 'date', title } : { type, title },
        ]),
      ),
    },
  });
  return parsed.success
    ? { contract: parsed.data }
    : { errors: { form: parsed.error.issues.map(({ message }) => message).join('. ') } };
}

export function SkillForm({
  onSaved,
  onCancel,
}: {
  onSaved: (skill: SkillRecord) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [intent, setIntent] = useState('');
  const [effect, setEffect] = useState<SkillContract['effect']>('read_only');
  const [inputs, setInputs] = useState<InputDraft[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const nextKey = useRef(0);
  const formRef = useRef<HTMLFormElement>(null);

  const changeInput = (key: number, change: Partial<InputDraft>) =>
    setInputs((all) => all.map((input) => (input.key === key ? { ...input, ...change } : input)));

  function addInput() {
    const key = nextKey.current++;
    setInputs((all) => [...all, { key, title: '', type: 'string', required: true }]);
    // The new row exists after the next render.
    requestAnimationFrame(() =>
      formRef.current?.querySelector<HTMLElement>(`[data-input-key="${key}"] input`)?.focus(),
    );
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const built = buildContract(name, intent, effect, inputs);
    if ('errors' in built) {
      setErrors(built.errors);
      // The invalid marks appear after this render, so focus the first one in the next frame.
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      onSaved(await registry.create(built.contract));
    } catch (error) {
      setErrors({ form: messageOf(error) });
      setSaving(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={save} noValidate className="max-w-2xl">
      <h1 className="text-2xl leading-7">Create skill</h1>
      <p className="mt-2 text-subtle">
        The skill is saved as a draft that only you can see. Agents acting for you can find it right
        away, but it can’t run until it has steps and a passed test.
      </p>

      <div className="mt-6 space-y-5">
        <Field
          label="Name"
          required
          hint="Start with a verb, such as “Check supplier order status”."
          error={errors.name}
        >
          {(control) => (
            <input
              {...control}
              value={name}
              maxLength={80}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </Field>
        <Field
          label="Purpose"
          required
          hint="Say when to use the skill and what it returns. Agents match requests against this text."
          error={errors.intent}
        >
          {(control) => (
            <textarea
              {...control}
              rows={3}
              value={intent}
              maxLength={500}
              onChange={(event) => setIntent(event.target.value)}
            />
          )}
        </Field>
        <Field label="Effect" hint="What the skill does to the systems it works in.">
          {(control) => (
            <select
              {...control}
              value={effect}
              onChange={(event) => setEffect(event.target.value as SkillContract['effect'])}
            >
              {Object.entries(effectLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <h2 className="mt-8 text-base leading-5">Inputs</h2>
      <p className="mt-1 text-subtle">Values that change each time, such as an order number.</p>
      {inputs.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
          {inputs.map(({ key, title, type, required }, index) => (
            <li key={key} data-input-key={key} className="flex flex-wrap items-start gap-4 p-4">
              <div className="min-w-48 flex-1">
                <Field label="Label" required error={errors[`input-${key}`]}>
                  {(control) => (
                    <input
                      {...control}
                      value={title}
                      maxLength={60}
                      onChange={(event) => changeInput(key, { title: event.target.value })}
                    />
                  )}
                </Field>
              </div>
              <div className="w-40">
                <Field label="Type">
                  {(control) => (
                    <select
                      {...control}
                      value={type}
                      onChange={(event) =>
                        changeInput(key, { type: event.target.value as InputDraft['type'] })
                      }
                    >
                      {Object.entries(typeLabels).map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              </div>
              <label className="mt-5 flex h-8 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-brand"
                  checked={required}
                  onChange={(event) => changeInput(key, { required: event.target.checked })}
                />
                Required
              </label>
              <Button
                appearance="subtle"
                className="mt-5 w-8 px-0"
                aria-label={`Remove input ${title || index + 1}`}
                onClick={() => setInputs((all) => all.filter((input) => input.key !== key))}
              >
                <Trash2 aria-hidden="true" size={16} />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button
        className="mt-3"
        disabled={inputs.length >= 20}
        onClick={addInput}
      >
        <Plus aria-hidden="true" size={16} />
        Add input
      </Button>

      {errors.form && (
        <div className="mt-6">
          <Message title="The skill wasn’t saved">{errors.form}</Message>
        </div>
      )}
      <div className="mt-8 flex gap-2">
        <Button type="submit" appearance="primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save draft'}
        </Button>
        <Button appearance="subtle" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
