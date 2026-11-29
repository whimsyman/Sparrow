import { Navigate } from 'react-router'
import { TIER_RANK, type Tier } from '../lib/types'
import { useAuth } from './AuthProvider'
import { Notice } from '../components/ui'

export function RequireGranted({ children }: { children: React.ReactNode }) {
  const { stage } = useAuth()
  if (stage === 'loading') return null
  if (stage !== 'granted') return <Navigate to="/" replace />
  return <>{children}</>
}

export function RequireTier({ min, children }: { min: Tier; children: React.ReactNode }) {
  const { operative } = useAuth()
  if (!operative || TIER_RANK[operative.tier] < TIER_RANK[min]) {
    return (
      <Notice tone="alert">
        INSUFFICIENT CLEARANCE. THIS SECTION REQUIRES {min.toUpperCase()} TIER OR ABOVE. THE ATTEMPT HAS BEEN RECORDED.
      </Notice>
    )
  }
  return <>{children}</>
}
