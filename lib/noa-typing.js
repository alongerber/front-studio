// Meta's official read + typing signal. It is an advisory signal for real processing,
// not an outbound text message, not a sale, and never a simulated human status.
export async function sendNoaTypingIndicator({phoneId,token,messageId,fetcher=fetch}){
 if(!/^\d{5,25}$/.test(String(phoneId||''))||typeof token!=='string'||!token||typeof messageId!=='string'||!/^wamid\.[A-Za-z0-9_+=/.-]{5,250}$/.test(messageId))return {attempted:false,accepted:false};
 try{
  const r=await fetcher('https://graph.facebook.com/v25.0/'+phoneId+'/messages',{method:'POST',redirect:'error',signal:AbortSignal.timeout(1800),headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',status:'read',message_id:messageId,typing_indicator:{type:'text'}})});
  const data=await r.json().catch(()=>null);return {attempted:true,accepted:r.ok&&data?.success===true};
 }catch{return {attempted:true,accepted:false};}
}
