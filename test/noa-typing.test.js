import test from 'node:test';
import assert from 'node:assert/strict';
import {sendNoaTypingIndicator} from '../lib/noa-typing.js';
test('typing status is provider signal, not text, and only for genuine message IDs',async()=>{
 let calls=0;
 const fetcher=async(url,options)=>{calls++;assert.equal(url,'https://graph.facebook.com/v25.0/1234567/messages');assert.deepEqual(JSON.parse(options.body),{messaging_product:'whatsapp',status:'read',message_id:'wamid.synthetic-1234',typing_indicator:{type:'text'}});return new Response('{"success":true}',{status:200});};
 assert.deepEqual(await sendNoaTypingIndicator({phoneId:'1234567',token:'test',messageId:'invalid',fetcher}),{attempted:false,accepted:false});
 assert.deepEqual(await sendNoaTypingIndicator({phoneId:'1234567',token:'test',messageId:'wamid.synthetic-1234',fetcher}),{attempted:true,accepted:true});
 assert.equal(calls,1);
 assert.deepEqual(await sendNoaTypingIndicator({phoneId:'1234567',token:'test',messageId:'wamid.synthetic-1234',fetcher:async()=>{throw Error('network')}}),{attempted:true,accepted:false});
});
