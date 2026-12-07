export const AUTH_EXPIRED_EVENT = 'campusconnect:auth-expired';

export async function authFetch(input, init = {}) {
  const response = await fetch(input, init);
  const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
  const authorization = headers.get('Authorization') || '';

  if (response.status === 401 && /^Bearer\s+\S+/i.test(authorization)) {
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
  }

  return response;
}
