import { Navigate, useLocation } from 'react-router-dom'
import { isLoggedIn, loginPath } from '../auth'
import { useSignedOut } from '../useSignedOut'

export default function ProtectedRoute({ children }) {
  const { pathname, search } = useLocation()
  useSignedOut()

  if (!isLoggedIn()) return <Navigate to={loginPath(pathname + search)} replace />
  return children
}
