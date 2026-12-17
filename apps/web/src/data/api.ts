import { getAuthClient } from '../firebase';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T = void>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const user = getAuthClient().currentUser;
  if (!user) throw new ApiError(401, 'signed_out');
  const token = await user.getIdToken();
  const response = await fetch('/api/' + path, {
    method,
    cache: 'no-store',
    redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new ApiError(response.status, result.error);
  return result as T;
}
