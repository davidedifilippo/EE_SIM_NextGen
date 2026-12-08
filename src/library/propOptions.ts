import { PropDef } from '../model/types';

/** The options a choice offers with the properties a part has now: those of the value its options follow. */
export const optionsOf = (p: PropDef, props: Record<string, unknown>) => (p.optionsBy ? (p.optionsBy.options[String(props[p.optionsBy.prop])] ?? p.options) : p.options);

/**
 * The value a choice keeps once the property its options follow becomes next: the same where it is still
 * offered, else its fallback, else the first option.
 */
export function followingValue(p: PropDef, current: string, next: string): string {
  if (!p.optionsBy) return current;
  const offered = p.optionsBy.options[next] ?? [];
  if (offered.some((o) => o.value === current)) return current;
  if (offered.some((o) => o.value === p.optionsBy!.fallback)) return p.optionsBy.fallback;
  return offered[0]?.value ?? current;
}
