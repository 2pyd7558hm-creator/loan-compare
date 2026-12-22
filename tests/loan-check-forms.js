// Made-up Loan Estimates for tests/loan-check.test.js. Every person, company and number here is invented.
// Layouts: "plain" (marked boxes are text), "drawn" (boxes are drawings, words come out letter by letter, a different font,
// and the form sits behind other pages, the way a lender's disclosure package does), "scan" (a picture, no text).
// All numbers for the made-up Loan Estimates come from here
const pmt=(L,r,n=360)=>{const i=r/1200;return Math.round(L*i/(1-Math.pow(1+i,-n))*100)/100};
const bal=(L,r,m,n=360)=>{const i=r/1200,p=pmt(L,r,n);return L*Math.pow(1+i,m)-p*(Math.pow(1+i,m)-1)/i};
const interest=(L,r,m)=>pmt(L,r)*m-(L-bal(L,r,m));
const apr=(L,r,fees,pmi=0,pmiM=0)=>{const p=pmt(L,r);let lo=0,hi=20;for(let k=0;k<60;k++){const a=(lo+hi)/2,i=a/1200;let v=0;for(let m=1;m<=360;m++)v+=(p+(m<=pmiM?pmi:0))/Math.pow(1+i,m);v>L-fees?lo=a:hi=a}return (lo+hi)/2};
const pmiMonths=(L,r,price)=>{for(let m=1;m<=360;m++)if(bal(L,r,m)<=.78*price)return m;return 0};
function le(o){const price=500000,L=450000,p=pmt(L,o.rate),pmi=150,tax=333,ins=229,mPmi=pmiMonths(L,o.rate,price);
 const A=o.points+o.fees.reduce((a,f)=>a+f[1],0),B=835,C=1350,D=A+B+C,E=145,perDay=Math.round(L*o.rate/36500*100)/100,F=ins*12+Math.round(perDay*15),G=(ins+tax)*3,I=E+F+G,J=D+I;
 return {...o,price,L,p,pmi,tax,ins,mPmi,A,B,C,D,E,perDay,F,G,I,J,cash:J+50000-10000,apr:apr(L,o.rate,A+Math.round(perDay*15),pmi,mPmi),five:Math.round((p+pmi)*60+D),fivePrin:Math.round(L-bal(L,o.rate,60))}}
const second=le({key:"second-look",rate:7.625,points:4500,fees:[["Processing Fee",795],["Underwriting Fee",1295]],lock:false});
const good=le({key:"already-good",rate:7.375,points:0,fees:[["Underwriting Fee",1295]],lock:true});
const box=(on)=>`<svg width="10" height="10" viewBox="0 0 10 10" style="vertical-align:-1px"><path d="M1 1h8v8H1z${on?'M1 1l8 8M9 1l-8 8':''}" fill="none" stroke="#111"/></svg>`;
const $=(x,d=0)=>'$'+x.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
const row=(a,b,c='')=>`<div class="r ${c}"><span>${a}</span><span>${b}</span></div>`;
function html(o){const pay1=Math.round(o.p),y=Math.ceil(o.mPmi/12),esc=o.tax+o.ins;return `<meta charset=utf8><title>Made-up Loan Estimate</title><style>
@page{size:Letter;margin:0}*{box-sizing:border-box}body{margin:0;font:12.5px/1.35 Arial,Helvetica,sans-serif;color:#111}
section{width:8.5in;height:10.98in;padding:.42in .5in;position:relative;break-after:page;overflow:hidden}
h1{font-size:25px;margin:4px 0 10px}h2{background:#111;color:#fff;font-size:15px;padding:3px 10px;margin:14px 0 6px;display:inline-block;min-width:210px}
.top{display:flex;justify-content:space-between;font-size:11px;border-bottom:2px solid #111;padding-bottom:6px}.two{display:grid;grid-template-columns:1fr 1fr;gap:26px}
.kv{display:grid;grid-template-columns:110px 1fr;gap:2px 8px}.kv b{font-size:10.5px}.r{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #ccc;padding:3px 4px}
.h{background:#dfe3e6;font-weight:700;margin-top:9px}.t{font-weight:700;border-top:2px solid #111}.lt{display:grid;grid-template-columns:200px 130px 1fr;border-bottom:1px solid #aaa;padding:6px 4px}.pp{display:grid;grid-template-columns:200px 1fr 1fr}.pp>*{padding:4px;border-bottom:1px solid #ccc;text-align:center}.pp>:nth-child(3n+1){text-align:left}
.f{position:absolute;bottom:.3in;left:.5in;right:.5in;display:flex;justify-content:space-between;font-size:10px;border-top:1px solid #111;padding-top:4px}
.s{position:absolute;top:43%;left:4%;right:4%;text-align:center;transform:rotate(-24deg);font:700 60px Arial;color:#1f7f80;opacity:.12;pointer-events:none}${o.css||''}</style>${o.before||''}
<section><div class="s">MADE-UP EXAMPLE</div><div class="top"><div><b>SAMPLE LENDER (not a real company)</b><br>100 Example Way, Anytown, CO 80000</div><div>Save this Loan Estimate to compare with your Closing Disclosure.</div></div><h1>Loan Estimate</h1>
<div class="two"><div class="kv"><b>DATE ISSUED</b><span>${o.issued||'12/10/2026'}</span><b>APPLICANTS</b><span>Pat Example and Sam Example<br>1 Made Up Lane<br>Anytown, CO 80000</span><b>PROPERTY</b><span>22 Pretend Street<br>Anytown, CO 80000</span><b>SALE PRICE</b><span>${$(o.price)}</span></div>
<div class="kv"><b>LOAN TERM</b><span>30 years</span><b>PURPOSE</b><span>Purchase</span><b>PRODUCT</b><span>Fixed Rate</span><b>LOAN TYPE</b><span>${o.boxes===false?box(1)+' Conventional '+box()+' FHA '+box()+' VA '+box()+' _______':'☒ Conventional ☐ FHA ☐ VA ☐ _______'}</span><b>LOAN ID #</b><span>000123456</span><b>RATE LOCK</b><span>${o.boxes===false?box(!o.lock)+' NO '+box(o.lock)+' YES, until':o.lock?'☐ NO ☒ YES, until 2/16/2027 at 5:00 p.m. MST':'☒ NO ☐ YES, until'}<br><small>Before closing, your interest rate, points, and lender credits can change unless you lock the interest rate.</small></span></div></div>
<h2>Loan Terms</h2><div class="lt"><b>Loan Amount</b><b>${$(o.L)}</b><span><b>NO</b></span></div><div class="lt"><b>Interest Rate</b><b>${o.rate}%</b><span><b>NO</b></span></div><div class="lt"><b>Monthly Principal &amp; Interest</b><b>${$(o.p,2)}</b><span><b>NO</b></span></div><div class="lt"><b>Prepayment Penalty</b><span></span><span><b>NO</b></span></div><div class="lt"><b>Balloon Payment</b><span></span><span><b>NO</b></span></div>
<h2>Projected Payments</h2><div class="pp"><b>Payment Calculation</b><b>Years 1-${y}</b><b>Years ${y+1}-30</b><span>Principal &amp; Interest</span><span>${$(o.p,2)}</span><span>${$(o.p,2)}</span><span>Mortgage Insurance</span><span>+ ${o.pmi}</span><span>+ —</span><span>Estimated Escrow</span><span>+ ${esc}</span><span>+ ${esc}</span><b>Estimated Total Monthly Payment</b><b>${$(pay1+o.pmi+esc)}</b><b>${$(pay1+esc)}</b></div>
<div class="lt"><b>Estimated Taxes, Insurance &amp; Assessments</b><b>${$(esc)} a month</b><span>This estimate includes ☒ Property Taxes ☒ Homeowner's Insurance. In escrow? YES</span></div>
<h2>Costs at Closing</h2><div class="lt"><b>Estimated Closing Costs</b><b>${$(o.J)}</b><span>Includes ${$(o.D)} in Loan Costs + ${$(o.I)} in Other Costs – $0 in Lender Credits. See page 2 for details.</span></div><div class="lt"><b>Estimated Cash to Close</b><b>${$(o.cash)}</b><span>Includes Closing Costs. See Calculating Cash to Close on page 2 for details.</span></div>
<div class="f"><span>LOAN ESTIMATE</span><span>PAGE 1 OF 3 • LOAN ID # 000123456</span></div></section>
<section><div class="s">MADE-UP EXAMPLE</div><h1 style="font-size:18px">Closing Cost Details</h1><div class="two"><div><h2>Loan Costs</h2>${row('A. Origination Charges',$(o.A),'h')}${row((o.points/o.L*100||0)+' % of Loan Amount (Points)',o.points?$(o.points):'')}${o.fees.map(f=>row(f[0],$(f[1]))).join('')}
${row('B. Services You Cannot Shop For',$(o.B),'h')}${row('Appraisal Fee','$650')}${row('Credit Report Fee','$95')}${row('Flood Determination Fee','$15')}${row('Tax Monitoring Fee','$75')}${row('C. Services You Can Shop For',$(o.C),'h')}${row("Title – Lender's Title Policy",'$900')}${row('Title – Settlement Fee','$450')}${row('D. TOTAL LOAN COSTS (A + B + C)',$(o.D),'h t')}</div>
<div><h2>Other Costs</h2>${row('E. Taxes and Other Government Fees',$(o.E),'h')}${row('Recording Fees and Other Taxes','$95')}${row('Transfer Taxes','$50')}${row('F. Prepaids',$(o.F),'h')}${row("Homeowner's Insurance Premium (12 months)",$(o.ins*12))}${row(`Prepaid Interest (${$(o.perDay,2)} per day for 15 days @ ${o.rate}%)`,$(Math.round(o.perDay*15)))}${row('G. Initial Escrow Payment at Closing',$(o.G),'h')}${row(`Homeowner's Insurance ${$(o.ins,2)} per month for 3 mo.`,$(o.ins*3))}${row(`Property Taxes ${$(o.tax,2)} per month for 3 mo.`,$(o.tax*3))}${row('H. Other','$0','h')}${row('I. TOTAL OTHER COSTS (E + F + G + H)',$(o.I),'h t')}${row('J. TOTAL CLOSING COSTS',$(o.J),'h t')}${row('D + I',$(o.J))}${row('Lender Credits','')}
<h2>Calculating Cash to Close</h2>${row('Total Closing Costs (J)',$(o.J))}${row('Closing Costs Financed (Paid from your Loan Amount)','$0')}${row('Down Payment/Funds from Borrower','$50,000')}${row('Deposit','– $10,000')}${row('Funds for Borrower','$0')}${row('Seller Credits','$0')}${row('Adjustments and Other Credits','$0')}${row('Estimated Cash to Close',$(o.cash),'t')}</div></div>
<div class="f"><span>LOAN ESTIMATE</span><span>PAGE 2 OF 3 • LOAN ID # 000123456</span></div></section>
<section style="break-after:auto"><div class="s">MADE-UP EXAMPLE</div><h1 style="font-size:18px">Additional Information About This Loan</h1><div class="kv"><b>LENDER</b><span>Sample Lender</span><b>LOAN OFFICER</b><span>Jo Pretend</span><b>EMAIL</b><span>jo@example.com</span><b>PHONE</b><span>555-555-0100</span></div>
<h2>Comparisons</h2><div class="lt"><b>In 5 Years</b><b>${$(o.five)}<br>${$(o.fivePrin)}</b><span>Total you will have paid in principal, interest, mortgage insurance, and loan costs.<br>Principal you will have paid off.</span></div><div class="lt"><b>Annual Percentage Rate (APR)</b><b>${o.apr.toFixed(3)}%</b><span>Your costs over the loan term expressed as a rate. This is not your interest rate.</span></div>
<h2>Confirm Receipt</h2><p>Applicant Signature: Pat Example &nbsp; Co-Applicant Signature: Sam Example</p><div class="f"><span>LOAN ESTIMATE</span><span>PAGE 3 OF 3 • LOAN ID # 000123456</span></div></section>`}

const cover='<section><h1>Your disclosure package</h1><p>'+'Please read the enclosed Loan Estimate and other forms. '.repeat(20)+'</p></section><section><h1>Privacy notice</h1><p>'+'What we do with your information. '.repeat(30)+'</p></section>';
const drawn={boxes:false,before:cover,css:'body{font-family:Georgia,serif;font-size:12px;letter-spacing:.35px}'};
const only=(k)=>`section:not(:nth-of-type(${k})){display:none}section{break-after:auto}`; // one page saved by itself
async function forms(browser){
  const p=await browser.newPage(), pdf=async(h)=>{await p.setContent(h);return p.pdf({preferCSSPageSize:true,printBackground:true})};
  const out={second:await pdf(html(second)),good:await pdf(html(good)),drawn:await pdf(html({...second,...drawn})),
    page1:await pdf(html({...second,css:only(1)})),page2:await pdf(html({...second,css:only(2)})),page3:await pdf(html({...second,css:only(3)})),
    odd:await pdf(html({...second,p:second.p-200})), arm:await pdf(html(second).replace('<span>Fixed Rate</span>','<span>5 Year Fixed, 5/1 Adjustable Rate</span>')),
    closing:await pdf(html(second).replace(/Loan Estimate/g,'Closing Disclosure').replace(/LOAN ESTIMATE/g,'CLOSING DISCLOSURE')),letter:await pdf('<p>'+'A letter about something else entirely. '.repeat(20)+'</p>')};
  await p.setViewportSize({width:816,height:1054});await p.setContent(html(second));const shot=(await p.screenshot({type:'jpeg'})).toString('base64');
  out.scan=await pdf(`<img src="data:image/jpeg;base64,${shot}" style="width:7.5in">`);await p.close();return out;
}
module.exports={second,good,forms};
