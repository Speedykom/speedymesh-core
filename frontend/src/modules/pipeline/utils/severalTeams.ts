// What a create, merge or upload answers when the owner is in several teams
// (SEVERAL_TEAMS_MESSAGE in backend/pipeline/team_links.py). It is a 409 like a
// name clash, so the screens tell the two apart by this text and show it as sent.
export const SEVERAL_TEAMS_MESSAGE =
  'Your account belongs to several teams, so the pipeline cannot be given a team. ' +
  'Ask an administrator to remove you from the extra teams.';

// The message to show when `error` is that refusal, `null` for any other error.
export const severalTeamsMessage = (error: any): string | null =>
  error?.status === 409 && error?.data?.message === SEVERAL_TEAMS_MESSAGE
    ? SEVERAL_TEAMS_MESSAGE
    : null;
