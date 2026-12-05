import { type CSSProperties, FormEvent, useState } from 'react'
import { CATEGORIES, categoryLabel, categoryVars, normalizeCategory, type CategoryId } from '../lib/categories'
import type { Task } from '../types'

interface TodoItemProps {
  task: Task
  canEdit: boolean
  showOwner?: boolean
  onToggle: (task: Task) => void
  onDelete: (task: Task) => void
  onUpdateDeadline: (task: Task, value: string) => void
  onUpdateCategory: (task: Task, value: CategoryId) => void
  onAddProgress: (task: Task, text: string) => void
}

function formatDateTime(value: string) {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export default function TodoItem({
  task,
  canEdit,
  showOwner,
  onToggle,
  onDelete,
  onUpdateDeadline,
  onUpdateCategory,
  onAddProgress,
}: TodoItemProps) {
  const [expanded, setExpanded] = useState(false)
  const [note, setNote] = useState('')

  const isOverdue =
    !!task.deadline && !task.completed && new Date(task.deadline).getTime() < Date.now()
  const category = normalizeCategory(task.category)

  function handleAddProgress(e: FormEvent) {
    e.preventDefault()
    const text = note.trim()
    if (!text) return
    onAddProgress(task, text)
    setNote('')
  }

  const ownerLabel = task.owner_name || task.owner_email || 'Member'

  return (
    <li className={`todo-item ${task.completed ? 'completed' : ''} ${expanded ? 'expanded' : ''}`}>
      <div className="todo-main">
        <input
          type="checkbox"
          className="todo-check"
          checked={task.completed}
          onChange={() => canEdit && onToggle(task)}
          disabled={!canEdit}
          aria-label={`Mark "${task.text}" ${task.completed ? 'incomplete' : 'complete'}`}
        />
        <div className="todo-content">
          <span className="todo-text">{task.text}</span>
          <div className="todo-meta">
            <span className="category-badge" style={categoryVars(category) as CSSProperties}>
              {categoryLabel(category)}
            </span>
            {showOwner && <span className="owner-badge">{ownerLabel}</span>}
            {task.deadline && (
              <span className={`deadline-badge ${isOverdue ? 'overdue' : ''}`}>
                Due: {formatDateTime(task.deadline)}
                {isOverdue ? ' (overdue)' : ''}
              </span>
            )}
            <span className="progress-count">
              {(task.progress_log?.length || 0)} update{(task.progress_log?.length || 0) === 1 ? '' : 's'}
            </span>
            {!canEdit && <span className="muted-inline">View only</span>}
          </div>
        </div>
        <div className="todo-actions">
          <button
            type="button"
            className="details-btn"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
          >
            {expanded ? 'Hide' : 'Details'}
          </button>
          {canEdit && task.completed && (
            <button
              type="button"
              className="reopen-btn"
              onClick={() => onToggle(task)}
              aria-label={`Reopen "${task.text}"`}
            >
              Reopen
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              className="delete-btn"
              onClick={() => onDelete(task)}
              aria-label={`Delete "${task.text}"`}
            >
              Delete
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div className="todo-details">
          <label className="field">
            <span className="field-label">Category</span>
            <select
              value={category}
              onChange={(e) => onUpdateCategory(task, normalizeCategory(e.target.value))}
              disabled={!canEdit}
              className="category-select"
              style={categoryVars(category) as CSSProperties}
            >
              {CATEGORIES.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span className="field-label">Deadline</span>
            <input
              type="datetime-local"
              value={task.deadline ? task.deadline.slice(0, 16) : ''}
              onChange={(e) => canEdit && onUpdateDeadline(task, e.target.value)}
              disabled={!canEdit}
            />
          </label>

          <div className="progress-section">
            <div className="field-label">Progress log</div>
            {canEdit && (
              <form className="progress-form" onSubmit={handleAddProgress}>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add an update (e.g. 50% done - finished part 1)"
                  aria-label="Progress update"
                />
                <button type="submit" className="small-btn">Add update</button>
              </form>
            )}
            {!task.progress_log || task.progress_log.length === 0 ? (
              <p className="muted">No updates yet.</p>
            ) : (
              <ul className="progress-log">
                {task.progress_log.map((entry) => (
                  <li key={entry.id}>
                    <div className="progress-text">{entry.text}</div>
                    <div className="progress-time">
                      {formatDateTime(entry.createdAt)}
                      {entry.authorEmail ? ` · ${entry.authorEmail}` : ''}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </li>
  )
}
