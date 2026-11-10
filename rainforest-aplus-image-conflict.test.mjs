import assert from 'node:assert/strict';
import {rainforest} from './listing-providers.mjs';
import './public/listing-readiness-assessment.js';

const asin='B000000001';
const lookup=async content => rainforest('unused',async()=>Response.json({request_info:{success:true},product:{asin,title:'Example product',a_plus_content:content}}))({asin});
const enhanced='<div><img src="https://m.media-amazon.com/images/S/aplus-media-library-service-media/example.jpg"></div>';
const conflict=await lookup({has_a_plus_content:false,body:enhanced});
assert.equal(conflict.aPlus,null,'Image-only enhanced content conflicts with a claim of no A+');
assert.equal(globalThis.SckivarAssessment.assess(conflict).visual.aPlus,null,'Conflicting evidence must not produce a missing A+ finding');
assert.equal((await lookup({has_a_plus_content:false,body:'<div></div>'})).aPlus,false);
assert.equal((await lookup({has_a_plus_content:true,body:enhanced})).aPlus,true);
for (const image of ['https://m.media-amazon.com/images/S/aplus-media-library-service-media/a.jpg', {link:'https://m.media-amazon.com/images/I/a.jpg'}, {url:'https://images-na.ssl-images-amazon.com/images/I/a.jpg'}]) {
 assert.equal((await lookup({has_a_plus_content:false,all_images:[image]})).aPlus,null,'documented A+ images contradict an explicit absent flag');
}
for (const images of [[],null,['https://evil.example/images/I/a.jpg'],[{link:'https://u:p@m.media-amazon.com/images/I/a.jpg'}],['https://m.media-amazon.com/not-an-image']]) {
 assert.equal((await lookup({has_a_plus_content:false,all_images:images})).aPlus,false,'empty or untrusted image metadata does not contradict absence');
}
for(const body of ['<img src="https://m.media-amazon.com.evil.example/images/S/aplus-media/x.jpg">','<img src="http://m.media-amazon.com/images/S/aplus-media/x.jpg">']) {
 assert.equal((await lookup({has_a_plus_content:false,body})).aPlus,false,'Only a real enhanced image should contradict the flag');
}
console.log('Image-only Rainforest A+ contradictions do not produce a false missing-content claim.');
