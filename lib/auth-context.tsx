"use client"

import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import { supabase } from "@/lib/supabase"
import { User, UserType, SubscriptionTier, AuthState } from "./types"

export interface UserProfile {
  user_id: string
  name: string
  email: string
  role: "lead" | "developer" | "designer" | "researcher" | "admin"
  skills: string[]
  online_status: boolean
  availability: "available" | "busy" | "offline"
  timezone?: string
  github_username?: string
  hours_worked?: number
  tasks_completed?: number
  created_at?: Date
}

interface AuthContextType extends AuthState {
  userProfile: UserProfile | null
  signInWithEmail: (email: string, password: string) => Promise<void>
  signUpWithEmail: (email: string, password: string, name: string) => Promise<void>
  signInAsGuest: () => Promise<void>
  logout: () => Promise<void>
  updateUserSkills: (skills: string[]) => Promise<void>
  updateUserProfile: (updates: Partial<UserProfile>) => Promise<void>
  
  signInWithGoogle: () => Promise<void>
  signInWithGithub: () => Promise<void>
  signOut: () => Promise<void>
  updateProfile: (updates: Partial<User>) => Promise<void>
  setUserType: (userType: UserType) => Promise<void>
  upgradeSubscription: (tier: SubscriptionTier) => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  useEffect(() => {
    if (!mounted) return
    let mounted_in = true;

    async function checkUser() {
      try {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession()
        if (sessionError) throw sessionError

        if (session?.user) {
          const authUser = session.user
          const { data: profileData } = await supabase.from('users').select('*').eq('id', authUser.id).single()
          
          if (mounted_in) {
             const createdDate = profileData?.createdAt ? new Date(profileData.createdAt) : new Date()
             const updatedDate = profileData?.updatedAt ? new Date(profileData.updatedAt) : new Date()

             const isPremium = authUser.email === 'sagar17datkhile@gmail.com';
             const userTypeVal = profileData?.user_type || profileData?.userType || 'student';
             const subTierVal = profileData?.subscription_tier || profileData?.subscriptionTier || 'free';

             // Auto-upgrade sagar's account to premium (Organizer tier) if not already
             if (isPremium && subTierVal !== 'corporate' && subTierVal !== 'organizer') {
                supabase.from('users').update({ 
                    user_type: 'organizer', 
                    subscription_tier: 'organizer' 
                }).eq('id', authUser.id).then(({ error }) => {
                    if (!error) console.log('Successfully upgraded user to premium');
                });
             }

             setUser({
               id: authUser.id,
               uid: authUser.id,
               email: authUser.email || '',
               displayName: profileData?.name || profileData?.display_name || authUser.email?.split('@')[0] || '',
               userType: isPremium ? 'organizer' : userTypeVal,
               subscriptionTier: isPremium ? 'organizer' : subTierVal,
               profile: { bio: '', skills: profileData?.skills || [] },
               createdAt: createdDate,
               updatedAt: updatedDate
             } as User)
             
             setUserProfile(profileData || {
                user_id: authUser.id,
                name: authUser.email?.split('@')[0] || '',
                email: authUser.email || '',
                role: 'developer',
                skills: [],
                online_status: true,
                availability: 'available',
                created_at: createdDate
             } as UserProfile)
          }
        } else {
          if (mounted_in) {
             setUser(null)
             setUserProfile(null)
          }
        }
      } catch (err) {
        console.error('Auth error', err)
      } finally {
        if (mounted_in) setLoading(false)
      }
    }

    checkUser()

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (['INITIAL_SESSION', 'SIGNED_IN', 'SIGNED_OUT', 'USER_UPDATED'].includes(event)) {
          checkUser()
      }
    })

    return () => {
        mounted_in = false;
        subscription.unsubscribe()
    }
  }, [mounted])

  const signInWithEmail = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }

  const signUpWithEmail = async (email: string, password: string, name: string) => {
    const { data, error } = await supabase.auth.signUp({ 
        email, 
        password,
        options: {
            data: { display_name: name }
        }
    })
    if (error) throw error
    if (data.user) {
        await supabase.from('users').insert({
            id: data.user.id,
            user_id: data.user.id,
            name,
            email,
            role: 'developer',
            online_status: true,
            availability: 'available'
        })
    }
  }

  const signInAsGuest = async () => {
    const { error } = await supabase.auth.signInAnonymously()
    
    if (error && error.message.includes('Anonymous sign-ins are disabled')) {
      console.warn("Anonymous sign-ins disabled, attempting email/password fallback...");
      const guestEmail = `guest_${Math.random().toString(36).substring(7)}@demo.hackmate.ai`;
      const guestPassword = Math.random().toString(36).substring(2, 15);
      
      const { data, error: suError } = await supabase.auth.signUp({
        email: guestEmail,
        password: guestPassword,
      });
      
      if (suError) {
        alert(`Guest Signup Failed: ${suError.message}. Please enable Anonymous sign-ins in Supabase.`);
        throw suError;
      }
      
      if (data?.user && !data.session) {
        alert("Guest login blocked because Email Confirmations are required. Please go to Supabase Dashboard -> Authentication -> Providers and ENABLE 'Anonymous Sign-ins' or DISABLE 'Confirm email'.");
        throw new Error("Email confirmation required");
      }
      return;
    }
    
    if (error) throw error;
  }

  const logout = async () => {
    await supabase.auth.signOut()
    setUser(null)
    setUserProfile(null)
  }

  const signOut = logout

  const updateUserSkills = async (skills: string[]) => {
    if (user) {
      await supabase.from('users').update({ skills }).eq('id', user.id)
      setUserProfile(prev => prev ? { ...prev, skills } : null)
    }
  }

  const updateUserProfile = async (updates: Partial<UserProfile>) => {
    if (user) {
      await supabase.from('users').update(updates).eq('id', user.id)
      setUserProfile(prev => prev ? { ...prev, ...updates } : null)
    }
  }

  const updateProfile = async (updates: Partial<User>) => {
    if (user) {
        await supabase.from('users').update(updates).eq('id', user.id)
        setUser(prev => prev ? { ...prev, ...updates } : null)
    }
  }

  const signInWithGoogle = async () => {
    await supabase.auth.signInWithOAuth({ provider: 'google' })
  }

  const signInWithGithub = async () => {
    await supabase.auth.signInWithOAuth({ provider: 'github' })
  }

  const setUserType = async (userType: UserType) => {
    if (user) {
        let subscriptionTier: SubscriptionTier = 'free'
        if (userType === 'hackathon_team') subscriptionTier = 'hackathon_free'
        await updateProfile({ userType, subscriptionTier })
    }
  }

  const upgradeSubscription = async (tier: SubscriptionTier) => {
    if (user) {
        await updateProfile({ subscriptionTier: tier })
    }
  }

  if (!mounted) {
    return (
        <AuthContext.Provider value={{
            user: null, loading: true, error: null, userProfile: null,
            signInWithEmail: async () => {}, signUpWithEmail: async () => {},
            signInAsGuest: async () => {}, logout: async () => {},
            updateUserSkills: async () => {}, updateUserProfile: async () => {},
            signInWithGoogle: async () => {}, signInWithGithub: async () => {},
            signOut: async () => {}, updateProfile: async () => {},
            setUserType: async () => {}, upgradeSubscription: async () => {}
        }}>
            {children}
        </AuthContext.Provider>
    )
  }

  return (
    <AuthContext.Provider value={{
        user, loading, error, userProfile,
        signInWithEmail, signUpWithEmail, signInAsGuest, logout,
        updateUserSkills, updateUserProfile, signInWithGoogle,
        signInWithGithub, signOut, updateProfile, setUserType, upgradeSubscription
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return context
}
