// Writes email-preview.html from the real email design, with a made-up visitor. Run: deno run -A scripts/email-preview.ts
import { emailHtml } from "../supabase/functions/schedule/look.ts";
const o = { first: "Pat", when: "Monday, January 4 at 10:00 AM", phone: "303-555-0199", minutes: 15 };
const attr = (t: string) => t.replace(/&/g, "&amp;").replace(/"/g, "&quot;"), off = (t: string) => t.replace(/src="[^"]+"/g, 'src="data:,"');
const box = (title: string, html: string, w: number) => `<figure${w > 500 ? ' class="wide"' : ""} style="max-width:${w}px"><figcaption>${title}</figcaption><iframe title="${title}" srcdoc="${attr(html)}" onload="this.style.height=this.contentDocument.documentElement.scrollHeight+'px'"></iframe></figure>`;
const c = emailHtml(o, "booked"), r = emailHtml(o, "reminder");
await Deno.writeTextFile(new URL("../email-preview.html", import.meta.url), `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Preview: chat emails</title>
<style>body{margin:0;padding:20px 12px;background:#dfe5ea;color:#1B2A3A;font:17px/1.45 system-ui,sans-serif}h1{font-size:24px;margin:0 0 4px}h2{font-size:20px;margin:28px 0 10px}p{margin:0}.r{display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start}figure{margin:0;flex:1 1 320px;width:100%}figcaption{font-weight:600;margin-bottom:6px}iframe{display:block;width:100%;height:640px;border:1px solid #9fb0be;border-radius:8px;background:#fff}@media(max-width:700px){body{padding:16px 0}h1,h2,p,figcaption{margin-left:12px;margin-right:12px}.wide{display:none}iframe{border-width:1px 0;border-radius:0}}</style></head><body>
<h1>Preview: the two chat emails</h1><p>Not live yet. Pat is made up.</p>
<h2>Confirmation, sent right after booking</h2><div class="r">${box("On a phone", c, 375)}${box("On a computer", c, 760)}</div>
<h2>Reminder, about 2 hours before</h2><div class="r">${box("On a phone", r, 375)}${box("On a computer", r, 760)}</div>
<h2>If someone&rsquo;s email hides pictures</h2><div class="r">${box("On a phone, pictures off", off(c), 375)}</div>
</body></html>`);
