// Run: node tests/birthdays.test.js
const b = require("../birthdays.js");
const now = new Date("2026-12-06");
const eq=(a,e,m)=>{if(JSON.stringify(a)!==JSON.stringify(e)){console.log("FAIL",m,a,e);process.exitCode=1}};
eq(b.parseBirthday("05/26/1989",now),"1989-05-26","us");
eq(b.parseBirthday("5/26/89",now),"1989-05-26","yy");
eq(b.parseBirthday("1989-05-26T00:00:00Z",now),"1989-05-26","iso");
eq(b.parseBirthday("May 26, 1989",now),"1989-05-26","long");
eq(b.parseBirthday("26-May-1989",now),"1989-05-26","dmy");
eq(b.parseBirthday("02/30/1989",now),"","bad");
eq(b.parseBirthday("05/26",now),"","noyear");
eq(b.parseBirthday("01/01/2020",now),"","child");
const csv='Report title\n"Loan ID","Primary Borrower First Name","Primary Borrower Last Name","Primary Borrower Email","Primary Borrower Birthday","Co-Borrower First Name","Co-Borrower Last Name","Co-Borrower Email","Co-Borrower Birthday","Loan Officer Email","Loan Status"\n18170141,Denise,Bentley,d@x.com,05/26/1989,,,,,lo@x.com,Pre-Approved\n1,Ann,"Lee, Jr",a@x.com,1/2/1970,Bob,Lee,b@x.com,3/4/1971,lo@x.com,Funded\n2,Ann,Lee,a@x.com,1/2/1970,Cy,Lee,,3/4/1971,lo@x.com,\n';
const rows=b.parseCsv(csv); const hi=rows.findIndex(r=>r.some(h=>/mail|birth/i.test(h)));
const cols=b.guessColumns(rows[hi]); eq(cols.loanId,0,"loan col"); eq(cols.bBirth,4,"b birth"); eq(cols.cEmail,7,"c email");
const p=b.buildPeople(rows.slice(hi+1),cols,now); eq(p.map(x=>x.why?"skip":x.birthday),["1989-05-26","1970-01-02","1971-03-04","skip","skip"],"people"); console.log(process.exitCode?"FAILED":"ok");
