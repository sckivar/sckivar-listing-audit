import assert from 'node:assert/strict';
import {retrieveListing} from './retrieve.mjs';
import {Unavailable} from './fallback.mjs';
const asin='B000000001';
const request=new Request('https://audit.example.test/',{headers:{'CF-Connecting-IP':'192.0.2.1'}});
const makeStore=()=>({async claimVisitor(){return true},async cached(){return null},async cachedSource(){return null},async beginJob(){return true},async reserveAudit(){return true},async reserve(){return true},async saveCache(){},async finishJob(){},async setJob(){}});
const sparse={asin,title:'Banjo hanger',bullets:[]};
const complete={asin,title:'Banjo hanger',bullets:['Padded hanger protects the instrument while mounted.'],aPlus:true};
const run=async(brightFails)=>{
 const order=[];
 const adapters={serpapi:async()=>{order.push('serpapi');return sparse},brightdata:async()=>{order.push('brightdata');if(brightFails)throw new Unavailable();return complete},rainforest:async()=>{order.push('rainforest');return complete}};
 const result=await retrieveListing({request,asin,store:makeStore(),adapters,caps:{audit:100,serpapi:10,brightdata:10,rainforest:10},ipSecret:'x'.repeat(40)});
 return {order,result};
};
const first=await run(false);assert.deepEqual(first.order,['serpapi','brightdata']);assert.equal(first.result.source,'brightdata');
const second=await run(true);assert.deepEqual(second.order,['serpapi','brightdata','rainforest']);assert.equal(second.result.source,'rainforest');
console.log('Sparse primary responses follow provider priority and preserve trial credits.');
