// The designed version of the two emails a visitor gets (confirmation and reminder). PREVIEW ONLY: index.ts doesn't use this yet.
// Everything that matters is real text, so it reads the same with pictures off. The pictures are the ones in our own email signatures;
// the website hosts them, so don't rename them. Make the preview page again with: deno run -A scripts/email-preview.ts
export const COMPANY = { name: "Xpert Home Lending", nmls: "2179191" };
const PEOPLE = "David Cramm NMLS&nbsp;#565968 &middot; Stephanie Cramm NMLS&nbsp;#243972", IMG = "https://www.thatmortgagecouple.com/assets/img/email/";
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const F = "font-family:'Source Sans 3',-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;", A = "color:#1B2A3A;text-decoration:underline;";

export function emailHtml(o: { first: string; when: string; phone: string; minutes: number }, kind: "booked" | "reminder") {
  const again = kind === "reminder", [day, time] = o.when.split(" at "), p = (t: string, s = "") => `<p style="margin:0 0 16px;${s}">${t}</p>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${again ? "Your chat is today" : "You&rsquo;re on the calendar"}</title></head>
<body style="margin:0;padding:0;background:#F5F0E8">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F0E8"><tr><td align="center" style="padding:20px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px">
<tr><td style="padding:24px 20px 0"><img src="${IMG}tmc-logo-sig-440.png" width="220" height="25" alt="That Mortgage Couple" style="display:block;border:0;font:600 18px Georgia,serif;color:#1B2A3A"></td></tr>
<tr><td style="padding:22px 20px 8px;${F}font-size:17px;line-height:1.5;color:#1B2A3A">
${p(`Hi ${esc(o.first)}, ${again ? "a quick reminder about your chat with Stephanie today" : "you&rsquo;re on the calendar"}.`)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px"><tr><td style="background:#E6F7F7;border-left:4px solid #3CC0C1;border-radius:6px;padding:14px 16px;${F}font-size:17px;line-height:1.5;color:#1B2A3A"><b style="font-size:19px">${esc(day)}</b><br><b style="font-size:19px">${esc(time)}</b> Mountain Time<br>${o.minutes} minutes by phone<br>Stephanie will call you at <b style="white-space:nowrap">${esc(o.phone)}</b>.</td></tr></table>
${p("There&rsquo;s nothing to get ready. Just bring your questions.")}
${p(`Need to change it? Reply to this email, or call or text <a href="tel:+13039316776" style="${A}white-space:nowrap">303-931-6776</a>.`)}
${p("Talk soon,<br>Stephanie and David", "padding-top:2px;")}
</td></tr>
<tr><td style="padding:0 20px 22px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #C9D3DC"><tr>
<td width="66" valign="middle" style="padding:18px 12px 0 0"><img src="${IMG}couple-circle-240.png" width="66" height="66" alt="" style="display:block;border:0"></td>
<td valign="middle" style="padding:18px 0 0;${F}font-size:15px;line-height:1.5;color:#1B2A3A"><b style="font:600 18px/1.3 Lora,Georgia,serif">Stephanie Cramm</b><br>That Mortgage Couple<br><a href="tel:+13039316776" style="${A}">303-931-6776</a> (call or text)<br><a href="mailto:scramm@thatmortgagecouple.com" style="${A}font-size:14px">scramm@<wbr>thatmortgagecouple.com</a><br><a href="https://www.thatmortgagecouple.com" style="${A}">thatmortgagecouple.com</a></td>
</tr></table></td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px"><tr><td align="center" style="padding:16px 2px 6px;${F}font-size:12px;line-height:1.5;color:#43566a">Equal Housing Lender &middot; ${COMPANY.name} NMLS&nbsp;#${COMPANY.nmls}<br>${PEOPLE}</td></tr></table>
</td></tr></table></body></html>`;
}
