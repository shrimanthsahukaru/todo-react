import { requireSupabase } from '../lib/supabase'

export default function Auth() {
  const configured = !!import.meta.env.VITE_SUPABASE_URL && !!import.meta.env.VITE_SUPABASE_ANON_KEY

  async function signInWithGoogle() {
    const supabase = requireSupabase()
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    })
  }

  return (
    <main className="app auth-layout">
      <div className="card auth-card">
        <header className="header">
          <h1>To-Do & Teams</h1>
          <p className="subtitle">
            Sign in with Google to manage personal tasks and collaborate with your team.
          </p>
        </header>

        {!configured ? (
          <div className="auth-form">
            <div className="auth-error" role="alert">
              Supabase is not configured. Copy <code>.env.example</code> to <code>.env</code> and set
              <code> VITE_SUPABASE_URL</code> and <code> VITE_SUPABASE_ANON_KEY</code>, then restart the dev server.
            </div>
            <p className="muted">
              You also need to run <code>supabase/schema.sql</code> in your Supabase project and enable the Google auth provider.
            </p>
          </div>
        ) : (
          <div className="auth-form">
            <button type="button" className="add-btn auth-submit" onClick={signInWithGoogle}>
              Continue with Google
            </button>
            <p className="auth-note">
              The team host should sign in with Google and can invite members by their email addresses.
            </p>
          </div>
        )}
      </div>
    </main>
  )
}
