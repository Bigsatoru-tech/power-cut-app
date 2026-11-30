import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabaseClient'
import { AuthContext } from './authContext'
import { getLevelInfo } from '../data/currentUser'

async function fetchProfile(userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, full_name, phone, area, xp, role, is_moderator')
    .eq('id', userId)
    .single()
  if (error || !data) {
    console.error('Profile load failed:', error)
    return null
  }
  return {
    id: data.id,
    username: data.username,
    name: data.full_name || data.username,
    phone: data.phone,
    area: data.area,
    xp: data.xp,
    role: data.role,
    isModerator: !!data.is_moderator,
    level: getLevelInfo(data.xp).level,
  }
}

export default function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [checking, setChecking] = useState(true)
  const [loadedFor, setLoadedFor] = useState(null)

  useEffect(() => {
    let active = true

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setChecking(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
      if (!newSession) {
        setProfile(null)
        setLoadedFor(null)
        setChecking(false)
      }
    })

    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [])

  const userId = session?.user?.id

  useEffect(() => {
    if (!userId) return
    let active = true
    fetchProfile(userId).then((p) => {
      if (!active) return
      setProfile(p)
      setLoadedFor(userId)
    })
    return () => {
      active = false
    }
  }, [userId])

  // still loading until the signed-in user's profile has arrived
  const loading = checking || (!!userId && loadedFor !== userId)

  const refreshProfile = useCallback(async () => {
    if (!userId) return
    setProfile(await fetchProfile(userId))
  }, [userId])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    localStorage.removeItem('adminLoggedIn')
  }, [])

  // ignore a profile that belongs to a previous user
  const currentProfile = profile && profile.id === userId ? profile : null

  const value = useMemo(
    () => ({ session, profile: currentProfile, loading, refreshProfile, signOut }),
    [session, currentProfile, loading, refreshProfile, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}