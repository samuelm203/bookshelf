import type { ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

/** What the end of a Reading Session is counted in. */
export type Unit = 'page' | 'percentage'

export function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && (
        <p id={`${id}-error`} className="problem">
          {error}
        </p>
      )}
    </div>
  )
}

type ReachedProps = {
  /** Start of the ids in this form. */
  id: string
  value: { reached: string; unit: Unit }
  error?: string
  autoFocus?: boolean
  disabled: boolean
  onChange: (changes: { reached: string; unit?: Unit }) => void
}

/** How far the Owner got, as a page or a percentage. */
export function ReachedField({ id, value: { reached, unit }, error, autoFocus, disabled, onChange }: ReachedProps) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-start gap-4">
      <Field id={`${id}-reached`} label={unit === 'page' ? 'Page reached' : 'Percent reached'} error={error}>
        <Input
          id={`${id}-reached`}
          type="number"
          inputMode="numeric"
          required
          autoFocus={autoFocus}
          min={0}
          step={1}
          value={reached}
          readOnly={disabled}
          onChange={(event) => onChange({ reached: event.target.value })}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-reached-error` : undefined}
        />
      </Field>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-unit`}>Counted in</Label>
        <NativeSelect
          id={`${id}-unit`}
          value={unit}
          disabled={disabled}
          // A number means something else in the other unit.
          onChange={(event) => onChange({ unit: event.target.value as Unit, reached: '' })}
        >
          <NativeSelectOption value="page">Pages</NativeSelectOption>
          <NativeSelectOption value="percentage">Percent</NativeSelectOption>
        </NativeSelect>
      </div>
    </div>
  )
}

type MinutesProps = { id: string; value: string; error?: string; disabled: boolean; onChange: (minutes: string) => void }

export function MinutesField({ id, value, error, disabled, onChange }: MinutesProps) {
  return (
    <Field id={`${id}-minutes`} label="Minutes read (optional)" error={error}>
      <Input
        id={`${id}-minutes`}
        type="number"
        inputMode="numeric"
        min={1}
        max={1440}
        step={1}
        value={value}
        readOnly={disabled}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-minutes-error` : undefined}
      />
    </Field>
  )
}
