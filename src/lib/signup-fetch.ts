export function withSignupErrors(baseUrl: string, request: typeof fetch): typeof fetch {
  const signup = new URL(baseUrl);
  signup.pathname = signup.pathname.replace(/\/$/, '') + '/auth/v1/signup';

  return async (input, init) => {
    const response = await request(input, init);
    if (response.status < 500 || response.status > 599) return response;

    const url = new URL(input instanceof Request ? input.url : input);
    if (url.origin !== signup.origin || url.pathname !== signup.pathname) return response;

    const body = await response.clone().json().catch(() => null);
    const message = [body?.msg, body?.message, body?.error_description, body?.error]
      .find((value) => typeof value === 'string' && value.trim() && value.trim() !== '{}');
    // Auth JS reads 5xx errors from the fetch Response without parsing its body.
    return Object.assign(response, { message: message ?? 'Could not create your account. Please try again.' });
  };
}
