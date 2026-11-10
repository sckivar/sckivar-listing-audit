// Cloudflare preview: cached example only. No external providers are called.
// Live retrieval stays disabled until quotas and provider adapters are tested.
import sample from './sample.mjs';
import {AuditStore} from './store.mjs';
import {retrieveListing} from './retrieve.mjs';
import {serpApi, brightData, brightDataResult, rainforest} from './listing-providers.mjs';
import {gemini, openRouter, cloudflareAI, cloudflareBinding, cloudflarePreviewModel} from './analysis-providers.mjs';
import {firstAvailable, AI_ORDER, Pending} from './fallback.mjs';
import {claimListingForIp} from './visitor-limit.mjs';
import {submitDetailedAudit} from './audit-submission.mjs';
import {allowAuditRequest} from './audit-rate-limit.mjs';
import {DetailedAuditQueue} from './audit-requests.mjs';
import {apolloAdapter} from './apollo-adapter.mjs';
import {validateLeadInvite} from './lead-access.mjs';
import {outboundAuditList} from './audit-outbound-list.mjs';
import {deliverAuditAlert} from './audit-alert-delivery.mjs';
import {issueLeadInvite} from './invite-issuer.mjs';
import {verifyAccessAssertion} from './access-verifier.mjs';
import {hasUsableReport,compatibleResponse} from './report-compat.mjs';
import {sourceTestBudget} from './source-test-budget.mjs';
import {providerAllowance} from './provider-allowance.mjs';
import {safeCreativeEvidence} from './creative-provenance.mjs';
import {retryAuditRequests} from './audit-retry.mjs';
import {analyzeFixture} from './fixture-report.mjs';
import {analyzeCachedPreview} from './cached-preview.mjs';
import {previewSavedGallery, SAVED_GALLERY_HOST} from './preview-saved-gallery.mjs';
import {previewSavedQwen,savedQwenStatus,QWEN_ASIN} from './preview-saved-qwen.mjs';

async function analyzeListing(env, store, data) {
  const ai={}; if(env.GEMINI_KEY)ai.gemini=gemini(env.GEMINI_KEY); if(env.OPENROUTER_KEY)ai.openrouter=openRouter(env.OPENROUTER_KEY); if(env.AI)ai.cloudflare=cloudflareBinding(env.AI,45000,cloudflarePreviewModel(env)); else if(env.CF_AI_ACCOUNT && env.CF_AI_KEY)ai.cloudflare=cloudflareAI(env.CF_AI_ACCOUNT,env.CF_AI_KEY);
  const period=new Date().toISOString().slice(0,7);
  const aiCaps={gemini:providerAllowance(env,'gemini',env.GEMINI_MONTHLY_CAP),openrouter:providerAllowance(env,'openrouter',env.OPENROUTER_MONTHLY_CAP),cloudflare:providerAllowance(env,'cloudflare',env.CF_AI_MONTHLY_CAP)};
  const result=await firstAvailable(AI_ORDER,ai,data,name=>store.reserve('ai_'+name,period,aiCaps[name]));
  return {...result.value,version:3};
}

export default {
  async scheduled(_event, env = {}, ctx) {
    // Branch previews share the production database binding. Never let a
    // disabled preview run background Apollo retries against production data.
    if (env.PREVIEW_DISABLED === 'true') return;
    if (env.AUDIT_RETRY_ENABLED !== 'true' || env.DETAILED_AUDIT_ENABLED !== 'true' || !env.AUDIT_DB || !env.APOLLO_KEY) return;
    const work = retryAuditRequests({db:env.AUDIT_DB, adapter:apolloAdapter(env.APOLLO_KEY), addToList:outboundAuditList(env.APOLLO_KEY)});
    if (ctx?.waitUntil) ctx.waitUntil(work);
    else await work;
  },
  async fetch(request, env = {}, ctx) {
    const url = new URL(request.url);
    // A disabled preview remains closed except for the explicitly enabled,
    // Cloudflare Access-protected saved-fixture diagnostics below. Those
    // routes never invoke listing providers or Apollo.
    const isGalleryDiagnostic=env.PREVIEW_DISABLED==='true' && env.PREVIEW_GALLERY_TEST==='true' && url.hostname===SAVED_GALLERY_HOST && url.pathname==='/team/test-saved-gallery';
    const isQwenDiagnostic=env.PREVIEW_DISABLED==='true' && env.PREVIEW_QWEN_TEST==='true' && env.PREVIEW_QWEN_FREE_PLAN_VERIFIED==='true' && url.hostname===SAVED_GALLERY_HOST && ['/team/test-saved-qwen','/team/test-saved-qwen-status'].includes(url.pathname);
    const isSavedDiagnostic=(env.PREVIEW_SAVED_TEST==='true' && (url.pathname==='/team/test-saved-listing'||url.pathname==='/team/test-saved-status')) || isGalleryDiagnostic || isQwenDiagnostic;
    if (env.PREVIEW_DISABLED === 'true' && !isSavedDiagnostic) return new Response('Not found', {status:404, headers:{'cache-control':'no-store'}});
    const headers = {'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'};
    if(['/team/test-saved-qwen','/team/test-saved-qwen-status'].includes(url.pathname)) {
      if(!isQwenDiagnostic||request.method!=='GET')return new Response('Not found',{status:404,headers});
      if(!await verifyAccessAssertion(request.headers.get('Cf-Access-Jwt-Assertion'),{issuer:env.ACCESS_ISSUER,audience:env.ACCESS_AUDIENCE}))return new Response('Team access required.',{status:401,headers});
      const asin=(url.searchParams.get('asin')||'').trim().toUpperCase();
      if(asin!==QWEN_ASIN||url.searchParams.get('image')!=='3')return Response.json({error:'Saved image unavailable.'},{status:400,headers});
      if(url.pathname==='/team/test-saved-qwen'&&url.searchParams.has('retry')&&(env.PREVIEW_QWEN_ALLOW_RETRY!=='true'||url.searchParams.get('retry')!=='once'))return new Response('Not found',{status:404,headers});
      if(!env.AUDIT_DB||(url.pathname==='/team/test-saved-qwen'&&!env.AI))return Response.json({error:'Image inspection unavailable.'},{status:503,headers});
      try {
        const store=new AuditStore(env.AUDIT_DB);
        if(url.pathname==='/team/test-saved-qwen-status')return Response.json(await savedQwenStatus({asin,db:env.AUDIT_DB,store}),{headers});
        const work=previewSavedQwen({asin,db:env.AUDIT_DB,store,binding:env.AI,cloudflareCap:env.CF_AI_MONTHLY_CAP,retry:env.PREVIEW_QWEN_ALLOW_RETRY==='true'&&url.searchParams.get('retry')==='once'});
        if(ctx?.waitUntil){ctx.waitUntil(work.catch(()=>{}));return Response.json({status:'in_progress'},{status:202,headers});}
        return Response.json(await work,{headers});
      }
      catch(error){if(error instanceof Pending)return Response.json({error:'Image inspection in progress.'},{status:202,headers});return Response.json({error:'Image inspection unavailable.'},{status:503,headers})}
    }
    if (url.pathname==='/team/test-saved-gallery') {
      if (!isGalleryDiagnostic || request.method!=='GET') return new Response('Not found', {status:404,headers});
      const authorized=await verifyAccessAssertion(request.headers.get('Cf-Access-Jwt-Assertion'),{issuer:env.ACCESS_ISSUER,audience:env.ACCESS_AUDIENCE});
      if(!authorized)return new Response('Team access required.',{status:401,headers});
      const asin=(url.searchParams.get('asin')||'').trim().toUpperCase();
      if(!/^[A-Z0-9]{10}$/.test(asin))return Response.json({error:'Invalid saved listing.'},{status:400,headers});
      if(!env.AUDIT_DB||!env.GEMINI_KEY)return Response.json({error:'Gallery inspection is unavailable.'},{status:503,headers});
      try {
        const work=previewSavedGallery({asin,db:env.AUDIT_DB,store:new AuditStore(env.AUDIT_DB),key:env.GEMINI_KEY,geminiCap:env.GEMINI_MONTHLY_CAP,allowSecondCall:env.PREVIEW_GALLERY_ALLOW_SECOND_CALL==='true',retryRequested:url.searchParams.get('retry')==='once',allowUpdatedPrompt:env.PREVIEW_GALLERY_UPDATED_PROMPT==='true',updatedPromptRequested:url.searchParams.get('updated_prompt')==='once'});
        if(ctx?.waitUntil)ctx.waitUntil(work.catch(()=>{}));
        return Response.json(await work,{headers});
      } catch(error) {
        if(error instanceof Pending)return Response.json({error:'Gallery inspection is in progress.'},{status:202,headers});
        return Response.json({error:'Saved gallery inspection is unavailable.'},{status:503,headers});
      }
    }
    // Private preview check: the saved example only, without listing-provider
    // adapters or Apollo. Access must validate before database or AI access.
    if (url.pathname === '/team/test-saved-listing' || url.pathname === '/team/test-saved-status') {
      if (env.PREVIEW_SAVED_TEST !== 'true' || request.method !== 'GET') return new Response('Not found', {status:404, headers});
      const authorized = await verifyAccessAssertion(request.headers.get('Cf-Access-Jwt-Assertion'), {issuer:env.ACCESS_ISSUER,audience:env.ACCESS_AUDIENCE});
      if (!authorized) return new Response('Team access required.', {status:401, headers});
      if (!env.AUDIT_DB || !(env.GEMINI_KEY || env.OPENROUTER_KEY || env.AI || (env.CF_AI_ACCOUNT && env.CF_AI_KEY))) return Response.json({error:'Saved listing test is unavailable.'},{status:503,headers});
      // An optional ASIN selects only an already-cached source. Neither this
      // route nor its status route can call a listing provider or Apollo.
      const requested=(url.searchParams.get('asin')||sample.asin).trim().toUpperCase();
      if(!/^[A-Z0-9]{10}$/.test(requested))return Response.json({error:'Invalid saved listing.'},{status:400,headers});
      const diagnosticKey = 'fixture-result:' + requested;
      if (url.pathname === '/team/test-saved-status') {
        const row = await env.AUDIT_DB.prepare('SELECT snapshot_id, updated_at FROM listing_jobs WHERE asin = ?').bind(diagnosticKey).first();
        const allowed = /^(SUCCESS|HTTP_[0-9]{3}|TIMEOUT|NETWORK_OR_RESPONSE|BAD_JSON|INVALID_ANALYSIS|INSUFFICIENT_EVIDENCE|UNAVAILABLE)$/;
        return Response.json({status:allowed.test(row?.snapshot_id || '') ? row.snapshot_id : 'NO_RESULT', updatedAt:row?.updated_at || null},{headers});
      }
      const recordResult = async code => { await env.AUDIT_DB.prepare("INSERT INTO listing_jobs (asin,state,snapshot_id,updated_at) VALUES (?,'uncertain',?,?) ON CONFLICT(asin) DO UPDATE SET state='uncertain',snapshot_id=excluded.snapshot_id,updated_at=excluded.updated_at").bind(diagnosticKey,code,Date.now()).run(); };
      const safeFailure = error => /^(HTTP_[0-9]{3}|TIMEOUT|NETWORK_OR_RESPONSE|BAD_JSON|INVALID_ANALYSIS)$/.test(error?.message||'') ? error.message : error?.message==='Analysis could not be scored' ? 'INSUFFICIENT_EVIDENCE' : 'UNAVAILABLE';
      try {
        const store = new AuditStore(env.AUDIT_DB);
        const work = (requested===sample.asin
          ? analyzeFixture({fixture:await store.fixture(sample.asin)||sample,db:env.AUDIT_DB,store,analyze:input=>analyzeListing(env,store,input)})
          : analyzeCachedPreview({asin:requested,db:env.AUDIT_DB,store,analyze:input=>analyzeListing(env,store,input)}))
          .then(async data=>{await recordResult('SUCCESS');return data;},async error=>{if (!(error instanceof Pending)) await recordResult(safeFailure(error));throw error;});
        if (ctx?.waitUntil) ctx.waitUntil(work.catch(()=>{}));
        const data = await work;
        return Response.json({source:'saved_snapshot',data},{headers});
      } catch (error) {
        if (error instanceof Pending) return Response.json({error:'Your listing is still being prepared.'},{status:202,headers});
        const safeCode=/^(HTTP_[0-9]{3}|TIMEOUT|NETWORK_OR_RESPONSE|BAD_JSON|INVALID_ANALYSIS)$/.test(error?.message||'') ? error.message : error?.message==='Analysis could not be scored' ? 'INSUFFICIENT_EVIDENCE' : 'UNAVAILABLE';
        return Response.json({error:'Saved listing analysis is unavailable.',code:safeCode},{status:503,headers});
      }
    }
    if (url.pathname === '/team' || url.pathname === '/team-invite' || url.pathname === '/team/invite.js') {
      const authorized = await verifyAccessAssertion(request.headers.get('Cf-Access-Jwt-Assertion'), {
        issuer: env.ACCESS_ISSUER, audience: env.ACCESS_AUDIENCE
      });
      if (!authorized) return new Response('Team access required.', {status:401, headers:{'cache-control':'no-store'}});
      if (!env.ASSETS) return new Response('Unavailable.', {status:503});
      const assetUrl = new URL(request.url);
      if (url.pathname === '/team' || url.pathname === '/team-invite') assetUrl.pathname = '/team-invite';
      if (url.pathname === '/team/invite.js') assetUrl.pathname = '/team-invite.js';
      const asset = await env.ASSETS.fetch(new Request(assetUrl, request));
      const safeHeaders = new Headers(asset.headers);
      safeHeaders.set('cache-control','no-store');
      safeHeaders.set('x-robots-tag','noindex, nofollow, noarchive');
      safeHeaders.set('x-content-type-options','nosniff');
      return new Response(asset.body,{status:asset.status,headers:safeHeaders});
    }
    if (url.pathname === '/team/invite') {
      return issueLeadInvite(request, {
        secret: env.INVITE_SECRET,
        baseUrl: 'https://audit.sckivar.com/listing-readiness',
        authorize: req => verifyAccessAssertion(req.headers.get('Cf-Access-Jwt-Assertion'), {
          issuer: env.ACCESS_ISSUER, audience: env.ACCESS_AUDIENCE
        })
      });
    }
    if(url.pathname==='/api/detailed-audit') {
      if(env.DETAILED_AUDIT_ENABLED!=='true'||!env.AUDIT_DB||!env.AUDIT_IP_SECRET||!env.APOLLO_KEY||!env.INVITE_SECRET)return Response.json({error:'Detailed audit requests are temporarily unavailable.'},{status:503,headers});
      const response=await submitDetailedAudit(request,{db:env.AUDIT_DB,inviteSecret:env.INVITE_SECRET,allow:req=>allowAuditRequest(req,env.AUDIT_DB,env.AUDIT_IP_SECRET)});
      if(response.status===202){
        const deliveryWork=(async()=>{
        const {eventId}=await response.clone().json();
        const delivery=await new DetailedAuditQueue(env.AUDIT_DB).process(eventId,apolloAdapter(env.APOLLO_KEY));
        if(delivery.state!=='sent') return Response.json({error:'We could not confirm your request. Please try again later.'},{status:503,headers});
        let updater;
        try { updater=outboundAuditList(env.APOLLO_KEY); }
        catch { return Response.json({error:'We could not confirm your request. Please try again later.'},{status:503,headers}); }
        const alert=await deliverAuditAlert(env.AUDIT_DB,eventId,updater);
        // The Apollo task is confirmed above. Keep uncertain email delivery in
        // the alert ledger, but acknowledge the saved request to avoid duplicates.
        if(alert!=='sent') console.warn('Audit task saved; email alert needs review');
        return response;
        })();
        if(ctx?.waitUntil)ctx.waitUntil(deliveryWork.catch(()=>{}));
        return await deliveryWork;
      }
      return response;
    }
    if (url.pathname !== '/api/listing-readiness') {
      if (!env.ASSETS || !['/','/listing-readiness','/listing-readiness.html','/listing-readiness-live.js','/listing-readiness-assessment.js','/detailed-audit-init.js','/detailed-audit-button.js'].includes(url.pathname)) return new Response('Not found', {status:404, headers});
      const assetUrl=new URL(request.url); if(assetUrl.pathname==='/')assetUrl.pathname='/listing-readiness';
      const asset=await env.ASSETS.fetch(new Request(assetUrl,request));
      const h=new Headers(asset.headers);h.set('x-robots-tag','noindex, nofollow, noarchive');h.set('x-content-type-options','nosniff');h.set('referrer-policy','no-referrer');h.set('cache-control','no-store');
      return new Response(asset.body,{status:asset.status,headers:h});
    }
    if (request.method !== 'GET') return new Response(JSON.stringify({error:'Method not allowed.'}), {status:405, headers:{...headers,allow:'GET'}});
    if(env.LIVE_AUDIT_ENABLED === 'true') {
      if(!env.INVITE_SECRET || !await validateLeadInvite(request.headers.get('x-audit-invite'),request.headers.get('x-audit-email'),env.INVITE_SECRET)) return Response.json({error:'Use the email address associated with your invitation.'},{status:403,headers});
    }
    const asin = (url.searchParams.get('asin') || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{10}$/.test(asin)) return new Response(JSON.stringify({error:'Enter a valid ASIN.'}), {status:400,headers});
    const teamTest=await verifyAccessAssertion(request.headers.get('Cf-Access-Jwt-Assertion'),{issuer:env.ACCESS_ISSUER,audience:env.ACCESS_AUDIENCE}); if (asin === sample.asin) {
      if (env.LIVE_AUDIT_ENABLED === 'true') {
        if (!env.AUDIT_DB || !env.AUDIT_IP_SECRET) return Response.json({error:'The listing report is temporarily unavailable.'},{status:503,headers});
        try { if (env.AUDIT_VISITOR_LIMIT_ENABLED!=='false' && !await claimListingForIp(request, asin, env.AUDIT_IP_SECRET, new AuditStore(env.AUDIT_DB),teamTest,{enforceEmail:env.AUDIT_EMAIL_LIMIT_ENABLED==='true'})) return Response.json({error:'This connection has already used its free listing check.'},{status:429,headers}); }
        catch { return Response.json({error:'The listing report is temporarily unavailable.'},{status:503,headers}); }
      }
      // A missing database, a missing migration or a corrupt row falls back to
      // the embedded snapshot, never to a chargeable product lookup.
      let saved = sample;
      if (env.AUDIT_DB) {
        try {
          const fixture = await new AuditStore(env.AUDIT_DB).fixture(asin);
          if (fixture?.asin === asin && fixture.marketplace === 'US' &&
              typeof fixture.title === 'string' && fixture.title.trim() &&
              Array.isArray(fixture.bullets) && fixture.bullets.length &&
              fixture.bullets.every(b => typeof b === 'string') &&
              fixture.source_postal_code === null) saved = fixture;
        } catch { /* fall back to the embedded fixture */ }
      }
      if(env.LIVE_AUDIT_ENABLED==='true') {
        if(request.headers.get('x-audit-report-version')!=='rules-v6')return Response.json({error:'Please refresh the page to see your report.'},{status:409,headers});
        try {
          const store=new AuditStore(env.AUDIT_DB);
          const work=analyzeFixture({fixture:saved,db:env.AUDIT_DB,store,analyze:input=>analyzeListing(env,store,input)});
          if(ctx?.waitUntil)ctx.waitUntil(work.catch(()=>{}));
          const data=await work;
          return compatibleResponse(data,request.headers.get('x-audit-report-version'),headers);
        } catch(error) {
          if(error instanceof Pending)return Response.json({error:'Your listing is still being prepared.'},{status:202,headers});
          return Response.json({error:'The listing report is temporarily unavailable.'},{status:503,headers});
        }
      }
      return Response.json({source:'saved_snapshot',source_postal_code:null,data:{asin,title:saved.title,bullets:saved.bullets,imageCount:saved.image_count ?? null,aPlus:saved.a_plus_present ?? null,brandStory:saved.brand_story_present ?? null,videoCount:null,marketplace:'US',postalCode:null,textComplete:false,partialSample:true,provenance:{source:saved.source,capturedOn:saved.captured_on,sourcePostalCode:null}}}, {headers});
    }
    // Old open tabs cannot render the revised score format. Reject before any
    // source or AI reservation, so a refresh never consumes provider quota.
    if (request.headers.get('x-audit-report-version')!=='rules-v6') return Response.json({error:'Please refresh the page to see your report.'},{status:409,headers});
    // Explicit opt-in and durable storage are required before any provider can
    // run. Never treat unset credentials or budgets as enabled.
    if (env.LIVE_AUDIT_ENABLED !== 'true' || !env.AUDIT_DB || !env.AUDIT_IP_SECRET) return Response.json({error:'Live listing data is not available in this preview.'},{status:503,headers});
    try {
      const store = new AuditStore(env.AUDIT_DB);
      const caps = {audit:Number(env.AUDIT_MONTHLY_CAP)||0,serpapi:providerAllowance(env,'serpapi',env.SERPAPI_MONTHLY_CAP),brightdata:providerAllowance(env,'brightdata',env.BRIGHTDATA_MONTHLY_CAP),rainforest:providerAllowance(env,'rainforest',env.RAINFOREST_LIFETIME_CAP)};
      const adapters = {};
      if (env.SERPAPI_KEY) adapters.serpapi=serpApi(env.SERPAPI_KEY);
      if (env.BRIGHTDATA_KEY) { adapters.brightdata=brightData(env.BRIGHTDATA_KEY); adapters.brightdataResume=brightDataResult(env.BRIGHTDATA_KEY); }
      if (env.RAINFOREST_KEY) adapters.rainforest=rainforest(env.RAINFOREST_KEY);
      // Only a new SerpApi capture may use a single Rainforest supplement.
      // A finite lifetime limit is mandatory even when the source account is
      // configured for native allowance; cached ASINs never take this path.
      const rainforestSupplementCap=Number(env.RAINFOREST_LIFETIME_CAP);
      const result = await retrieveListing({request,asin,store,adapters,caps,ipSecret:env.AUDIT_IP_SECRET,teamTest,enforceEmailLimit:env.AUDIT_EMAIL_LIMIT_ENABLED==='true',enforceVisitorLimit:env.AUDIT_VISITOR_LIMIT_ENABLED!=='false',testSourceBudget:sourceTestBudget(env),allowNewCreativeSupplement:true,rainforestSupplementCap});
      result.data=safeCreativeEvidence(result.data);
      if (hasUsableReport(result.data)) return compatibleResponse(result.data,request.headers.get('x-audit-report-version'),headers);
      const analysisJob='analysis:'+asin;
      const analysisLease=await store.beginAnalysisJob(analysisJob);
      if (!analysisLease) throw new Pending('Analysis is already in progress');
      const work=(async()=>{try {
      const cachedAfterLock=safeCreativeEvidence(await store.cached(asin));
      if (hasUsableReport(cachedAfterLock)) return compatibleResponse(cachedAfterLock,request.headers.get('x-audit-report-version'),headers);
      const analysis=await analyzeListing(env,store,result.data);
      const full={...result.data,analysis};
      if (!hasUsableReport(full)) throw new Error('Analysis could not be scored');
      // Re-analysis may reuse older source facts. Never extend their lifetime
      // beyond 30 days from the original provider capture.
      if (!Number.isSafeInteger(full.listingCapturedAt)) throw new Error('Listing capture time unavailable');
      const expiry=Math.min(Date.now()+24*60*60*1000,full.listingCapturedAt+30*24*60*60*1000);
      if (expiry<=Date.now()) throw new Error('Listing source expired');
      await store.saveCache(asin,full,expiry);
      return compatibleResponse(full,request.headers.get('x-audit-report-version'),headers);
      } finally { await store.finishAnalysisJob(analysisJob,analysisLease); }})();
      if(ctx?.waitUntil)ctx.waitUntil(work.catch(()=>{}));
      return await work;
    } catch(error) {
      if (error instanceof Pending || error?.message==='Source changed during analysis' || error?.message==='Newer source already saved') return Response.json({error:'Your listing is still being prepared.'},{status:202,headers});
      if (error?.message === 'Listing allowance reached') return Response.json({error:'This connection has already used its free listing check.'},{status:429,headers});
      return Response.json({error:'The listing report is temporarily unavailable.'},{status:503,headers});
    }
  }
};
