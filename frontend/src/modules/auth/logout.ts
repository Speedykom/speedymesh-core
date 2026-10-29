import { errorMetadata, logger } from '@/common/utils/logger';

type Unwrappable = () => { unwrap: () => Promise<unknown> };

export type LogoutOutcome = 'signed-out' | 'logout-failed';

const isUnauthorized = (error: unknown): boolean =>
  (error as { status?: unknown } | null)?.status === 401;

/**
 * Ends the session: the backend logout first, then Hop's own web session.
 *
 * RTK Query mutation triggers resolve with `{ error }` instead of rejecting,
 * so each step is unwrapped here; without that a failed logout looked exactly
 * like a successful one.
 *
 * - Backend logout failed: report it, so the caller keeps the user signed in
 *   and they can retry. A 401 is the exception: the session is already over
 *   and the shared base query has taken the user to the login page.
 * - Hop web-session logout failed: only logged. The backend logout has
 *   already removed the user's workspace, so this call is best effort and
 *   often has nothing left to talk to.
 */
export async function runLogout({
  logout,
  logoutFromHop,
}: {
  logout: Unwrappable;
  logoutFromHop: Unwrappable;
}): Promise<LogoutOutcome> {
  try {
    await logout().unwrap();
  } catch (error) {
    if (isUnauthorized(error)) {
      return 'signed-out';
    }
    logger.error('Logout failed', errorMetadata(error));
    return 'logout-failed';
  }

  try {
    await logoutFromHop().unwrap();
  } catch (error) {
    logger.warn('Hop logout failed', errorMetadata(error));
  }

  return 'signed-out';
}
