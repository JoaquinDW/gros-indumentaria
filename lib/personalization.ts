export interface Personalization {
  name?: string
  number?: string
}

function clean(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

/**
 * Groups the per-unit personalizations of one purchase into cart lines: units
 * with the same name and number (blank ones included) become one line with
 * that quantity, in the order they were first entered.
 */
export function groupPersonalizations(
  rows: Personalization[],
  { name: useName, number: useNumber }: { name: boolean; number: boolean }
): Array<{ personalizationName?: string; personalizationNumber?: string; quantity: number }> {
  const groups = new Map<string, { personalizationName?: string; personalizationNumber?: string; quantity: number }>()
  for (const row of rows) {
    const personalizationName = useName ? clean(row.name) : undefined
    const personalizationNumber = useNumber ? clean(row.number) : undefined
    const key = JSON.stringify([personalizationName ?? null, personalizationNumber ?? null])
    const group = groups.get(key)
    if (group) group.quantity += 1
    else groups.set(key, { personalizationName, personalizationNumber, quantity: 1 })
  }
  return [...groups.values()]
}
