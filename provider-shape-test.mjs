import assert from 'node:assert/strict';
import {serpApi, rainforest} from './listing-providers.mjs';
import {firstAvailable,Unavailable} from './fallback.mjs';
const asin='B072MQ5BRX'; let captured;
const result=await serpApi('unused',async url=>{captured=new URL(url);return Response.json({product_results:{asin,title:'Amazon Fresh Colombia Ground Coffee',brand:'Brand: Amazon Fresh',description:'A balanced medium roast coffee.',thumbnails:['https://images.example/a','https://images.example/b']},about_item:['One bag of ground coffee','Roasted and packed in the USA']})})({asin});
assert.equal(captured.searchParams.get('delivery_zip'),'10001');assert.equal(captured.searchParams.get('amazon_domain'),'amazon.com');assert.equal(result.bullets.join('|'),'One bag of ground coffee|Roasted and packed in the USA');assert.equal(result.imageCount,2);assert.equal(result.brand,'Amazon Fresh');assert.equal(result.postalCode,null);
let calls=0;const out=await firstAvailable(['serpapi','rainforest'],{serpapi:serpApi('x',async()=>Response.json({product_results:{asin:'B000000000',title:'Wrong product'}})),rainforest:async()=>{calls++;return {title:'Fallback'}}},{asin},async()=>true);assert.equal(out.provider,'rainforest');assert.equal(calls,1);
console.log('SerpApi documented product shape and wrong-ASIN fallback passed.');
