import assert from 'node:assert/strict';
import {serpApi} from './listing-providers.mjs';
const product = thumbnails => async url => {
 const u = new URL(url);
 assert.equal(u.searchParams.get('delivery_zip'), '10001');
 assert.equal(u.searchParams.get('amazon_domain'), 'amazon.com');
 return {ok: true, json: async () => ({product_results: {title:'Example', thumbnails}})};
};
const asin='B000000001';
const same=['https://m.media-amazon.com/images/I/example._SL1500_.jpg','https://m.media-amazon.com/images/I/example._SX300_.jpg'];
assert.equal((await serpApi('test',product(same))({asin})).imageCount,1);
assert.equal((await serpApi('test',product([...same,'https://example.com/unknown.jpg']))({asin})).imageCount,null);
console.log('US location and unique image counting checks passed');
