import type { Status } from '@/lib/api'

const labels: Record<Status, string> = { 'want-to-read': 'Want to Read' }

export function StatusLabel({ status }: { status: Status }) {
  return <p className="text-muted-foreground text-sm">{labels[status]}</p>
}
