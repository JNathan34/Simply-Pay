const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const origin='http://127.0.0.1:8799', root=path.resolve(__dirname,'..');
const ts=date=>Date.parse(date+'T00:00:00Z');
const today='2026-12-16';
const member={id:'paid-14',name:'Sample Member'};
const other={id:'no-plan',name:'New Member'};
const demo={id:'demo-account',name:'Sample Demo'};
const fixed={id:'cycle-id',startsAt:ts('2026-11-14'),endsAt:ts('2026-12-14'),monthlyPriceMinor:600,confirmedMinor:600,outstandingMinor:0,currency:'GBP',renewalDay:14,status:'open',pendingMinor:0};
const plan={tierId:'gold',tier:'Gold Tier',accessStatus:'enabled',monthlyPriceMinor:600,startsAt:fixed.startsAt,endsAt:fixed.endsAt};
const tiers=[{id:'gold',name:'Gold Tier',monthlyPriceMinor:600,currency:'GBP'}];
async function fixture(browser,width){
  const ctx=await browser.newContext({viewport:{width,height:800},isMobile:width<801,hasTouch:width<801,deviceScaleFactor:width<801?2.75:1,serviceWorkers:'block'});
  const posts=[];
  let period={...fixed};let subscription={...plan};
  const detail=id=>({account:{id,displayName:id===member.id?member.name:other.name,email:'sample@example.test'},
    billing:{subscription:id===member.id?subscription:null,currentPeriod:id===member.id?period:null,payments:[]},tiers});
  await ctx.addInitScript(()=>{
    localStorage.setItem('plexpoint_manager_session','a'.repeat(64));
    localStorage.setItem('simplyPay.activeProduct','plexpoint');
  });
  await ctx.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.origin===origin){
      const file=path.join(root,u.pathname==='/'?'index.html':u.pathname);
      if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
      return route.fulfill({path:file});
    }
    if(u.hostname==='plexpoint.uk'&&u.pathname==='/api/portal/admin/users'){
      const makeUser=(id,displayName)=>({id,displayName,email:'sample@example.test',accountStatus:'enabled'});
      return route.fulfill({json:{users:[
        makeUser(other.id,other.name),
        {...makeUser(demo.id,demo.name),subscription:{status:'enabled',tier:'Gold Tier',monthlyPriceMinor:600},billing:{status:'paid',nextDueAt:fixed.endsAt,demo:true}},
        {...makeUser(member.id,member.name),subscription:{status:'enabled',tier:'Platinum Tier',monthlyPriceMinor:600},
          billing:{status:'paid',nextDueAt:period.endsAt,outstandingMinor:period.outstandingMinor,currency:'GBP'}}
      ]}});
    }
    if(u.hostname==='plexpoint.uk'&&u.pathname==='/api/portal/admin/billing'){
      if(route.request().method()==='GET')return route.fulfill({json:detail(u.searchParams.get('userId'))});
      const body=route.request().postDataJSON();posts.push(body);
      assert.deepEqual(body,{action:'record_payment',userId:member.id,amountMinor:600,quickMark:true,
        coverageMonths:1,method:'other',receivedOn:today,reference:'SP-cycle-id-'+fixed.endsAt,
        note:'Mark paid: this is the log date; actual receipt date and payment method were not supplied.'});
      period={...period,endsAt:ts('2027-01-14'),confirmedMinor:1200};subscription={...subscription,endsAt:period.endsAt};
      return route.fulfill({json:detail(member.id)});
    }
    return route.fulfill({status:200,body:'',contentType:'text/javascript'});
  });
  const page=await ctx.newPage();
  await page.clock.setFixedTime(new Date('2026-12-16T12:00:00Z'));
  await page.goto(origin);
  await page.locator('#plexLiveContent:not(.hidden)').waitFor();
  return {page,ctx,posts,change:()=>{ period={...period,outstandingMinor:300,confirmedMinor:300};}};
}
test('mobile cards, overdue priority, safe confirm, and January renewal',async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
  try {
    for(const width of [320,360,390,430,768,1280]){
      const {page,ctx,posts,change}=await fixture(browser,width);
      const cards=page.locator('#plexMemberCards');
      assert.equal(await cards.isVisible(),width<801);
      assert.equal(await page.locator('#plexPaymentTable').isVisible(),width>=801);
      const list=width<801?cards:page.locator('#plexUserRows');
      const rows=list.locator('[data-plex-user-id]');
      assert.equal(await rows.first().getAttribute('data-plex-user-id'),member.id);
      assert.match(await rows.first().innerText(),/Overdue/);
      if(width<801){
        const m=await rows.first().evaluate(row=>{
          const meta=row.querySelector('.plex-mobile-meta'), label=meta.querySelector('span'), action=meta.querySelector('button');
          const b=e=>e.getBoundingClientRect(), text=document.createRange();
          text.selectNodeContents(label);
          return { labelWidth:b(label).width, lines:text.getClientRects().length, actionWidth:b(action).width,
            actionHeight:b(action).height, before:b(label).right<=b(action).left,
            fits:b(action).right<=b(row).right-4, height:b(row).height, horizontal:document.documentElement.scrollWidth };
        });
        assert(m.labelWidth>=110&&m.lines<=3&&m.actionWidth>=90&&m.actionWidth<=150&&m.actionHeight>=44&&
          m.before&&m.fits&&m.height<=148&&m.horizontal<=width+1, JSON.stringify({width,...m}));
      }
      assert.equal(await list.getByRole('button',{name:'Mark paid: Sample Demo'}).count(),0);
      await page.locator('#plexSearch').fill('New');
      assert.equal(await rows.count(),1);
      if(width<801)await rows.getByRole('button',{name:other.name}).click();
      else await rows.click();
      await page.locator('#plexDetail:not(.hidden)').waitFor();
      assert.equal(await page.locator('#plexNextDueOn').inputValue(),'2027-01-16');
      await page.locator('#plexStartsOn').fill('2027-01-31');
      assert.equal(await page.locator('#plexNextDueOn').inputValue(),'2027-02-28');
      await page.locator('#plexSearch').fill('');
      const button=list.getByRole('button',{name:'Mark paid: Sample Member'});
      await button.click();
      const confirm=page.getByRole('button',{name:'Confirm received'});
      await page.locator('#plexQuickPreview strong').waitFor();
      assert.match(await page.locator('#plexQuickPreview').innerText(),/£6.00.*14 Dec 2026 to 14 Jan 2027/s);
      const dialog=await page.locator('#plexQuickDialog').boundingBox();
      assert(dialog.x>=0&&dialog.x+dialog.width<=width+1);
      assert.equal(posts.length,0);
      if(width===320){
        change();await confirm.click();
        await page.locator('#plexQuickStatus').filter({hasText:'Balance changed'}).waitFor();
        assert.equal(posts.length,0);
        assert.match(await page.locator('#plexQuickPreview').innerText(),/£3.00/);
        await page.getByRole('button',{name:'Cancel',exact:true}).click();
      }else{
        await page.locator("#plexQuickForm").evaluate(form => { form.requestSubmit(); form.requestSubmit(); });
        await page.locator('#plexpointNotice').filter({hasText:'Next due 14 Jan 2027'}).waitFor();
        assert.equal(posts.length,1);
        assert.match(await rows.filter({hasText:member.name}).innerText(),/Paid/);
      }
      await ctx.close();
    }
  } finally { await browser.close(); }
});


test('member filters, detail views, refresh, and payment history on a phone',async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try {
    const {page,posts}=await fixture(browser,360);
    page.setDefaultTimeout(4000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const click=selector=>page.locator(selector).click();
    const cards=page.locator('#plexMemberCards li');
    await click('[data-plex-filter=overdue]');
    assert.equal(await cards.count(),1);
    assert.equal(await page.inputValue('#memberFilter'),'overdue');
    await click('[data-plex-filter=soon]');
    assert(await page.isVisible('#plexEmptyUsers'));
    await click('#resetMembers');
    assert.equal(await cards.count(),3);
    await page.selectOption('#memberFilter','other');
    assert.equal(await cards.count(),2);
    assert.match(await cards.first().innerText(),/Demo/);
    assert.match(await cards.last().innerText(),/New Member/);
    await page.selectOption('#memberFilter','overdue');
    await click('#plexMemberCards .plex-member-name');
    await page.waitForSelector('#plexPlanForm');
    assert.equal(await page.textContent('#plexCustomerStatus'),'Overdue');
    await page.fill('#plexNextDueOn','2027-03-14');
    await click('#plexPlanForm button[type=submit]');
    assert.match(await page.textContent('#actionMessage'),/2027-03-14/);
    await page.keyboard.press('Escape');
    assert.equal(posts.length,0);
    await click('#refreshMembers');
    await page.waitForSelector('#refreshMembers:enabled');
    assert.equal(await page.inputValue('#plexNextDueOn'),'2027-03-14');
    await click('[data-member-view=memberHistory]');
    assert.match(await page.innerText('#memberHistory'),/No payments/);
    await click('[data-member-view=plexPaymentForm]');
    assert(await page.isVisible('#plexAmount'));
    await click('#closeMember');
    assert.equal(await page.isVisible('#plexDetail'),false);
    assert.equal(posts.length,0);
    await click('#plexMemberCards .plex-mark-paid');
    await page.waitForSelector('#plexQuickPreview strong');
    await click('#plexQuickMore');
    await page.waitForSelector('#plexAmount');
    assert.equal(posts.length,0);
    await page.route('**/api/portal/admin/billing',async route=>{
      const body=route.request().postDataJSON();
      posts.push(body);
      await new Promise(resolve=>setTimeout(resolve,100));
      return route.fulfill({json:{
        account:{id:member.id,displayName:member.name,email:'sample@example.test'},
        billing:{subscription:plan,currentPeriod:fixed,payments:[
          {id:'receipt',tier:'Gold Tier',receivedAt:ts(today),amountMinor:600,currency:'GBP',method:'cash',reference:'Example'}
        ]},tiers
      }});
    });
    await page.fill('#plexAmount','6');
    await page.fill('#plexReference','Example');
    await page.locator('#plexPaymentForm').evaluate(form=>{
      form.requestSubmit();
      form.requestSubmit();
    });
    await page.locator('#plexpointNotice').filter({hasText:'Payment recorded'}).waitFor();
    assert.equal(posts.length,1);
    assert.equal(posts[0].action,'record_payment');
    assert.equal(posts[0].userId,member.id);
    assert.equal(posts[0].amountMinor,600);
    await click('[data-member-view=memberHistory]');
    await click('[data-plex-payment-action=edit]');
    assert.equal(await page.inputValue('#plexReference'),'Example');
    assert(await page.isHidden('#plexMonthsLabel'));
    await page.fill("#plexAmount","5");
    await click("#plexPaymentForm button[type=submit]");
    assert.match(await page.textContent("#actionMessage"),/£6.00 → £5.00/);
    await click("#actionAccept");
    await page.locator("#plexpointNotice").filter({hasText:"Payment updated"}).waitFor();
    assert.equal(posts.length,2);
    assert.equal(posts[1].action,"update_payment");
    assert.equal(posts[1].paymentId,"receipt");
    assert.equal(posts[1].amountMinor,500);
    assert.ok(!("coverageMonths" in posts[1]));
    await click('[data-member-view=memberHistory]');
    await click('[data-plex-payment-action=edit]');
    await click('#plexCancelPaymentEdit');
    assert(await page.isVisible('#plexMonthsLabel'));
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
});

test("January anchors resume in March, arrears use the oldest month and pending cannot confirm",async t=>{
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const {page,posts}=await fixture(browser,360);
  page.setDefaultTimeout(4500);
  let cycle;
  await page.route("**/api/portal/admin/billing?*",route=>route.fulfill({json:{
    account:{id:member.id,displayName:member.name},billing:{subscription:plan,currentPeriod:cycle}
  }}));
  const open=async()=>{
    await page.click("#plexMemberCards .plex-mark-paid");
    await page.waitForSelector("#plexQuickPreview span");
    return page.innerText("#plexQuickPreview");
  };
  for (const day of [1,29,30,31]) {
    const feb=day===1?"01":"28";
    cycle={...fixed,startsAt:ts("2027-01-"+String(day).padStart(2,"0")),endsAt:ts("2027-02-"+feb),
      renewalDay:day,confirmedMinor:0,outstandingMinor:1200};
    const first=await open();
    assert(first.includes(day+" Jan 2027 to "+Number(feb)+" Feb 2027"));
    assert(first.includes("£6.00 left"));
    await page.click("#plexQuickCancel");
    cycle.confirmedMinor=900;
    cycle.outstandingMinor=300;
    const next=await open();
    assert(next.includes("£3.00") && next.includes("Next due "+day+" Mar 2027"));
    await page.click("#plexQuickCancel");
  }
  cycle.pendingMinor=300;
  await open();
  assert(await page.isDisabled("#plexQuickConfirm"));
  assert.equal(posts.length,0);
});

test("long names and non-monthly or pending members never offer a monthly shortcut",async t=>{
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const {page}=await fixture(browser,360);
  page.setDefaultTimeout(5000);
  await page.route("**/api/portal/admin/users",route=>route.fulfill({json:{users:[
    [{billingInterval:"yearly"},{}],[{comped:true},{}],[{status:"suspended"},{}],[{},{status:"awaiting_confirmation"}]
  ].map(([sub,billing],i)=>({id:String(i),displayName:"Long".repeat(25),accountStatus:"enabled",
    subscription:{tier:"Sample",status:"enabled",monthlyPriceMinor:600,...sub},billing}))}}));
  await page.click("#refreshMembers");
  await page.waitForSelector("#refreshMembers:enabled");
  await page.evaluate(()=>document.documentElement.style.fontSize="21px");
  const cards=page.locator("#plexMemberCards");
  for(const state of ["Annual","Comped","Suspended","Pending payment"]) assert((await cards.innerText()).includes(state));
  assert.equal(await cards.locator(".plex-mark-paid").count(),0);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.click("[data-group=paid]");
  assert.equal(await cards.locator("li").count(),0);
});
