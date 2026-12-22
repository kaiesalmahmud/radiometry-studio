/** Settings of a tool: their limits, their controls and how they are written in the address. */

export interface RangeSetting { kind: 'range'; label: string; value: number; min: number; max: number; step: number; unit: string; hint?: string }
export interface ChoiceSetting { kind: 'choice'; label: string; value: number; options: readonly string[]; hint?: string }
export interface FlagSetting { kind: 'flag'; label: string; value: boolean; hint?: string }
/** Free text such as a parts list. `valid` rejects anything the tool cannot read. */
export interface TextSetting { kind: 'text'; label: string; value: string; valid: (text: string) => boolean }
export type Setting = RangeSetting | ChoiceSetting | FlagSetting | TextSetting;
export type Schema = Record<string, Setting>;
export type Values<S extends Schema> = {
  [K in keyof S]: S[K] extends FlagSetting ? boolean : S[K] extends TextSetting ? string : number;
};

export const slider = (label: string, value: number, min: number, max: number, step: number, unit = '', hint?: string): RangeSetting =>
  ({ kind: 'range', label, value, min, max, step, unit, hint });
export const choice = (label: string, value: number, options: readonly string[], hint?: string): ChoiceSetting =>
  ({ kind: 'choice', label, value, options, hint });
export const flag = (label: string, value: boolean, hint?: string): FlagSetting => ({ kind: 'flag', label, value, hint });
export const text = (label: string, value: string, valid: (t: string) => boolean): TextSetting => ({ kind: 'text', label, value, valid });

export const defaultsOf = <S extends Schema>(schema: S) =>
  Object.fromEntries(Object.entries(schema).map(([k, s]) => [k, s.value])) as Values<S>;

/** Read settings from an address. Anything missing, malformed or out of range falls back to the default. */
export function decode<S extends Schema>(schema: S, query: URLSearchParams): Values<S> {
  const out: Record<string, number | boolean | string> = {};
  for (const [k, s] of Object.entries(schema)) {
    const raw = query.get(k);
    out[k] = s.value;
    if (raw === null) continue;
    if (s.kind === 'flag') {
      if (raw === '1' || raw === '0') out[k] = raw === '1';
    } else if (s.kind === 'text') {
      if (s.valid(raw)) out[k] = raw;
    } else {
      const v = raw.trim() ? Number(raw) : NaN;
      if (s.kind === 'choice') {
        if (Number.isInteger(v) && v >= 0 && v < s.options.length) out[k] = v;
      } else if (v >= s.min && v <= s.max) out[k] = v;
    }
  }
  return out as Values<S>;
}

/** Only settings that differ from their default are written, so links stay short. */
export function encode<S extends Schema>(schema: S, values: Values<S>): URLSearchParams {
  const q = new URLSearchParams();
  for (const [k, s] of Object.entries(schema)) {
    const v = values[k as keyof S];
    if (v !== s.value) q.set(k, typeof v === 'boolean' ? (v ? '1' : '0') : String(v));
  }
  return q;
}
