// A research turn that failed must read as a failure, not as an answer: the
// question stays, one Retry re-asks it, and nothing answer-only is offered.
const {chromium}=require('playwright-core'),assert=require('assert');
const BASE=process.env.DIETCHAT_TEST_URL||'http://127.0.0.1:18209';
const FAILURE={end_output:'Research could not finish. Please try again.',failed:true,failure_kind:'service',relevant_articles:[],citations_obj:{},citations:[]};
const UNMARKED_FAILURE={end_output:'Research could not finish. Please try again.',relevant_articles:[],citations_obj:{},citations:[]};
const ANSWER={end_output:'Fiber helps with regularity.',relevant_articles:[],citations_obj:{},citations:[],session_memory_entry:{request_id:'r',raw_question:'q',standalone_question:'q',answer:'Fiber helps with regularity.'}};
const sse=payload=>'data: '+JSON.stringify({update:payload})+'\n\n';
async function boot(browser,payload){
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  const asked=[];
  await page.route('**/env.js',r=>r.fulfill({status:200,contentType:'text/javascript',body:"window.env={API_URL:'/api'}"}));
  await page.route('**/api/**',r=>{
    const p=new URL(r.request().url()).pathname;
    if(p.endsWith('/me'))return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({email:'test@example.com'})});
    if(p.endsWith('/conversations'))return r.fulfill({status:200,contentType:'application/json',body:'[]'});
    if(p.endsWith('/check_valid'))return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({response:'good'})});
    if(p.endsWith('/cached_answer'))return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({cached:false})});
    if(p.endsWith('/process_query')){
      try{asked.push(JSON.parse(r.request().postData()||'{}').user_query);}catch{asked.push('?');}
      return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({request_id:'r'+asked.length,conversation_id:'c1'})});
    }
    if(p.endsWith('/sse'))return r.fulfill({status:200,contentType:'text/event-stream',body:sse(payload)});
    return r.fulfill({status:200,contentType:'application/json',body:'{}'});
  });
  await page.goto(BASE+'/index.html');
  await page.waitForSelector('#question');
  return {page,asked};
}
async function ask(page,q){await page.fill('#question',q);await page.click('#submit');}
(async()=>{
  const b=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
  try{
    // 1-6: a marked failure reads as a failure, with one way forward.
    {
      const {page,asked}=await boot(b,FAILURE);
      const q='what does research say about daily fiber?';
      await ask(page,q);
      const failure=page.locator('.chat-message.assistant.research-failure');
      await failure.first().waitFor({timeout:15000});
      assert.match(await failure.first().innerText(),/Research could not finish/,'1 failure copy shown as a failure state');
      assert.equal(await page.locator('.chat-message.assistant .copy-answer').count(),0,'2 no Copy on a failed turn');
      assert.equal(await page.locator('.chat-message.assistant .followup-lens button, .chat-message.assistant .followup-chip').count(),0,'3 no follow-ups on a failed turn');
      assert.equal(await page.locator('.chat-message.assistant .citation-panel, .chat-message.assistant .in-chat-sources').count(),0,'4 no citation panel on a failed turn');
      const retry=failure.first().locator('button.retry-research');
      assert.equal(await retry.count(),1,'5 exactly one Retry');
      assert.equal(await retry.getAttribute('aria-label'),'Retry this question','6 Retry has an accessible name');
      await page.screenshot({path:'/downloads/dietchat-research-failure.png'});
      const reasked=page.waitForResponse(r=>r.url().endsWith('/process_query'),{timeout:15000});
      await retry.click();
      await page.waitForFunction(()=>document.getElementById('question').value.length>0);
      assert.equal(await page.inputValue('#question'),q,'7 Retry puts the question back in the composer');
      await reasked;
      await page.locator('.chat-message.assistant.research-failure').nth(1).waitFor({timeout:15000});
      assert.deepEqual(asked,[q,q],'8 Retry re-asks the same question once: '+JSON.stringify(asked));
      assert.equal(await page.locator('.chat-message.user').count(),1,'9 the question stays once in the thread');
      assert.equal(await page.locator('#submit').isDisabled(),false,'10 the composer is usable after a failure');
      await page.close();
    }
    // 11: unmarked failure with nothing to show fails closed.
    {
      const {page}=await boot(b,UNMARKED_FAILURE);
      await ask(page,'unmarked failure');
      await page.locator('.chat-message.assistant.research-failure').first().waitFor({timeout:15000});
      assert.equal(await page.locator('.chat-message.assistant .copy-answer').count(),0,'11 unmarked failure with nothing to show stays a failure');
      await page.close();
    }
    // 12: an answer that merely has no citations is still an answer.
    {
      const {page}=await boot(b,ANSWER);
      await ask(page,'answer without citations');
      await page.locator('.chat-message.assistant .copy-answer').first().waitFor({timeout:15000});
      assert.match(await page.locator('.chat-message.assistant').last().innerText(),/Fiber helps with regularity/,'12 the answer text is shown');
      assert.equal(await page.locator('.chat-message.assistant.research-failure').count(),0,'12b an answer with no citations is not a failure');
      assert.equal(await page.locator('.chat-message.assistant .copy-answer').count(),1,'13 Copy is offered on a real answer');
      await page.close();
    }
    console.log('PASS research failure state: failure copy, no Copy/follow-ups/citations, one Retry that keeps and re-asks the question, fail-closed, and no-citation answers unaffected');
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)});
