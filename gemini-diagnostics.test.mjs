import assert from 'node:assert/strict';
import {gemini} from './analysis-providers.mjs';
import {AI_ORDER,firstAvailable} from './fallback.mjs';

const listing={title:'Test product',bullets:['A public test description for a product.'],textComplete:false};
const responds=text=>async()=>Response.json({candidates:[{content:{parts:[{text}]}}]});
const privateText='secret-listing-or-model-response-never-log';
const badJson=gemini('unused',responds(`not json ${privateText}`));
const invalid=gemini('unused',responds(JSON.stringify({secret:privateText})));
await assert.rejects(()=>badJson(listing),{message:'BAD_JSON'});
await assert.rejects(()=>invalid(listing),{message:'INVALID_ANALYSIS'});
const original=console.warn,lines=[];
try {
 console.warn=(...args)=>lines.push(args.join(' '));
 await assert.rejects(()=>firstAvailable(AI_ORDER,{gemini:badJson},listing,async()=>true),{message:'BAD_JSON'});
 await assert.rejects(()=>firstAvailable(AI_ORDER,{gemini:invalid},listing,async()=>true),{message:'INVALID_ANALYSIS'});
} finally {console.warn=original}
assert.ok(lines.some(line=>line.includes('BAD_JSON')));
assert.ok(lines.some(line=>line.includes('INVALID_ANALYSIS')));
assert.ok(lines.every(line=>!line.includes(privateText)),'diagnostics never log listing or model content');
console.log('Gemini diagnostics distinguish malformed output and invalid assessment without logging content.');
