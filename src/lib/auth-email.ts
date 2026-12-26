import { env } from 'cloudflare:workers';
import { APIError } from 'better-auth/api';
import { db } from '~/db';
import { countEmail } from '~/server/kitchen';
import { config } from '~/weeknight.config';

export type AuthEmailType =
  'sign-in' | 'email-verification' | 'forget-password';

export async function sendAuthEmail(params: {
  email: string;
  otp: string;
  type: AuthEmailType;
}): Promise<void> {
  if (!(await countEmail(db))) {
    throw new APIError('TOO_MANY_REQUESTS', {
      message: `This site has sent its ${config.limits.emailsPerDay} emails for today. Try again tomorrow.`
    });
  }
  const authEmailUrl = env.AUTH_EMAIL_URL;
  if (!authEmailUrl) {
    console.log(
      `[auth] OTP for ${params.email} (${params.type}): ${params.otp}`
    );
    return;
  }

  const response = await fetch(authEmailUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(params)
  });
  if (!response.ok) {
    throw new APIError(
      response.status === 429 ? 'TOO_MANY_REQUESTS' : 'INTERNAL_SERVER_ERROR',
      {
        message:
          response.status === 429
            ? 'That address got a few codes already. Wait an hour, then try again.'
            : 'The email didn’t go out. Try again in a minute.'
      }
    );
  }
}
