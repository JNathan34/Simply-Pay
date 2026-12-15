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
    for(const width of [320,360,393,430,1280]){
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
        await confirm.click();
        await page.locator('#plexpointNotice').filter({hasText:'Next due 14 Jan 2027'}).waitFor();
        assert.equal(posts.length,1);
        assert.match(await rows.filter({hasText:member.name}).innerText(),/Paid/);
      }
      await ctx.close();
    }
  } finally { await browser.close(); }
});

