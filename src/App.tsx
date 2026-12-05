import { type CSSProperties, FormEvent, useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import './App.css'
import Auth from './components/Auth'
import TodoItem from './components/TodoItem'
import ThemeToggle from './components/ThemeToggle'
import {
  CATEGORIES,
  categoryLabel,
  categoryVars,
  normalizeCategory,
  type CategoryFilter,
  type CategoryId,
} from './lib/categories'
import { requireSupabase, supabase } from './lib/supabase'
import type { Filter, ProgressEntry, Task, Team, TeamMember, View } from './types'

function createId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [tasks, setTasks] = useState<Task[]>([])
  const [teams, setTeams] = useState<Team[]>([])
  const [membersByTeam, setMembersByTeam] = useState<Record<string, TeamMember[]>>({})
  const [profilesById, setProfilesById] = useState<Record<string, { email: string | null; display_name: string | null }>>({})
  const [view, setView] = useState<View>({ kind: 'personal' })
  const [filter, setFilter] = useState<Filter>('all')
  const [input, setInput] = useState('')
  const [deadline, setDeadline] = useState('')
  const [category, setCategory] = useState<CategoryId>('others')
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all')
  const [teamName, setTeamName] = useState('')
  const [inviteEmail, setInviteEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true)
      return
    }
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setAuthReady(true)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  async function refreshAll(userId: string) {
    const sb = requireSupabase()
    setLoading(true)
    setError(null)
    try {
      const [teamsRes, membershipsRes, tasksRes, profilesRes] = await Promise.all([
        sb.from('teams').select('*').order('created_at', { ascending: true }),
        sb.from('team_members').select('*'),
        sb.from('tasks').select('*').order('created_at', { ascending: false }),
        sb.from('profiles').select('id,email,display_name'),
      ])
      if (teamsRes.error) throw teamsRes.error
      if (membershipsRes.error) throw membershipsRes.error
      if (tasksRes.error) throw tasksRes.error
      if (profilesRes.error) throw profilesRes.error

      const profMap: Record<string, { email: string | null; display_name: string | null }> = {}
      for (const p of profilesRes.data || []) profMap[p.id] = { email: p.email, display_name: p.display_name }
      setProfilesById(profMap)

      const tms = (teamsRes.data || []) as Team[]
      const mbs = (membershipsRes.data || []) as TeamMember[]
      const byTeam: Record<string, TeamMember[]> = {}
      for (const m of mbs) {
        byTeam[m.team_id] = byTeam[m.team_id] || []
        byTeam[m.team_id].push(m)
      }
      setTeams(tms)
      setMembersByTeam(byTeam)
      const mappedTasks = ((tasksRes.data || []) as any[]).map((t) => ({
        ...t,
        category: normalizeCategory(t.category),
        progress_log: Array.isArray(t.progress_log) ? t.progress_log : [],
        owner_email: profMap[t.user_id]?.email ?? undefined,
        owner_name: profMap[t.user_id]?.display_name ?? undefined,
      })) as Task[]
      setTasks(mappedTasks)

      // if current view points to missing team, reset
      setView((v) => {
        if (v.kind === 'team' && !tms.some((t) => t.id === v.teamId)) return { kind: 'personal' }
        return v
      })
    } catch (e: any) {
      setError(e.message || 'Failed to load data')
    } finally {
      setLoading(false)
    }
    void userId
  }

  useEffect(() => {
    if (session?.user?.id) {
      refreshAll(session.user.id)
    } else {
      setTasks([])
      setTeams([])
      setMembersByTeam({})
      setProfilesById({})
      setView({ kind: 'personal' })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id])

  useEffect(() => {
    if (!supabase || !session?.user?.id) return
    const sb = supabase
    const userId = session.user.id
    const channel = sb
      .channel(`workspace-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, () => {
        refreshAll(userId)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'teams' }, () => {
        refreshAll(userId)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'team_members' }, () => {
        refreshAll(userId)
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => {
        refreshAll(userId)
      })
      .subscribe()

    return () => {
      sb.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id])

  const activeTeam = view.kind === 'team' ? teams.find((t) => t.id === view.teamId) || null : null
  const activeMembers = view.kind === 'team' ? membersByTeam[view.teamId] || [] : []
  const isHost = !!(activeTeam && session?.user?.id === activeTeam.host_id)

  const scopedTasks = useMemo(() => {
    if (!session?.user?.id) return []
    if (view.kind === 'personal') {
      return tasks.filter((t) => t.team_id === null && t.user_id === session.user.id)
    }
    return tasks.filter((t) => t.team_id === view.teamId)
  }, [tasks, view, session?.user?.id])

  const categoryScopedTasks = useMemo(
    () =>
      categoryFilter === 'all'
        ? scopedTasks
        : scopedTasks.filter((t) => t.category === categoryFilter),
    [scopedTasks, categoryFilter],
  )

  const visibleTasks = useMemo(() => {
    const now = Date.now()
    const isOverdue = (t: Task) =>
      !t.completed && !!t.deadline && new Date(t.deadline).getTime() < now
    if (filter === 'pending') return categoryScopedTasks.filter((t) => !t.completed && !isOverdue(t))
    if (filter === 'overdue') return categoryScopedTasks.filter(isOverdue)
    if (filter === 'completed') return categoryScopedTasks.filter((t) => t.completed)
    return categoryScopedTasks
  }, [categoryScopedTasks, filter])

  const remaining = categoryScopedTasks.filter((t) => !t.completed).length
  const hasCompleted = categoryScopedTasks.some((t) => t.completed)
  const filterCounts = useMemo(() => {
    const now = Date.now()
    const isOverdue = (t: Task) =>
      !t.completed && !!t.deadline && new Date(t.deadline).getTime() < now
    return {
      all: categoryScopedTasks.length,
      pending: categoryScopedTasks.filter((t) => !t.completed && !isOverdue(t)).length,
      overdue: categoryScopedTasks.filter(isOverdue).length,
      completed: categoryScopedTasks.filter((t) => t.completed).length,
    } as Record<Filter, number>
  }, [categoryScopedTasks])

  const categoryCounts = useMemo(() => {
    const counts = Object.fromEntries([
      ['all', scopedTasks.length],
      ...CATEGORIES.map((category) => [category.id, 0]),
    ]) as Record<CategoryFilter, number>
    for (const task of scopedTasks) counts[task.category] += 1
    return counts
  }, [scopedTasks])

  async function signOut() {
    if (!supabase) return
    await supabase.auth.signOut()
  }

  async function handleCreateTeam(e: FormEvent) {
    e.preventDefault()
    if (!session?.user?.id) return
    const name = teamName.trim()
    if (!name) return
    const sb = requireSupabase()
    setError(null)
    const { data: team, error: terr } = await sb
      .from('teams')
      .insert({ name, host_id: session.user.id })
      .select('*')
      .single()
    if (terr) { setError(terr.message); return }
    // add host as active member
    const { error: merr } = await sb.from('team_members').insert({
      team_id: team.id,
      user_id: session.user.id,
      email: session.user.email || '',
      role: 'host',
      status: 'active',
    })
    if (merr) { setError(merr.message); return }
    setTeamName('')
    await refreshAll(session.user.id)
    setView({ kind: 'team', teamId: team.id })
  }

  async function handleInvite(e: FormEvent) {
    e.preventDefault()
    if (!activeTeam || !session?.user?.id) return
    const email = inviteEmail.trim().toLowerCase()
    if (!email) return
    const sb = requireSupabase()
    setError(null)
    const { error: ierr } = await sb.from('team_members').insert({
      team_id: activeTeam.id,
      email,
      role: 'member',
      status: 'invited',
    })
    if (ierr) { setError(ierr.message); return }
    setInviteEmail('')
    await refreshAll(session.user.id)
  }

  async function handleAddTask(e: FormEvent) {
    e.preventDefault()
    if (!session?.user?.id) return
    const text = input.trim()
    if (!text) return
    const sb = requireSupabase()
    setError(null)
    const payload = {
      user_id: session.user.id,
      team_id: view.kind === 'team' ? view.teamId : null,
      text,
      category,
      completed: false,
      deadline: deadline ? new Date(deadline).toISOString() : null,
      progress_log: [],
    }
    const { error: insErr } = await sb.from('tasks').insert(payload)
    if (insErr) { setError(insErr.message); return }
    setInput('')
    setDeadline('')
    setCategory('others')
    await refreshAll(session.user.id)
  }

  async function toggleTask(task: Task) {
    const sb = requireSupabase()
    const { error } = await sb.from('tasks').update({ completed: !task.completed }).eq('id', task.id)
    if (error) setError(error.message)
    else if (session?.user?.id) await refreshAll(session.user.id)
  }

  async function deleteTask(task: Task) {
    const sb = requireSupabase()
    const { error } = await sb.from('tasks').delete().eq('id', task.id)
    if (error) setError(error.message)
    else if (session?.user?.id) await refreshAll(session.user.id)
  }

  async function updateDeadline(task: Task, value: string) {
    const sb = requireSupabase()
    const { error } = await sb
      .from('tasks')
      .update({ deadline: value ? new Date(value).toISOString() : null })
      .eq('id', task.id)
    if (error) setError(error.message)
    else if (session?.user?.id) await refreshAll(session.user.id)
  }

  async function updateCategory(task: Task, value: CategoryId) {
    const sb = requireSupabase()
    const { error } = await sb.from('tasks').update({ category: value }).eq('id', task.id)
    if (error) setError(error.message)
    else if (session?.user?.id) await refreshAll(session.user.id)
  }

  async function addProgress(task: Task, text: string) {
    const sb = requireSupabase()
    const entry: ProgressEntry = {
      id: createId(),
      text,
      createdAt: new Date().toISOString(),
      authorEmail: session?.user?.email || undefined,
    }
    const next = [entry, ...(task.progress_log || [])]
    const { error } = await sb.from('tasks').update({ progress_log: next }).eq('id', task.id)
    if (error) setError(error.message)
    else if (session?.user?.id) await refreshAll(session.user.id)
  }

  async function clearCompleted() {
    if (!session?.user?.id) return
    const completedIds = scopedTasks.filter((t) => t.completed && t.user_id === session.user.id).map((t) => t.id)
    if (completedIds.length === 0) return
    const sb = requireSupabase()
    const { error } = await sb.from('tasks').delete().in('id', completedIds)
    if (error) setError(error.message)
    else await refreshAll(session.user.id)
  }

  if (!authReady) {
    return <main className="app"><div className="card"><div className="empty">Loading…</div></div></main>
  }

  if (!session) {
    return <Auth />
  }

  return (
    <main className="app app-shell">
      <aside className="sidebar card">
        <div className="sidebar-header">
          <div className="sidebar-title">Workspace</div>
          <div className="sidebar-user">{session.user.email}</div>
          <button type="button" className="logout-btn" onClick={signOut}>Log out</button>
        </div>

        <nav className="nav">
          <button
            type="button"
            className={`nav-item ${view.kind === 'personal' ? 'active' : ''}`}
            onClick={() => setView({ kind: 'personal' })}
          >
            My Tasks
          </button>
          <div className="nav-section">Teams</div>
          {teams.length === 0 && <div className="muted nav-empty">No teams yet</div>}
          {teams.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`nav-item ${view.kind === 'team' && view.teamId === t.id ? 'active' : ''}`}
              onClick={() => setView({ kind: 'team', teamId: t.id })}
            >
              {t.name}
            </button>
          ))}
        </nav>

        <form className="team-create" onSubmit={handleCreateTeam}>
          <div className="field-label">Create a team</div>
          <input
            type="text"
            value={teamName}
            onChange={(e) => setTeamName(e.target.value)}
            placeholder="Team name"
            aria-label="Team name"
          />
          <button type="submit" className="small-btn">Create</button>
        </form>
      </aside>

      <section className="content card">
        <header className="header header-row">
          <div>
            <h1>{view.kind === 'personal' ? 'My Tasks' : activeTeam?.name || 'Team Tasks'}</h1>
            <p className="subtitle">
              {view.kind === 'personal'
                ? 'Personal tasks visible only to you.'
                : `Team tasks visible to all members.${isHost ? ' You are the host.' : ''}`}
            </p>
          </div>
          <ThemeToggle />
        </header>

        {error && <div className="auth-error banner-error" role="alert">{error}</div>}
        {loading && <div className="muted" style={{ padding: '0 24px 8px' }}>Syncing…</div>}

        {view.kind === 'team' && activeTeam && (
          <div className="team-panel">
            <div className="team-panel-head">
              <div>
                <div className="field-label">Members</div>
                <p className="muted team-panel-copy">
                  {isHost
                    ? 'Invite teammates by email. They’ll get access after signing in with the same Google email.'
                    : 'You can view team tasks and monitor progress. Only task owners or the host can edit a task.'}
                </p>
              </div>
            </div>
            <ul className="member-list">
              {activeMembers.map((m) => {
                const label = profilesById[m.user_id || '']?.email || m.email
                const isYou = m.user_id === session.user.id
                return (
                  <li key={m.id}>
                    <span>{label}{isYou ? ' (you)' : ''}</span>
                    <span className="member-meta">{m.role}{m.status !== 'active' ? ` · ${m.status}` : ''}</span>
                  </li>
                )
              })}
            </ul>
            {isHost && (
              <form className="invite-form" onSubmit={handleInvite}>
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="Invite member by email"
                  aria-label="Invite member email"
                />
                <button type="submit" className="small-btn">Invite</button>
              </form>
            )}
          </div>
        )}

        <form className="composer" onSubmit={handleAddTask}>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={view.kind === 'personal' ? 'Add a personal task…' : 'Add a team task…'}
            aria-label="New task"
            autoComplete="off"
            className="task-input"
          />
          <select
            value={category}
            onChange={(e) => setCategory(normalizeCategory(e.target.value))}
            aria-label="Category"
            className="category-select"
            style={categoryVars(category) as CSSProperties}
          >
            {CATEGORIES.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          <input
            type="datetime-local"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            aria-label="Deadline (optional)"
            className="deadline-input"
          />
          <button type="submit" className="add-btn" disabled={!input.trim()}>Add task</button>
        </form>

        <div className="toolbar">
          <div className="toolbar-main">
            <div className="filters" role="group" aria-label="Filter tasks by status">
              {(['all', 'pending', 'overdue', 'completed'] as Filter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`filter-btn ${filter === f ? 'active' : ''}`}
                  onClick={() => setFilter(f)}
                >
                  <span>{f[0].toUpperCase() + f.slice(1)}</span>
                  <span className="filter-count">{filterCounts[f]}</span>
                </button>
              ))}
            </div>
            <div className="count">{remaining} {remaining === 1 ? 'item' : 'items'} left</div>
          </div>

          <div className="category-filter-row">
            <div className="field-label category-filter-label">Category</div>
            <div className="category-filters" role="group" aria-label="Filter tasks by category">
              {(['all', ...CATEGORIES.map((c) => c.id)] as CategoryFilter[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`category-filter-btn ${categoryFilter === value ? 'active' : ''}`}
                  style={categoryVars(value) as CSSProperties}
                  aria-pressed={categoryFilter === value}
                  onClick={() => setCategoryFilter(value)}
                >
                  {value !== 'all' && <span className="category-dot" aria-hidden="true" />}
                  <span>{categoryLabel(value)}</span>
                  <span className="filter-count">{categoryCounts[value]}</span>
                </button>
              ))}
            </div>
            {categoryFilter !== 'all' && (
              <button
                type="button"
                className="clear-filter-btn"
                onClick={() => setCategoryFilter('all')}
              >
                Clear category filter
              </button>
            )}
          </div>
        </div>

        {visibleTasks.length === 0 ? (
          <div className="empty">
            <div className="empty-title">
              {scopedTasks.length === 0
                ? view.kind === 'personal'
                  ? 'No personal tasks yet'
                  : 'No team tasks yet'
                : categoryFilter !== 'all'
                  ? `No ${categoryLabel(categoryFilter).toLowerCase()} tasks`
                  : `No ${filter} tasks`}
            </div>
            <p className="empty-text">
              {scopedTasks.length === 0
                ? view.kind === 'personal'
                  ? 'Add your first task above to start organizing your work.'
                  : 'Create a team task above so everyone in the team can track progress.'
                : categoryFilter !== 'all'
                  ? `No tasks match ${categoryLabel(categoryFilter)}${filter !== 'all' ? ` in ${filter}` : ''}. Try another category or clear the filter.`
                  : 'Try a different filter or add a new task.'}
            </p>
          </div>
        ) : (
          <ul className="todo-list" aria-live="polite">
            {visibleTasks.map((task) => {
              const canEdit = task.user_id === session.user.id || isHost
              return (
                <TodoItem
                  key={task.id}
                  task={task}
                  canEdit={canEdit}
                  showOwner={view.kind === 'team'}
                  onToggle={toggleTask}
                  onDelete={deleteTask}
                  onUpdateDeadline={updateDeadline}
                  onUpdateCategory={updateCategory}
                  onAddProgress={addProgress}
                />
              )
            })}
          </ul>
        )}

        <footer className="footer">
          <button type="button" className="clear-btn" onClick={clearCompleted} disabled={!hasCompleted}>
            Clear my completed
          </button>
        </footer>
      </section>
    </main>
  )
}
