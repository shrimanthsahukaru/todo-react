import { FormEvent, useState } from 'react'
import ThemeToggle from './ThemeToggle'
import { requireSupabase, supabase } from '../lib/supabase'

type AuthMode = 'login' | 'signup' | 'reset'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function isStrongPassword(password: string) {
  return (
    password.length >= 8 &&
    /[a-z]/.test(password) &&
    /[A-Z]/.test(password) &&
    /\d/.test(password)
  )
}

function friendlyError(message: string) {
  if (message.toLowerCase().includes('invalid login credentials')) {
    return 'Email or password is incorrect.'
  }
  if (message.toLowerCase().includes('already registered')) {
    return 'An account with this email already exists. Try signing in instead.'
  }
  if (message.toLowerCase().includes('email not confirmed')) {
    return 'Please confirm your email address before signing in.'
  }
  return message
}

export default function Auth() {
  const configured = !!supabase
  const [mode, setMode] = useState<AuthMode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  function switchMode(next: AuthMode) {
    setMode(next)
    setError('')
    setSuccess('')
    setPassword('')
    setConfirmPassword('')
  }

  async function handleGoogle() {
    setError('')
    setSuccess('')
    setLoading(true)
    try {
      const sb = requireSupabase()
      const { error } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      })
      if (error) setError(friendlyError(error.message))
    } catch (e: any) {
      setError(e.message || 'Unable to start Google sign-in.')
    } finally {
      setLoading(false)
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    setSuccess('')

    const normalizedEmail = email.trim().toLowerCase()

    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setError('Enter a valid email address.')
      return
    }

    if (mode === 'reset') {
      setLoading(true)
      try {
        const sb = requireSupabase()
        const { error } = await sb.auth.resetPasswordForEmail(normalizedEmail, {
          redirectTo: window.location.origin,
        })
        if (error) setError(friendlyError(error.message))
        else setSuccess('Password reset link sent. Check your email and follow the link.')
      } catch (err: any) {
        setError(err.message || 'Unable to send password reset email.')
      } finally {
        setLoading(false)
      }
      return
    }

    if (!password) {
      setError('Password is required.')
      return
    }

    if (mode === 'login') {
      setLoading(true)
      try {
        const sb = requireSupabase()
        const { error } = await sb.auth.signInWithPassword({
          email: normalizedEmail,
          password,
        })
        if (error) setError(friendlyError(error.message))
        else setSuccess('Signed in successfully.')
      } catch (err: any) {
        setError(err.message || 'Unable to sign in.')
      } finally {
        setLoading(false)
      }
      return
    }

    if (!isStrongPassword(password)) {
      setError('Password must be at least 8 characters and include uppercase, lowercase, and a number.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setLoading(true)
    try {
      const sb = requireSupabase()
      const { data, error } = await sb.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          emailRedirectTo: window.location.origin,
        },
      })
      if (error) {
        setError(friendlyError(error.message))
      } else if (data.session) {
        setSuccess('Account created. You are signed in.')
      } else {
        setSuccess('Account created. Check your email to confirm, then sign in.')
      }
      setPassword('')
      setConfirmPassword('')
    } catch (err: any) {
      setError(err.message || 'Unable to create account.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="app auth-layout">
      <div className="card auth-card">
        <header className="header header-row">
          <div>
            <h1>To-Do & Teams</h1>
            <p className="subtitle">
              Sign in to manage personal tasks and collaborate with your team.
            </p>
          </div>
          <ThemeToggle />
        </header>

        {!configured ? (
          <div className="auth-form">
            <div className="auth-error" role="alert">
              Supabase is not configured. Copy <code>.env.example</code> to <code>.env</code> and set{' '}
              <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, then restart the dev server.
            </div>
            <p className="muted">
              You also need to run <code>supabase/schema.sql</code> in your Supabase project, and enable the Google and Email auth providers.
            </p>
          </div>
        ) : (
          <div className="auth-form">
            <button
              type="button"
              className="google-btn"
              onClick={handleGoogle}
              disabled={loading}
            >
              <span className="google-mark" aria-hidden="true">G</span>
              {loading ? 'Opening Google…' : 'Continue with Google'}
            </button>

            <div className="auth-divider" aria-hidden="true">
              <span>or</span>
            </div>

            <div className="auth-tabs" role="tablist" aria-label="Email authentication">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
                onClick={() => switchMode('login')}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                className={`auth-tab ${mode === 'signup' ? 'active' : ''}`}
                onClick={() => switchMode('signup')}
              >
                Sign up
              </button>
            </div>

            <form className="auth-email-form" onSubmit={handleSubmit}>
              <label className="field">
                <span className="field-label">Email address</span>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  placeholder="you@example.com"
                  required
                />
              </label>

              {mode !== 'reset' && (
                <label className="field">
                  <span className="field-label">Password</span>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    placeholder="••••••••"
                    required={mode === 'login'}
                    minLength={mode === 'signup' ? 8 : undefined}
                  />
                  {mode === 'signup' && (
                    <span className="password-hint">
                      Use 8+ characters with uppercase, lowercase, and a number.
                    </span>
                  )}
                </label>
              )}

              {mode === 'signup' && (
                <label className="field">
                  <span className="field-label">Confirm password</span>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="••••••••"
                    required
                    minLength={8}
                  />
                </label>
              )}

              {mode === 'login' && (
                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => switchMode('reset')}
                >
                  Forgot password?
                </button>
              )}

              {mode === 'reset' && (
                <p className="muted">
                  We’ll email you a secure link to reset your password.
                </p>
              )}

              {error && <div className="auth-error" role="alert">{error}</div>}
              {success && <div className="auth-success" role="status">{success}</div>}

              <button type="submit" className="add-btn auth-submit" disabled={loading}>
                {loading
                  ? mode === 'signup'
                    ? 'Creating account…'
                    : mode === 'reset'
                      ? 'Sending link…'
                      : 'Signing in…'
                  : mode === 'signup'
                    ? 'Create account'
                    : mode === 'reset'
                      ? 'Send reset link'
                      : 'Sign in'}
              </button>

              {mode === 'reset' && (
                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => switchMode('login')}
                >
                  Back to sign in
                </button>
              )}
            </form>

            {mode !== 'reset' && (
              <p className="auth-switch">
                {mode === 'login' ? 'New here?' : 'Already have an account?'}{' '}
                <button
                  type="button"
                  className="auth-link-btn"
                  onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}
                >
                  {mode === 'login' ? 'Create an account' : 'Sign in instead'}
                </button>
              </p>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
