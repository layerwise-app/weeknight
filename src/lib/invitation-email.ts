import { env } from 'cloudflare:workers';
import { db } from '~/db';
import { countEmail } from '~/server/kitchen';
import { config } from '~/weeknight.config';

const escape = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Says in 1 sentence whether it went out. The link works either way. */
export async function sendInvitation(i: { to: string; from: string; kitchen: string; link: string; expiresAt: Date }): Promise<{ sent: boolean; message: string }> {
  if (!(await countEmail(db))) return { sent: false, message: `Today’s ${config.limits.emailsPerDay} emails are used up. Copy the link and send it yourself.` };
  const until = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(i.expiresAt);
  const c = config.colors;
  const body = `${i.from} shares the kitchen “${i.kitchen}” with you on ${config.name}: the recipes you cook, the plan for the week, and 1 shopping list that you can both tick off.`;
  const small = `The link works once, until ${until}. If you don’t know ${i.from}, you can ignore this email.`;
  const { error } = await env.EMAIL.send({
    to: i.to,
    subject: `${i.from.replace(/\s+/g, ' ')} invited you to their kitchen`,
    text: `${body}\n\nJoin the kitchen: ${i.link}\n\n${small}`,
    html: `<div style="background:${c.enamel};color:${c.ink};font-family:Verdana,sans-serif;font-size:17px;line-height:1.5;padding:32px 20px">
<table role="presentation" width="100%" style="max-width:520px;margin:0 auto;border-collapse:collapse"><tr><td style="border-top:6px solid ${c.cobalt};border-bottom:2px solid ${c.cobalt};padding:28px 0">
<p style="margin:0 0 20px;font-family:Rockwell,Georgia,serif;font-size:30px;line-height:1.15;color:${c.cobalt}">There’s a place for you in ${escape(i.kitchen)}</p>
<p style="margin:0 0 24px">${escape(body)}</p>
<p style="margin:0 0 24px"><a href="${escape(i.link)}" style="display:inline-block;background:${c.cobalt};color:#ffffff;text-decoration:none;font-weight:bold;padding:14px 22px">Join the kitchen</a></p>
<p style="margin:0;font-size:15px;color:${c.slate}">${escape(small)}</p>
</td></tr></table></div>`
  });
  if (!error) return { sent: true, message: `Sent to ${i.to}.` };
  console.warn(`[email] invitation: ${error.code} ${error.message}`);
  const why = { unsubscribed: 'That address doesn’t want email from us.', suppressed: 'That address can’t receive email.' }[error.code as string] ?? 'The email didn’t go out.';
  return { sent: false, message: `${why} Copy the link and send it yourself.` };
}
