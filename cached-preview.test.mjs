import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {AuditStore} from './store.mjs';
import {analyzeCachedPreview} from './cached-preview.mjs';
import {ANALYSIS_REVISION} from './report-compat.mjs';

test('private saved-source analysis reuses cached product data without changing the live cache or calling listing providers',async()=>{
 const sql=new DatabaseSync(':memory:');for(const name of ['schema.sql','fixture-report-schema.sql'])sql.exec(await readFile(new URL('./'+name,import.meta.url),'utf8'));
 const db={prepare(query){let args=[];return{bind(...values){args=values;return this},async first(){return sql.prepare(query).get(...args)??null},async run(){return sql.prepare(query).run(...args)}}}};
 const store=new AuditStore(db), now=Date.now(), asin='B003B10DIY';
 const source={asin,marketplace:'US',postalCode:null,title:'Wall mount hanger',bullets:['Holds your instrument securely.'],description:'Made for wall installation.',listingCapturedAt:now-1000,listingSource:'serpapi',imageCount:4,aPlus:true,brandStory:null};
 sql.prepare("INSERT INTO listing_cache (asin,marketplace,postal_code,payload,expires_at) VALUES (?,'US','10001',?,?)").run(asin,JSON.stringify(source),now-1);
 const coverage={semantic:{assessed:8,applicable:10,unknown:2},questions:{assessed:5,applicable:10,unknown:5},semanticDistinctExcerpts:5,questionDistinctExcerpts:5};
 const valid={score:56,textScore:70,sourceTextComplete:false,analysisRulesVersion:3,analysisRevision:ANALYSIS_REVISION,scoreMethod:'preliminary-80-v1',scoreCoverage:coverage,semantic:[{id:'timing',issue:'Clarify installation time.'}],questions:[{question:'How does it fit?',issue:'Clarify fit.'}]};
 let calls=0;const analyze=async input=>{calls++;assert.equal(input.aPlus,null,'ambiguous legacy A+ data remains unknown');return valid};
 const result=await analyzeCachedPreview({asin,db,store,analyze,now});
 const repeated=await analyzeCachedPreview({asin,db,store,analyze,now});
 assert.equal(calls,1);assert.deepEqual(result,repeated);assert.equal(result.historicalSnapshot,true);assert.equal(result.description,source.description);
 assert.equal(sql.prepare('SELECT payload FROM listing_cache WHERE asin=?').get(asin).payload,JSON.stringify(source));
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM provider_usage').get().n,0);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fixture_reports WHERE asin=?').get('cache:'+asin).n,1);
 await assert.rejects(()=>analyzeCachedPreview({asin:'B000000000',db,store,analyze,now}),/Saved source unavailable/);
 assert.equal(calls,1);
});
