export interface User {
  id: string
  email: string
  passwordHash: string
}

interface Session {
  userId: string
  email: string
}

const USERS_KEY = 'todo-react.users.v1'
const SESSION_KEY = 'todo-react.session.v1'

function createId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
}

export async function hashPassword(password: string): Promise<string> {
  const data = new TextEncoder().encode(password)
  const hash = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export function getUsers(): User[] {
  try {
    const raw = localStorage.getItem(USERS_KEY)
    return raw ? (JSON.parse(raw) as User[]) : []
  } catch {
    return []
  }
}

function saveUsers(users: User[]) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users))
}

export function getSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    return raw ? (JSON.parse(raw) as Session) : null
  } catch {
    return null
  }
}

export function setSession(session: Session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session))
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY)
}

export async function signUp(
  email: string,
  password: string,
): Promise<{ ok: true; session: Session } | { ok: false; error: string }> {
  const normalized = email.trim().toLowerCase()
  if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    return { ok: false, error: 'Please enter a valid email address.' }
  }
  if (password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters.' }
  }
  const users = getUsers()
  if (users.some((u) => u.email === normalized)) {
    return { ok: false, error: 'An account with this email already exists.' }
  }
  const user: User = {
    id: createId(),
    email: normalized,
    passwordHash: await hashPassword(password),
  }
  users.push(user)
  saveUsers(users)
  const session = { userId: user.id, email: user.email }
  setSession(session)
  return { ok: true, session }
}

export async function logIn(
  email: string,
  password: string,
): Promise<{ ok: true; session: Session } | { ok: false; error: string }> {
  const normalized = email.trim().toLowerCase()
  const users = getUsers()
  const user = users.find((u) => u.email === normalized)
  if (!user) {
    return { ok: false, error: 'No account found for this email.' }
  }
  const passwordHash = await hashPassword(password)
  if (user.passwordHash !== passwordHash) {
    return { ok: false, error: 'Incorrect password.' }
  }
  const session = { userId: user.id, email: user.email }
  setSession(session)
  return { ok: true, session }
}

export function tasksKeyForUser(userId: string) {
  return `todo-react.tasks.v1.${userId}`
}
