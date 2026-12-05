export const CATEGORY_IDS = ['work', 'personal', 'study', 'health', 'shopping', 'others'] as const

export type CategoryId = (typeof CATEGORY_IDS)[number]
export type CategoryFilter = CategoryId | 'all'

export const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: 'work', label: 'Work' },
  { id: 'personal', label: 'Personal' },
  { id: 'study', label: 'Study' },
  { id: 'health', label: 'Health' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'others', label: 'Others' },
]

export function normalizeCategory(value: unknown): CategoryId {
  return typeof value === 'string' && (CATEGORY_IDS as readonly string[]).includes(value)
    ? (value as CategoryId)
    : 'others'
}

export function categoryLabel(id: CategoryFilter) {
  if (id === 'all') return 'All Categories'
  return CATEGORIES.find((category) => category.id === id)?.label || 'Others'
}

export function categoryVars(id: CategoryFilter) {
  if (id === 'all') {
    return {
      '--cat-color': 'var(--accent)',
      '--cat-soft': 'var(--accent-soft)',
    }
  }
  return {
    '--cat-color': `var(--cat-${id})`,
    '--cat-soft': `var(--cat-${id}-soft)`,
  }
}
