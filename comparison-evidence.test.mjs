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
assert.match(flat.description,/Padded cradle\./,'a clearly separated product sentence is retained');
assert.equal(flat.textComplete,false);
let flattenedAplus=await captured('The cradle is padded to protect the finish. Our family has made instrument displays for over 30 years. Guitar Wall Mount Violin Wall Mount Ukulele Hanger Add to Cart Add to Cart Add to Cart Customer Reviews');
assert.match(flattenedAplus.description,/Our family has made instrument displays for over 30 years\./);
assert.doesNotMatch(flattenedAplus.description,/Guitar Wall Mount|Violin Wall Mount|Ukulele Hanger|Customer Reviews/);
assert.equal(flattenedAplus.textComplete,false);
let unsafe=await captured('Guitar hanger violin hanger Add to Cart Add to Cart');
assert.doesNotMatch(unsafe.description,/Guitar hanger|violin hanger/,'unseparated comparison data is excluded');
assert.equal((await captured('Padded cradle.',false)).textComplete,false);
let separated=await captured('Hardwood block\nPadded hook\nGuitar hanger Violin hanger Add to Cart Add to Cart');
assert.match(separated.description,/Hardwood block/);
assert.match(separated.description,/Padded hook/);
assert.doesNotMatch(separated.description,/Guitar hanger|Violin hanger/);
assert.equal(separated.textComplete,false);
let multiline=await captured('Padded hook\nCompare with similar products\nGuitar hanger');
assert.doesNotMatch(multiline.description,/Guitar hanger/);
assert.equal(multiline.textComplete,false);
let ambiguous=await captured('Padded hook\nGuitar hanger Add to Cart\nViolin hanger Add to Cart');
assert.doesNotMatch(ambiguous.description,/Guitar hanger|Violin hanger/);
console.log('Comparison evidence is isolated and source completeness is preserved.');
async function captureFields(listing){let sent;const fake=async(_url,options)=>{sent=JSON.parse(JSON.parse(options.body).contents[0].parts[0].text);return Response.json({candidates:[{content:{parts:[{text:'{}'}]}}]})};await gemini('test-key',fake)(listing).catch(()=>{});return sent;}
const product={title:'Banjo hanger',bullets:['Padded hook'],description:'A wall hanger.',textComplete:true};
const desc=await captureFields({...product,description:'Padded cradle. Compare with similar products Guitar hanger Add to Cart'});assert.match(desc.description,/Padded cradle/);assert.doesNotMatch(desc.description,/Guitar hanger/);assert.equal(desc.textComplete,false);
const bullets=await captureFields({...product,bullets:['Padded hook','Guitar hanger Violin hanger Add to Cart Add to Cart']});assert.deepEqual(bullets.bullets,['Padded hook']);assert.equal(bullets.textComplete,false);
const clean=await captureFields(product);assert.deepEqual(clean.bullets,product.bullets);assert.equal(clean.textComplete,true);
