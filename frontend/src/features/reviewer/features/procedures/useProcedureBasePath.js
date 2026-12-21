import { useLocation } from 'react-router-dom';

export function useProcedureBasePath() {
  const { pathname } = useLocation();
  if (pathname.startsWith('/internal/admin')) {
    return '/internal/admin/procedures';
  }
  return '/internal/head-of-tech/procedures';
}
