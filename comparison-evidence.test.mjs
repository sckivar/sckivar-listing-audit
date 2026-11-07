import assert from 'node:assert/strict';
import {gemini} from './analysis-providers.mjs';

async function captured(supplementText, textComplete = true) {
 let sent;
 const fake = async (_url, options) => {
  sent = JSON.parse(JSON.parse(options.body).contents[0].parts[0].text);
  return Response.json({candidates:[{content:{parts:[{text:'{}'}]}}]});
 };
 await gemini('test-key', fake)({title:'Banjo hanger', bullets:['Padded hook'], description:'A wall hanger.', supplementText, textComplete}).catch(()=>{});
 assert.ok(sent, 'the analysis request was sent to the mock');
 return sent;
}
let plain=await captured('Padded cradle protects the finish.');
assert.match(plain.description,/Padded cradle/);
assert.equal(plain.textComplete,true);
let headed=await captured('Padded cradle. Compare with similar products Guitar hanger Add to Cart');
assert.match(headed.description,/Padded cradle/);
assert.doesNotMatch(headed.description,/Guitar hanger/);
assert.equal(headed.textComplete,false);
let flat=await captured('Padded cradle. Guitar hanger Violin hanger Add to Cart Add to Cart');
assert.doesNotMatch(flat.description,/Guitar hanger|Violin hanger/);
assert.equal(flat.textComplete,false);
assert.equal((await captured('Padded cradle.',false)).textComplete,false);
console.log('Comparison evidence is isolated and source completeness is preserved.');
