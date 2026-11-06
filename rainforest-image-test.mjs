import assert from 'node:assert/strict';
import {rainforest} from './listing-providers.mjs';
const make=async product=>rainforest('test',async()=>Response.json({request_info:{success:true},product}))({asin:'B000000001'});
const base={asin:'B000000001',title:'Sample',main_image:{link:'https://m.media-amazon.com/images/I/MAIN.jpg'},images:[{link:'https://m.media-amazon.com/images/I/OTHER._SL1500_.jpg'}],images_count:1};
assert.equal((await make(base)).imageCount,2);
assert.equal((await make({...base,images:[{link:'https://m.media-amazon.com/images/I/MAIN._SL1500_.jpg'}]})).imageCount,1);
assert.equal((await make({...base,images_count:2})).imageCount,null);
assert.equal((await make({...base,main_image:null})).imageCount,null);
for (const bad of ['https://evil.example/images/I/MAIN.jpg','http://m.media-amazon.com/images/I/MAIN.jpg','https://m.media-amazon.com.evil.example/images/I/MAIN.jpg','https://m.media-amazon.com/images/I/MAIN.jpg?unknown=1','https://user:pass@m.media-amazon.com/images/I/MAIN.jpg']) {
 const result=await make({...base,main_image:{link:bad}}); assert.equal(result.imageCount,null,'untrusted image must not count'); assert.equal(result.imageCountComplete,false,'untrusted image must not imply complete gallery');
}
console.log('Rainforest main image, duplicates, incomplete data and untrusted URLs handled.');
