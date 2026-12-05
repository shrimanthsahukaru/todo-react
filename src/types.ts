import type { CategoryId } from './lib/categories'

export type Filter = 'all' | 'pending' | 'overdue' | 'completed'

export interface ProgressEntry {
  id: string
  text: string
  createdAt: string
  authorEmail?: string
}

export interface Task {
  id: string
  user_id: string
  team_id: string | null
  text: string
  category: CategoryId
  completed: boolean
  deadline: string | null
  progress_log: ProgressEntry[]
  created_at?: string
  owner_email?: string
  owner_name?: string | null
}

export interface Profile {
  id: string
  email: string | null
  display_name: string | null
}

export interface Team {
  id: string
  name: string
  host_id: string
  created_at?: string
}

export interface TeamMember {
  id: string
  team_id: string
  user_id: string | null
  email: string
  role: 'host' | 'member'
  status: 'invited' | 'active'
  profile?: Profile | null
}

export type View =
  | { kind: 'personal' }
  | { kind: 'team'; teamId: string }
