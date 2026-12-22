'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getSession, useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { keepClaimFor } from '@/lib/claim-wizard/storage'
import { leaveAccount } from '@/lib/forms/leave-account'
import { refusalMessage, sendForm, waitMessage } from '@/lib/forms/send-form'
import { SIGN_IN_FAILED, signInWithPassword, WRONG_PASSWORD } from '@/lib/forms/sign-in'

interface User {
  id: string
  email: string
  name: string
  userType: 'CLIENT' | 'CONTRACTOR' | 'ADMIN' | 'SUPER_ADMIN'
  avatar?: string | null
}

/** mayBeOlder: signed in after a lost answer, so this account may have been here before this sign-up. */
type RegisteredUser = User & { mayBeOlder?: boolean }

interface AuthContextType {
  user: User | null
  isAuthenticated: boolean
  loading: boolean
  sessionError: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => void
  register: (
    email: string,
    password: string,
    name: string,
    userType: 'CLIENT' | 'CONTRACTOR',
    consentAccepted: boolean
  ) => Promise<RegisteredUser>
}

interface RegisterData {
  name: string
  email: string
  password: string
  userType: 'CLIENT' | 'CONTRACTOR'
  consentAccepted: boolean
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

interface AuthProviderProps {
  children: ReactNode
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [sessionError, setSessionError] = useState(false)

  // Handle session timeout to prevent infinite loading
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      if (status === 'loading') {
        console.error('Session initialization timeout: NextAuth failed to initialize after 10 seconds')
        setSessionError(true)
        setLoading(false)
        // Redirect to login with error message
        router.push('/login?error=session_timeout')
      }
    }, 10000) // 10 second timeout

    // Clear timeout if status changes
    if (status !== 'loading') {
      clearTimeout(timeoutId)
      setLoading(false)
      setSessionError(false)
    }

    return () => clearTimeout(timeoutId)
  }, [status, router])

  const user = useMemo<User | null>(() => {
    if (!session?.user) return null

    const sessionUser = session.user as unknown as {
      id?: string
      email?: string | null
      name?: string | null
      userType?: User['userType']
      avatar?: string | null
    }

    if (!sessionUser.id || !sessionUser.email || !sessionUser.userType) return null

    return {
      id: sessionUser.id,
      email: sessionUser.email,
      name: sessionUser.name || '',
      userType: sessionUser.userType,
      avatar: sessionUser.avatar ?? null,
    }
  }, [session])

  const account = user?.id ?? null
  useEffect(() => {
    // No account in the session proves nothing: a failed lookup looks the same. The claim pages ask the server themselves.
    if (!account || !keepClaimFor(account)) return
    // The last person's answers may still be on the screen, so a claim page starts again from its first step.
    if (window.location.pathname.startsWith('/claim')) window.location.assign('/claim/step-1')
  }, [account])

  const login = useCallback(async (email: string, password: string): Promise<void> => {
    const outcome = await signInWithPassword(email, password)
    if (outcome !== 'in') throw new Error(outcome === 'refused' ? WRONG_PASSWORD : SIGN_IN_FAILED)
  }, [])

  const logout = useCallback((): void => {
    void leaveAccount()
  }, [])

  /** The sign-up that got no usable answer, so the account may already exist. */
  const unsureOf = useRef<string | null>(null)

  const register = useCallback(
    async (
      email: string,
      password: string,
      name: string,
      userType: 'CLIENT' | 'CONTRACTOR',
      consentAccepted: boolean
    ): Promise<RegisteredUser> => {
      const userData: RegisterData = { email, password, name, userType, consentAccepted }
      const outcome = await sendForm(
        '/api/auth/register',
        userData,
        (data) => Boolean((data.data as { user?: { id?: unknown } } | undefined)?.user?.id)
      )

      if (outcome.kind === 'unknown') {
        unsureOf.current = email.trim().toLowerCase()
        throw new Error(
          'We could not confirm whether your account was created. Your answers are still here. Press Create account again: if it was created, this signs you in.'
        )
      }
      if (outcome.kind === 'wait') throw new Error(waitMessage(outcome.minutes))
      if (outcome.kind === 'not-saved') {
        // New contractor accounts are paused. The reply says so in its own words.
        throw new Error(refusalMessage(outcome.data, 'New accounts are paused at the moment. Please try again later.'))
      }

      if (outcome.kind === 'refused') {
        const exists = (outcome.data.details as { accountExists?: unknown } | undefined)?.accountExists === true
        // The answer to an earlier press was lost and the account is there: the same password opens it.
        if (exists && unsureOf.current === email.trim().toLowerCase() && (await signInWithPassword(email, password)) === 'in') {
          const signedIn = (await getSession())?.user as unknown as User | undefined
          if (signedIn?.id && signedIn.email?.trim().toLowerCase() !== email.trim().toLowerCase()) {
            throw new Error(
              'A different account is open in this browser. Sign out of it, then sign in with the email address and password you just gave.'
            )
          }
          // The account may also be an older one with the same password, so its own kind decides, not the form's.
          if (signedIn?.id && signedIn.userType !== userType) {
            const kind = signedIn.userType === 'CONTRACTOR' ? 'contractor' : 'client'
            throw new Error(
              `This email already has a ${kind} account, and you are now signed in to it. To open another kind of account, use a different email address.`
            )
          }
          if (signedIn?.id) return { ...signedIn, mayBeOlder: true }
        }
        throw new Error(refusalMessage(outcome.data, 'Please check your answers and try again.'))
      }

      if ((await signInWithPassword(email, password)) !== 'in') {
        throw new Error('Your account was created, but we could not sign you in. Please sign in with your new password.')
      }

      const apiUser = (outcome.data.data as { user: User }).user
      return {
        id: apiUser.id,
        email: apiUser.email,
        name: apiUser.name,
        userType: apiUser.userType,
        avatar: apiUser.avatar ?? null,
      }
    },
    []
  )

  const isAuthenticated = useMemo(() => Boolean(user), [user])

  const value = useMemo<AuthContextType>(() => {
    return {
      user,
      isAuthenticated,
      loading,
      sessionError,
      login,
      logout,
      register,
    }
  }, [user, isAuthenticated, loading, sessionError])

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}
