import {test} from 'node:test';
import assert from 'node:assert/strict';
import {serpApi} from './listing-providers.mjs';

test('retains documented interactive and highlight text without attributing comparison products to the requested listing', async () => {
  const payload={product_results:{asin:'B000000001',title:'Reusable water bottle'},about_item:['Insulated bottle'],product_description:[
    {interactive:{texts:[{title:'Keeps drinks cool',text:'Double-wall insulation helps retain temperature.'}]}},
    {interactive:{texts:{title:'Easy to carry',text:'A loop attaches to a bag.'}},highlights:['Hand wash only','Holds 20 ounces.']},
    {compare_with_similar:[{asin:'B000000002',title:'Other brand',material:'Copper',capacity:'40 ounces'}]}
  ]};
  const lookup=serpApi('test',async()=>new Response(JSON.stringify(payload),{status:200,headers:{'content-type':'application/json'}}));
  const listing=await lookup({asin:'B000000001'});
  for (const phrase of ['Keeps drinks cool','Double-wall insulation helps retain temperature.','Easy to carry','A loop attaches to a bag.','Hand wash only','Holds 20 ounces.']) assert.ok(listing.description.includes(phrase));
  assert.doesNotMatch(listing.description,/Other brand|Copper|40 ounces/);
  assert.equal(listing.textComplete,false);
});

test('ignores malformed sections and non-text values',async()=>{
  const payload={product_results:{asin:'B000000001',title:'Bottle'},product_description:[null,{highlights:[null,13,{text:'not a string'},'Leak resistant'],interactive:{texts:[null,'not an object',{title:'Made for travel',text:'Fits a cup holder.'}]}}]};
  const lookup=serpApi('test',async()=>new Response(JSON.stringify(payload),{status:200}));
  const listing=await lookup({asin:'B000000001'});
  assert.equal(listing.description,'Leak resistant\nMade for travel\nFits a cup holder.');
});

test('includes relevant product details without exposing unrelated catalog and review fields',async()=>{
  const payload={product_results:{asin:'B000000001',title:'Bottle'},product_details:{asin:'B000000001',unit_count:'20 Fluid Ounces',item_dimensions:'8 x 2 inches',is_dishwasher_safe:'Yes',rating:4.8,customer_reviews:'Excellent',best_sellers_rank:[{text:'#1 in Bottles'}],manufacturer:'Another business'}};
  const lookup=serpApi('test',async()=>new Response(JSON.stringify(payload),{status:200}));
  const listing=await lookup({asin:'B000000001'});
  assert.match(listing.description,/unit count: 20 Fluid Ounces/);
  assert.match(listing.description,/item dimensions: 8 x 2 inches/);
  assert.match(listing.description,/is dishwasher safe: Yes/);
  assert.doesNotMatch(listing.description,/Excellent|Another business|4\.8|#1 in Bottles/);
});

test('does not mix details from a different ASIN into the requested product',async()=>{
  const payload={product_results:{asin:'B000000001',title:'Bottle'},product_details:{asin:'B000000002',unit_count:'40 Fluid Ounces',item_dimensions:'12 x 3 inches'}};
  const lookup=serpApi('test',async()=>new Response(JSON.stringify(payload),{status:200}));
  const listing=await lookup({asin:'B000000001'});
  assert.equal(listing.description,null);
});
